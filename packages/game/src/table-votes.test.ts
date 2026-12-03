import { expect, test } from "bun:test";
import { scarCandidates } from "./flow";
import { log, pendingOf } from "./helpers";
import type { PlayerId } from "./ids";
import { createGameSession, parseSave, reject, stagePhase, toSave } from "./engine";
import type { GameSession } from "./engine";
import { legalActions } from "./options";
import { briefingNext, newTableBriefing } from "./table";
import type { World } from "./state";
import { publicState } from "./view";
import {
  A,
  act,
  B,
  C,
  character,
  city,
  cityCards,
  gameOf,
  give,
  late,
  phase,
  send,
  showReveals,
  waitOn,
  worldOf,
} from "./testkit";

const ann = "ann" as PlayerId;
const ben = "ben" as PlayerId;
const cat = "cat" as PlayerId;

function sit(session: GameSession, players: [PlayerId, typeof A][]) {
  for (const [player, seat] of players)
    send(session, { type: "TAKE_SEAT", player, name: player, seat });
}

/** The same game with something about it changed, as a save loaded into a new session. */
function edited(
  session: GameSession,
  edit: (world: World) => void,
  at = phase(session),
): GameSession {
  const world = JSON.parse(JSON.stringify(worldOf(session))) as World;
  edit(world);
  return createGameSession({ seed: 3, save: toSave(stagePhase(world, at)) });
}

/** A Denver card whose one search box opens a door, in A's hand at Denver. */
const withDoor = () =>
  late((world, game) => {
    const [card] = cityCards(world, "denver");
    (world.campaign.playerCards[card!] as { search: unknown[] }).search = [
      {
        scope: "land",
        result: { t: "discover", seals: [{ t: "door", id: "Z" }] },
        scratched: false,
      },
    ];
    game.players[A]!.location = city("denver");
    give(world, A, [card!]);
  });

test("a move that scratches an exposure box is taken back only by a vote of the table, whatever kind of move it was", () => {
  const session = late((world, game) => {
    game.locations[game.players[A]!.location]!.hollow = 1;
  });
  sit(session, [
    [ann, A],
    [ben, B],
  ]);
  const away = legalActions(worldOf(session), A).find((action) => action.a === "drive")!;
  act(session, away);
  expect(character(worldOf(session), A).exposure).toBe(1);
  send(session, { type: "UNDO", by: ann });
  expect(worldOf(session).table.undoVote).toMatchObject({ by: ann, votes: {} });
  expect(character(worldOf(session), A).exposure).toBe(1);
});

test("taking back the move that brought a reading starts the reading over for the table", () => {
  const session = withDoor();
  sit(session, [[ann, A]]);
  act(session, { a: "search", card: gameOf(session).players[A]!.hand[0]!, box: 0 });
  showReveals(session);
  expect(worldOf(session).campaign.briefing.length).toBeGreaterThan(0);
  send(session, { type: "BRIEFING_STEP" });
  expect(worldOf(session).table.briefing).not.toEqual(newTableBriefing());
  send(session, { type: "UNDO", by: ann });
  send(session, { type: "UNDO_VOTE", player: ann, vote: "yes" });
  expect(worldOf(session).campaign.briefing).toEqual([]);
  expect(worldOf(session).table.briefing).toEqual(newTableBriefing());
});

test("a reading the table put away does not come back when a later move is taken back", () => {
  const session = withDoor();
  act(session, { a: "search", card: gameOf(session).players[A]!.hand[0]!, box: 0 });
  showReveals(session);
  act(session, { a: "makeSupplies" });
  expect(worldOf(session).campaign.briefing.length).toBeGreaterThan(0);
  session.dispatch({ type: "ACK_BRIEFING" });
  send(session, { type: "UNDO" });
  expect(worldOf(session).campaign.briefing).toEqual([]);
});

test("a seat taken during a turn stays its player’s when a move is taken back", () => {
  const session = late();
  act(session, { a: "makeSupplies" });
  sit(session, [[ann, A]]);
  expect(character(worldOf(session), A).player).toBe(ann);
  send(session, { type: "UNDO", by: ann });
  expect(worldOf(session).table.seats).toEqual([{ seat: A, player: ann, name: ann }]);
  expect(character(worldOf(session), A).player).toBe(ann);
});

