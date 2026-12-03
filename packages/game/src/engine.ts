import { createStackEngine, hasFrame, jsonEqual, pushSequence } from "@stefan.inc/boardgame-engine";
import type { StackSession, StackStepResult, StackTransition } from "@stefan.inc/boardgame-engine";
import { current, original, produce } from "immer";
import type { Action } from "./actions";
import { actionReveals, applyAction, checkAction } from "./actions";
import { pack } from "./content/pack";
import type { JobId, ObjectiveId } from "./content/types";
import {
  checkWin,
  createGame,
  drawPlayerCard,
  endTurn,
  infectStep,
  isOver,
  openingInfectStep,
  scarCandidates,
  setupInfection,
  setupPlayerDeck,
  startDrawStep,
  startInfectStep,
} from "./flow";
import {
  answered,
  ask,
  blocked,
  cityDef,
  discardFromHand,
  grid,
  isForsaken,
  log,
  nextDecision,
  PHASE_OF,
  pendingOf,
  phaseOf,
  SEAT_IDS,
  tableSeating,
} from "./helpers";
import type { CardId, CharacterId, CityId, PlayerId, SeatId } from "./ids";
import type { Purchase } from "./legacy";
import {
  applyPurchase,
  checkPurchase,
  checkRefund,
  closeGame,
  createCharacter,
  missingCardCities,
  newCampaign,
  readLegacy,
  refundPurchase,
  repairMissingCityCards,
  resolveGameEnd,
} from "./legacy";
import type { Decide, Play } from "./plays";
import {
  applyDecide,
  applyPlay,
  checkDecide,
  checkPlay,
  nothingToChoose,
  playReveals,
} from "./plays";
import type { Decision, Frame, Game, Phase, StepFrame, UndoSubject, World } from "./state";
import type { TableCommand } from "./table";
import {
  applyTable,
  claimCharacter,
  dealTable,
  newDraft,
  newTable,
  newTableBriefing,
  readyStart,
  rejectTable,
  tablePlayers,
  tableStart,
} from "./table";

export type Seating = { seat: SeatId; character: CharacterId | null };

export type Command =
  /** Makes a character, taken by `player` for the next game when one is named. */
  | {
      type: "CREATE_CHARACTER";
      name: string;
      job: JobId;
      home: CityId;
      portrait?: number;
      player?: PlayerId;
    }
  | { type: "SET_RATIONING"; value: number }
  | { type: "RENAME_HAVEN"; city: CityId; name: string }
  | { type: "RENAME_CHARACTER"; character: CharacterId; name: string }
  /** Leaves the prologue, which may be played any number of times, and starts January. */
  | { type: "BEGIN_CAMPAIGN" }
  /** Puts a character or a haven worker in a seat for the next game, or empties the seat. Every player sees the same seats. */
  | { type: "SEAT"; seat: SeatId; choice: CharacterId | "worker" | null }
  | { type: "START_GAME"; seating: Seating[] }
  | { type: "ACK_BRIEFING" }
  | { type: "PLACE_SUPPLY"; city: CityId; count: number }
  | { type: "AUTO_SUPPLY" }
  /** A player's vote to finish placing supplies and begin the opening infection. */
  | { type: "CONFIRM_SUPPLY"; player: PlayerId; done: boolean }
  | { type: "PICK_EVENTS"; cards: CardId[] }
  | { type: "CONFIRM_EVENTS" }
  | { type: "ACTION"; seat: SeatId; action: Action }
  | { type: "END_ACTIONS"; seat: SeatId }
  | { type: "DRAW" }
  | { type: "INFECT" }
  /** The player whose turn it is passes it on, once every Infection card of the turn is flipped. */
  | { type: "END_TURN"; seat: SeatId }
  | { type: "PLAY"; seat: SeatId; card: CardId; play: Play }
  | { type: "DECIDE"; decide: Decide }
  /** A vote for the character who takes a scar the Legacy deck owes. A null seat takes the vote back. */
  | { type: "SCAR_VOTE"; player: PlayerId; seat: SeatId | null }
  /** Destroying a Lockdown card costs whoever does it a Player card from their hand. */
  | { type: "LOCKDOWN"; card: CardId; seat: SeatId; pay: CardId }
  /** The group's call that an objective cannot be completed any more, so the rest decide the game. */
  | { type: "WAIVE_OBJECTIVE"; objective: ObjectiveId }
  | { type: "UNDO"; by?: PlayerId }
  | { type: "CONTINUE"; player: PlayerId; done: boolean }
  /** A player's vote to leave the game-end summary and move on to population updates. */
  | { type: "SUMMARY_READY"; player: PlayerId; ready: boolean }
  | { type: "PURCHASE"; purchase: Purchase }
  /** Gives back the purchase at this place in the spending step's list. */
  | { type: "REFUND"; index: number }
  /** A player's vote that the table is done spending. The game closes once everyone at the table has voted. */
  | { type: "FINISH_UPKEEP"; player: PlayerId; done: boolean }
  | TableCommand;

/** A move that can be taken back: the world before it, and whether it showed the table something it cannot unsee. */
export type UndoEntry = { world: World; seat: SeatId; subject: UndoSubject; reveals: boolean };
export type EngineState = { world: World; undo: UndoEntry[] };
type Of<T extends Command["type"]> = Extract<Command, { type: T }>;

