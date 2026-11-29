import { expect, test } from "bun:test";
import { scarCandidates } from "./flow";
import { log } from "./helpers";
import type { PlayerId } from "./ids";
import { createGameActor, parseSave, reject } from "./machine";
import type { GameActor } from "./machine";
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
  worldOf,
} from "./testkit";

const ann = "ann" as PlayerId;
const ben = "ben" as PlayerId;
const cat = "cat" as PlayerId;

function sit(actor: GameActor, players: [PlayerId, typeof A][]) {
  for (const [player, seat] of players)
    send(actor, { type: "TAKE_SEAT", player, name: player, seat });
}

/** The same game with something about it changed, as a save loaded into a new actor. */
function edited(actor: GameActor, edit: (world: World) => void, at = phase(actor)): GameActor {
  const world = JSON.parse(JSON.stringify(worldOf(actor))) as World;
  edit(world);
  return createGameActor({ seed: 3, save: { v: 1, phase: at, world } }).start();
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
  const actor = late((world, game) => {
    game.locations[game.players[A]!.location]!.hollow = 1;
  });
  sit(actor, [
    [ann, A],
    [ben, B],
  ]);
  const away = legalActions(worldOf(actor), A).find((action) => action.a === "drive")!;
  act(actor, away);
  expect(character(worldOf(actor), A).exposure).toBe(1);
  send(actor, { type: "UNDO", by: ann });
  expect(worldOf(actor).table.undoVote).toMatchObject({ by: ann, votes: {} });
  expect(character(worldOf(actor), A).exposure).toBe(1);
});

test("taking back the move that brought a reading starts the reading over for the table", () => {
  const actor = withDoor();
  sit(actor, [[ann, A]]);
  act(actor, { a: "search", card: gameOf(actor).players[A]!.hand[0]!, box: 0 });
  showReveals(actor);
  expect(worldOf(actor).campaign.briefing.length).toBeGreaterThan(0);
  send(actor, { type: "BRIEFING_STEP" });
  expect(worldOf(actor).table.briefing).not.toEqual(newTableBriefing());
  send(actor, { type: "UNDO", by: ann });
  send(actor, { type: "UNDO_VOTE", player: ann, vote: "yes" });
  expect(worldOf(actor).campaign.briefing).toEqual([]);
  expect(worldOf(actor).table.briefing).toEqual(newTableBriefing());
});

test("a reading the table put away does not come back when a later move is taken back", () => {
  const actor = withDoor();
  act(actor, { a: "search", card: gameOf(actor).players[A]!.hand[0]!, box: 0 });
  showReveals(actor);
  act(actor, { a: "makeSupplies" });
  expect(worldOf(actor).campaign.briefing.length).toBeGreaterThan(0);
  actor.send({ type: "ACK_BRIEFING" });
  send(actor, { type: "UNDO" });
  expect(worldOf(actor).campaign.briefing).toEqual([]);
});

test("a seat taken during a turn stays its player’s when a move is taken back", () => {
  const actor = late();
  act(actor, { a: "makeSupplies" });
  sit(actor, [[ann, A]]);
  expect(character(worldOf(actor), A).player).toBe(ann);
  send(actor, { type: "UNDO", by: ann });
  expect(worldOf(actor).table.seats).toEqual([{ seat: A, player: ann, name: ann }]);
  expect(character(worldOf(actor), A).player).toBe(ann);
});

/** An undo vote on a search, asked for by Cat, with Ann for it and Ben against. */
function splitVote() {
  const actor = withDoor();
  sit(actor, [
    [ann, A],
    [ben, B],
    [cat, C],
  ]);
  act(actor, { a: "search", card: gameOf(actor).players[A]!.hand[0]!, box: 0 });
  showReveals(actor);
  actor.send({ type: "ACK_BRIEFING" });
  send(actor, { type: "UNDO", by: cat });
  send(actor, { type: "UNDO_VOTE", player: ann, vote: "yes" });
  return actor;
}

test("an undo vote ends when the only player it still waits for gets up", () => {
  const actor = splitVote();
  send(actor, { type: "UNDO_VOTE", player: ben, vote: "no" });
  expect(worldOf(actor).table.undoVote).not.toBeNull();
  send(actor, { type: "LEAVE", player: cat });
  expect(worldOf(actor).table.undoVote).toBeNull();
  expect(publicState(actor.getSnapshot()).canUndo).toBe(true);
});

