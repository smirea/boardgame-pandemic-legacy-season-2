import { describe, expect, test } from "bun:test";
import { campaignAt, createGameActor, newCampaign, openSeal, phaseOf, SEAT_IDS } from "@repo/game";
import type { CityId, GameActor, PlayerId, Save, World } from "@repo/game";
import { connectedCardsFor, ConnectedTracker } from "./connectedCards.ts";

const city = (id: string) => id as CityId;

function startActor(save: Save): GameActor {
  const actor = createGameActor({ seed: 12, save });
  actor.start();
  return actor;
}

/** Starts a live playing.actions game from a lobby save. */
function startActions(save: Save): GameActor {
  const actor = startActor(save);
  const chars = Object.keys(actor.getSnapshot().context.world.campaign.characters);
  actor.send({
    type: "START_GAME",
    seating: [
      { seat: SEAT_IDS[0]!, character: chars[0] as never },
      { seat: SEAT_IDS[1]!, character: chars[1] as never },
    ],
  });
  actor.send({ type: "ACK_BRIEFING" });
  actor.send({ type: "AUTO_SUPPLY" });
  actor.send({ type: "CONFIRM_SUPPLY", player: "p1" as PlayerId, done: true });
  while (actor.getSnapshot().context.world.game!.infectionsLeft > 0) actor.send({ type: "INFECT" });
  const setupWorld = actor.getSnapshot().context.world;
  const rationed = Object.values(setupWorld.campaign.playerCards)
    .filter((card) => card.kind === "event" && card.mode === "rationed")
    .slice(0, setupWorld.campaign.rationing)
    .map((card) => card.id);
  if (rationed.length) actor.send({ type: "PICK_EVENTS", cards: rationed });
  actor.send({ type: "CONFIRM_EVENTS" });
  return actor;
}