function rationedEvents(world: World): CardId[] {
  return Object.values(world.campaign.playerCards)
    .filter(
      (card) =>
        card.kind === "event" &&
        card.mode === "rationed" &&
        !world.campaign.stored.player.includes(card.id),
    )
    .map((card) => card.id);
}

const eventsToPick = (world: World) =>
  Math.min(world.campaign.rationing, rationedEvents(world).length);

/**
 * Null when the command is legal where the game stands, otherwise the reason shown to the player. `canUndo` is whether
 * a move is kept to take back, which the world does not hold: the engine knows its history and a screen its state's
 * `canUndo`.
 */
export function reject(world: World, command: Command, canUndo = true): string | null {
  const { campaign, game } = world;
  const phase = phaseOf(world);
  const inPhase = (...phases: Phase[]) =>
    phases.includes(phase) ? null : "Not available right now";
  switch (command.type) {
    case "JOIN":
    case "ADD_SEAT":
    case "TAKE_SEAT":
    case "LEAVE":
    case "READY":
    case "CLAIM":
      return phase === "finished" && command.type !== "LEAVE"
        ? "The campaign is over"
        : rejectTable(world, phase === "lobby", command);
    case "DRAFT":
      return phase === "finished"
        ? "The campaign is over"
        : rejectTable(world, phase === "lobby" || phase === "upkeep", command);
    case "WEAR":
    case "BRIEFING_STEP":
    case "BRIEFING_READY":
      return phase === "finished" &&
        command.type !== "BRIEFING_STEP" &&
        command.type !== "BRIEFING_READY"
        ? "The campaign is over"
        : rejectTable(world, phase === "lobby", command);
    case "UNDO_VOTE":
    case "CANCEL_UNDO_VOTE":
      return inPhase("playing.actions") ?? rejectTable(world, false, command);
    case "CREATE_CHARACTER": {
      const job = pack.jobs.find((candidate) => candidate.id === command.job);
      const home = pack.cities.find((candidate) => candidate.id === command.home);
      const found = campaign.jobsFound.find((entry) => entry.job === command.job);
      if (!job || (!job.starting && !found))
        return "Pick a starting job or one the group has found";
      if (campaign.characterCards.length === 0) return "Every Character card is in use";
      if (Object.values(campaign.characters).some((character) => character.job === command.job))
        return "That job is taken";
      if (found && !job.starting) {
        if (command.home !== found.home) return `${job.name} lives at ${cityDef(found.home).name}`;
      } else if (home?.kind !== "haven" || home.lost) return "Pick a starting haven as home";
      if (
        command.portrait !== undefined &&
        !(
          Number.isInteger(command.portrait) &&
          command.portrait >= 0 &&
          command.portrait < pack.numbers.portraits
        )
      )
        return "Pick one of the portraits";
      return command.name.trim() ? inPhase("lobby", "upkeep") : "Give the character a name";
    }
    case "SET_RATIONING":
      return Number.isInteger(command.value) && command.value >= 0 && command.value <= 10
        ? inPhase("lobby")
        : "Rationing runs from 0 to 10";
    case "RENAME_HAVEN": {
      const haven = pack.cities.find((candidate) => candidate.id === command.city);
      if (haven?.kind !== "haven" || !campaign.locations[command.city]?.revealed)
        return "Pick a haven on the board";
      return command.name.trim().length > 0 && command.name.length <= 24
        ? inPhase("lobby")
        : "Names run from 1 to 24 characters";
    }
    case "RENAME_CHARACTER": {
      const character = campaign.characters[command.character];
      if (!character || character.dead || character.worker) return "Pick a living character";
      if (command.name.trim().length === 0 || command.name.length > 24)
        return "Names run from 1 to 24 characters";
      return phase === "lobby" || phase === "upkeep" || campaign.briefing.length > 0
        ? null
        : "Not available right now";
    }
    case "BEGIN_CAMPAIGN":
      return campaign.month === 0 ? inPhase("lobby") : "The campaign has already begun";
    case "SEAT": {
      if (!SEAT_IDS.includes(command.seat)) return "No such seat";
      const character =
        command.choice && command.choice !== "worker"
          ? campaign.characters[command.choice]
          : undefined;
      if (
        command.choice &&
        command.choice !== "worker" &&
        (!character || character.dead || character.worker)
      )
        return "Pick a living character";
      return inPhase("lobby");
    }
    case "START_GAME": {
      const picked = command.seating.map((entry) => entry.character).filter((id) => id !== null);
      if (command.seating.length < 2 || command.seating.length > 4) return "Seat 2 to 4 players";
      if (
        new Set(command.seating.map((entry) => entry.seat)).size !== command.seating.length ||
        new Set(picked).size !== picked.length
      )
        return "Each seat needs its own character";
      const alive = picked.every(
        (id) =>
          campaign.characters[id] &&
          !campaign.characters[id].dead &&
          !campaign.characters[id].worker,
      );
      if (!alive) return "Pick living characters";
      // A haven worker fills a seat only when every living character is already playing.
      const spare = Object.values(campaign.characters).some(
        (character) => !character.dead && !character.worker && !picked.includes(character.id),
      );
      if (spare && command.seating.some((entry) => entry.character === null))
        return "A living character is still free";
      return inPhase("lobby");
    }
    case "ACK_BRIEFING":
      return null;
    case "PLACE_SUPPLY": {
      if (
        !game ||
        !grid(campaign).has(command.city) ||
        !Number.isInteger(command.count) ||
        command.count === 0
      )
        return "Pick a location on the grid";
      const fits =
        command.count > 0
          ? command.count <= game.stockpile
          : -command.count <= game.locations[command.city]!.supplies;
      if (fits) return inPhase("setup.supply");
      return command.count > 0
        ? `Only ${game.stockpile} cube${game.stockpile === 1 ? " is" : "s are"} left to place`
        : "That location does not hold that many cubes";
    }
    case "AUTO_SUPPLY":
      return inPhase("setup.supply");
    case "CONFIRM_SUPPLY":
      if (inPhase("setup.supply")) return "Not available right now";
      if (world.table.seats.length > 0 && !tablePlayers(world.table).includes(command.player))
        return "Sit down first";
      return game?.stockpile === 0 ? null : "Place every cube first";
    case "PICK_EVENTS": {
      const available = rationedEvents(world);
      const valid =
        new Set(command.cards).size === command.cards.length &&
        command.cards.every((card) => available.includes(card));
      return valid && command.cards.length === eventsToPick(world)
        ? inPhase("setup.events")
        : `Pick ${eventsToPick(world)} Rationed Events`;
    }
    case "CONFIRM_EVENTS":
      return inPhase("setup.events");
    case "ACTION":
      if (world.table.undoVote) return "Finish the undo vote first";
      return inPhase("playing.actions") ?? checkAction(world, command.seat, command.action);
    case "END_ACTIONS":
      if (world.table.undoVote) return "Finish the undo vote first";
      if (command.seat !== game?.active) return "Not your turn";
      return blocked(world) ? "Resolve the pending choice first" : inPhase("playing.actions");
    case "DRAW":
      if (!game) return "Not available right now";
      // The hand limit waits until both cards are drawn, so only a pending choice holds up the second draw.
      return nextDecision(world) || game.drawsLeft === 0
        ? "Resolve the pending choice first"
        : inPhase("playing.draw");
    case "INFECT":
      if (!game) return "Not available right now";
      return blocked(world) || game.infectionsLeft === 0
        ? "Resolve the pending choice first"
        : inPhase("playing.infect", "setup.infect");
    case "END_TURN":
      if (command.seat !== game?.active) return "Not your turn";
      if (game.infectionsLeft > 0) return "Flip the Infection cards first";
      return blocked(world) ? "Resolve the pending choice first" : inPhase("playing.infect");
    case "PLAY":
      if (world.table.undoVote) return "Finish the undo vote first";
      return (
        inPhase("playing.actions", "playing.draw", "playing.infect") ??
        checkPlay(world, command.seat, command.card, command.play)
      );
    case "SCAR_VOTE": {
      const vote = nextDecision(world);
      if (vote?.t !== "scarVote") return "No scar is owed";
      if (world.table.seats.length > 0 && !tablePlayers(world.table).includes(command.player))
        return "Sit down first";
      if (command.seat !== null && !scarCandidates(world, vote).includes(command.seat))
        return "That character cannot take this scar";
      return inPhase("playing.actions", "playing.draw", "playing.infect");
    }
    case "DECIDE":
      if (world.table.undoVote) return "Finish the undo vote first";
      if (game?.gathering) return "Flip the card the Hollow Men gather in first";
      return (
        inPhase("playing.actions", "playing.draw", "playing.infect") ??
        checkDecide(world, command.decide)
      );
    case "LOCKDOWN": {
      if (world.table.undoVote) return "Finish the undo vote first";
      if (game?.gathering) return "Flip the card the Hollow Men gather in first";
      const card = campaign.infectionCards[command.card];
      const armed =
        game?.infectionDiscard.includes(command.card) &&
        card?.kind === "city" &&
        card.improvement === "lockdown";
      if (!armed) return "That card cannot be destroyed";
      if (!game?.players[command.seat]?.hand.includes(command.pay))
        return "Discard a Player card from that hand";
      return inPhase("playing.actions", "playing.draw", "playing.infect");
    }
    case "WAIVE_OBJECTIVE": {
      if (world.table.undoVote) return "Finish the undo vote first";
      const live =
        campaign.objectives.includes(command.objective) &&
        !game?.completed.includes(command.objective) &&
        !game?.waived.includes(command.objective);
      if (!live || !game) return "That objective is not open";
      return campaign.objectives.length - game.waived.length > 1
        ? inPhase("playing.actions", "playing.draw", "playing.infect")
        : "The last objective cannot be waived";
    }
    case "UNDO":
      if (world.table.undoVote) return "An undo vote is already open";
      return inPhase("playing.actions") ?? (canUndo ? null : "Nothing to undo");
    case "CONTINUE":
      if (world.table.seats.length > 0 && !tablePlayers(world.table).includes(command.player))
        return "Sit down first";
      return inPhase("over");
    case "SUMMARY_READY":
      if (world.table.seats.length > 0 && !tablePlayers(world.table).includes(command.player))
        return "Sit down first";
      return (
        inPhase("upkeep") ??
        (world.game?.upkeep?.summary.length ? null : "No game-end summary to confirm")
      );
    case "PURCHASE":
      if (phase === "upkeep" && (world.game?.upkeep?.summary.length ?? 0) > 0)
        return "Finish the game-end summary first";
      return inPhase("upkeep", "setup.supply") ?? checkPurchase(world, command.purchase);
    case "REFUND":
      if (phase === "upkeep" && (world.game?.upkeep?.summary.length ?? 0) > 0)
        return "Finish the game-end summary first";
      return inPhase("upkeep") ?? checkRefund(world, command.index);
    case "FINISH_UPKEEP":
      if (world.table.seats.length > 0 && !tablePlayers(world.table).includes(command.player))
        return "Sit down first";
      if (phase === "upkeep" && (world.game?.upkeep?.summary.length ?? 0) > 0)
        return "Finish the game-end summary first";
      return inPhase("upkeep");
  }
}

