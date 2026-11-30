import { expect, test } from "bun:test";
import { changesMap, openings } from "./briefing";
import { pack } from "./content/pack";
import type { JobId } from "./content/types";
import type { CityId, PlayerId } from "./ids";
import { createGameSession, reject, stagePhase, toSave } from "./engine";
import type { Start, World } from "./state";
import { newTableBriefing, tablePlayers, tableStart } from "./table";
import { campaignAt } from "./scenarios";
import { A, act, B, C, gameOf, late, phase, send, worldOf } from "./testkit";

const ann = "ann" as PlayerId;
const ben = "ben" as PlayerId;
const HAVEN = pack.cities.find((city) => city.kind === "haven" && !city.lost)!.id as CityId;
const freeJob = (world: World) =>
  pack.jobs.find(
    (job) =>
      job.starting && !Object.values(world.campaign.characters).some((c) => c.job === job.id),
  )!.id as JobId;

function lobby() {
  return seatAnnAndBen(createGameSession({ seed: 3 }));
}

/** The lobby of a month of the campaign, whose opening reading may already change the map. */
const campaignLobby = (month: number) =>
  seatAnnAndBen(createGameSession({ seed: 3, save: campaignAt(month) }));

function seatAnnAndBen(session: ReturnType<typeof createGameSession>) {
  send(session, { type: "JOIN", player: ann, name: "Ann" });
  send(session, { type: "JOIN", player: ben, name: "Ben" });
  return session;
}

/** Ensures every seated player has claimed or created a character for each seat they hold. */
function pickCharacters(session: ReturnType<typeof lobby>) {
  const world = worldOf(session);
  for (const player of tablePlayers(world.table)) {
    const seats = world.table.seats.filter((entry) => entry.player === player);
    const name = seats[0]!.name;
    let owned = Object.values(worldOf(session).campaign.characters).filter(
      (character) => character.player === player && !character.dead && !character.worker,
    ).length;
    for (let n = owned + 1; n <= seats.length; n++) {
      const current = worldOf(session);
      const spare = Object.values(current.campaign.characters).find(
        (character) => !character.dead && !character.worker && !character.player,
      );
      if (spare) send(session, { type: "CLAIM", player, character: spare.id });
      else
        send(session, {
          type: "CREATE_CHARACTER",
          name: n === 1 ? name : `${name} ${n}`,
          job: freeJob(current),
          home: HAVEN,
          player,
        });
      owned++;
    }
  }
}

/** Everyone agrees on the game at month 0, picks characters if needed, then readies to start. */
function begin(session: ReturnType<typeof lobby>, start: Start) {
  for (const player of tablePlayers(worldOf(session).table))
    send(session, { type: "READY", player, start });
  if (phase(session) !== "lobby") return;
  pickCharacters(session);
  for (const player of tablePlayers(worldOf(session).table))
    send(session, { type: "READY", player, start });
}

test("the lobby picks the game everyone readies for, requires every player to pick characters, and starts once everyone is ready", () => {
  const session = lobby();
  send(session, { type: "READY", player: ann, start: "prologue" });
  send(session, { type: "READY", player: ben, start: "month" });
  expect(phase(session)).toBe("lobby");
  send(session, { type: "ADD_SEAT", player: ben });
  expect(worldOf(session).table.ready).toEqual({});
  send(session, { type: "READY", player: ann, start: "month" });
  send(session, { type: "READY", player: ben, start: "month" });
  expect(phase(session)).toBe("lobby");
  expect(worldOf(session).table).toMatchObject({ start: "month", ready: {} });
  expect(reject(worldOf(session), { type: "READY", player: ann, start: "prologue" })).toBe(
    "The table has chosen its game",
  );
  expect(reject(worldOf(session), { type: "READY", player: ann, start: "month" })).toBe(
    "Pick or create a character first",
  );
  expect(reject(worldOf(session), { type: "READY", player: ben, start: "month" })).toBe(
    "Pick or create a character for each seat first",
  );
  pickCharacters(session);
  send(session, { type: "READY", player: ann, start: "month" });
  expect(phase(session)).toBe("lobby");
  send(session, { type: "READY", player: ben, start: "month" });
  expect(phase(session)).toBe("setup.supply");
  expect(worldOf(session).table.start).toBeNull();
  const world = worldOf(session);
  expect(world.campaign.month).toBe(1);
  expect(gameOf(session).seats).toEqual([A, B, C]);
  const names = gameOf(session).seats.map(
    (seat) => world.campaign.characters[gameOf(session).players[seat]!.character]!.name,
  );
  expect(names).toEqual(["Ann", "Ben", "Ben 2"]);
});

test("each person is dealt the character they played last, wherever they now sit", () => {
  const session = lobby();
  begin(session, "prologue");
  const world = worldOf(session);
  const played = { ann: world.game!.players[A]!.character, ben: world.game!.players[B]!.character };
  const swapped = structuredClone(world);
  swapped.game = null;
  swapped.table.seats = [
    { seat: A, player: ben, name: "Ben" },
    { seat: B, player: ann, name: "Ann" },
  ];
  const next = createGameSession({ seed: 4, save: toSave(stagePhase(swapped, "lobby")) });
  begin(next, "prologue");
  expect(gameOf(next).players[A]!.character).toBe(played.ben);
  expect(gameOf(next).players[B]!.character).toBe(played.ann);
});

test("taking or leaving a seat during a turn keeps the turn and its undo", () => {
  const session = late();
  act(session, { a: "makeSupplies" });
  send(session, { type: "TAKE_SEAT", player: ann, name: "Ann", seat: A });
  send(session, { type: "TAKE_SEAT", player: ben, name: "Ben", seat: A });
  expect(session.state.undo.length).toBe(1);
  send(session, { type: "UNDO" });
  expect(worldOf(session).table.seats).toEqual([{ seat: A, player: ben, name: "Ben" }]);
  send(session, { type: "LEAVE", player: ben });
  expect(worldOf(session).table.seats).toEqual([]);
});