describe("connected city cards", () => {
  test("connecting a regular city groups its Player cards for the Player discard pile and its Infection cards for Game End", () => {
    const save = campaignAt(2);
    // Disconnect Denver from Chicago so we can connect it via the real engine and compare against settleGrid.
    save.world.campaign.edges = save.world.campaign.edges.filter(
      (edge) => edge.a !== city("denver") && edge.b !== city("denver"),
    );
    const actor = startActions(save);
    const before = actor.getSnapshot().context.world;
    const playerDiscardBefore = new Set(before.game!.playerDiscard);
    const gameEndBefore = new Set(before.game!.gameEndArea);
    const infectionDiscardBefore = new Set(before.game!.infectionDiscard);

    const active = before.game!.active;
    const mutated = structuredClone(before);
    mutated.game!.players[active]!.location = city("chicago");
    mutated.game!.players[active]!.supplies = 4;
    const liveActor = startActor({ v: 1, world: mutated, phase: "playing.actions" });
    liveActor.send({
      type: "ACTION",
      seat: active,
      action: { a: "establishLine", to: city("denver") },
    });

    const after = liveActor.getSnapshot().context.world;
    const addedPlayer = after.game!.playerDiscard.filter((id) => !playerDiscardBefore.has(id));
    const addedGameEnd = after.game!.gameEndArea.filter((id) => !gameEndBefore.has(id));
    const addedInfectionDiscard = after.game!.infectionDiscard.filter(
      (id) => !infectionDiscardBefore.has(id),
    );

    const batch = connectedCardsFor(after.campaign, [city("denver")]);
    expect(batch).not.toBeNull();
    expect(batch!.cities).toEqual([city("denver")]);
    expect(batch!.playerDiscard.map((card) => card.id).toSorted()).toEqual(addedPlayer.toSorted());
    expect(batch!.gameEnd.map((card) => card.id).toSorted()).toEqual(addedGameEnd.toSorted());
    expect(batch!.infectionDiscard.map((card) => card.id)).toEqual(addedInfectionDiscard);
    expect(batch!.playerDiscard.length).toBe(2);
    expect(batch!.gameEnd.length).toBe(2);
    expect(batch!.infectionDiscard.length).toBe(0);
  });

  test("connecting Utopia routes its Infection cards to the Infection discard pile instead of Game End", () => {
    const campaign = newCampaign(1);
    const batch = connectedCardsFor(campaign, [city("utopia")]);
    expect(batch).not.toBeNull();
    expect(batch!.cities).toEqual([city("utopia")]);
    expect(batch!.playerDiscard.length).toBe(1);
    expect(batch!.gameEnd.length).toBe(0);
    expect(batch!.infectionDiscard.length).toBe(8);
  });

  test("connecting locations with no city cards produces no reveal", () => {
    const campaign = newCampaign(1);
    expect(
      connectedCardsFor(campaign, [
        city("haven-coral-sea"),
        city("haven-eastern-pacific"),
        city("haven-indian-ocean"),
        city("wellington"),
        city("lake-baikal"),
      ]),
    ).toBeNull();
  });

  test("connecting multiple cities in one action combines their cards into one reveal ordered by color and city name", () => {
    const campaign = newCampaign(1);
    const batch = connectedCardsFor(campaign, [
      city("tokyo"),
      city("haven-coral-sea"),
      city("paris"),
      city("osaka"),
      city("paris"),
    ]);
    expect(batch).not.toBeNull();
    // Cardless havens and duplicate ids are omitted while preserving first-seen city order in the heading.
    expect(batch!.cities).toEqual([city("tokyo"), city("paris"), city("osaka")]);
    // Cards follow handOrder: blue (Paris) before red (Osaka, Tokyo), then alphabetical.
    expect(
      batch!.playerDiscard.map((card) => (card.kind === "city" ? card.city : null)),
    ).toEqual([city("paris"), city("paris"), city("osaka"), city("tokyo")]);
    expect(batch!.gameEnd.map((card) => (card.kind === "city" ? card.city : null))).toEqual([
      city("paris"),
      city("paris"),
      city("osaka"),
      city("tokyo"),
    ]);
  });

  test("the connection tracker ignores historical connections on load, queues reveals while held, and clears on undo", () => {
    const save = campaignAt(11, 12, { unexplored: ["package:8"] });
    // Keep Tokyo and Osaka off-grid so we can connect them one by one during play.
    save.world.campaign.edges = save.world.campaign.edges.filter(
      (edge) =>
        edge.a !== city("tokyo") &&
        edge.b !== city("tokyo") &&
        edge.a !== city("osaka") &&
        edge.b !== city("osaka"),
    );
    const actor = startActions(save);
    const initial = actor.getSnapshot().context.world;
    const active = initial.game!.active;

    // Seed a historical connected entry before the tracker ever mounts (like reloading a live save).
    const preloaded = structuredClone(initial);
    preloaded.game!.log.push({
      seq: preloaded.game!.nextSeq++,
      t: "connected",
      city: city("chicago"),
    });
    preloaded.game!.players[active]!.location = city("seoul");
    preloaded.game!.players[active]!.supplies = 6;

    const liveActor = startActor({ v: 1, world: preloaded, phase: "playing.actions" });
    const tracker = new ConnectedTracker();

    // Initial load never surfaces historical connections.
    tracker.observe(
      liveActor.getSnapshot().context.world,
      true,
      phaseOf(liveActor.getSnapshot()),
      false,
    );
    expect(tracker.active).toBeNull();
    expect(tracker.open).toBe(false);

    // Connecting a city while a higher-priority cover holds the screen queues it until the cover clears.
    liveActor.send({
      type: "ACTION",
      seat: active,
      action: { a: "chartLane", to: city("osaka") },
    });
    const afterOsaka = liveActor.getSnapshot().context.world;
    tracker.observe(afterOsaka, true, phaseOf(liveActor.getSnapshot()), true);
    expect(tracker.open).toBe(true);
    expect(tracker.active).toBeNull();

    // Connecting a second city queues behind the first; releasing the hold surfaces them in order.
    liveActor.send({
      type: "ACTION",
      seat: active,
      action: { a: "chartLane", to: city("tokyo") },
    });
    const afterTokyo = liveActor.getSnapshot().context.world;
    tracker.observe(afterTokyo, true, phaseOf(liveActor.getSnapshot()), false);
    expect(tracker.active?.cities).toEqual([city("osaka")]);
    expect(tracker.remaining).toBe(1);

    tracker.dismiss();
    expect(tracker.active?.cities).toEqual([city("tokyo")]);
    expect(tracker.remaining).toBe(0);

    // Undoing rolls the log backward and clears the active reveal immediately.
    liveActor.send({ type: "UNDO", by: "p1" as PlayerId });
    tracker.observe(
      liveActor.getSnapshot().context.world,
      true,
      phaseOf(liveActor.getSnapshot()),
      false,
    );
    expect(tracker.active).toBeNull();
    expect(tracker.open).toBe(false);

    // Loading a mid-game save directly from the lobby does not replay historical connections either.
    const fromLobby = new ConnectedTracker();
    const lobbyWorld: World = {
      campaign: newCampaign(1),
      game: null,
      table: preloaded.table,
    };
    fromLobby.observe(lobbyWorld, true, "lobby", false);
    fromLobby.observe(afterOsaka, true, "playing.actions", false);
    expect(fromLobby.active).toBeNull();

    // Opening Package 8 during play queues Utopia's reveal while the briefing holds the screen.
    const utopiaWorld = structuredClone(afterOsaka);
    openSeal(utopiaWorld, { t: "package", id: 8 }, false);
    tracker.observe(utopiaWorld, true, "playing.actions", true);
    expect(tracker.open).toBe(true);
    expect(tracker.active).toBeNull();
    tracker.observe(utopiaWorld, true, "playing.actions", false);
    expect(tracker.active?.cities).toEqual([city("utopia")]);
    expect(tracker.active?.infectionDiscard.length).toBe(8);
    expect(tracker.active?.gameEnd.length).toBe(0);

    // Another player's turn starting while a teammate is still reading does not clear the open reveal.
    const nextTurnWorld = structuredClone(utopiaWorld);
    nextTurnWorld.game!.log.push({
      seq: nextTurnWorld.game!.nextSeq++,
      t: "turn",
      seat: SEAT_IDS[1]!,
    });
    tracker.observe(nextTurnWorld, true, "playing.actions", false);
    expect(tracker.active?.cities).toEqual([city("utopia")]);

    // Non-live spectator/replay updates and leaving active play clear any open reveal.
    tracker.observe(nextTurnWorld, false, "playing.actions", false);
    expect(tracker.active).toBeNull();
    expect(tracker.open).toBe(false);
  });
});