/** Cubes go where infection can strike: cities in proportion to how many Infection cards name them. Havens get none. */
function autoSupply(world: World) {
  const game = world.game!;
  game.supplyDone = [];
  const onGrid = grid(world.campaign);
  const stored = new Set(world.campaign.stored.infection);
  const weight = new Map<CityId, number>();
  for (const card of Object.values(world.campaign.infectionCards)) {
    if (
      card.kind === "city" &&
      onGrid.has(card.city) &&
      !stored.has(card.id) &&
      !isForsaken(world.campaign, card.city)
    )
      weight.set(card.city, (weight.get(card.city) ?? 0) + 1);
  }
  // With every city forsaken nothing can be infected, and the cubes still have to go somewhere.
  if (weight.size === 0) for (const location of onGrid) weight.set(location, 1);
  const targets = [...weight.keys()].sort(
    (a, b) => weight.get(b)! - weight.get(a)! || a.localeCompare(b),
  );
  // Each pass gives a cube to every city still below its share, so the first cube everywhere comes before any second.
  for (let level = 1; game.stockpile > 0; level++) {
    for (const city of targets) {
      if (game.stockpile === 0) break;
      if (game.locations[city]!.supplies < Math.min(level, weight.get(city)! + level - 1)) {
        game.locations[city]!.supplies += 1;
        game.stockpile -= 1;
      }
    }
  }
}