test("a player plays the character they claimed, one per seat they hold, and nobody takes another player’s", () => {
  const session = lobby();
  begin(session, "prologue");
  const lobbyAgain = structuredClone(worldOf(session));
  lobbyAgain.game = null;
  const next = createGameSession({
    seed: 5,
    save: toSave(stagePhase(lobbyAgain, "lobby")),
  });
  const [annChar, benChar] = [A, B].map((seat) => worldOf(session).game!.players[seat]!.character);
  expect(reject(worldOf(next), { type: "CLAIM", player: ann, character: benChar! })).toBe(
    "Another player has that character",
  );
  send(next, {
    type: "CREATE_CHARACTER",
    name: "Ann Two",
    job: freeJob(worldOf(next)),
    home: HAVEN,
    player: ann,
  });
  const created = Object.values(worldOf(next).campaign.characters).find(
    (entry) => entry.name === "Ann Two",
  )!;
  expect(worldOf(next).campaign.characters[annChar!]!.player).toBeNull();
  begin(next, "month");
  expect(gameOf(next).players[A]!.character).toBe(created.id);
  expect(gameOf(next).players[B]!.character).toBe(benChar!);
});

test("loading a mid-campaign lobby starts at the lobby before moving to character select", () => {
  const session = createGameSession({ seed: 7, save: campaignAt(8, 7) });
  send(session, { type: "JOIN", player: ann, name: "Ann" });
  send(session, { type: "JOIN", player: ben, name: "Ben" });
  expect(phase(session)).toBe("lobby");
  expect(tableStart(worldOf(session))).toBeNull();
  send(session, { type: "READY", player: ann, start: "month" });
  send(session, { type: "READY", player: ben, start: "month" });
  expect(phase(session)).toBe("lobby");
  expect(tableStart(worldOf(session))).toBe("month");
  expect(reject(worldOf(session), { type: "READY", player: ann, start: "month" })).toBe(
    "Pick or create a character first",
  );
  pickCharacters(session);
  send(session, { type: "READY", player: ann, start: "month" });
  send(session, { type: "READY", player: ben, start: "month" });
  expect(phase(session)).toBe("setup.supply");
});

test("returning players resume their previous seats and characters in a known game", () => {
  const session = lobby();
  send(session, { type: "ADD_SEAT", player: ben });
  begin(session, "month");
  const before = worldOf(session);
  const expected = {
    [A]: before.game!.players[A]!.character,
    [B]: before.game!.players[B]!.character,
    [C]: before.game!.players[C]!.character,
  };
  const saved = structuredClone(before);
  saved.game = null;
  saved.table.seats = [];
  saved.table.ready = {};
  saved.table.start = null;
  const resumed = createGameSession({
    seed: 6,
    save: toSave(stagePhase(saved, "lobby")),
  });
  // Joining out of order still returns each player to the exact seat(s) they held.
  send(resumed, { type: "JOIN", player: ben, name: "Ben" });
  expect(worldOf(resumed).table.seats.map((entry) => entry.seat)).toEqual([B, C]);
  send(resumed, { type: "JOIN", player: ann, name: "Ann" });
  expect(worldOf(resumed).table.seats).toEqual([
    { seat: A, player: ann, name: "Ann" },
    { seat: B, player: ben, name: "Ben" },
    { seat: C, player: ben, name: "Ben" },
  ]);
  begin(resumed, "month");
  expect(gameOf(resumed).players[A]!.character).toBe(expected[A]);
  expect(gameOf(resumed).players[B]!.character).toBe(expected[B]);
  expect(gameOf(resumed).players[C]!.character).toBe(expected[C]);
});

test("a Legacy briefing is drawn, opened, and shown on the map when it changes the map, one step at a time, and stows only once every seated player agrees", () => {
  const session = campaignLobby(11);
  begin(session, "month");
  const steps = openings(worldOf(session).campaign.briefing);
  expect(steps.length).toBeGreaterThan(1);
  expect(steps.some(changesMap)).toBe(true);
  expect(reject(worldOf(session), { type: "BRIEFING_READY", player: ann, ready: true })).toBe(
    "Draw and flip every card first",
  );
  for (const [index, step] of steps.entries()) {
    send(session, { type: "BRIEFING_STEP" });
    expect(worldOf(session).table.briefing).toMatchObject({
      drawn: index + 1,
      flipped: false,
      charted: false,
    });
    send(session, { type: "BRIEFING_STEP" });
    expect(worldOf(session).table.briefing).toMatchObject({
      drawn: index + 1,
      flipped: true,
      charted: false,
    });
    if (!changesMap(step)) continue;
    send(session, { type: "BRIEFING_STEP" });
    expect(worldOf(session).table.briefing).toMatchObject({
      drawn: index + 1,
      flipped: true,
      charted: true,
    });
  }
  expect(reject(worldOf(session), { type: "BRIEFING_STEP" })).toBe("Everything is already drawn");
  send(session, { type: "BRIEFING_READY", player: ann, ready: true });
  expect(worldOf(session).table.briefing).toMatchObject({ ready: [ann], stowing: false });
  send(session, { type: "BRIEFING_READY", player: ben, ready: true });
  expect(worldOf(session).table.briefing.stowing).toBe(true);
  send(session, { type: "ACK_BRIEFING" });
  expect(worldOf(session).campaign.briefing).toEqual([]);
  expect(worldOf(session).table.briefing).toEqual(newTableBriefing());
});