test("a name given to a character during a turn stays when a move made before it is taken back", () => {
  const session = withDoor();
  act(session, { a: "search", card: gameOf(session).players[A]!.hand[0]!, box: 0 });
  showReveals(session);
  const renamed = character(worldOf(session), A).id;
  send(session, { type: "RENAME_CHARACTER", character: renamed, name: "Mara" });
  send(session, { type: "UNDO" });
  expect(gameOf(session).searches).toBe(0);
  expect(character(worldOf(session), A).name).toBe("Mara");
});

/** An undo vote on a search, asked for by Cat, with Ann for it and Ben against. */
function splitVote() {
  const session = withDoor();
  sit(session, [
    [ann, A],
    [ben, B],
    [cat, C],
  ]);
  act(session, { a: "search", card: gameOf(session).players[A]!.hand[0]!, box: 0 });
  showReveals(session);
  session.dispatch({ type: "ACK_BRIEFING" });
  send(session, { type: "UNDO", by: cat });
  send(session, { type: "UNDO_VOTE", player: ann, vote: "yes" });
  return session;
}

test("an undo vote ends when the only player it still waits for gets up", () => {
  const session = splitVote();
  send(session, { type: "UNDO_VOTE", player: ben, vote: "no" });
  expect(worldOf(session).table.undoVote).not.toBeNull();
  send(session, { type: "LEAVE", player: cat });
  expect(worldOf(session).table.undoVote).toBeNull();
  expect(publicState(session.state).canUndo).toBe(true);
});

test("anyone still at the table may withdraw an undo vote once whoever asked for it has left", () => {
  const session = splitVote();
  send(session, { type: "LEAVE", player: cat });
  expect(worldOf(session).table.undoVote).toMatchObject({ by: null });
  send(session, { type: "CANCEL_UNDO_VOTE", player: ben });
  expect(worldOf(session).table.undoVote).toBeNull();
});

test("the table goes to game end when the only player who had not agreed gets up", () => {
  const over = edited(
    late(),
    (world) => {
      world.game!.outcome = { won: false, reason: "test" };
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "over",
  );
  send(over, { type: "CONTINUE", player: ann, done: true });
  expect(phase(over)).toBe("over");
  send(over, { type: "LEAVE", player: ben });
  expect(phase(over)).toBe("upkeep");
});

test("a player who gets up takes their vote with them, so sitting back down means agreeing again", () => {
  const over = edited(
    late(),
    (world) => {
      world.game!.outcome = { won: false, reason: "test" };
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
        { seat: C, player: cat, name: "Cat" },
      ];
    },
    "over",
  );
  send(over, { type: "CONTINUE", player: ann, done: true });
  send(over, { type: "CONTINUE", player: ben, done: true });
  send(over, { type: "LEAVE", player: ben });
  sit(over, [[ben, B]]);
  send(over, { type: "CONTINUE", player: cat, done: true });
  expect(phase(over)).toBe("over");
  send(over, { type: "CONTINUE", player: ben, done: true });
  expect(phase(over)).toBe("upkeep");
});