/**
 * Whether a move showed the table something it cannot unsee, whatever kind of move it was: a package or door opened
 * (a first arrival, an objective's reward) or an exposure box scratched (leaving Hollow Men). Taking it back is then
 * the table's to agree to.
 */
const revealed = (before: World, after: World) =>
  after.campaign.opened.length > before.campaign.opened.length ||
  Object.entries(after.campaign.characters).some(
    ([id, character]) =>
      character.exposure > (before.campaign.characters[id as CharacterId]?.exposure ?? 0),
  );

/**
 * The world a move taken back returns to. Who sits where, who plays whom and what a character is called are not part
 * of a move, so they stay as they are now. The table's place in a reading stays too, unless the move is what brought
 * the reading.
 */
function takenBack(restored: World, now: World, table: World["table"]): World {
  const campaign = produce(restored.campaign, (draft) => {
    for (const [id, character] of Object.entries(draft.characters)) {
      const today = now.campaign.characters[id as CharacterId];
      if (today && today.player !== character.player) character.player = today.player;
      if (today && today.name !== character.name) character.name = today.name;
    }
  });
  const sameReading = restored.campaign.briefing === now.campaign.briefing;
  return {
    ...restored,
    campaign,
    table: {
      ...table,
      undoVote: null,
      briefing: sameReading ? table.briefing : newTableBriefing(),
    },
  };
}

/** The people still at the table once someone has got up. */
const staying = (world: World, leave: Of<"LEAVE">) =>
  tablePlayers({
    ...world.table,
    seats: world.table.seats.filter(
      (entry) =>
        entry.player !== leave.player || (leave.seat !== undefined && entry.seat !== leave.seat),
    ),
  });

/** A scar the Legacy deck owes goes to the character everyone at the table names. `lone` decides with nobody seated. */
function settleScarVote(world: World, lone: SeatId | null = null) {
  const vote = nextDecision(world);
  if (vote?.t !== "scarVote") return;
  const players = tablePlayers(world.table);
  for (const voter of Object.keys(vote.votes) as PlayerId[])
    if (!players.includes(voter)) delete vote.votes[voter];
  // With nobody seated (the bot, the tests) a single vote decides.
  const picks = players.length ? players.map((who) => vote.votes[who]) : [lone];
  const chosen = picks[0];
  if (!chosen || picks.some((pick) => pick !== chosen)) return;
  answered(world);
  for (const later of pendingOf(world)) if (later.t === "scarVote") later.not.push(chosen);
  ask(world, { t: "scar", seat: chosen, at: null });
}

const TURN: StepFrame["t"][] = [
  "wait-actions",
  "start-draw",
  "wait-draw",
  "start-infect",
  "wait-infect",
  "end-turn",
];
/** A game from the moment it is dealt, in the order it runs. The last frame of a turn lays out the next one. */
const GAME: StepFrame["t"][] = [
  "wait-supply",
  "confirm-supply",
  "wait-opening-infect",
  "wait-events",
  "setup-player-deck",
  ...TURN,
];
const GAME_END: StepFrame["t"][] = [
  "wait-continue",
  "resolve-game-end",
  "wait-upkeep",
  "close-game",
];

const WAIT_OF: Record<Phase, StepFrame["t"]> = {
  lobby: "lobby",
  "setup.supply": "wait-supply",
  "setup.infect": "wait-opening-infect",
  "setup.events": "wait-events",
  "playing.actions": "wait-actions",
  "playing.draw": "wait-draw",
  "playing.infect": "wait-infect",
  over: "wait-continue",
  upkeep: "wait-upkeep",
  finished: "finished",
};
const WAITS = new Set<Frame["t"]>([...Object.values(WAIT_OF), "decide"]);