test("anyone still at the table may withdraw an undo vote once whoever asked for it has left", () => {
  const actor = splitVote();
  send(actor, { type: "LEAVE", player: cat });
  expect(worldOf(actor).table.undoVote).toMatchObject({ by: null });
  send(actor, { type: "CANCEL_UNDO_VOTE", player: ben });
  expect(worldOf(actor).table.undoVote).toBeNull();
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
  expect(
    reject(worldOf(over), "upkeep", { type: "FINISH_UPKEEP", player: ann, done: true }),
  ).toBe("Finish the game-end summary first");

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
  expect(
    reject(worldOf(over), "upkeep", { type: "FINISH_UPKEEP", player: ann, done: true }),
  ).toBeNull();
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
    world.game!.pending = [{ t: "scarVote", votes: { [ann]: A, [ben]: B }, not: [] }];
    world.table.seats = [
      { seat: A, player: ann, name: "Ann" },
      { seat: B, player: ben, name: "Ben" },
    ];
  });
  send(voting, { type: "LEAVE", player: ben });
  expect(gameOf(voting).pending[0]).toEqual({ t: "scar", seat: A, at: null });
});

test("a scar the Legacy deck owes cannot be voted onto a character who has died", () => {
  const world = JSON.parse(JSON.stringify(worldOf(late()))) as World;
  expect(scarCandidates(world, { not: [] })).toEqual([A, B, C]);
  character(world, B).dead = true;
  expect(scarCandidates(world, { not: [] })).toEqual([A, C]);
});

test("a save of a game dealt before a field was added is refused, not loaded to fail at the first command", () => {
  const save = JSON.parse(
    JSON.stringify({ v: 1, phase: "playing.actions", world: worldOf(late()) }),
  );
  expect(() => parseSave(structuredClone(save))).not.toThrow();
  delete save.world.game.ended;
  expect(() => parseSave(save)).toThrow("That is not a campaign save from this build");
});

test("parseSave loads a mid-game save created before supplyDone was added by normalizing it to empty", () => {
  const actor = edited(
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
  const save = JSON.parse(
    JSON.stringify({ v: 1, phase: "setup.supply", world: worldOf(actor) }),
  );
  delete save.world.game.supplyDone;
  const parsed = parseSave(save);
  expect(parsed.world.game!.supplyDone).toEqual([]);
  const resumed = createGameActor({ seed: 3, save: parsed }).start();
  send(resumed, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(gameOf(resumed).supplyDone).toEqual([ann]);
});

test("supply setup begins the opening infection only once every seated player has voted, and a vote can be taken back", () => {
  const actor = edited(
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
  expect(
    reject(worldOf(actor), "setup.supply", { type: "CONFIRM_SUPPLY", player: ann, done: true }),
  ).toBe("Place every cube first");
  expect(
    reject(worldOf(actor), "setup.supply", { type: "CONFIRM_SUPPLY", player: cat, done: true }),
  ).toBe("Sit down first");
  send(actor, { type: "PLACE_SUPPLY", city: city("cairo"), count: 1 });
  expect(
    reject(worldOf(actor), "setup.supply", { type: "CONFIRM_SUPPLY", player: cat, done: true }),
  ).toBe("Sit down first");

  send(actor, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(phase(actor)).toBe("setup.supply");
  expect(gameOf(actor).supplyDone).toEqual([ann]);

  send(actor, { type: "CONFIRM_SUPPLY", player: ann, done: false });
  expect(gameOf(actor).supplyDone).toEqual([]);

  send(actor, { type: "CONFIRM_SUPPLY", player: ben, done: true });
  expect(phase(actor)).toBe("setup.supply");
  send(actor, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(phase(actor)).toBe("setup.infect");
  expect(gameOf(actor).supplyDone).toEqual([]);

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
  const actor = edited(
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
  send(actor, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(gameOf(actor).supplyDone).toEqual([ann]);
  send(actor, { type: "PLACE_SUPPLY", city: city("cairo"), count: -1 });
  expect(gameOf(actor).supplyDone).toEqual([]);

  send(actor, { type: "PLACE_SUPPLY", city: city("cairo"), count: 1 });
  send(actor, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(gameOf(actor).supplyDone).toEqual([ann]);
  send(actor, { type: "AUTO_SUPPLY" });
  expect(gameOf(actor).supplyDone).toEqual([]);

  send(actor, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(gameOf(actor).supplyDone).toEqual([ann]);
  const buyer = character(worldOf(actor), A);
  send(actor, {
    type: "PURCHASE",
    purchase: {
      t: "ability",
      ability: "scout",
      character: buyer.id,
      slot: buyer.slots.indexOf(null),
    },
  });
  expect(gameOf(actor).supplyDone).toEqual([]);
});

test("supply setup begins the opening infection when the only player who had not voted gets up", () => {
  const actor = edited(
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
  send(actor, { type: "CONFIRM_SUPPLY", player: ann, done: true });
  expect(phase(actor)).toBe("setup.supply");
  send(actor, { type: "LEAVE", player: ben });
  expect(phase(actor)).toBe("setup.infect");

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