test("the table leaves game end for the lobby when the only player not yet done gets up", () => {
  const over = edited(
    late(),
    (world) => {
      world.game!.outcome = { won: false, reason: "test" };
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "over",
  );
  send(over, { type: "CONTINUE", player: ann, done: true });
  send(over, { type: "CONTINUE", player: ben, done: true });
  send(over, { type: "FINISH_UPKEEP", player: ann, done: true });
  expect(phase(over)).toBe("upkeep");
  send(over, { type: "LEAVE", player: ben });
  expect(phase(over)).toBe("lobby");
});

test("the game-end summary waits for every seated player to vote ready before spending opens", () => {
  const over = edited(
    late(),
    (world) => {
      world.campaign.month = 1;
      world.campaign.legacyHalt = { kind: "pause", month: 1 };
      world.campaign.legacyIndex = 6;
      world.game!.outcome = { won: true, reason: "test" };
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "over",
  );
  send(over, { type: "CONTINUE", player: ann, done: true });
  send(over, { type: "CONTINUE", player: ben, done: true });
  expect(phase(over)).toBe("upkeep");
  expect(worldOf(over).campaign.briefing.length).toBeGreaterThan(0);

  while (briefingNext(worldOf(over)) !== null) send(over, { type: "BRIEFING_STEP" });
  send(over, { type: "BRIEFING_READY", player: ann, ready: true });
  send(over, { type: "BRIEFING_READY", player: ben, ready: true });
  expect(worldOf(over).table.briefing.stowing).toBe(true);
  send(over, { type: "ACK_BRIEFING" });

  expect(gameOf(over).upkeep!.summary.length).toBeGreaterThan(0);
  expect(reject(worldOf(over), { type: "FINISH_UPKEEP", player: ann, done: true })).toBe(
    "Finish the game-end summary first",
  );

  send(over, { type: "SUMMARY_READY", player: ann, ready: true });
  // A second browser's late ACK_BRIEFING after stowing does not wipe the open summary or votes.
  send(over, { type: "ACK_BRIEFING" });
  expect(gameOf(over).upkeep!.summary.length).toBeGreaterThan(0);
  expect(gameOf(over).upkeep!.summaryDone).toEqual([ann]);

  send(over, { type: "SUMMARY_READY", player: ann, ready: false });
  expect(gameOf(over).upkeep!.summaryDone).toEqual([]);

  send(over, { type: "SUMMARY_READY", player: ann, ready: true });
  send(over, { type: "SUMMARY_READY", player: ben, ready: true });
  expect(gameOf(over).upkeep!.summary).toEqual([]);
  expect(gameOf(over).upkeep!.summaryDone).toEqual([]);
  expect(reject(worldOf(over), { type: "FINISH_UPKEEP", player: ann, done: true })).toBeNull();
});

test("the game-end summary closes when the only player still holding it up gets up", () => {
  const over = edited(
    late(),
    (world) => {
      world.campaign.month = 1;
      world.campaign.legacyHalt = { kind: "pause", month: 1 };
      world.campaign.legacyIndex = 6;
      world.game!.outcome = { won: true, reason: "test" };
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "over",
  );
  send(over, { type: "CONTINUE", player: ann, done: true });
  send(over, { type: "CONTINUE", player: ben, done: true });
  while (briefingNext(worldOf(over)) !== null) send(over, { type: "BRIEFING_STEP" });
  send(over, { type: "BRIEFING_READY", player: ann, ready: true });
  send(over, { type: "BRIEFING_READY", player: ben, ready: true });
  send(over, { type: "ACK_BRIEFING" });
  send(over, { type: "SUMMARY_READY", player: ann, ready: true });
  expect(gameOf(over).upkeep!.summary.length).toBeGreaterThan(0);

  send(over, { type: "LEAVE", player: ben });
  expect(phase(over)).toBe("upkeep");
  expect(gameOf(over).upkeep!.summary).toEqual([]);
  expect(gameOf(over).upkeep!.summaryDone).toEqual([]);
});

test("a scar vote is settled when the only player who voted otherwise gets up", () => {
  const voting = edited(late(), (world) => {
    waitOn(world, { t: "scarVote", votes: { [ann]: A, [ben]: B }, not: [] });
    world.table.seats = [
      { seat: A, player: ann, name: "Ann" },
      { seat: B, player: ben, name: "Ben" },
    ];
  });
  send(voting, { type: "LEAVE", player: ben });
  expect(pendingOf(worldOf(voting))[0]).toEqual({ t: "scar", seat: A, at: null });
});

test("a scar the Legacy deck owes cannot be voted onto a character who has died", () => {
  const world = JSON.parse(JSON.stringify(worldOf(late()))) as World;
  expect(scarCandidates(world, { not: [] })).toEqual([A, B, C]);
  character(world, B).dead = true;
  expect(scarCandidates(world, { not: [] })).toEqual([A, C]);
});

test("a save of a game dealt before a field was added is refused, not loaded to fail at the first command", () => {
  const save = JSON.parse(JSON.stringify(toSave(stagePhase(worldOf(late()), "playing.actions"))));
  expect(() => parseSave(structuredClone(save))).not.toThrow();
  delete save.world.game.ended;
  expect(() => parseSave(save)).toThrow("That is not a campaign save from this build");
});

test("parseSave loads a mid-game save created before supplyDone was added by normalizing it to empty", () => {
  const session = edited(
    late(),
    (world) => {
      world.game!.stockpile = 0;
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "setup.supply",
  );
  const save = JSON.parse(JSON.stringify(toSave(stagePhase(worldOf(session), "setup.supply"))));
  delete save.world.game.supplyDone;
  const parsed = parseSave(save);
  expect(parsed.world.game!.supplyDone).toEqual([]);
  const resumed = createGameSession({ seed: 3, save: parsed });
  send(resumed, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(gameOf(resumed).supplyDone).toEqual([ann]);
});

test("supply setup begins the opening infection only once every seated player has voted, and a vote can be taken back", () => {
  const session = edited(
    late(),
    (world) => {
      world.game!.stockpile = 1;
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "setup.supply",
  );
  expect(reject(worldOf(session), { type: "CONFIRM_SUPPLY", player: ann, done: true })).toBe(
    "Place every cube first",
  );
  expect(reject(worldOf(session), { type: "CONFIRM_SUPPLY", player: cat, done: true })).toBe(
    "Sit down first",
  );
  send(session, { type: "PLACE_SUPPLY", city: city("cairo"), count: 1 });
  expect(reject(worldOf(session), { type: "CONFIRM_SUPPLY", player: cat, done: true })).toBe(
    "Sit down first",
  );

  send(session, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(phase(session)).toBe("setup.supply");
  expect(gameOf(session).supplyDone).toEqual([ann]);

  send(session, { type: "CONFIRM_SUPPLY", player: ann, done: false });
  expect(gameOf(session).supplyDone).toEqual([]);

  send(session, { type: "CONFIRM_SUPPLY", player: ben, done: true });
  expect(phase(session)).toBe("setup.supply");
  send(session, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(phase(session)).toBe("setup.infect");
  expect(gameOf(session).supplyDone).toEqual([]);

  const unseated = edited(
    late(),
    (world) => {
      world.game!.stockpile = 0;
      world.table.seats = [];
    },
    "setup.supply",
  );
  send(unseated, { type: "CONFIRM_SUPPLY", player: "host" as PlayerId, done: true });
  expect(phase(unseated)).toBe("setup.infect");
});

test("changing placed supplies or buying a free starting ability clears supply confirmation votes", () => {
  const session = edited(
    late(),
    (world) => {
      world.game!.stockpile = 0;
      world.campaign.freeAbilityUnits = 2;
      world.campaign.abilitiesForSale = ["scout"];
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "setup.supply",
  );
  send(session, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(gameOf(session).supplyDone).toEqual([ann]);
  send(session, { type: "PLACE_SUPPLY", city: city("cairo"), count: -1 });
  expect(gameOf(session).supplyDone).toEqual([]);

  send(session, { type: "PLACE_SUPPLY", city: city("cairo"), count: 1 });
  send(session, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(gameOf(session).supplyDone).toEqual([ann]);
  send(session, { type: "AUTO_SUPPLY" });
  expect(gameOf(session).supplyDone).toEqual([]);

  send(session, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(gameOf(session).supplyDone).toEqual([ann]);
  const buyer = character(worldOf(session), A);
  send(session, {
    type: "PURCHASE",
    purchase: {
      t: "ability",
      ability: "scout",
      character: buyer.id,
      slot: buyer.slots.indexOf(null),
    },
  });
  expect(gameOf(session).supplyDone).toEqual([]);
});

test("supply setup begins the opening infection when the only player who had not voted gets up", () => {
  const session = edited(
    late(),
    (world) => {
      world.game!.stockpile = 0;
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "setup.supply",
  );
  send(session, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(phase(session)).toBe("setup.supply");
  send(session, { type: "LEAVE", player: ben });
  expect(phase(session)).toBe("setup.infect");

  const voterLeaves = edited(
    late(),
    (world) => {
      world.game!.stockpile = 0;
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    },
    "setup.supply",
  );
  send(voterLeaves, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  send(voterLeaves, { type: "LEAVE", player: ann });
  expect(phase(voterLeaves)).toBe("setup.supply");
  expect(gameOf(voterLeaves).supplyDone).toEqual([]);
});

test("what the logbook is written from stays in the log of a game of any length", () => {
  const game = JSON.parse(JSON.stringify(gameOf(late()))) as World["game"] & object;
  game.log = [];
  log(game, { t: "structure", city: city("cairo"), structure: "center" });
  for (let turn = 0; turn < 900; turn++) log(game, { t: "turn", seat: A });
  expect(game.log.length).toBe(400);
  expect(game.log[0]).toMatchObject({ t: "structure", city: "cairo" });
  expect(game.log.at(-1)!.seq).toBe(game.nextSeq - 1);
});