/** The steps a game in `phase` stands on, top last, with no choice waiting over them. A phase has exactly one. */
export function stackForPhase(phase: Phase): StepFrame[] {
  const wait = WAIT_OF[phase];
  if (!wait) throw new Error(`No such phase: ${String(phase)}`);
  const steps = [GAME, GAME_END].find((sequence) => sequence.includes(wait)) ?? [wait];
  return steps
    .slice(steps.indexOf(wait))
    .reverse()
    .map((t) => ({ t }));
}

/** The world standing in `phase` with the choices it waited on still over it, for staging a game where a test or a tool needs it. */
export const stagePhase = (world: World, phase: Phase): World => ({
  ...world,
  stack: [...stackForPhase(phase), ...world.stack.filter((frame) => frame.t === "decide")],
});

/** Puts a game being changed in `phase`. The stack stays the list it was, which the step that is running adds to. */
function restack(world: World, phase: Phase) {
  world.stack.splice(0, world.stack.length, ...stackForPhase(phase));
}

/** A campaign nobody has played yet, in its first lobby. */
export const newWorld = (seed: number): World => ({
  campaign: newCampaign(seed),
  game: null,
  table: newTable(),
  stack: stackForPhase("lobby"),
});

/** Whether everyone at the table is among `voted`. With nobody seated (the bot, the tests) a single vote decides. */
function agreed(world: World, voted: readonly PlayerId[]) {
  const players = tablePlayers(world.table);
  return players.length === 0
    ? voted.length > 0
    : players.every((player) => voted.includes(player));
}

const voted = (votes: PlayerId[], player: PlayerId, yes: boolean) =>
  yes ? [...new Set([...votes, player])] : votes.filter((other) => other !== player);

const campaignEnding = ({ campaign, game }: World) =>
  campaign.month === 12 && (campaign.attempt === 2 || game?.outcome?.won === true);

/** What the steps between two waits do. Each ends the chance to take a move back. */
function runAuto(draft: EngineState, frame: Frame) {
  const world = draft.world;
  switch (frame.t) {
    case "confirm-supply":
      // August's free units are spent before the supplies go out, or not at all.
      world.campaign.freeAbilityUnits = 0;
      world.game!.supplyDone = [];
      setupInfection(world);
      world.game!.pickedEvents = rationedEvents(world).slice(0, eventsToPick(world));
      break;
    case "setup-player-deck":
      setupPlayerDeck(world);
      break;
    case "start-draw":
      startDrawStep(world);
      break;
    case "start-infect":
      startInfectStep(world);
      break;
    case "end-turn":
      endTurn(world);
      world.stack.push(...stackForPhase("playing.actions"));
      break;
    case "resolve-game-end":
      resolveGameEnd(world);
      break;
    case "close-game": {
      const ending = campaignEnding(world);
      closeGame(world);
      world.stack.push(...stackForPhase(ending ? "finished" : "lobby"));
      break;
    }
    default:
      throw new Error(`No step runs on its own at '${frame.t}'`);
  }
  forget(draft);
}

/** Ends the chance to take a move back, and with it a vote on taking one back. */
function forget(draft: EngineState) {
  if (draft.undo.length > 0) draft.undo = [];
  if (draft.world.table.undoVote) draft.world.table.undoVote = null;
}

function applyCommand(draft: EngineState, command: Command) {
  // The state as it stood: a move taken back returns to one of these, so they are kept as they are, never as drafts.
  const { world: before, undo } = original(draft)!;
  const world = draft.world;
  const phase = phaseOf(world);
  const moveOn = () => {
    const top = world.stack.at(-1)!;
    if (top.t === "decide" || !WAITS.has(top.t))
      throw new Error(`The game cannot move on from '${top.t}'`);
    world.stack.pop();
  };
  const takeBack = (now: World) => {
    draft.world = takenBack(undo.at(-1)!.world, now, now.table);
    draft.undo = undo.slice(0, -1);
  };
  const remember = (seat: SeatId, subject: UndoSubject, reveals: boolean) => {
    // Only a move of the action step can be taken back: anything played later ends the chance.
    if (phase === "playing.actions") draft.undo.push({ world: before, seat, subject, reveals });
    else if (draft.undo.length > 0) draft.undo = [];
  };

  switch (command.type) {
    case "ACK_BRIEFING": {
      if (
        world.campaign.briefing.length > 0 &&
        world.game?.upkeep &&
        world.table.briefing.stowing
      ) {
        world.game.upkeep.summary = world.campaign.briefing;
        world.game.upkeep.summaryDone = [];
      }
      world.campaign.briefing = [];
      world.table.briefing = newTableBriefing();
      // A reading the table has put away stays put away, whichever move is taken back after it.
      if (undo.some((entry) => entry.world.campaign.briefing.length > 0))
        draft.undo = undo.map((entry) =>
          entry.world.campaign.briefing.length === 0
            ? entry
            : {
                ...entry,
                world: produce(entry.world, (kept) => void (kept.campaign.briefing = [])),
              },
        );
      return;
    }
    case "JOIN":
    case "ADD_SEAT":
    case "TAKE_SEAT":
    case "DRAFT":
    case "WEAR":
    case "BRIEFING_STEP":
    case "BRIEFING_READY":
    case "CANCEL_UNDO_VOTE":
      applyTable(world, command);
      return;
    case "LEAVE": {
      const players = staying(world, command);
      const vote = world.table.undoVote;
      if (
        phase === "playing.actions" &&
        vote &&
        undo.length > 0 &&
        players.length > 0 &&
        players.every((player) => vote.votes[player] === "yes")
      ) {
        applyTable(world, command);
        takeBack(current(world));
        return;
      }
      applyTable(world, command);
      // Whoever got up may have been the last one a scar vote was waiting for.
      settleScarVote(world);
      return;
    }
    case "READY": {
      if (readyStart(world.table, command) === null) {
        applyTable(world, command);
        return;
      }
      if (tableStart(world) === null) {
        world.table.start = command.start;
        world.table.ready = {};
        return;
      }
      if (tableStart(world) === "month" && world.campaign.month === 0) world.campaign.month = 1;
      world.table.ready = {};
      world.table.start = null;
      readLegacy(world, "setup");
      const seating = dealTable(world);
      world.campaign.seating = seating;
      createGame(world, seating);
      restack(world, "setup.supply");
      break;
    }
    case "UNDO_VOTE": {
      const players = tablePlayers(world.table);
      const approved =
        command.vote === "yes" &&
        undo.length > 0 &&
        players.length > 0 &&
        players.every(
          (player) => player === command.player || world.table.undoVote!.votes[player] === "yes",
        );
      if (approved) takeBack(before);
      else applyTable(world, command);
      return;
    }
    case "UNDO": {
      const top = undo.at(-1)!;
      if (top.reveals && tablePlayers(world.table).length > 0)
        world.table.undoVote = {
          seat: top.seat,
          subject: top.subject,
          by: command.by ?? null,
          votes: {},
        };
      else takeBack(before);
      return;
    }
    case "CREATE_CHARACTER": {
      const { campaign } = world;
      const { player, ...input } = command;
      const created = createCharacter(campaign, input);
      world.table.draft = newDraft();
      if (world.game?.upkeep) {
        // A new character joins the roster for upkeep spending without altering current game seats or claims.
        world.game.upkeep.done = [];
        break;
      }
      if (player && world.table.seats.some((entry) => entry.player === player))
        claimCharacter(world, player, created.id);
      // A new character takes the first empty seat, so a new group is seated as it is created.
      const taken = tableSeating(campaign);
      const free = SEAT_IDS.find((seat) => !taken.some((entry) => entry.seat === seat));
      if (free) campaign.seating = [...taken, { seat: free, character: created.id }];
      break;
    }
    case "SEAT": {
      const { seat, choice } = command;
      const character = choice === "worker" ? null : choice;
      const others = tableSeating(world.campaign).filter(
        (entry) => entry.seat !== seat && (character === null || entry.character !== character),
      );
      world.campaign.seating = choice === null ? others : [...others, { seat, character }];
      break;
    }
    case "SET_RATIONING":
      world.campaign.rationing = command.value;
      break;
    case "RENAME_HAVEN":
      world.campaign.names[command.city] = command.name.trim();
      break;
    case "RENAME_CHARACTER":
      world.campaign.characters[command.character]!.name = command.name.trim();
      return;
    case "BEGIN_CAMPAIGN":
      world.campaign.month = 1;
      // A table that had agreed on the prologue chooses again: that game is no longer there to start.
      world.table.start = null;
      world.table.ready = {};
      break;
    case "CLAIM":
      claimCharacter(world, command.player, command.character);
      break;
    case "START_GAME": {
      const home = pack.cities.find(
        (candidate) => candidate.kind === "haven" && !candidate.lost,
      )!.id;
      readLegacy(world, "setup");
      world.campaign.seating = command.seating.map((entry) => ({ ...entry }));
      const seating = command.seating.map(({ seat, character }) => ({
        seat,
        character:
          character ??
          createCharacter(world.campaign, { name: "Haven worker", job: null, home, worker: true })
            .id,
      }));
      createGame(world, seating);
      restack(world, "setup.supply");
      break;
    }
    case "PLACE_SUPPLY":
      world.game!.locations[command.city]!.supplies += command.count;
      world.game!.stockpile -= command.count;
      world.game!.supplyDone = [];
      break;
    case "AUTO_SUPPLY":
      autoSupply(world);
      break;
    case "CONFIRM_SUPPLY": {
      const game = world.game!;
      game.supplyDone = voted(game.supplyDone, command.player, command.done);
      break;
    }
    case "INFECT":
      if (phase === "setup.infect") openingInfectStep(world);
      else infectStep(world);
      break;
    case "PICK_EVENTS":
      world.game!.pickedEvents = command.cards;
      break;
    case "CONFIRM_EVENTS":
    case "END_ACTIONS":
    case "END_TURN":
      return moveOn();
    case "ACTION": {
      const { seat, action } = command;
      applyAction(world, seat, action);
      remember(
        seat,
        { kind: "action", action: action.a },
        actionReveals(action) || revealed(before, world),
      );
      return;
    }
    case "PLAY": {
      const { seat, card, play } = command;
      applyPlay(world, seat, card, play);
      remember(seat, { kind: "play", play: play.e }, playReveals(play) || revealed(before, world));
      return;
    }
    case "DECIDE": {
      applyDecide(world, command.decide);
      // A choice a move asked for is part of that move: what it shows counts as the move's.
      const top = undo.at(-1);
      if (top && !top.reveals && revealed(before, world))
        draft.undo[undo.length - 1] = { ...top, reveals: true };
      return;
    }
    case "SCAR_VOTE": {
      const vote = nextDecision(world) as Extract<Decision, { t: "scarVote" }>;
      if (command.seat) vote.votes[command.player] = command.seat;
      else delete vote.votes[command.player];
      settleScarVote(world, command.seat);
      break;
    }
    case "LOCKDOWN": {
      const { card, seat, pay } = command;
      const game = world.game!;
      discardFromHand(game, seat, pay);
      const destroyed = world.campaign.infectionCards[card]!;
      game.infectionDiscard.splice(game.infectionDiscard.indexOf(card), 1);
      delete world.campaign.infectionCards[card];
      if (destroyed.kind === "city")
        log(game, {
          t: "note",
          text: `Lockdown destroyed an Infection card of ${cityDef(destroyed.city).name} for good`,
        });
      remember(seat, { kind: "lockdown" }, false);
      return;
    }
    case "WAIVE_OBJECTIVE":
      world.game!.waived.push(command.objective);
      checkWin(world);
      remember(before.game!.active, { kind: "waive" }, false);
      return;
    case "DRAW":
      drawPlayerCard(world);
      break;
    case "CONTINUE": {
      const game = world.game!;
      game.ended = voted(game.ended, command.player, command.done);
      break;
    }
    case "SUMMARY_READY": {
      const upkeep = world.game!.upkeep!;
      upkeep.summaryDone = voted(upkeep.summaryDone, command.player, command.ready);
      if (agreed(world, upkeep.summaryDone)) {
        upkeep.summary = [];
        upkeep.summaryDone = [];
      }
      break;
    }
    case "PURCHASE":
      applyPurchase(world, command.purchase);
      break;
    case "REFUND":
      refundPurchase(world, command.index);
      break;
    case "FINISH_UPKEEP": {
      const upkeep = world.game!.upkeep!;
      upkeep.done = voted(upkeep.done, command.player, command.done);
      break;
    }
  }
  forget(draft);
}

export const gameEngine = createStackEngine<EngineState, Frame, Command>({
  getStack: (state) => state.world.stack,
  isWait: (frame) => WAITS.has(frame.t),
  // A game can end on any command while it is being set up or played, whatever was still to come. The move that
  // ended it stands.
  interrupt: (draft) => {
    const { world } = draft;
    if (!isOver(world) || !hasFrame(world.stack, (frame) => frame.t === "end-turn")) return false;
    restack(world, "over");
    forget(draft);
    return true;
  },
  pruneWait: ({ world }, frame) => {
    const game = world.game!;
    switch (frame.t) {
      case "decide":
        return nothingToChoose(world, frame.decision);
      case "wait-supply":
        return agreed(world, game.supplyDone);
      case "wait-opening-infect":
        return game.infectionsLeft === 0 && !blocked(world);
      case "wait-draw":
        return game.drawsLeft === 0 && !blocked(world);
      case "wait-continue":
        return agreed(world, game.ended);
      case "wait-upkeep":
        return game.upkeep!.summary.length === 0 && agreed(world, game.upkeep!.done);
      default:
        return false;
    }
  },
  runAuto,
  check: (state, command) => reject(state.world, command, state.undo.length > 0),
  apply: applyCommand,
});

export type GameSession = StackSession<EngineState, Frame, Command, never, never>;
export type GameStepResult = StackStepResult<EngineState, Frame, never, never>;
export type GameTransition = StackTransition<EngineState, Frame, Command, never, never>;

export const step = (state: EngineState, command: Command): GameStepResult =>
  gameEngine.step(state, command);

/** The shape of a save. It moves on when a save an older build wrote no longer loads as it is. */
export const SAVE_VERSION = 3;

export type Save = { v: typeof SAVE_VERSION; world: World };

/** Starts a new campaign from a seed, or resumes one from a save. */
export function createGameSession(options: {
  seed: number;
  save?: Save | null;
  undo?: UndoEntry[];
}): GameSession {
  return gameEngine.createSession({
    world: options.save?.world ?? newWorld(options.seed),
    undo: options.undo ?? [],
  });
}

export function toSave(source: GameSession | EngineState | World): Save {
  const world = "state" in source ? source.state.world : "world" in source ? source.world : source;
  return { v: SAVE_VERSION, world };
}

const freshCharacter = createCharacter(newCampaign(0), { name: "", job: null, home: "" as CityId });
const freshUpkeep: NonNullable<Game["upkeep"]> = {
  units: 0,
  populationChanges: [],
  summary: [],
  summaryDone: [],
  bought: [],
  done: [],
};
let blankGame: Game | null = null;
/** A game as this build deals one, to tell a save made mid-game before a field was added. */
function freshGame(): Game {
  if (blankGame) return blankGame;
  const world = newWorld(0);
  const home = pack.cities.find((city) => city.kind === "haven" && !city.lost)!.id;
  const seat = (id: SeatId) => ({
    seat: id,
    character: createCharacter(world.campaign, { name: "", job: null, home, worker: true }).id,
  });
  createGame(world, [seat("seat-1" as SeatId), seat("seat-2" as SeatId)]);
  return (blankGame = world.game!);
}

/** A stack as the engine leaves one between commands: the steps of its phase, and over them only the choices a game waits on. */
const settledStack = (world: Partial<World> | undefined): boolean => {
  const stack = world?.stack;
  if (!Array.isArray(stack)) return false;
  const steps = stack.filter((frame) => frame?.t !== "decide");
  const choices = stack.slice(steps.length);
  const phase = PHASE_OF[steps.at(-1)?.t as StepFrame["t"]];
  return (
    phase !== undefined &&
    jsonEqual(steps, stackForPhase(phase)) &&
    choices.every((frame) => frame?.t === "decide" && typeof frame.decision?.t === "string") &&
    (choices.length === 0 || Boolean(world!.game))
  );
};

/**
 * The world of a save, a kept move or a recording from before the Effect Stack held everything the game waits on. One
 * from before the stack names its phase beside the world, and the stack is built from that name. One from before the
 * choices lay on the stack kept them in `game.pending`, the next one first.
 */
export function upgradeWorld(raw: object, phase?: unknown): object {
  const world = raw as { stack?: Frame[]; game?: { pending?: Decision[]; outcome?: unknown } | null };
  const queued = world.game?.pending;
  if (Array.isArray(world.stack) && !queued) return raw;
  const stack =
    world.stack ??
    (typeof phase === "string" && phase in WAIT_OF ? stackForPhase(phase as Phase) : null);
  if (!stack) return raw;
  if (!queued) return { ...world, stack };
  const { pending: _, ...game } = world.game!;
  const choices = game.outcome ? [] : queued.map((decision): Frame => ({ t: "decide", decision }));
  const upgraded = [...stack];
  pushSequence(upgraded, choices);
  return { ...world, game, stack: upgraded };
}

function upgradeSave(raw: unknown): unknown {
  const save = raw as { v?: unknown; phase?: unknown; world?: object } | null;
  if (!save?.world || (save.v !== 1 && save.v !== 2)) return raw;
  return { v: SAVE_VERSION, world: upgradeWorld(save.world, save.phase) };
}

/**
 * Reads a save. The game is in development, so a save from an older build, one whose campaign or table
 * lacks a field today's has, is refused rather than upgraded.
 */
export function parseSave(raw: unknown): Save {
  const save = upgradeSave(raw) as Partial<Save> | null;
  const lacks = (written: object | undefined, fresh: object) =>
    !written || Object.keys(fresh).some((key) => !(key in written));
  if (
    save?.v !== SAVE_VERSION ||
    !settledStack(save.world) ||
    lacks(save.world?.campaign, newCampaign(0)) ||
    save.world!.campaign.briefing.some((entry) => typeof entry !== "object") ||
    lacks(save.world?.table, newTable()) ||
    Object.values(save.world!.campaign.characters ?? {}).some((character) =>
      lacks(character, freshCharacter),
    )
  )
    throw new Error("That is not a campaign save from this build");
  // A game under way is checked the same way: one dealt by an older build would stop the engine at the first
  // command that reads what it lacks.
  const game = save.world!.game;
  if (game) {
    const fresh = freshGame();
    const freshPlayer = Object.values(fresh.players)[0]!;
    // Keep live campaigns created before supply confirmation became a table vote loadable without reset.
    const requiredGame = Object.keys(fresh).filter((key) => key !== "supplyDone");
    if (
      "pending" in game ||
      requiredGame.some((key) => !(key in game)) ||
      (game.supplyDone !== undefined && !Array.isArray(game.supplyDone)) ||
      Object.values(game.players ?? {}).some((player) => lacks(player, freshPlayer)) ||
      (game.upkeep !== null && lacks(game.upkeep, freshUpkeep))
    )
      throw new Error("That is not a campaign save from this build");
  }
  const valid = save as Save;
  const needsSupplyDone = Boolean(valid.world.game && valid.world.game.supplyDone === undefined);
  const needsRepair = missingCardCities(valid.world.campaign).length > 0;
  if (!needsSupplyDone && !needsRepair) return valid;
  return produce(valid, (draft) => {
    if (needsSupplyDone) draft.world.game!.supplyDone = [];
    if (needsRepair) repairMissingCityCards(draft.world, phaseOf(draft.world));
  });
}

/** The moves a browser kept to take back, read as strictly as its save. They are all of the action step. */
export function parseUndo(raw: unknown): UndoEntry[] {
  if (!Array.isArray(raw)) return [];
  try {
    return raw
      .filter((entry): entry is UndoEntry =>
        Boolean(entry && typeof entry === "object" && "world" in entry && "subject" in entry),
      )
      .map((entry) => ({
        ...entry,
        world: parseSave({ v: SAVE_VERSION, world: upgradeWorld(entry.world, "playing.actions") })
          .world,
      }));
  } catch {
    return [];
  }
}

/**
 * For debugging only, so a long playtest survives a change to the state's shape: what an older save lacks is
 * filled with today's fresh value. Players' saves still go through `parseSave` alone and are refused.
 */
export function fillSave(raw: unknown): Save {
  const save = structuredClone(upgradeSave(raw)) as Save;
  const fill = (written: object | undefined, fresh: object) => {
    if (!written) return;
    for (const [key, value] of Object.entries(fresh))
      if (!(key in written)) (written as Record<string, unknown>)[key] = structuredClone(value);
  };
  fill(save?.world?.campaign, newCampaign(0));
  fill(save?.world?.table, newTable());
  for (const character of Object.values(save?.world?.campaign?.characters ?? {}))
    fill(character, freshCharacter);
  if (save?.world?.game?.upkeep) fill(save.world.game.upkeep, freshUpkeep);
  return parseSave(save);
}
