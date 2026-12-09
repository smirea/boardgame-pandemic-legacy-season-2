import { describe, expect, test } from "bun:test";
import { checkEdge, hasAction } from "./actions";
import type { Action } from "./actions";
import { botCommand } from "./bot";
import { pack } from "./content/pack";
import type { EventId, ScarId, SearchResult } from "./content/types";
import {
  createGameSession,
  newWorld,
  parseSave,
  parseUndo,
  reject,
  stagePhase,
  toSave,
} from "./engine";
import type { Command, GameSession, Save } from "./engine";
import { beginTurn, bump, epidemicCount, placeHollow, setupInfection } from "./flow";
import {
  breakthrough,
  grid,
  handLimit,
  hasEdge,
  isCandidate,
  neighbours,
  passage,
  pendingOf,
  phaseOf,
  removeFromHand,
  segmentsCross,
  tableSeating,
} from "./helpers";
import type { CardId, CityId, PlayerId } from "./ids";
import { legalActions, legalDecides, legalPlays } from "./options";
import { applyUnlock, closeGame, newCampaign, openSeal, readLegacy, score } from "./legacy";
import type { Purchase } from "./legacy";
import { tablePlayers } from "./table";
import { campaignAt, finishedCampaign } from "./scenarios";
import { violations } from "./invariants";
import type { Character, Game, Phase, World } from "./state";
import {
  A,
  act,
  B,
  C,
  character,
  city,
  cityCards,
  conjure,
  emptyHand,
  gameOf,
  give,
  infectionCards,
  late,
  passTurn,
  phase,
  refuses,
  send,
  setUp,
  showReveals,
  stackInfection,
  waitOn,
  worldOf,
} from "./testkit";
import { insights, publicState } from "./view";

const produceCards = (world: World) =>
  Object.values(world.campaign.playerCards)
    .filter((card) => card.kind === "produce")
    .map((card) => card.id);

describe("movement", () => {
  test("Charter Boat discards the current city card and reaches any port on the sea route", () => {
    const session = late((world, game) => {
      game.players[A]!.location = city("new-york");
      give(world, A, cityCards(world, "new-york"));
    });
    const card = cityCards(worldOf(session), "new-york")[0]!;
    expect(refuses(session, { a: "charter", card, to: city("chicago") })).toContain("sea route");
    act(session, { a: "charter", card, to: city("lagos") });
    expect(gameOf(session).players[A]!.location).toBe(city("lagos"));
    expect(gameOf(session).playerDiscard).toContain(card);
  });

  test("Shuttle Flight links havens and supply centers, never a forsaken city", () => {
    const session = late((world) => {
      world.campaign.rules.push("forsaken");
      world.campaign.locations[city("cairo")]!.population = 0;
    });
    expect(refuses(session, { a: "shuttle", to: city("denver") })).toContain(
      "havens and supply centers",
    );
    expect(refuses(session, { a: "shuttle", to: city("cairo") })).toContain(
      "havens and supply centers",
    );
    act(session, { a: "shuttle", to: city("shanghai") });
    expect(gameOf(session).players[A]!.location).toBe(city("shanghai"));
  });

  test("the Captain sails to any port on the route for any City card", () => {
    const session = late((world, game) => {
      character(world, A).job = "captain";
      game.players[A]!.location = city("new-york");
      give(world, A, cityCards(world, "denver"));
    });
    act(session, {
      a: "captainSail",
      card: cityCards(worldOf(session), "denver")[0]!,
      to: city("london"),
    });
    expect(gameOf(session).players[A]!.location).toBe(city("london"));
  });

  test("the Helmsman drives once for free, and the Administrator moves a pawn once per turn", () => {
    const session = late();
    act(session, { a: "drive", to: city("new-york") });
    expect(gameOf(session).actionsLeft).toBe(4);
    act(session, { a: "drive", to: city("washington") });
    expect(gameOf(session).actionsLeft).toBe(3);
    act(session, { a: "administratorMove", pawn: B, to: C });
    expect(gameOf(session).players[B]!.location).toBe(gameOf(session).players[C]!.location);
    expect(refuses(session, { a: "administratorMove", pawn: C, to: A })).toBe("Once per turn");
  });
});

describe("supplies", () => {
  test("Produce Supplies fills to population here or everywhere, and a spent card is destroyed", () => {
    const session = late((world, game) => {
      const [first, second] = produceCards(world);
      give(world, A, [first!, second!]);
      (world.campaign.playerCards[second!] as { boxesLeft: number }).boxesLeft = 1;
      game.locations[city("haven-north-atlantic")]!.supplies = 0;
      game.locations[city("cairo")]!.supplies = 0;
      game.locations[city("denver")]!.supplies = 0;
    });
    const [first, second] = gameOf(session).players[A]!.hand;
    act(session, { a: "produce", card: first!, mode: "local" });
    expect(gameOf(session).locations[city("haven-north-atlantic")]!.supplies).toBe(3);
    expect(gameOf(session).locations[city("cairo")]!.supplies).toBe(0);
    act(session, { a: "produce", card: second!, mode: "system" });
    expect(gameOf(session).locations[city("cairo")]!.supplies).toBe(3);
    expect(gameOf(session).locations[city("denver")]!.supplies).toBe(0);
    expect(worldOf(session).campaign.playerCards[second!]).toBeUndefined();
    expect(gameOf(session).playerDiscard).toContain(first!);
  });

  test("free actions cost nothing, and the Radio Operator transfers at a distance", () => {
    const session = late((_, game) => void (game.players[B]!.location = game.players[A]!.location));
    act(session, { a: "pickUp", count: 2 });
    act(session, { a: "transfer", with: B, count: 1, give: true });
    expect(gameOf(session)).toMatchObject({ actionsLeft: 4 });
    expect([gameOf(session).players[A]!.supplies, gameOf(session).players[B]!.supplies]).toEqual([
      1, 1,
    ]);
    expect(refuses(session, { a: "transfer", with: C, count: 1, give: true })).toContain(
      "same location",
    );
    const radio = late((world, game) => {
      character(world, A).job = "radioOperator";
      game.players[A]!.supplies = 3;
    });
    act(radio, { a: "transfer", with: C, count: 3, give: true });
    expect(gameOf(radio).players[C]!.supplies).toBe(3);
  });

  test("the Immunologist makes supplies from the reserve, and the Courier delivers next door", () => {
    const session = late((world, game) => {
      character(world, A).job = "immunologist";
      character(world, A).slots[1] = { kind: "ability", id: "courier" };
      game.stockpile = 0;
      world.campaign.rules = world.campaign.rules.filter((rule) => rule !== "labBreakthroughs");
    });
    const reserve = gameOf(session).reserve;
    act(session, { a: "makeSupplies" });
    expect(gameOf(session)).toMatchObject({ reserve: reserve - 1, stockpile: 0 });
    act(session, { a: "deliver", count: 1, to: city("new-york") });
    expect(gameOf(session).locations[city("new-york")]!.supplies).toBe(3);
  });

  test("Share Knowledge moves the city's own card, and the Instructor gives any card", () => {
    const setup = (job: "administrator" | "instructor") =>
      late((world, game) => {
        character(world, A).job = job;
        game.players[A]!.location = city("cairo");
        game.players[B]!.location = city("cairo");
        give(world, A, [...cityCards(world, "cairo"), ...cityCards(world, "london")]);
      });
    const plain = setup("administrator");
    const [cairo, london] = gameOf(plain).players[A]!.hand;
    expect(refuses(plain, { a: "share", card: london!, with: B, give: true })).toContain(
      "city's card",
    );
    act(plain, { a: "share", card: cairo!, with: B, give: true });
    expect(gameOf(plain).players[B]!.hand).toEqual([cairo!]);
    const teacher = setup("instructor");
    act(teacher, { a: "share", card: london!, with: B, give: true });
    expect(gameOf(teacher).players[B]!.hand).toEqual([london!]);
  });
});

describe("building", () => {
  test("the Laborer builds a supply center with 4 cards and 2 cubes", () => {
    const session = late((world, game) => {
      character(world, A).job = "laborer";
      game.players[A]!.location = city("lagos");
      game.players[A]!.supplies = 2;
      give(world, A, cityCards(world, "lagos", 4));
    });
    act(session, { a: "buildCenter", cards: gameOf(session).players[A]!.hand, laborer: true });
    expect(gameOf(session).locations[city("lagos")]!.center).toBe(true);
    expect(gameOf(session).players[A]!.supplies).toBe(0);
  });

  test("the Architect and a Builder companion each save a card, and improved cards count for more", () => {
    const discounted = late((world, game) => {
      character(world, A).slots[1] = { kind: "ability", id: "architect" };
      game.players[A]!.location = city("london");
      give(world, A, cityCards(world, "london", 3));
      conjure(world, A, { kind: "companion", companion: "engineer" });
    });
    act(discounted, { a: "buildCenter", cards: gameOf(discounted).players[A]!.hand.slice(0, 3) });
    expect(gameOf(discounted).locations[city("london")]!.center).toBe(true);

    const improved = late((world, game) => {
      const [first, second] = cityCards(world, "london", 2);
      (world.campaign.playerCards[first!] as { improvement: string }).improvement = "triple";
      (world.campaign.playerCards[second!] as { improvement: string }).improvement = "double";
      game.players[A]!.location = city("london");
      give(world, A, [first!, second!]);
    });
    act(improved, { a: "buildCenter", cards: gameOf(improved).players[A]!.hand });
    expect(gameOf(improved).locations[city("london")]!.center).toBe(true);
  });

  test("with every piece placed, building moves a supply center, a permanent one too, and a tower moves the same way", () => {
    const session = late((world, game) => {
      game.pieces.center = 0;
      game.locations[city("lagos")]!.center = true;
      game.players[A]!.location = city("london");
      give(world, A, cityCards(world, "london", 4));
      give(world, A, cityCards(world, "new-york", 1));
    });
    const cards = gameOf(session).players[A]!.hand;
    expect(refuses(session, { a: "buildCenter", cards })).toContain("pick one to move");
    expect(refuses(session, { a: "buildCenter", cards, moveFrom: city("cairo") })).toBeNull();
    act(session, { a: "buildCenter", cards, moveFrom: city("lagos") });
    expect(gameOf(session).locations[city("lagos")]!.center).toBe(false);
    expect(gameOf(session).locations[city("london")]!.center).toBe(true);

    const towers = late((world, game) => {
      game.pieces.tower = 0;
      game.locations[city("lagos")]!.tower = true;
      game.players[A]!.location = city("london");
      game.players[A]!.supplies = 2;
    });
    expect(refuses(towers, { a: "buildTower" })).toBe("Every tower is placed: pick one to move");
    act(towers, { a: "buildTower", moveFrom: city("lagos") });
    expect(gameOf(towers).locations[city("lagos")]!.tower).toBe(false);
    expect(gameOf(towers).locations[city("london")]!.tower).toBe(true);
  });

  test("towers cost 2 cubes, count toward triangulation, and enable Transmit and Monitor", () => {
    const session = late((world, game) => {
      world.campaign.objectives.push("triangulate");
      world.campaign.frequenciesUsed = [];
      world.campaign.routes = world.campaign.routes.filter((route) => route !== "hidden:east-asia");
      world.campaign.opened = world.campaign.opened.filter((key) => key !== "door:52");
      game.players[A]!.location = city("lagos");
      game.players[A]!.supplies = 2;
      give(world, A, [...cityCards(world, "lagos"), ...cityCards(world, "london")]);
    });
    const [lagos, london] = gameOf(session).players[A]!.hand;
    expect(refuses(session, { a: "transmit", card: lagos!, to: C })).toContain("tower");
    act(session, { a: "buildTower" });
    expect(gameOf(session).players[A]!.supplies).toBe(0);
    // Tripoli's permanent tower is black and Lagos is yellow: two colours so far.
    expect(gameOf(session).progress.triangulate).toBe(2);
    expect(refuses(session, { a: "transmit", card: london!, to: C })).toContain("colour");
    act(session, { a: "transmit", card: lagos!, to: C });
    expect(gameOf(session).players[C]!.hand).toEqual([lagos!]);
    const discards = gameOf(session).playerDiscard.length;
    act(session, { a: "monitor", frequency: 3 });
    showReveals(session);
    expect(gameOf(session).playerDiscard.length).toBe(discards + 4);
    expect(worldOf(session).campaign.routes).toContain("hidden:east-asia");
    expect(refuses(session, { a: "monitor", frequency: 3 })).toContain("used up");
  });

  test("a shelter costs a card of the colour and stops exposure in its city", () => {
    const session = late((world, game) => {
      game.players[A]!.location = city("tehran");
      give(world, A, cityCards(world, "cairo"));
      game.players[B]!.location = city("tehran");
      game.locations[city("tehran")]!.plague = 1;
      game.locations[city("tehran")]!.hollow = 1;
    });
    act(session, { a: "buildShelter", card: gameOf(session).players[A]!.hand[0]! });
    expect(gameOf(session).locations[city("tehran")]!.shelter).toBe(true);
    act(session, { a: "drive", to: city("moscow") });
    expect(character(worldOf(session), A).exposure).toBe(0);
  });

  test("the Vector Control Expert shelters any location without a card", () => {
    const session = late((world) => void (character(world, A).job = "vectorControl"));
    act(session, { a: "buildShelter" });
    expect(gameOf(session).locations[gameOf(session).players[A]!.location]!.shelter).toBe(true);
  });
});

describe("exploring", () => {
  test("a sea lane costs 2 cubes, joins ports within reach, and is free once a turn for the Navigator", () => {
    const find = (world: World) =>
      pack.candidateEdges.find(
        (edge) =>
          edge.kind === "sea" &&
          !hasEdge(world.campaign, edge.a, edge.b) &&
          checkEdge(world.campaign, edge.a, edge.b, "sea") === null,
      )!;
    const session = late((world, game) => {
      game.players[A]!.location = find(world).a;
      game.players[A]!.supplies = 1;
    });
    const edge = find(worldOf(session));
    expect(refuses(session, { a: "chartLane", to: edge.b })).toContain("cubes");
    const funded = late((world, game) => {
      game.players[A]!.location = find(world).a;
      game.players[A]!.supplies = 2;
    });
    act(funded, { a: "chartLane", to: edge.b });
    expect(hasEdge(worldOf(funded).campaign, edge.a, edge.b)).toBe(true);
    expect(gameOf(funded).players[A]!.supplies).toBe(0);
    const navigator = late((world, game) => {
      character(world, A).slots[1] = { kind: "ability", id: "navigator" };
      game.players[A]!.location = find(world).a;
    });
    act(navigator, { a: "chartLane", to: edge.b });
    expect(hasEdge(worldOf(navigator).campaign, edge.a, edge.b)).toBe(true);
  });

  test("a sea lane may not jump past a neighbouring region", () => {
    const { campaign } = worldOf(late());
    expect(checkEdge(campaign, city("new-york"), city("tokyo"), "sea")).not.toBeNull();
  });

  const searching = (result: SearchResult, edit?: (world: World) => void) => {
    const session = late((world, game) => {
      const [card] = cityCards(world, "denver");
      (world.campaign.playerCards[card!] as { search: unknown[] }).search = [
        { scope: "land", result, scratched: false },
      ];
      game.players[A]!.location = city("denver");
      give(world, A, [card!]);
      edit?.(world);
    });
    act(session, { a: "search", card: gameOf(session).players[A]!.hand[0]!, box: 0 });
    showReveals(session);
    return session;
  };

  test("each search result takes effect: supplies, stockpile, actions, a companion, infestation and a discovery", () => {
    expect(
      gameOf(searching({ t: "supplies", amount: 3, from: "reserve" })).locations[city("denver")]!
        .supplies,
    ).toBe(5);
    expect(gameOf(searching({ t: "stockpile", amount: 4 })).stockpile).toBe(24);
    expect(gameOf(searching({ t: "actions", amount: 2 })).actionsLeft).toBe(5);
    const found = searching({ t: "companion", companion: "herbalist" });
    const searched = worldOf(found).campaign.playerCards[gameOf(found).players[A]!.hand[0]!];
    expect(searched).toMatchObject({ kind: "city", city: "denver", companion: "herbalist" });
    expect(worldOf(searching({ t: "infest" })).campaign.locations[city("denver")]!.infested).toBe(
      true,
    );
    const santiago = searching({ t: "infest", opens: { t: "door", id: "50" } }, (world) => {
      world.campaign.opened = world.campaign.opened.filter((key) => key !== "door:50");
    });
    expect(worldOf(santiago).campaign.locations[city("denver")]!.infested).toBe(true);
    expect(worldOf(santiago).campaign.opened).toContain("door:50");
    const repeat = searching(
      { t: "discover", seals: [{ t: "door", id: "60" }], orAction: true },
      (world) => {
        world.campaign.opened.push("door:60");
      },
    );
    expect(gameOf(repeat).actionsLeft).toBe(4);
    expect(
      refuses(repeat, { a: "search", card: gameOf(repeat).players[A]!.hand[0]!, box: 0 }),
    ).toContain("used up");
  });

  test("a search that gives a card hands one from the searcher to another player of their choice", () => {
    const giving = searching({ t: "giveCard" }, (world) =>
      give(world, A, cityCards(world, "tokyo")),
    );
    expect(pendingOf(worldOf(giving))[0]).toMatchObject({ t: "giveCard", seat: A });
    const tokyo = cityCards(worldOf(giving), "tokyo")[0]!;
    send(giving, { type: "DECIDE", decide: { d: "giveCard", card: tokyo, to: B } });
    expect(gameOf(giving).players[B]!.hand).toContain(tokyo);
    expect(gameOf(giving).players[A]!.hand).not.toContain(tokyo);
  });

  test("Spies counts as two red cards for Recon, with no card to spare", () => {
    const session = late((world, game) => {
      world.campaign.opened = world.campaign.opened.filter((key) => key !== "door:59");
      game.players[A]!.location = city("jakarta");
      game.locations[city("jakarta")]!.center = true;
      const [tokyo] = cityCards(world, "tokyo");
      (world.campaign.playerCards[tokyo!] as { companion: unknown }).companion = "spies";
      give(world, A, [tokyo!, ...cityCards(world, "manila")]);
    });
    const [tokyo] = cityCards(worldOf(session), "tokyo");
    const [manila] = cityCards(worldOf(session), "manila");
    expect(
      refuses(session, { a: "recon", route: "coral-sea", cards: [tokyo!, manila!] }),
    ).toContain("Needs 2");
    act(session, { a: "recon", route: "coral-sea", cards: [tokyo!] });
    expect(worldOf(session).campaign.opened).toContain("door:59");
  });

  test("with all six shelters placed, building one moves a placed shelter", () => {
    const session = late((world, game) => {
      game.players[A]!.location = city("cairo");
      game.pieces.shelter = 0;
      game.locations[city("london")]!.shelter = true;
      give(world, A, cityCards(world, "baghdad"));
    });
    const [baghdad] = cityCards(worldOf(session), "baghdad");
    expect(refuses(session, { a: "buildShelter", card: baghdad! })).toBe(
      "Every shelter is placed: pick one to move",
    );
    act(session, { a: "buildShelter", card: baghdad!, moveFrom: city("london") });
    expect(gameOf(session).locations[city("cairo")]!.shelter).toBe(true);
    expect(gameOf(session).locations[city("london")]!.shelter).toBe(false);
  });

  test("the Structural Engineer builds a shelter with a City card of any colour", () => {
    const session = late((world, game) => {
      game.players[A]!.location = city("cairo");
      const [tokyo] = cityCards(world, "tokyo");
      (world.campaign.playerCards[tokyo!] as { companion: unknown }).companion =
        "structuralEngineer";
      give(world, A, [tokyo!, ...cityCards(world, "london")]);
    });
    const [london] = cityCards(worldOf(session), "london");
    act(session, { a: "buildShelter", card: london! });
    expect(gameOf(session).locations[city("cairo")]!.shelter).toBe(true);
  });

  test("a search result that asks for a choice takes effect once chosen: retrieve, set aside, remove Hollow Men or a free route", () => {
    const retrieve = searching(
      { t: "retrieve" },
      (world) => void world.game!.playerDiscard.push(...cityCards(world, "tokyo")),
    );
    expect(pendingOf(worldOf(retrieve))[0]).toMatchObject({ t: "retrieve" });
    const tokyo = cityCards(worldOf(retrieve), "tokyo")[0]!;
    send(retrieve, { type: "DECIDE", decide: { d: "retrieve", card: tokyo } });
    expect(gameOf(retrieve).players[A]!.hand).toContain(tokyo);

    const aside = searching({ t: "quarantineCard" }, (world) => {
      stackInfection(world, []);
      world.game!.infectionDiscard = [world.game!.infectionDeck.order.shift()!];
      world.game!.infectionDeck.strata = [world.game!.infectionDeck.order.toSorted()];
    });
    const target = gameOf(aside).infectionDiscard[0]!;
    send(aside, { type: "DECIDE", decide: { d: "quarantineCard", card: target } });
    expect(gameOf(aside).gameEndArea).toEqual([target]);

    const route = searching({ t: "freeEdge", kind: "land" });
    expect(pendingOf(worldOf(route))[0]).toMatchObject({ t: "freeEdge" });
    const to = pack.candidateEdges
      .map((edge) =>
        edge.kind === "land" && edge.a === "denver"
          ? edge.b
          : edge.kind === "land" && edge.b === "denver"
            ? edge.a
            : null,
      )
      .find((other) => other && !hasEdge(worldOf(route).campaign, city("denver"), other))!;
    send(route, { type: "DECIDE", decide: { d: "freeEdge", to } });
    expect(hasEdge(worldOf(route).campaign, city("denver"), to)).toBe(true);
  });

  test("removing up to N Hollow Men takes N of the choices offered, from any cities, or stops early", () => {
    const offered = (session: GameSession, from: string) =>
      legalDecides(worldOf(session)).find(
        (decide) => decide.d === "removeHollow" && decide.city === city(from),
      )!;
    const hunt = searching({ t: "removeHollow", amount: 2 }, (world) => {
      world.game!.locations[city("cairo")]!.hollow = 2;
      world.game!.locations[city("lagos")]!.hollow = 1;
    });
    send(hunt, { type: "DECIDE", decide: offered(hunt, "cairo") });
    send(hunt, { type: "DECIDE", decide: offered(hunt, "lagos") });
    expect(gameOf(hunt).locations[city("cairo")]!.hollow).toBe(1);
    expect(gameOf(hunt).locations[city("lagos")]!.hollow).toBe(0);
    expect(pendingOf(worldOf(hunt))).toEqual([]);

    const short = searching({ t: "removeHollow", amount: 2 }, (world) => {
      world.game!.locations[city("cairo")]!.hollow = 2;
    });
    send(short, { type: "DECIDE", decide: offered(short, "cairo") });
    send(short, { type: "DECIDE", decide: { d: "skip" } });
    expect(gameOf(short).locations[city("cairo")]!.hollow).toBe(1);
    expect(pendingOf(worldOf(short))).toEqual([]);
  });

  test("the Lookout searches with a card from the discard pile", () => {
    const session = late((world, game) => {
      character(world, A).slots[1] = { kind: "ability", id: "lookout" };
      const [card] = cityCards(world, "denver");
      (world.campaign.playerCards[card!] as { search: unknown[] }).search = [
        { scope: "land", result: { t: "actions", amount: 1 }, scratched: false },
      ];
      give(world, A, [card!]);
      game.playerDiscard.push(game.players[A]!.hand.pop()!);
      game.players[A]!.location = city("denver");
    });
    act(session, { a: "search", card: cityCards(worldOf(session), "denver")[0]!, box: 0 });
    showReveals(session);
    expect(gameOf(session).searches).toBe(1);
  });

  test("recon needs different cities when the route says so, the Outrider saves a card, a scar adds one, and the Scout needs no supply center", () => {
    const at = (edit?: (world: World) => void) =>
      late((world, game) => {
        world.campaign.routes.push("hidden:plan-blue");
        game.players[A]!.location = city("shanghai");
        give(world, A, [
          ...cityCards(world, "london", 2),
          ...cityCards(world, "new-york"),
          ...cityCards(world, "washington"),
          ...cityCards(world, "paris"),
        ]);
        edit?.(world);
      });
    const plain = at();
    const [london, london2, newYork, washington, paris] = gameOf(plain).players[A]!.hand as [
      CardId,
      CardId,
      CardId,
      CardId,
      CardId,
    ];
    expect(
      refuses(plain, { a: "recon", route: "hidden:plan-blue", cards: [london, london2, newYork] }),
    ).toContain("different city");
    act(plain, { a: "recon", route: "hidden:plan-blue", cards: [london, newYork, washington] });
    expect(worldOf(plain).campaign.planRecons).toContain("hidden:plan-blue");
    expect(refuses(plain, { a: "recon", route: "hidden:plan-blue", cards: [london2, paris] })).toBe(
      "Already reconned",
    );

    const outrider = at(
      (world) => void (character(world, A).slots[1] = { kind: "ability", id: "outrider" }),
    );
    act(outrider, { a: "recon", route: "hidden:plan-blue", cards: [london, newYork] });
    const scarred = at(
      (world) => void (character(world, A).slots[1] = { kind: "scar", id: "xenophobia" }),
    );
    expect(
      refuses(scarred, {
        a: "recon",
        route: "hidden:plan-blue",
        cards: [london, newYork, washington],
      }),
    ).toContain("4");
    act(scarred, {
      a: "recon",
      route: "hidden:plan-blue",
      cards: [london, newYork, washington, paris],
    });

    const scout = (ability: boolean) =>
      late((world, game) => {
        world.campaign.opened = world.campaign.opened.filter((key) => key !== "door:59");
        if (ability) character(world, A).slots[1] = { kind: "ability", id: "scout" };
        game.players[A]!.location = city("jakarta");
        give(world, A, [...cityCards(world, "jakarta"), ...cityCards(world, "tokyo")]);
      });
    expect(
      refuses(scout(false), {
        a: "recon",
        route: "coral-sea",
        cards: gameOf(scout(false)).players[A]!.hand,
      }),
    ).toContain("supply center");
    const scouting = scout(true);
    act(scouting, { a: "recon", route: "coral-sea", cards: gameOf(scouting).players[A]!.hand });
    expect(worldOf(scouting).campaign.opened).toContain("door:59");
  });
});

describe("Hollow Men and forsaken cities", () => {
  const defectScene = (havens: string[]) =>
    late((world, game) => {
      world.campaign.objectives = ["defect"];
      world.campaign.required = 1;
      world.campaign.opened = world.campaign.opened.filter(
        (key) => key !== "door:17" && key !== "door:58",
      );
      world.campaign.turningPoints.push("defection");
      game.players[A]!.location = city("tripoli");
      game.locations[city("tripoli")]!.tower = true;
      game.locations[city("tripoli")]!.hollow = 3;
      for (const haven of havens) game.locations[city(haven)]!.hollow = 1;
    });

  test("Broadcast moves Hollow Men next door, and three stacked in one haven do not complete the October objective", () => {
    const session = defectScene([]);
    expect(
      refuses(session, { a: "broadcast", from: city("lagos"), to: city("haven-south-atlantic") }),
    ).toContain("colour");
    for (let i = 0; i < 3; i++)
      act(session, { a: "broadcast", from: city("tripoli"), to: city("haven-mediterranean") });
    expect(gameOf(session).locations[city("haven-mediterranean")]!.hollow).toBe(3);
    expect(gameOf(session).progress.defect).toBe(1);
    expect(gameOf(session).outcome).toBeNull();
  });

  test("a Hollow Man in each of three different havens completes the October objective, and the game end opens door 17", () => {
    const session = defectScene(["haven-north-atlantic", "haven-south-atlantic"]);
    act(session, { a: "broadcast", from: city("tripoli"), to: city("haven-mediterranean") });
    expect(gameOf(session).outcome).toMatchObject({ won: true });
    expect(worldOf(session).campaign.opened).not.toContain("door:17");
    send(session, { type: "CONTINUE", player: "host" as PlayerId, done: true });
    expect(worldOf(session).campaign.opened).toEqual(
      expect.arrayContaining(["door:17", "door:58"]),
    );
    expect(worldOf(session).campaign.turningPoints).not.toContain("defection");
  });

  test("June forces Europe when it was never reconned, and door 21 destroys Frankfurt with its cards and lines", () => {
    const world = newWorld(4);
    const june = pack.legacyDeck.find((card) => card.month === 6)!;
    for (const unlock of june.unlocks) applyUnlock(world, unlock);
    const { campaign } = world;
    expect(campaign.forced).toContain("package:4");
    expect(campaign.opened).toContain("door:21");
    expect(campaign.locations[city("frankfurt")]!.revealed).toBe(false);
    expect(campaign.locations[city("paris")]!.revealed).toBe(true);
    const cards = [
      ...Object.values(campaign.playerCards),
      ...Object.values(campaign.infectionCards),
    ];
    expect(cards.some((card) => "city" in card && card.city === "frankfurt")).toBe(false);
    expect(campaign.edges.some((edge) => edge.a === "frankfurt" || edge.b === "frankfurt")).toBe(
      false,
    );
  });

  test("November forces the defection when no game ended with Hollow Men in three havens, and two scars are owed", () => {
    const world = newWorld(4);
    const november = pack.legacyDeck.find((card) => card.month === 11)!;
    for (const unlock of november.unlocks) applyUnlock(world, unlock);
    expect(world.campaign.forced).toContain("door:17");
    expect(world.campaign.owedScars).toBe(2);
  });

  test("the Saboteur discards a card to remove a Hollow Man from a city of its colour", () => {
    const session = late((world, game) => {
      character(world, A).slots[1] = { kind: "ability", id: "saboteur" };
      give(world, A, cityCards(world, "tripoli"));
      game.locations[city("cairo")]!.hollow = 1;
    });
    act(session, {
      a: "sabotage",
      card: gameOf(session).players[A]!.hand[0]!,
      city: city("cairo"),
    });
    expect(gameOf(session).locations[city("cairo")]!.hollow).toBe(0);
  });

  test("a fourth Hollow Man costs the city a point of population, and running out of figures loses", () => {
    const gather = (edit: (world: World) => void) =>
      late((world, game) => {
        const card = Object.values(world.campaign.infectionCards).find(
          (entry) => entry.kind === "gather",
        )!.id;
        stackInfection(world, ["cairo"]);
        game.infectionDeck.order = [card, ...game.infectionDeck.order.filter((id) => id !== card)];
        game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
        game.infectionsLeft = 1;
        edit(world);
      }, "playing.infect");
    const full = gather((world) => void (world.game!.locations[city("cairo")]!.hollow = 3));
    const before = worldOf(full).campaign.locations[city("cairo")]!.population;
    send(full, { type: "INFECT" });
    send(full, { type: "INFECT" });
    expect(gameOf(full).locations[city("cairo")]!.hollow).toBe(3);
    expect(worldOf(full).campaign.locations[city("cairo")]!.population).toBe(before - 1);
    const empty = gather((world) => void (world.game!.pieces.hollow = 0));
    send(empty, { type: "INFECT" });
    send(empty, { type: "INFECT" });
    expect(gameOf(empty).outcome).toMatchObject({ won: false });
  });

  test("each card that opens a game is flipped by its own command, and Events wait for the last", () => {
    const session = createGameSession({ seed: 5, save: campaignAt(12) });
    send(session, {
      type: "START_GAME",
      seating: Object.values(worldOf(session).campaign.characters)
        .slice(0, 2)
        .map((entry, index) => ({ seat: [A, B][index]!, character: entry.id })),
    });
    send(session, { type: "AUTO_SUPPLY" });
    send(session, { type: "CONFIRM_SUPPLY", player: "host" as PlayerId, done: true });
    const flipped = () =>
      gameOf(session).log.filter((entry) => entry.t === "infect" && entry.effect !== "skipped")
        .length;
    expect(flipped()).toBe(0);
    for (let card = 1; card <= 9; card++) {
      expect(phase(session)).toBe("setup.infect");
      expect(reject(worldOf(session), { type: "CONFIRM_EVENTS" })).not.toBeNull();
      send(session, { type: "INFECT" });
      expect(flipped()).toBe(card);
    }
    expect(phase(session)).toBe("setup.events");
  });

  test("from September the last three setup infections place Hollow Men instead", () => {
    const session = createGameSession({ seed: 5, save: campaignAt(12) });
    send(session, {
      type: "START_GAME",
      seating: Object.values(worldOf(session).campaign.characters)
        .slice(0, 2)
        .map((entry, index) => ({ seat: [A, B][index]!, character: entry.id })),
    });
    send(session, { type: "AUTO_SUPPLY" });
    send(session, { type: "CONFIRM_SUPPLY", player: "host" as PlayerId, done: true });
    while (phase(session) === "setup.infect") send(session, { type: "INFECT" });
    const game = gameOf(session);
    const hollow = Object.values(game.locations).reduce(
      (sum, location) => sum + location.hollow,
      0,
    );
    const cityDiscards = game.infectionDiscard.filter(
      (id) => worldOf(session).campaign.infectionCards[id]!.kind === "city",
    );
    expect(hollow).toBe(3);
    expect(cityDiscards).toHaveLength(9);
    // Six ordinary setup infections: each either returned a cube to the stockpile or left a plague cube.
    expect(game.stockpile + game.incidents).toBe(6);
  });

  test("a forsaken city is skipped by infection, allows only Drive or Ferry, and exposes whoever starts there", () => {
    const session = late((world, game) => {
      world.campaign.rules.push("forsaken");
      Object.assign(world.campaign.locations[city("cairo")]!, { population: 0, infested: true });
      stackInfection(world, ["cairo", "lagos"]);
      game.infectionsLeft = 1;
      game.players[B]!.location = city("cairo");
    }, "playing.infect");
    send(session, { type: "INFECT" });
    passTurn(session);
    expect(gameOf(session).gameEndArea).toEqual(infectionCards(worldOf(session), "cairo", 1));
    expect(gameOf(session).locations[city("lagos")]!.supplies).toBe(1);
    expect(gameOf(session).active).toBe(B);
    expect(character(worldOf(session), B).exposure).toBe(1);
    expect(refuses(session, { a: "makeSupplies" }, B)).toContain("forsaken");
    act(session, { a: "drive", to: city("istanbul") }, B);
  });

  test("a Vector Control Technician companion shrugs off an infested city", () => {
    const session = late((world, game) => {
      game.players[B]!.location = city("delhi");
      conjure(world, B, { kind: "companion", companion: "vectorControlTechnician" });
      stackInfection(world, ["lagos"]);
      game.infectionsLeft = 1;
    }, "playing.infect");
    expect(worldOf(session).campaign.locations[city("delhi")]!.infested).toBe(true);
    send(session, { type: "INFECT" });
    passTurn(session);
    expect(gameOf(session).active).toBe(B);
    expect(character(worldOf(session), B).exposure).toBe(0);
  });
});

describe("storage and shields", () => {
  test("Inoculate stores a city card from either discard pile for free", () => {
    const session = late((world, game) => {
      game.players[A]!.location = city("cairo");
      game.playerDiscard.push(...cityCards(world, "cairo"));
      stackInfection(world, ["cairo"]);
      game.infectionDiscard = [game.infectionDeck.order.shift()!];
      game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
    });
    const player = cityCards(worldOf(session), "cairo")[0]!;
    const infection = gameOf(session).infectionDiscard[0]!;
    act(session, { a: "inoculate", card: player });
    act(session, { a: "inoculate", card: infection });
    expect(worldOf(session).campaign.stored).toEqual({ player: [player], infection: [infection] });
    expect(gameOf(session).actionsLeft).toBe(4);
  });

  test("from September an Epidemic strikes a stored Infection card before the bottom of the deck", () => {
    const session = late((world, game) => {
      world.campaign.rules = world.campaign.rules.filter((rule) => rule !== "labBreakthroughs");
      const epidemic = Object.values(world.campaign.playerCards).find(
        (card) => card.kind === "epidemic",
      )!.id;
      game.playerDeck.order = [
        epidemic,
        ...game.playerDeck.order.filter((card) => card !== epidemic),
      ];
      game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 10 }];
      const [stored] = infectionCards(world, "lagos");
      stackInfection(world, []);
      game.infectionDeck.order = game.infectionDeck.order.filter((card) => card !== stored);
      game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
      world.campaign.stored.infection = [stored!];
      game.drawsLeft = 2;
    }, "playing.draw");
    const bottom = gameOf(session).infectionDeck.order.at(-1)!;
    send(session, { type: "DRAW" });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    expect(gameOf(session).locations[city("lagos")]!.supplies).toBe(0);
    expect(worldOf(session).campaign.stored.infection).toEqual([]);
    expect(gameOf(session).infectionDeck.order.at(-1)).toBe(bottom);
    expect(gameOf(session).infectionDeck.order[0]).toBe(
      infectionCards(worldOf(session), "lagos")[0]!,
    );
  });

  test("with the Topaz lab found, a matching card may be discarded to keep the cube", () => {
    const flip = () =>
      late((world, game) => {
        stackInfection(world, ["cairo"]);
        give(world, B, cityCards(world, "tripoli"));
        game.infectionsLeft = 1;
      }, "playing.infect");
    const shielded = flip();
    send(shielded, { type: "INFECT" });
    expect(pendingOf(worldOf(shielded))[0]).toMatchObject({ t: "shield", city: city("cairo") });
    send(shielded, {
      type: "DECIDE",
      decide: { d: "shield", seat: B, card: gameOf(shielded).players[B]!.hand[0]! },
    });
    expect(gameOf(shielded).locations[city("cairo")]!.supplies).toBe(2);
    expect(gameOf(shielded).players[B]!.hand).toEqual([]);
    const skipped = flip();
    send(skipped, { type: "INFECT" });
    send(skipped, { type: "DECIDE", decide: { d: "skip" } });
    expect(gameOf(skipped).locations[city("cairo")]!.supplies).toBe(1);
  });
});

describe("jobs with free actions", () => {
  test("the Sanitation Officer trades two cards for one from the discard pile", () => {
    const session = late((world, game) => {
      character(world, A).job = "sanitationOfficer";
      give(world, A, [...cityCards(world, "cairo"), ...cityCards(world, "london")]);
      game.playerDiscard.push(...cityCards(world, "tokyo"));
    });
    const tokyo = cityCards(worldOf(session), "tokyo")[0]!;
    act(session, { a: "salvage", discard: gameOf(session).players[A]!.hand, take: tokyo });
    expect(gameOf(session).players[A]!.hand).toEqual([tokyo]);
    expect(gameOf(session).actionsLeft).toBe(4);
  });

  test("the Scientist destroys the city's discarded Infection card, once per turn", () => {
    const session = late((world, game) => {
      character(world, A).job = "scientist";
      game.players[A]!.location = city("cairo");
      const cards = infectionCards(world, "cairo", 2);
      game.infectionDeck.order = game.infectionDeck.order.filter((card) => !cards.includes(card));
      game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
      game.infectionDiscard = [
        ...game.infectionDiscard.filter((card) => !cards.includes(card)),
        ...cards,
      ];
    });
    const [first, second] = infectionCards(worldOf(session), "cairo", 2);
    act(session, { a: "destroyInfection", card: first! });
    expect(worldOf(session).campaign.infectionCards[first!]).toBeUndefined();
    expect(refuses(session, { a: "destroyInfection", card: second! })).toBe("Once per turn");
  });

  test("the Broker swaps a card for one of the same colour from the discard pile", () => {
    const session = late((world, game) => {
      character(world, A).slots[1] = { kind: "ability", id: "broker" };
      give(world, A, cityCards(world, "cairo"));
      game.playerDiscard.push(...cityCards(world, "tripoli"), ...cityCards(world, "london"));
    });
    const tripoli = cityCards(worldOf(session), "tripoli")[0]!;
    expect(
      refuses(session, {
        a: "broker",
        card: gameOf(session).players[A]!.hand[0]!,
        take: cityCards(worldOf(session), "london")[0]!,
      }),
    ).toContain("same colour");
    act(session, { a: "broker", card: gameOf(session).players[A]!.hand[0]!, take: tripoli });
    expect(gameOf(session).players[A]!.hand).toEqual([tripoli]);
  });

  test("the Record Keeper holds one more card and an Insomniac scar one fewer", () => {
    const world = worldOf(
      late((inner) => void (character(inner, C).slots[0] = { kind: "scar", id: "insomniac" })),
    );
    expect([handLimit(world, A), handLimit(world, B), handLimit(world, C)]).toEqual([7, 8, 6]);
  });
});

describe("exposure and the carrier", () => {
  test("an exposed haven worker drops their hand, loses actions, and chooses any haven on the grid", () => {
    const session = late((world, game) => {
      Object.assign(character(world, B), { worker: true, exposureTrack: [], job: null });
      game.players[B]!.location = city("cairo");
      game.locations[city("cairo")]!.plague = 1;
      give(world, B, cityCards(world, "london"));
      stackInfection(world, ["lagos"]);
      game.infectionsLeft = 1;
    }, "playing.infect");
    send(session, { type: "INFECT" });
    passTurn(session);
    expect(gameOf(session).players[B]!.hand).toEqual([]);
    expect(gameOf(session).actionsLeft).toBe(0);
    expect(pendingOf(worldOf(session))).toEqual([{ t: "workerReturn", seat: B }]);
    expect(reject(worldOf(session), { type: "DECIDE", decide: { d: "skip" } })).not.toBeNull();
    expect(
      reject(worldOf(session), {
        type: "DECIDE",
        decide: { d: "workerReturn", to: city("london") },
      }),
    ).toContain("haven");
    const chosen = city("haven-south-atlantic");
    send(session, { type: "DECIDE", decide: { d: "workerReturn", to: chosen } });
    expect(pendingOf(worldOf(session))).toEqual([]);
    expect(gameOf(session).players[B]!.location).toBe(chosen);
  });

  test("taking the sample scars the carrier, who then walks, pays to enter cities, and wins on arrival", () => {
    const session = late((world, game) => {
      world.campaign.edges.push({ a: city("utopia"), b: city("lake-baikal"), kind: "land" });
      openSeal(world, { t: "door", id: "22" }, false);
      character(world, A).exposureTrack = ["empty", "scar", "skull"];
      game.players[A]!.location = city("lake-baikal");
      give(world, A, cityCards(world, "tokyo"));
    });
    act(session, { a: "selfInject" });
    expect(character(worldOf(session), A)).toMatchObject({
      carrier: true,
      exposure: 2,
      dead: false,
    });
    expect(
      character(worldOf(session), A).slots.filter((slot) => slot?.id === "carrier"),
    ).toHaveLength(2);
    expect(refuses(session, { a: "shuttle", to: city("shanghai") })).toContain("Drive or Ferry");
    expect(refuses(session, { a: "drive", to: city("utopia") })).toContain("colour");
    act(session, { a: "drive", to: city("utopia"), card: gameOf(session).players[A]!.hand[0]! });
    expect(gameOf(session).players[A]!.location).toBe(city("utopia"));
    expect(refuses(session, { a: "administratorMove", pawn: A, to: B })).toContain("carrier");

    const arriving = late((world, game) => {
      character(world, A).carrier = true;
      game.players[A]!.location = city("dar-es-salaam");
      give(world, A, cityCards(world, "london"));
    });
    act(arriving, {
      a: "drive",
      to: city("johannesburg"),
      card: gameOf(arriving).players[A]!.hand[0]!,
    });
    expect(gameOf(arriving).outcome).toMatchObject({ won: true });
    expect(worldOf(arriving).campaign.sampleDelivered).toBe(true);
    send(arriving, { type: "CONTINUE", player: "host" as PlayerId, done: true });
    expect(character(worldOf(arriving), A).dead).toBe(true);
  });
});

describe("events and companions", () => {
  const scene = (world: World) => {
    const game = world.game!;
    game.players[A]!.location = city("cairo");
    game.locations[city("cairo")]!.plague = 2;
    game.locations[city("lagos")]!.hollow = 1;
    give(world, B, cityCards(world, "london"));
    give(world, C, cityCards(world, "tokyo"));
    stackInfection(world, []);
    game.infectionDiscard = game.infectionDeck.order.splice(0, 2);
    const utopia = Object.values(world.campaign.infectionCards).find(
      (card) => card.kind === "city" && card.city === "utopia",
    )!.id;
    game.infectionDeck.order = game.infectionDeck.order.filter((card) => card !== utopia);
    game.infectionDiscard.push(utopia);
    game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
  };
  const checks: Record<string, (before: World, after: World) => void> = {
    airlift: (before, after) =>
      expect(Object.values(after.game!.players).map((player) => player.location)).not.toEqual(
        Object.values(before.game!.players).map((player) => player.location),
      ),
    oneQuietNight: (_, after) => expect(after.game!.skipInfection).toBe(true),
    resilientPopulation: (_, after) => expect(after.game!.gameEndArea).toHaveLength(1),
    teamBravo: (before, after) => expect(after.game!.stockpile).toBe(before.game!.stockpile - 1),
    dispersal: (before, after) =>
      expect(after.game!.locations[city("haven-north-atlantic")]!.supplies).toBe(
        before.game!.locations[city("haven-north-atlantic")]!.supplies - 1,
      ),
    drasticMeasures: (_, after) => expect(after.game!.locations[city("cairo")]!.plague).toBe(1),
    extendedForecast: (_, after) =>
      expect(
        after.game!.infectionDeck.strata.slice(0, 8).every((layer) => layer.length === 1),
      ).toBe(true),
    hiddenStockpile: (before, after) => expect(after.game!.reserve).toBe(before.game!.reserve - 6),
    // The event taken back is played at once, so both cards end in the discard pile and neither in a hand.
    itWorkedTheFirstTime: (before, after) =>
      expect(after.game!.playerDiscard.length).toBe(before.game!.playerDiscard.length + 1),
    extendedTime: (_, after) => expect(after.game!.actionsLeft).toBe(7),
    inoculationUnit: (before, after) =>
      expect(after.campaign.stored.infection).toHaveLength(
        before.campaign.stored.infection.length + 1,
      ),
    relocation: (before, after) =>
      expect(Object.keys(after.campaign.infectionCards)).toHaveLength(
        Object.keys(before.campaign.infectionCards).length - 1,
      ),
    topazExperimentalVaccine: (_, after) => expect(pendingOf(after)).toEqual([]),
    renewal: (_, after) => expect(after.campaign.abilitiesForSale).not.toContain("scout"),
    cautiousApproach: (before, after) =>
      expect(after.game!.playerDeck.order.length).toBe(before.game!.playerDeck.order.length - 4),
    expeditionaryVoyage: (before, after) =>
      expect(after.campaign.edges.length).toBe(before.campaign.edges.length + 1),
    biodomePrototype: (before, after) =>
      expect(after.game!.pieces.shelter).toBe(before.game!.pieces.shelter - 1),
    decontaminationKit: (_, after) => expect(after.game!.locations[city("cairo")]!.plague).toBe(0),
    strategicReserves: (before, after) =>
      expect(after.game!.stockpile).toBe(before.game!.stockpile + 8),
    dataTransfer: (before, after) =>
      expect(after.game!.players[B]!.hand).not.toEqual(before.game!.players[B]!.hand),
    portableAntiviralLab: (_, after) => expect(after.game!.players[A]!.supplies).toBe(3),
    herbalist: (_, after) => expect(after.game!.locations[city("cairo")]!.plague).toBe(1),
    containmentSpecialist: (_, after) =>
      expect(after.game!.locations[city("cairo")]!.plague).toBe(0),
    builder: (before, after) =>
      expect(after.game!.pieces.shelter).toBe(before.game!.pieces.shelter - 1),
    localResistance: (_, after) => expect(after.game!.locations[city("lagos")]!.hollow).toBe(0),
    riotControl: (before, after) =>
      expect(after.game!.gameEndArea).toHaveLength(before.game!.gameEndArea.length + 1),
    informant: (before, after) =>
      expect(after.game!.gameEndArea).toHaveLength(before.game!.gameEndArea.length + 1),
    mobileShelters: (before, after) =>
      expect(after.game!.pieces.shelter).toBe(before.game!.pieces.shelter - 1),
  };

  const setup: Partial<Record<EventId, (world: World) => void>> = {
    dispersal: (world) => void (world.game!.locations[city("haven-north-atlantic")]!.supplies = 3),
    itWorkedTheFirstTime: (world) => {
      const spent = conjure(world, B, { kind: "event", event: "airlift" });
      removeFromHand(world.game!, B, spent);
      world.game!.playerDiscard.push(spent);
    },
    expeditionaryVoyage: (world) => {
      const port = pack.candidateEdges.find(
        (edge) =>
          edge.kind === "sea" && checkEdge(world.campaign, edge.a, edge.b, "sea", true) === null,
      )!;
      world.game!.players[A]!.location = port.a;
    },
    topazExperimentalVaccine: (world) => void waitOn(world, { t: "epidemicDrawn" }),
    renewal: (world) => {
      world.campaign.abilitiesForSale = ["scout"];
      character(world, A).slots[3] = null;
    },
    portableAntiviralLab: (world) => void world.game!.players[A]!.used.push("madeSupplies"),
  };

  test("a drawn Epidemic steps through Increase, Infect, and Intensify, pausing for TOPAZ Experimental Vaccine before Increase", () => {
    const drawing = (antidote: boolean) =>
      late((world, game) => {
        if (antidote) conjure(world, B, { kind: "event", event: "topazExperimentalVaccine" });
        const epidemic = Object.values(world.campaign.playerCards).find(
          (card) => card.kind === "epidemic",
        )!.id;
        game.playerDeck.order = [
          epidemic,
          ...game.playerDeck.order.filter((card) => card !== epidemic),
        ];
        game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 10 }];
        game.drawsLeft = 2;
      }, "playing.draw");
    const plain = drawing(false);
    send(plain, { type: "DRAW" });
    expect(pendingOf(worldOf(plain))).toEqual([{ t: "epidemicDrawn" }]);
    expect(gameOf(plain).epidemics).toBe(0);
    send(plain, { type: "DECIDE", decide: { d: "skip" } });
    expect(gameOf(plain).epidemics).toBe(1);
    expect(pendingOf(worldOf(plain))).toEqual([{ t: "epidemicInfect" }]);
    send(plain, { type: "DECIDE", decide: { d: "skip" } });
    expect(pendingOf(worldOf(plain))).toEqual([{ t: "intensify" }]);
    send(plain, { type: "DECIDE", decide: { d: "skip" } });
    expect(pendingOf(worldOf(plain))).toEqual([]);

    const held = drawing(true);
    send(held, { type: "DRAW" });
    expect(pendingOf(worldOf(held))).toEqual([{ t: "epidemicDrawn" }]);
    expect(gameOf(held).epidemics).toBe(0);
    const antidote = gameOf(held).players[B]!.hand.at(-1)!;
    send(held, { type: "PLAY", seat: B, card: antidote, play: { e: "topazExperimentalVaccine" } });
    expect(pendingOf(worldOf(held))).toEqual([]);
    expect(gameOf(held).epidemics).toBe(0);
  });

  test("strict Event windows apply during an Epidemic and between the two Player draws", () => {
    let airliftCard = "" as CardId;
    let resilienceCard = "" as CardId;
    let relocationCard = "" as CardId;
    const session = late((world, game) => {
      airliftCard = conjure(world, B, { kind: "event", event: "airlift" });
      resilienceCard = conjure(world, B, { kind: "event", event: "resilientPopulation" });
      relocationCard = conjure(world, B, { kind: "event", event: "relocation" });
      const epidemic = Object.values(world.campaign.playerCards).find(
        (entry) => entry.kind === "epidemic",
      )!.id;
      const nonEpidemic = game.playerDeck.order.find(
        (id) => world.campaign.playerCards[id]?.kind !== "epidemic",
      )!;
      game.playerDeck.order = [
        epidemic,
        nonEpidemic,
        ...game.playerDeck.order.filter((id) => id !== epidemic && id !== nonEpidemic),
      ];
      game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 10 }];
      game.drawsLeft = 2;
    }, "playing.draw");
    const airlift = (): Command => ({
      type: "PLAY",
      seat: B,
      card: airliftCard,
      play: { e: "airlift", pawn: A, to: city("lagos") },
    });
    // Before drawing the first card, normal Events are legal.
    expect(reject(worldOf(session), airlift())).toBeNull();
    // Draw card 1 (Epidemic): epidemicDrawn allows only TOPAZ Experimental Vaccine.
    send(session, { type: "DRAW" });
    expect(pendingOf(worldOf(session))).toEqual([{ t: "epidemicDrawn" }]);
    expect(reject(worldOf(session), airlift())).not.toBeNull();
    // After Step 1 (Increase): epidemicInfect allows no Events.
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    expect(pendingOf(worldOf(session))).toEqual([{ t: "epidemicInfect" }]);
    expect(reject(worldOf(session), airlift())).not.toBeNull();
    // After Step 2 (Infect): intensify blocks Airlift, allows Resilient Population / Inoculation Unit / Relocation.
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    expect(pendingOf(worldOf(session))).toEqual([{ t: "intensify" }]);
    const struck = gameOf(session).infectionDiscard.at(-1)!;
    expect(reject(worldOf(session), airlift())).not.toBeNull();
    expect(
      reject(worldOf(session), {
        type: "PLAY",
        seat: B,
        card: resilienceCard,
        play: { e: "resilientPopulation", cards: [struck] },
      }),
    ).toBeNull();
    expect(
      reject(worldOf(session), {
        type: "PLAY",
        seat: B,
        card: relocationCard,
        play: { e: "relocation", cards: [struck] },
      }),
    ).toBeNull();
    // After Step 3 (Intensify): still between the 2 Player draws (drawsLeft === 1), so no Events allowed.
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    expect(pendingOf(worldOf(session))).toEqual([]);
    expect(gameOf(session).drawsLeft).toBe(1);
    expect(reject(worldOf(session), airlift())).toContain("second Player card");
    // After drawing the second card, Events are legal again.
    send(session, { type: "DRAW" });
    expect(reject(worldOf(session), airlift())).toBeNull();
  });

  test("a turn stays with its player after the last Infection card until they end it", () => {
    const session = late((world, game) => {
      stackInfection(world, ["lagos"]);
      game.infectionsLeft = 1;
    }, "playing.infect");
    expect(reject(worldOf(session), { type: "END_TURN", seat: A })).not.toBeNull();
    send(session, { type: "INFECT" });
    expect(phase(session)).toBe("playing.infect");
    expect(gameOf(session).active).toBe(A);
    expect(reject(worldOf(session), { type: "END_TURN", seat: B })).not.toBeNull();
    send(session, { type: "END_TURN", seat: A });
    expect(phase(session)).toBe("playing.actions");
    expect(gameOf(session).active).toBe(B);
  });

  test("with Opal found and door 13 open, making supplies at a haven or supply center takes 2 cubes, elsewhere 1", () => {
    const making = (where: string) =>
      late((world) => {
        world.game!.players[A]!.location = city(where);
        world.game!.locations[city("cairo")]!.center = false;
      });
    const atHaven = making("haven-north-atlantic");
    act(atHaven, { a: "makeSupplies" });
    expect(gameOf(atHaven).players[A]!.supplies).toBe(2);
    const inCity = making("cairo");
    act(inCity, { a: "makeSupplies" });
    expect(gameOf(inCity).players[A]!.supplies).toBe(1);
  });

  test("Surplus is played by the active player after they Make Supplies that turn", () => {
    let card = "" as CardId;
    const session = late((world) => {
      card = conjure(world, A, { kind: "event", event: "portableAntiviralLab" });
      world.campaign.rules = world.campaign.rules.filter((rule) => rule !== "labBreakthroughs");
    });
    const play = { type: "PLAY", seat: A, card, play: { e: "portableAntiviralLab" } } as const;
    expect(reject(worldOf(session), play)).toBe("Play it after you Make Supplies this turn");
    act(session, { a: "makeSupplies" });
    send(session, play);
    expect(gameOf(session).players[A]!.supplies).toBe(4);
  });

  for (const event of pack.events) {
    test(`the ${event.name} event takes effect and goes to the discard pile`, () => {
      const session = late((world) => {
        scene(world);
        setup[event.id]?.(world);
        conjure(world, A, { kind: "event", event: event.id });
      });
      const before = worldOf(session);
      const card = gameOf(session).players[A]!.hand.at(-1)!;
      const play = legalPlays(before).find((option) => option.card === card);
      expect(play).toBeDefined();
      send(session, { type: "PLAY", ...play! });
      showReveals(session);
      checks[event.id as EventId]!(before, worldOf(session));
      expect(gameOf(session).playerDiscard).toContain(card);
    });
  }

  for (const companion of pack.companions.filter((entry) => entry.spent)) {
    test(`the ${companion.name} companion takes effect and its City card goes to the discard pile, still carrying it`, () => {
      const session = late((world) => {
        scene(world);
        conjure(world, A, { kind: "companion", companion: companion.id });
      });
      const before = worldOf(session);
      const card = gameOf(session).players[A]!.hand.at(-1)!;
      const play = legalPlays(before).find((option) => option.card === card);
      expect(play).toBeDefined();
      send(session, { type: "PLAY", ...play! });
      checks[companion.id]!(before, worldOf(session));
      expect(gameOf(session).playerDiscard).toContain(card);
      expect(worldOf(session).campaign.playerCards[card]).toMatchObject({
        companion: companion.id,
      });
    });
  }

  test("the Porter and the Trader work while their City card is held, and leave with it", () => {
    const session = late((world) => {
      conjure(world, A, { kind: "companion", companion: "messenger" });
      const here = world.game!.players[A]!.location;
      world.game!.locations[neighbours(world.campaign, here)[0]!]!.supplies = 2;
    });
    const here = gameOf(session).players[A]!.location;
    const from = neighbours(worldOf(session).campaign, here)[0]!;
    const before = gameOf(session).locations[here]!.supplies;
    act(session, { a: "carry", from, count: 2 });
    expect(gameOf(session).locations[here]!.supplies).toBe(before + 2);
    expect(gameOf(session).actionsLeft).toBe(4);
    expect(refuses(session, { a: "carry", from, count: 1 })).toBe(
      "There are not that many cubes there",
    );

    const trading = late((world) => {
      conjure(world, A, { kind: "companion", companion: "scout" });
      give(world, A, cityCards(world, "cairo", 1));
      world.game!.playerDiscard.push(...cityCards(world, "tripoli", 1));
    });
    const [cairo] = cityCards(worldOf(trading), "cairo", 1);
    const [tripoli] = cityCards(worldOf(trading), "tripoli", 1);
    act(trading, { a: "trade", card: cairo!, take: tripoli! });
    expect(gameOf(trading).players[A]!.hand).toContain(tripoli);

    const dropped = late((world) => {
      const card = conjure(world, A, { kind: "companion", companion: "messenger" });
      removeFromHand(world.game!, A, card);
      world.game!.playerDiscard.push(card);
    });
    expect(refuses(dropped, { a: "carry", from, count: 1 })).toBeTruthy();
  });

  test("an Unrationed Event is destroyed after use, and companions lower costs while held", () => {
    const session = late((world) => {
      const id = conjure(world, A, { kind: "event", event: "strategicReserves" });
      (world.campaign.playerCards[id] as { mode: string }).mode = "unrationed";
    });
    const card = gameOf(session).players[A]!.hand[0]!;
    send(session, { type: "PLAY", seat: A, card, play: { e: "strategicReserves" } });
    expect(worldOf(session).campaign.playerCards[card]).toBeUndefined();

    const cheap = late((world, game) => {
      conjure(world, A, { kind: "companion", companion: "technician" });
      conjure(world, A, { kind: "companion", companion: "operative" });
      game.players[A]!.location = city("lagos");
      game.players[A]!.supplies = 1;
    });
    act(cheap, { a: "buildTower" });
    expect(gameOf(cheap).locations[city("lagos")]!.tower).toBe(true);
  });
});

describe("game end and the campaign", () => {
  const ended = (won: boolean, edit?: (world: World) => void) => {
    const session = late((world) => {
      world.campaign.month = 10;
      world.game!.outcome = { won, reason: "test" };
      edit?.(world);
    }, "over");
    const players = tablePlayers(worldOf(session).table);
    for (const player of players.length ? players : ["host" as PlayerId])
      send(session, { type: "CONTINUE", player, done: true });
    return session;
  };

  test("game end opens only once everyone at the table has voted to go on, and a vote can be taken back", () => {
    const ann = "ann" as PlayerId;
    const ben = "ben" as PlayerId;
    const session = late((world) => {
      world.campaign.month = 10;
      world.game!.outcome = { won: true, reason: "test" };
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    }, "over");
    const vote = (player: PlayerId, done: boolean) =>
      send(session, { type: "CONTINUE", player, done });
    expect(
      reject(worldOf(session), { type: "CONTINUE", player: "cat" as PlayerId, done: true }),
    ).toBe("Sit down first");
    vote(ann, true);
    expect(phase(session)).toBe("over");
    expect(gameOf(session).ended).toEqual([ann]);
    vote(ann, false);
    vote(ben, true);
    expect(phase(session)).toBe("over");
    vote(ann, true);
    expect(phase(session)).toBe("upkeep");
  });

  test("a completed lost-haven objective leaves play, and a recon of a region carries into the second attempt", () => {
    const session = ended(false, (world) => {
      world.campaign.attempt = 1;
      world.campaign.objectives.push("lostHaven", "reconRegion");
      world.game!.completed.push("lostHaven", "reconRegion");
      world.game!.progress.reconRegion = 1;
    });
    send(session, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
    const { campaign } = worldOf(session);
    expect(campaign.objectives).not.toContain("lostHaven");
    expect(campaign.objectives).toContain("reconRegion");
    expect(campaign.carriedProgress.reconRegion).toBe(1);
    expect(pack.objectives.find((objective) => objective.id === "reconRegion")!.mandatory).toBe(
      true,
    );
  });

  test("giving purchases back restores the units and the campaign as they were, and a restore waits for the population on it", () => {
    const session = ended(true, (world) => {
      world.game!.locations[city("tehran")]!.shelter = true;
      world.campaign.locations[city("frankfurt")]!.population = 0;
      world.campaign.freeAbilityUnits = 3;
    });
    const sorted = (world: World) => {
      const campaign = structuredClone(world.campaign);
      for (const key of [
        "abilitiesForSale",
        "cityImprovementsForSale",
        "infectionImprovementsForSale",
        "permanentForSale",
      ] as const)
        (campaign[key] as string[]).sort();
      return { campaign, units: world.game!.upkeep!.units };
    };
    const before = sorted(worldOf(session));
    const character = Object.values(worldOf(session).campaign.characters)[0]!;
    const purchases: Purchase[] = [
      {
        t: "ability",
        ability: worldOf(session).campaign.abilitiesForSale[0]!,
        character: character.id,
        slot: character.slots.indexOf(null),
      },
      {
        t: "cityImprovement",
        improvement: "double",
        card: cityCards(worldOf(session), "london")[0]!,
      },
      { t: "restore", city: city("frankfurt") },
      { t: "population", city: city("frankfurt"), steps: 1 },
      { t: "permanent", structure: "shelter", city: city("tehran") },
    ];
    for (const purchase of purchases) send(session, { type: "PURCHASE", purchase });
    expect(gameOf(session).upkeep!.bought.map((entry) => entry.purchase)).toEqual(purchases);
    expect(reject(worldOf(session), { type: "REFUND", index: 2 })).toBe(
      "Give back Frankfurt's population first",
    );
    send(session, { type: "REFUND", index: 3 });
    send(session, { type: "REFUND", index: 2 });
    while (gameOf(session).upkeep!.bought.length) send(session, { type: "REFUND", index: 0 });
    expect(sorted(worldOf(session))).toEqual(before);
  });

  test("the game closes only once everyone at the table is done, and a purchase or refund calls the vote again", () => {
    const ann = "ann" as PlayerId;
    const ben = "ben" as PlayerId;
    const session = ended(true, (world) => {
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
    });
    const done = (player: PlayerId) => send(session, { type: "FINISH_UPKEEP", player, done: true });
    expect(
      reject(worldOf(session), {
        type: "FINISH_UPKEEP",
        player: "cat" as PlayerId,
        done: true,
      }),
    ).toBe("Sit down first");
    done(ann);
    expect(gameOf(session).upkeep!.done).toEqual([ann]);
    send(session, {
      type: "PURCHASE",
      purchase: { t: "population", city: city("lagos"), steps: 1 },
    });
    expect(gameOf(session).upkeep!.done).toEqual([]);
    done(ann);
    send(session, { type: "REFUND", index: 0 });
    expect(gameOf(session).upkeep!.done).toEqual([]);
    done(ann);
    expect(phase(session)).toBe("upkeep");
    done(ben);
    expect(phase(session)).toBe("lobby");
  });

  test("characters can be drafted, created, renamed, and upgraded during upkeep without touching active claims", () => {
    const ann = "ann" as PlayerId;
    const ben = "ben" as PlayerId;
    const session = ended(true, (world) => {
      world.table.seats = [
        { seat: A, player: ann, name: "Ann" },
        { seat: B, player: ben, name: "Ben" },
      ];
      // Ensure one starting job and blank character card are free for creation during upkeep.
      const seated = new Set(Object.values(world.game!.players).map((p) => p.character));
      for (const character of Object.values(world.campaign.characters)) {
        if (!seated.has(character.id)) {
          if (world.campaign.characterCards.length === 0)
            world.campaign.characterCards.push({ track: character.exposureTrack, exposure: 0 });
          delete world.campaign.characters[character.id];
        }
      }
    });
    const takenJobs = new Set(
      Object.values(worldOf(session).campaign.characters).map((character) => character.job),
    );
    const { jobsFound } = worldOf(session).campaign;
    const openJob = pack.jobs.find(
      (job) =>
        (job.starting || jobsFound.some((entry) => entry.job === job.id)) && !takenJobs.has(job.id),
    )!;
    const home =
      (!openJob.starting && jobsFound.find((entry) => entry.job === openJob.id)?.home) ||
      pack.cities.find((entry) => entry.kind === "haven" && !entry.lost)!.id;
    const beforeClaim = Object.values(worldOf(session).campaign.characters).find(
      (character) => character.player === ann,
    )?.id;

    send(session, { type: "FINISH_UPKEEP", player: ann, done: true });
    expect(gameOf(session).upkeep!.done).toEqual([ann]);

    send(session, { type: "DRAFT", set: { job: openJob.id, home, name: "Cora" } });
    expect(worldOf(session).table.draft.job).toBe(openJob.id);

    send(session, { type: "CREATE_CHARACTER", name: "Cora", job: openJob.id, home, player: ann });
    const cora = Object.values(worldOf(session).campaign.characters).find(
      (character) => character.name === "Cora",
    )!;
    expect(cora).toBeDefined();
    expect(worldOf(session).table.draft.job).toBeNull();
    expect(gameOf(session).upkeep!.done).toEqual([]);
    expect(cora.player).toBeNull();
    if (beforeClaim) expect(worldOf(session).campaign.characters[beforeClaim]!.player).toBe(ann);

    send(session, { type: "RENAME_CHARACTER", character: cora.id, name: "Corinne" });
    expect(worldOf(session).campaign.characters[cora.id]!.name).toBe("Corinne");

    const ability = worldOf(session).campaign.abilitiesForSale[0]!;
    send(session, {
      type: "PURCHASE",
      purchase: { t: "ability", ability, character: cora.id, slot: 0 },
    });
    expect(worldOf(session).campaign.characters[cora.id]!.slots[0]).toEqual({
      kind: "ability",
      id: ability,
    });
  });

  test("every purchase applies, and permanent structures stand at the next setup", () => {
    const session = ended(false, (world) => {
      const game = world.game!;
      game.locations[city("lagos")]!.tower = true;
      game.locations[city("tehran")]!.shelter = true;
      game.locations[city("london")]!.center = true;
      world.campaign.locations[city("frankfurt")]!.population = 0;
    });
    const { campaign } = worldOf(session);
    const units = gameOf(session).upkeep!.units;
    const ada = Object.values(campaign.characters)[0]!.id;
    const purchases = [
      {
        t: "cityImprovement",
        improvement: "double",
        card: cityCards(worldOf(session), "london")[0]!,
      },
      {
        t: "infectionImprovement",
        improvement: "wellStocked",
        card: infectionCards(worldOf(session), "cairo")[0]!,
      },
      { t: "population", city: city("lagos"), steps: 1 },
      { t: "restore", city: city("frankfurt") },
      { t: "permanent", structure: "shelter", city: city("tehran") },
    ] as const;
    for (const purchase of purchases) send(session, { type: "PURCHASE", purchase });
    const after = worldOf(session).campaign;
    expect(gameOf(session).upkeep!.units).toBe(units - 1 - 1 - 1 - 2 - 2);
    expect(after.locations[city("frankfurt")]!.population).toBe(1);
    expect(after.locations[city("lagos")]!.population).toBe(
      campaign.locations[city("lagos")]!.population + 1,
    );
    send(session, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
    expect(phase(session)).toBe("lobby");
    expect(worldOf(session).campaign).toMatchObject({ month: 10, attempt: 2 });
    send(session, {
      type: "START_GAME",
      seating: [
        { seat: A, character: ada },
        { seat: B, character: Object.values(after.characters)[1]!.id },
      ],
    });
    expect(gameOf(session).locations[city("tehran")]!.shelter).toBe(true);
    expect(gameOf(session).pieces.shelter).toBe(pack.numbers.pieces.shelter - 1);
  });

  test("the first city to hit population 0 brings in the forsaken rules", () => {
    const session = ended(false, (world) => {
      world.campaign.rules = world.campaign.rules.filter((rule) => rule !== "forsaken");
      world.campaign.locations[city("tehran")]!.population = 1;
      world.game!.locations[city("tehran")]!.plague = 1;
    });
    const { campaign } = worldOf(session);
    expect(campaign.rules).toContain("forsaken");
    expect(campaign.locations[city("tehran")]).toMatchObject({ population: 0, infested: true });
    expect(campaign.turningPoints).not.toContain("firstForsaken");
  });

  test("four losses in a row move 10 reserve cubes into the stockpile in the next games", () => {
    const session = ended(false, (world) => {
      world.campaign.results = world.campaign.results.slice(0, -3).concat(
        [7, 8, 9].map((month) => ({
          month,
          attempt: 2 as const,
          won: false,
          gridCities: 40,
          rationing: 6,
          characters: [],
          chronicle: null,
        })),
      );
    });
    expect(worldOf(session).campaign.losingStreakBonusGames).toBe(3);
    send(session, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
    const characters = Object.values(worldOf(session).campaign.characters);
    send(session, {
      type: "START_GAME",
      seating: [
        { seat: A, character: characters[0]!.id },
        { seat: B, character: characters[1]!.id },
      ],
    });
    expect(gameOf(session).stockpile).toBe(8 + 30 + 10);
    // The reserve holds what the supply track leaves out of the stockpile, less the 10 the turning point moves.
    expect(gameOf(session).reserve).toBe(36 - 8 - 10);
  });

  test("a win moves to the next month and eases rationing, and December ends the campaign", () => {
    const october = ended(true);
    const rationing = worldOf(october).campaign.rationing;
    send(october, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
    expect(worldOf(october).campaign).toMatchObject({
      month: 11,
      attempt: 1,
      rationing: Math.max(0, rationing - 2),
    });
    const december = ended(true, (world) => void (world.campaign.month = 12));
    send(december, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
    expect(phase(december)).toBe("finished");
  });

  test("Well Stocked keeps a cube, Rebirth spares an emptied city, and Lockdown destroys its card from the discard pile", () => {
    const session = late((world, game) => {
      const [cairo] = infectionCards(world, "cairo");
      const [lagos] = infectionCards(world, "lagos");
      (world.campaign.infectionCards[cairo!] as { improvement: string }).improvement =
        "wellStocked";
      (world.campaign.infectionCards[lagos!] as { improvement: string }).improvement = "rebirth";
      world.campaign.locations[city("lagos")]!.population = 6;
      game.locations[city("lagos")]!.supplies = 0;
      stackInfection(world, ["cairo", "lagos", "london"]);
      const [london] = infectionCards(world, "london");
      (world.campaign.infectionCards[london!] as { improvement: string }).improvement = "lockdown";
      give(world, B, cityCards(world, "tokyo", 1));
      game.infectionsLeft = 3;
    }, "playing.infect");
    send(session, { type: "INFECT" });
    send(session, { type: "INFECT" });
    expect(gameOf(session).locations[city("cairo")]!.supplies).toBe(2);
    expect(gameOf(session).locations[city("lagos")]).toMatchObject({ supplies: 0, plague: 0 });
    const london = infectionCards(worldOf(session), "london")[0]!;
    send(session, { type: "INFECT" });
    const seat = gameOf(session).seats.find(
      (other) => gameOf(session).players[other]!.hand.length > 0,
    )!;
    const pay = gameOf(session).players[seat]!.hand[0]!;
    expect(reject(worldOf(session), { type: "LOCKDOWN", card: london, seat, pay: london })).toBe(
      "Discard a Player card from that hand",
    );
    send(session, { type: "LOCKDOWN", card: london, seat, pay });
    expect(worldOf(session).campaign.infectionCards[london]).toBeUndefined();
    expect(gameOf(session).playerDiscard).toContain(pay);
    expect(gameOf(session).infectionDiscard).not.toContain(london);
  });

  test("an empty Infection deck reshuffles its discards and raises the rate, and an empty Player deck loses", () => {
    const session = late((world, game) => {
      stackInfection(world, ["cairo"]);
      game.infectionDiscard = game.infectionDeck.order.splice(1);
      game.infectionDeck.strata = [[...game.infectionDeck.order]];
      game.infectionsLeft = 2;
    }, "playing.infect");
    send(session, { type: "INFECT" });
    const rate = gameOf(session).rateIndex;
    send(session, { type: "INFECT" });
    expect(gameOf(session).rateIndex).toBe(rate + 1);
    expect(gameOf(session).infectionDeck.order.length).toBeGreaterThan(10);

    const drained = late((_, game) => {
      game.playerDeck.order = game.playerDeck.order.slice(0, 1);
      game.playerDeck.piles = [{ size: 1, epidemics: 0 }];
    });
    send(drained, { type: "END_ACTIONS", seat: A });
    expect(gameOf(drained).outcome).toMatchObject({
      won: false,
      reason: "The Player deck ran out",
    });
  });

  test("the epidemic count grows with the City cards in the deck", () => {
    expect([36, 37, 44, 45, 57, 62, 63].map(epidemicCount)).toEqual([5, 6, 6, 7, 8, 9, 10]);
    const game = gameOf(late());
    expect(
      game.epidemics + game.playerDeck.piles.reduce((sum, pile) => sum + pile.epidemics, 0),
    ).toBe(10);
  });

  test("undoing an action that revealed information requires unanimous table consensus", () => {
    const session = late((world, game) => {
      const [card] = cityCards(world, "denver");
      (world.campaign.playerCards[card!] as { search: unknown[] }).search = [
        { scope: "land", result: { t: "nothing" }, scratched: false },
      ];
      game.players[A]!.location = city("denver");
      give(world, A, [card!]);
    });
    const ann = "ann" as PlayerId;
    const ben = "ben" as PlayerId;
    send(session, { type: "TAKE_SEAT", player: ann, name: "Ann", seat: A });
    send(session, { type: "TAKE_SEAT", player: ben, name: "Ben", seat: B });
    const card = gameOf(session).players[A]!.hand[0]!;
    const scratched = () => {
      const held = worldOf(session).campaign.playerCards[card]!;
      return held.kind === "city" && held.search[0]!.scratched;
    };
    act(session, { a: "makeSupplies" });
    expect(publicState(session.state).canUndo).toBe(true);
    act(session, { a: "search", card, box: 0 });
    showReveals(session);
    expect(publicState(session.state).canUndo).toBe(true);
    expect(scratched()).toBe(true);

    // Requesting undo opens a vote and blocks other actions until resolved.
    send(session, { type: "UNDO", by: ann });
    expect(worldOf(session).table.undoVote).toMatchObject({
      seat: A,
      subject: { kind: "action", action: "search" },
      by: ann,
      votes: {},
    });
    expect(publicState(session.state).canUndo).toBe(false);
    expect(reject(worldOf(session), { type: "END_ACTIONS", seat: A })).toBe(
      "Finish the undo vote first",
    );

    // A split vote denies the undo and keeps the action.
    send(session, { type: "UNDO_VOTE", player: ann, vote: "yes" });
    expect(worldOf(session).table.undoVote?.votes).toEqual({ [ann]: "yes" });
    send(session, { type: "UNDO_VOTE", player: ben, vote: "no" });
    expect(worldOf(session).table.undoVote).toBeNull();
    expect(scratched()).toBe(true);

    // Unanimous yes allows the undo and restores state before the revealing action.
    send(session, { type: "UNDO", by: ann });
    send(session, { type: "UNDO_VOTE", player: ann, vote: "yes" });
    send(session, { type: "UNDO_VOTE", player: ben, vote: "yes" });
    expect(worldOf(session).table.undoVote).toBeNull();
    expect(scratched()).toBe(false);
    expect(publicState(session.state).canUndo).toBe(true);
  });

  test("playing a non-revealing event during actions keeps undo and restores the card and cubes immediately", () => {
    const session = late((world, game) => {
      const stockUp = Object.values(world.campaign.playerCards).find(
        (card) => card.kind === "event" && card.event === "strategicReserves",
      )!.id;
      game.reserve = 10;
      game.stockpile = 2;
      give(world, A, [stockUp]);
    });
    const ann = "ann" as PlayerId;
    const ben = "ben" as PlayerId;
    send(session, { type: "TAKE_SEAT", player: ann, name: "Ann", seat: A });
    send(session, { type: "TAKE_SEAT", player: ben, name: "Ben", seat: B });
    const stockUp = gameOf(session).players[A]!.hand[0]!;
    const initialSupplies = gameOf(session).players[A]!.supplies;

    act(session, { a: "makeSupplies" });
    const beforeEvent = {
      stockpile: gameOf(session).stockpile,
      reserve: gameOf(session).reserve,
      supplies: gameOf(session).players[A]!.supplies,
    };

    send(session, { type: "PLAY", seat: A, card: stockUp, play: { e: "strategicReserves" } });
    expect(publicState(session.state).canUndo).toBe(true);
    expect(gameOf(session).stockpile).toBe(beforeEvent.stockpile + 8);
    expect(gameOf(session).reserve).toBe(beforeEvent.reserve - 8);
    expect(gameOf(session).players[A]!.hand).not.toContain(stockUp);

    // Undoing stockUp succeeds immediately without a vote and restores card + cubes.
    send(session, { type: "UNDO", by: ann });
    expect(worldOf(session).table.undoVote).toBeNull();
    expect(gameOf(session).stockpile).toBe(beforeEvent.stockpile);
    expect(gameOf(session).reserve).toBe(beforeEvent.reserve);
    expect(gameOf(session).players[A]!.hand).toContain(stockUp);
    expect(worldOf(session).campaign.playerCards[stockUp]).toBeDefined();

    // Earlier action from the same turn is still undoable too.
    expect(publicState(session.state).canUndo).toBe(true);
    send(session, { type: "UNDO", by: ann });
    expect(gameOf(session).players[A]!.supplies).toBe(initialSupplies);
    expect(publicState(session.state).canUndo).toBe(false);
  });

  test("undoing a revealing event played during actions requires unanimous table consensus", () => {
    const session = late((world, game) => {
      const forecast = Object.values(world.campaign.playerCards).find(
        (card) => card.kind === "event" && card.event === "extendedForecast",
      )!.id;
      give(world, A, [forecast]);
      // Ensure at least 2 cards in infection deck to reorder visibly.
      if (game.infectionDeck.order.length < 2) throw new Error("expected infection cards");
    });
    const ann = "ann" as PlayerId;
    const ben = "ben" as PlayerId;
    send(session, { type: "TAKE_SEAT", player: ann, name: "Ann", seat: A });
    send(session, { type: "TAKE_SEAT", player: ben, name: "Ben", seat: B });
    const forecast = gameOf(session).players[A]!.hand[0]!;
    const originalTop = gameOf(session).infectionDeck.order.slice(0, 8);
    const reversed = [...originalTop].reverse();

    send(session, {
      type: "PLAY",
      seat: A,
      card: forecast,
      play: { e: "extendedForecast", order: reversed },
    });
    expect(publicState(session.state).canUndo).toBe(true);
    expect(gameOf(session).infectionDeck.order.slice(0, 8)).toEqual(reversed);

    // Requesting undo opens a consensus vote naming the forecast play.
    send(session, { type: "UNDO", by: ann });
    expect(worldOf(session).table.undoVote).toMatchObject({
      seat: A,
      subject: { kind: "play", play: "extendedForecast" },
      by: ann,
      votes: {},
    });

    // Split vote denies the undo.
    send(session, { type: "UNDO_VOTE", player: ann, vote: "yes" });
    send(session, { type: "UNDO_VOTE", player: ben, vote: "no" });
    expect(worldOf(session).table.undoVote).toBeNull();
    expect(gameOf(session).infectionDeck.order.slice(0, 8)).toEqual(reversed);

    // Unanimous yes undoes the forecast and restores the card and deck order.
    send(session, { type: "UNDO", by: ann });
    send(session, { type: "UNDO_VOTE", player: ann, vote: "yes" });
    send(session, { type: "UNDO_VOTE", player: ben, vote: "yes" });
    expect(worldOf(session).table.undoVote).toBeNull();
    expect(gameOf(session).infectionDeck.order.slice(0, 8)).toEqual(originalTop);
    expect(gameOf(session).players[A]!.hand).toContain(forecast);
  });

  test("resolving a pending decision keeps the action undoable", () => {
    const session = late((world, game) => {
      world.campaign.frequenciesUsed = [];
      game.players[A]!.location = city("lagos");
      game.locations[city("lagos")]!.tower = true;
      const nonEpidemics = game.playerDeck.order.filter(
        (id) => world.campaign.playerCards[id]!.kind !== "epidemic",
      );
      const hand = nonEpidemics.slice(4, 11);
      game.playerDeck.order = game.playerDeck.order.filter((id) => !hand.includes(id));
      game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 0 }];
      game.players[A]!.hand = hand;
    });
    const ann = "ann" as PlayerId;
    const ben = "ben" as PlayerId;
    send(session, { type: "TAKE_SEAT", player: ann, name: "Ann", seat: A });
    send(session, { type: "TAKE_SEAT", player: ben, name: "Ben", seat: B });
    const handBefore = [...gameOf(session).players[A]!.hand];
    const deckBefore = [...gameOf(session).playerDeck.order];

    act(session, { a: "monitor", frequency: 8 });
    showReveals(session);
    expect(gameOf(session).players[A]!.hand).toHaveLength(8);
    send(session, { type: "DECIDE", decide: { d: "discard", seat: A, cards: [handBefore[0]!] } });
    expect(gameOf(session).players[A]!.hand).toHaveLength(7);
    expect(publicState(session.state).canUndo).toBe(true);

    send(session, { type: "UNDO", by: ann });
    send(session, { type: "UNDO_VOTE", player: ann, vote: "yes" });
    send(session, { type: "UNDO_VOTE", player: ben, vote: "yes" });
    expect(gameOf(session).players[A]!.hand).toEqual(handBefore);
    expect(gameOf(session).playerDeck.order).toEqual(deckBefore);
    expect(worldOf(session).campaign.frequenciesUsed).toEqual([]);
  });
});

test("Monitor turns over one card per command, and the cards reach a hand or the discard pile only once put away", () => {
  const session = late((world, game) => {
    world.campaign.frequenciesUsed = [];
    game.players[A]!.location = city("lagos");
    game.locations[city("lagos")]!.tower = true;
  });
  const top = gameOf(session).playerDeck.order.slice(0, 4);
  const hand = gameOf(session).players[A]!.hand.length;
  const discards = gameOf(session).playerDiscard.length;
  act(session, { a: "monitor", frequency: 4 });
  for (let turned = 1; turned <= 4; turned++) {
    send(session, { type: "DECIDE", decide: { d: "reveal" } });
    expect(pendingOf(worldOf(session))[0]).toMatchObject({ t: "reveal", cards: top.slice(0, turned) });
    expect(gameOf(session).players[A]!.hand.length + gameOf(session).playerDiscard.length).toBe(
      hand + discards,
    );
  }
  const eligible = top.filter(
    (id) => worldOf(session).campaign.playerCards[id]!.kind !== "epidemic",
  );
  send(session, { type: "DECIDE", decide: { d: "reveal", keep: eligible.slice(0, 2) } });
  expect(pendingOf(worldOf(session))).toEqual([]);
  expect(gameOf(session).players[A]!.hand.length + gameOf(session).playerDiscard.length).toBe(
    hand + discards + 4,
  );
});

test("Monitor white-square frequencies let the player choose which revealed non-Epidemic cards to keep", () => {
  const session = late((world, game) => {
    world.campaign.frequenciesUsed = [];
    game.players[A]!.location = city("lagos");
    game.locations[city("lagos")]!.tower = true;
    const epidemic = Object.values(world.campaign.playerCards).find(
      (card) => card.kind === "epidemic",
    )!.id;
    const cities = [
      cityCards(world, "lagos", 1)[0]!,
      cityCards(world, "cairo", 1)[0]!,
      cityCards(world, "london", 1)[0]!,
    ];
    const picked = new Set([epidemic, ...cities]);
    for (const seat of game.seats)
      game.players[seat]!.hand = game.players[seat]!.hand.filter((id) => !picked.has(id));
    game.playerDiscard = game.playerDiscard.filter((id) => !picked.has(id));
    game.playerDeck.order = [
      cities[0]!,
      epidemic,
      cities[1]!,
      cities[2]!,
      ...game.playerDeck.order.filter((id) => !picked.has(id)),
    ];
    game.playerDeck.piles = [
      {
        size: game.playerDeck.order.length,
        epidemics: game.playerDeck.order.filter(
          (id) => world.campaign.playerCards[id]?.kind === "epidemic",
        ).length,
      },
    ];
  });
  const [first, epidemic, second, third] = gameOf(session).playerDeck.order.slice(0, 4) as [
    CardId,
    CardId,
    CardId,
    CardId,
  ];
  act(session, { a: "monitor", frequency: 4 });
  expect(
    reject(worldOf(session), { type: "DECIDE", decide: { d: "reveal", keep: [first, second] } }),
  ).toContain("Turn over");
  for (let i = 0; i < 4; i++) send(session, { type: "DECIDE", decide: { d: "reveal" } });
  expect(reject(worldOf(session), { type: "DECIDE", decide: { d: "reveal" } })).toContain("Pick 2");
  expect(
    reject(worldOf(session), {
      type: "DECIDE",
      decide: { d: "reveal", keep: [first, epidemic] },
    }),
  ).toContain("non-Epidemic");
  send(session, { type: "DECIDE", decide: { d: "reveal", keep: [first, second] } });
  expect(gameOf(session).players[A]!.hand).toEqual([first, second]);
  expect(gameOf(session).playerDiscard).toEqual(expect.arrayContaining([epidemic, third]));
});

test("a Broken Link card lets any player discard to end the Infect step", () => {
  const session = late((world, game) => {
    const [cairo] = infectionCards(world, "cairo");
    (world.campaign.infectionCards[cairo!] as { improvement: string }).improvement = "brokenLink";
    world.campaign.rules = world.campaign.rules.filter((rule) => rule !== "labBreakthroughs");
    stackInfection(world, ["cairo", "lagos"]);
    give(world, C, cityCards(world, "tokyo"));
    game.infectionsLeft = 2;
  }, "playing.infect");
  send(session, { type: "INFECT" });
  expect(pendingOf(worldOf(session))[0]).toEqual({ t: "brokenLink" });
  send(session, {
    type: "DECIDE",
    decide: { d: "brokenLink", seat: C, card: gameOf(session).players[C]!.hand[0]! },
  });
  expect(gameOf(session).locations[city("lagos")]!.supplies).toBe(2);
  expect(reject(worldOf(session), { type: "INFECT" })).not.toBeNull();
  passTurn(session);
  expect(gameOf(session).active).toBe(B);
});

test("a short stockpile fills the chosen locations first", () => {
  const session = late((world, game) => {
    give(world, A, produceCards(world).slice(0, 1));
    for (const id of ["haven-north-atlantic", "cairo", "shanghai"])
      game.locations[city(id)]!.supplies = 0;
    game.stockpile = 3;
  });
  act(session, {
    a: "produce",
    card: gameOf(session).players[A]!.hand[0]!,
    mode: "system",
    first: [city("shanghai")],
  });
  expect(gameOf(session).locations[city("shanghai")]!.supplies).toBe(1);
  expect(gameOf(session).locations[city("haven-north-atlantic")]!.supplies).toBe(2);
  expect(gameOf(session).locations[city("cairo")]!.supplies).toBe(0);
});

test("waiving an impossible objective lets the rest decide the game", () => {
  const session = late((world, game) => {
    world.campaign.objectives = ["buildCenters", "reconNewArea", "searches"];
    world.campaign.required = 3;
    game.completed = ["buildCenters", "searches"];
  });
  send(session, { type: "WAIVE_OBJECTIVE", objective: "reconNewArea" });
  expect(gameOf(session).outcome).toMatchObject({ won: true });
});

test("a scar owed from a forced opening goes to the character everyone at the table votes for, who then chooses it", () => {
  const session = createGameSession({ seed: 4, save: campaignAt(12) });
  const world = JSON.parse(JSON.stringify(worldOf(session))) as World;
  world.campaign.owedScars = 1;
  const owed = createGameSession({ seed: 4, save: toSave(stagePhase(world, "lobby")) });
  const characters = Object.values(world.campaign.characters);
  send(owed, {
    type: "START_GAME",
    seating: [
      { seat: A, character: characters[0]!.id },
      { seat: B, character: characters[1]!.id },
    ],
  });
  setUp(owed);
  const ann = "ann" as PlayerId;
  const ben = "ben" as PlayerId;
  const seated = JSON.parse(JSON.stringify(worldOf(owed))) as World;
  seated.table.seats = [
    { seat: A, player: ann, name: "Ann" },
    { seat: B, player: ben, name: "Ben" },
  ];
  const table = createGameSession({
    seed: 4,
    save: toSave(stagePhase(seated, phase(owed))),
  });
  expect(pendingOf(worldOf(table))[0]).toEqual({ t: "scarVote", votes: {}, not: [] });
  expect(
    reject(worldOf(table), {
      type: "ACTION",
      seat: A,
      action: { a: "makeSupplies" },
    }),
  ).toBe("Resolve the pending choice first");
  send(table, { type: "SCAR_VOTE", player: ann, seat: A });
  send(table, { type: "SCAR_VOTE", player: ben, seat: B });
  expect(pendingOf(worldOf(table))[0]?.t).toBe("scarVote");
  send(table, { type: "SCAR_VOTE", player: ann, seat: B });
  expect(pendingOf(worldOf(table))[0]).toEqual({ t: "scar", seat: B, at: null });
  send(table, { type: "DECIDE", decide: { d: "scar", scar: "insomniac", target: 2 } });
  expect(character(worldOf(table), B).slots[2]).toEqual({ kind: "scar", id: "insomniac" });
  expect(worldOf(table).campaign.owedScars).toBe(0);
});

describe("seats in the lobby are shared state", () => {
  const lobby = () => createGameSession({ seed: 2, save: null });
  const seats = (session: ReturnType<typeof lobby>) =>
    tableSeating(worldOf(session).campaign).map(
      (entry) => `${entry.seat}:${entry.character ?? "worker"}`,
    );

  test("each new character takes the first empty seat", () => {
    const session = lobby();
    const home = city("haven-north-atlantic");
    send(session, { type: "CREATE_CHARACTER", name: "Ada", job: "administrator", home });
    send(session, { type: "CREATE_CHARACTER", name: "Bo", job: "farmer", home });
    const [ada, bo] = Object.values(worldOf(session).campaign.characters);
    expect(seats(session)).toEqual([`seat-1:${ada!.id}`, `seat-2:${bo!.id}`]);
  });

  test("a seat can be changed, emptied or given to a haven worker, and a character sits in one seat only", () => {
    const session = lobby();
    const home = city("haven-north-atlantic");
    send(session, { type: "CREATE_CHARACTER", name: "Ada", job: "administrator", home });
    send(session, { type: "CREATE_CHARACTER", name: "Bo", job: "farmer", home });
    const [ada, bo] = Object.values(worldOf(session).campaign.characters);
    send(session, { type: "SEAT", seat: C, choice: ada!.id });
    expect(seats(session)).toEqual([`seat-2:${bo!.id}`, `seat-3:${ada!.id}`]);
    send(session, { type: "SEAT", seat: A, choice: "worker" });
    send(session, { type: "SEAT", seat: B, choice: null });
    expect(seats(session)).toEqual(["seat-1:worker", `seat-3:${ada!.id}`]);
    expect(reject(worldOf(session), { type: "SEAT", seat: A, choice: "nobody" as never })).toBe(
      "Pick a living character",
    );
  });

  test("a found job's character joins at once at the job's home, or waits for a free Character card", () => {
    const world = mutable(lobby());
    applyUnlock(world, { t: "job", job: "captain", home: city("haven-north-atlantic") });
    expect(
      Object.values(world.campaign.characters).find((entry) => entry.job === "captain"),
    ).toMatchObject({
      name: "Captain",
      home: "haven-north-atlantic",
    });

    const full = mutable(lobby());
    full.campaign.characterCards = [];
    applyUnlock(full, { t: "job", job: "captain", home: city("haven-north-atlantic") });
    expect(full.campaign.jobsFound).toEqual([
      { job: "captain", home: city("haven-north-atlantic") },
    ]);
    full.campaign.characterCards = mutable(lobby()).campaign.characterCards;
    const found = createGameSession({
      seed: 2,
      save: toSave(stagePhase(full, "lobby")),
    });
    const make = (home: string) =>
      ({ type: "CREATE_CHARACTER", name: "Cap", job: "captain", home: city(home) }) as const;
    expect(reject(worldOf(found), make("haven-mediterranean"))).toContain("lives at");
    send(found, make("haven-north-atlantic"));
    expect(
      Object.values(worldOf(found).campaign.characters).some((entry) => entry.job === "captain"),
    ).toBe(true);
  });

  test("the seats a game started with are still set in the next lobby", () => {
    const session = lobby();
    const home = city("haven-north-atlantic");
    send(session, { type: "CREATE_CHARACTER", name: "Ada", job: "administrator", home });
    send(session, { type: "CREATE_CHARACTER", name: "Bo", job: "farmer", home });
    const before = seats(session);
    send(session, { type: "START_GAME", seating: tableSeating(worldOf(session).campaign) });
    expect(phase(session)).toBe("setup.supply");
    expect(seats(session)).toEqual(before);
  });
});

describe("the remaining abilities and the Jade lab", () => {
  const withAbility = (ability: string, edit?: (world: World) => void) =>
    late((world) => {
      character(world, A).slots[1] = { kind: "ability", id: ability } as never;
      edit?.(world);
    });

  test("the Investigator discards any card for a City card from the discard pile, once per turn", () => {
    const session = withAbility("investigator", (world) => {
      give(world, A, cityCards(world, "cairo", 2));
      world.game!.playerDiscard.push(...cityCards(world, "london", 2));
    });
    const [first, second] = cityCards(worldOf(session), "london", 2);
    const cairo = gameOf(session).players[A]!.hand[0]!;
    act(session, { a: "investigate", card: cairo, take: first! });
    expect(gameOf(session).players[A]!.hand).toContain(first);
    expect(gameOf(session).playerDiscard).toContain(cairo);
    expect(
      refuses(session, {
        a: "investigate",
        card: gameOf(session).players[A]!.hand[0]!,
        take: second!,
      }),
    ).toBe("Once per turn");
  });

  test("the Supplier moves a stockpile cube to a city whose card they hold, once per turn", () => {
    const session = withAbility("supplier", (world) => give(world, A, cityCards(world, "tokyo")));
    const { stockpile } = gameOf(session);
    const before = gameOf(session).locations[city("tokyo")]!.supplies;
    const card = gameOf(session).players[A]!.hand[0]!;
    act(session, { a: "supply", card });
    expect(gameOf(session).locations[city("tokyo")]!.supplies).toBe(before + 1);
    expect(gameOf(session).stockpile).toBe(stockpile - 1);
    expect(gameOf(session).players[A]!.hand).toEqual([card]);
    expect(refuses(session, { a: "supply", card })).toBe("Once per turn");
  });

  test("the Smuggler discards a City card to put a reserve cube in that city", () => {
    const session = withAbility("smuggler", (world) => give(world, A, cityCards(world, "tokyo")));
    const { reserve } = gameOf(session);
    const before = gameOf(session).locations[city("tokyo")]!.supplies;
    const card = gameOf(session).players[A]!.hand[0]!;
    act(session, { a: "smuggle", card });
    expect(gameOf(session).locations[city("tokyo")]!.supplies).toBe(before + 1);
    expect(gameOf(session).reserve).toBe(reserve - 1);
    expect(gameOf(session).players[A]!.hand).toEqual([]);
    expect(gameOf(session).playerDiscard).toContain(card);
  });

  test("the Coordinator pulls a pawn from an adjacent location for free", () => {
    const session = withAbility("coordinator", (world) => {
      const here = world.game!.players[A]!.location;
      world.game!.players[B]!.location = neighbours(world.campaign, here)[0]!;
    });
    const here = gameOf(session).players[A]!.location;
    const actions = gameOf(session).actionsLeft;
    act(session, { a: "coordinate", pawn: B });
    expect(gameOf(session).players[B]!.location).toBe(here);
    expect(gameOf(session).actionsLeft).toBe(actions);
    expect(refuses(session, { a: "coordinate", pawn: B })).toBe(
      "Pick a pawn in an adjacent location",
    );
  });

  test("the Facilitator takes any card from a player in the same location", () => {
    const session = withAbility("facilitator", (world) => {
      world.game!.players[B]!.location = world.game!.players[A]!.location;
      give(world, B, cityCards(world, "tokyo"));
      give(world, C, cityCards(world, "osaka"));
    });
    const tokyo = cityCards(worldOf(session), "tokyo")[0]!;
    expect(
      refuses(session, {
        a: "facilitate",
        with: C,
        card: cityCards(worldOf(session), "osaka")[0]!,
      }),
    ).toContain("same location");
    act(session, { a: "facilitate", with: B, card: tokyo });
    expect(gameOf(session).players[A]!.hand).toEqual([tokyo]);
  });

  test("the Runner discards a City card to go anywhere on the grid from a haven or supply center", () => {
    const session = withAbility("runner", (world) => give(world, A, cityCards(world, "cairo")));
    const card = gameOf(session).players[A]!.hand[0]!;
    act(session, { a: "run", card, to: city("denver") });
    expect(gameOf(session).players[A]!.location).toBe(city("denver"));
    const stranded = withAbility("runner", (world) => {
      world.game!.players[A]!.location = city("denver");
      give(world, A, cityCards(world, "cairo"));
    });
    expect(refuses(stranded, { a: "run", card, to: city("cairo") })).toContain(
      "haven or a supply center",
    );
  });

  test("the Foreman builds supply lines for 1 cube fewer", () => {
    const find = (world: World) =>
      pack.candidateEdges.find(
        (edge) =>
          edge.kind === "land" &&
          !hasEdge(world.campaign, edge.a, edge.b) &&
          checkEdge(world.campaign, edge.a, edge.b, "land") === null,
      )!;
    const session = withAbility("foreman", (world) => {
      world.game!.players[A]!.location = find(world).a;
      world.game!.players[A]!.supplies = 1;
    });
    const edge = find(worldOf(session));
    act(session, { a: "establishLine", to: edge.b });
    expect(hasEdge(worldOf(session).campaign, edge.a, edge.b)).toBe(true);
    expect(gameOf(session).players[A]!.supplies).toBe(0);
  });

  test("the Soldier leaving Hollow Men picks which card of the colour to discard, or keeps them and is exposed, and moves on either way", () => {
    const leaving = (cards: string[]) =>
      withAbility("soldier", (world) => {
        world.game!.players[A]!.location = city("cairo");
        world.game!.locations[city("cairo")]!.hollow = 2;
        give(
          world,
          A,
          cards.flatMap((name) => cityCards(world, name)),
        );
      });
    const at = (session: Parameters<typeof worldOf>[0]) => gameOf(session).players[A]!.location;

    const guarded = leaving(["baghdad", "riyadh", "london"]);
    act(guarded, { a: "drive", to: city("tripoli") });
    expect(at(guarded)).toBe(city("cairo"));
    const [, riyadh] = gameOf(guarded).players[A]!.hand;
    send(guarded, { type: "DECIDE", decide: { d: "guard", seat: A, card: riyadh! } });
    expect(character(worldOf(guarded), A).exposure).toBe(0);
    expect(gameOf(guarded).players[A]!.hand).not.toContain(riyadh);
    expect(gameOf(guarded).players[A]!.hand).toHaveLength(2);
    expect(at(guarded)).toBe(city("tripoli"));

    const brave = leaving(["baghdad"]);
    act(brave, { a: "drive", to: city("tripoli") });
    send(brave, { type: "DECIDE", decide: { d: "skip" } });
    expect(character(worldOf(brave), A).exposure).toBe(1);
    expect(gameOf(brave).players[A]!.hand).toHaveLength(1);
    expect(at(brave)).toBe(city("tripoli"));

    const caught = leaving(["london"]);
    act(caught, { a: "drive", to: city("tripoli") });
    expect(character(worldOf(caught), A).exposure).toBe(1);
    expect(at(caught)).toBe(city("tripoli"));
  });

  test("door 48's scars: Susceptible is exposed twice in an infested city, Fear of Needles may not Inoculate, Fear of Flying pays a card to shuttle", () => {
    const scarred = (scar: string, edit?: (world: World) => void) =>
      late((world) => {
        character(world, A).slots[1] = { kind: "scar", id: scar } as never;
        edit?.(world);
      });
    const exposures = (scar: string) => {
      const world = mutable(scarred(scar));
      world.campaign.locations[city("kinshasa")]!.infested = true;
      Object.assign(world.game!, { active: A });
      world.game!.players[A]!.location = city("kinshasa");
      character(world, A).exposureTrack = ["empty", "empty", "empty", "empty", "skull"];
      beginTurn(world);
      return character(world, A).exposure;
    };
    expect(exposures("susceptible")).toBe(2);
    expect(exposures("overcautious")).toBe(1);
    const needles = scarred("fearOfNeedles", (world) => {
      world.game!.players[A]!.location = city("cairo");
      world.game!.playerDiscard.push(...cityCards(world, "cairo"));
    });
    expect(
      refuses(needles, { a: "inoculate", card: cityCards(worldOf(needles), "cairo")[0]! }),
    ).toContain("Fear of Needles");
    const flying = scarred("fearOfFlying", (world) => {
      world.game!.players[A]!.location = city("haven-north-atlantic");
      give(world, A, cityCards(world, "tokyo"));
    });
    const to = city("haven-mediterranean");
    expect(refuses(flying, { a: "shuttle", to })).toContain("Fear of Flying");
    act(flying, { a: "shuttle", to, card: cityCards(worldOf(flying), "tokyo")[0]! });
    expect(gameOf(flying).players[A]!.location).toBe(to);
  });

  test("the Misinformation Specialist leads a Hollow Man to a neighbouring city holding 2 or fewer", () => {
    const session = withAbility("misinformationSpecialist", (world) => {
      world.game!.players[A]!.location = city("cairo");
      world.game!.locations[city("cairo")]!.hollow = 2;
      world.game!.locations[city("tripoli")]!.hollow = 3;
    });
    expect(refuses(session, { a: "misinform", to: city("tripoli") })).toBe(
      "That city already holds 3 Hollow Men",
    );
    const before = gameOf(session).locations[city("baghdad")]!.hollow;
    act(session, { a: "misinform", to: city("baghdad") });
    expect(gameOf(session).locations[city("cairo")]!.hollow).toBe(1);
    expect(gameOf(session).locations[city("baghdad")]!.hollow).toBe(before + 1);
  });

  test("the Rehab Nurse discards 2 cards to take a stored City card into hand", () => {
    const session = withAbility("rehabNurse", (world) => {
      give(world, A, cityCards(world, "cairo", 2));
      world.campaign.stored.player.push(cityCards(world, "london")[0]!);
    });
    const stored = cityCards(worldOf(session), "london")[0]!;
    act(session, { a: "rehab", discard: cityCards(worldOf(session), "cairo", 2), take: stored });
    expect(gameOf(session).players[A]!.hand).toContain(stored);
    expect(worldOf(session).campaign.stored.player).not.toContain(stored);
  });

  test("with the Jade lab found, an Epidemic removes 1 cube from the struck city instead of all", () => {
    const session = late((world, game) => {
      world.campaign.rules = world.campaign.rules.filter((rule) => rule !== "epidemicFromStorage");
      const epidemic = Object.values(world.campaign.playerCards).find(
        (card) => card.kind === "epidemic",
      )!.id;
      game.playerDeck.order = [
        epidemic,
        ...game.playerDeck.order.filter((card) => card !== epidemic),
      ];
      game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 10 }];
      stackInfection(world, []);
      const bottom = world.campaign.infectionCards[game.infectionDeck.order.at(-1)!] as unknown as {
        city: CityId;
      };
      game.locations[bottom.city]!.supplies = 3;
      game.drawsLeft = 2;
    }, "playing.draw");
    expect(breakthrough(worldOf(session).campaign, "jade")).toBe(true);
    const struck = (
      worldOf(session).campaign.infectionCards[
        gameOf(session).infectionDeck.order.at(-1)!
      ] as unknown as { city: CityId }
    ).city;
    send(session, { type: "DRAW" });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    expect(gameOf(session).locations[struck]!.supplies).toBe(2);
  });

  test("every ability the game defines is in the box from the start or unlocked by a Legacy card, package or door", () => {
    const unlocks = [...pack.legacyDeck, ...pack.seals].flatMap((source) => [
      ...source.unlocks,
      ...("reward" in source ? (source.reward ?? []) : []),
    ]);
    const offered = new Set([
      ...pack.startingAbilities,
      ...unlocks.flatMap((unlock) => (unlock.t === "ability" ? [unlock.ability] : [])),
    ]);
    expect([...offered].toSorted()).toEqual(pack.abilities.map((ability) => ability.id).toSorted());
  });
});

const inInfectStep = (edit?: (world: World) => void) =>
  late((world, game) => {
    game.actionsLeft = 0;
    game.drawsLeft = 0;
    game.infectionsLeft = pack.numbers.infectionRates[game.rateIndex]!;
    stackInfection(world, ["cairo", "lagos", "london"]);
    edit?.(world);
  }, "playing.infect");

test("One Quiet Night played before the first flip skips the Infect step it is played in", () => {
  let card = "" as CardId;
  const session = inInfectStep(
    (world) => (card = conjure(world, B, { kind: "event", event: "oneQuietNight" })),
  );
  const cubes = gameOf(session).locations[city("cairo")]!.supplies;
  send(session, { type: "PLAY", seat: B, card, play: { e: "oneQuietNight" } });
  expect(reject(worldOf(session), { type: "INFECT" })).not.toBeNull();
  passTurn(session);
  expect(phase(session)).toBe("playing.actions");
  expect(gameOf(session).active).toBe(B);
  expect(gameOf(session).locations[city("cairo")]!.supplies).toBe(cubes);
  expect(gameOf(session).skipInfection).toBe(false);
});

test("One Quiet Night played after a flip leaves this step alone and skips the next one", () => {
  let card = "" as CardId;
  const session = inInfectStep(
    (world) => (card = conjure(world, B, { kind: "event", event: "oneQuietNight" })),
  );
  send(session, { type: "INFECT" });
  const left = gameOf(session).infectionsLeft;
  send(session, { type: "PLAY", seat: B, card, play: { e: "oneQuietNight" } });
  expect(phase(session)).toBe("playing.infect");
  expect(gameOf(session).infectionsLeft).toBe(left);
  expect(gameOf(session).skipInfection).toBe(true);
});

test("Extended Time is refused once the action step is over, and the card stays in hand", () => {
  for (const at of ["playing.draw", "playing.infect"] as const) {
    let card = "" as CardId;
    const session = late((world, game) => {
      game.actionsLeft = 0;
      game.drawsLeft = at === "playing.draw" ? 2 : 0;
      game.infectionsLeft = at === "playing.infect" ? 2 : 0;
      card = conjure(world, A, { kind: "event", event: "extendedTime" });
    }, at);
    const command = { type: "PLAY", seat: A, card, play: { e: "extendedTime" } } as const;
    expect(reject(worldOf(session), command)).toContain("action step");
    session.dispatch(command);
    expect(gameOf(session).players[A]!.hand).toContain(card);
    expect(gameOf(session).actionsLeft).toBe(0);
  }
});

const mutable = (session: ReturnType<typeof late>) =>
  JSON.parse(JSON.stringify(worldOf(session))) as World;

test("Lake Baikal can only be joined to the grid from Utopia", () => {
  const partners = pack.candidateEdges
    .filter((edge) => edge.a === pack.sampleFrom || edge.b === pack.sampleFrom)
    .map((edge) => (edge.a === pack.sampleFrom ? edge.b : edge.a));
  expect(partners as string[]).toEqual(["utopia"]);
});

test("South America leaves the eastern Pacific haven hidden, and sighting the haven draws its sea route from Lima", () => {
  const world = newWorld(4);
  openSeal(world, { t: "package", id: 5 }, false);
  const { campaign } = world;
  expect(campaign.locations[city("haven-eastern-pacific")]!.revealed).toBe(false);
  openSeal(world, { t: "door", id: "60" }, false);
  expect(campaign.locations[city("haven-eastern-pacific")]!.revealed).toBe(true);
  expect(
    campaign.edges.some(
      (edge) =>
        edge.kind === "sea" && [edge.a, edge.b].toSorted().join() === "haven-eastern-pacific,lima",
    ),
  ).toBe(true);
});

test("opening a package, even by a perimeter report, opens the doors its report names", () => {
  const world = newWorld(4);
  openSeal(world, { t: "package", id: 1 }, false);
  openSeal(world, { t: "package", id: 2 }, true);
  expect(world.campaign.opened).toEqual([
    "package:1",
    "door:66",
    "door:J",
    "door:23",
    "door:L",
    "door:39",
    "package:2",
    "door:62",
    "door:53",
    "door:F",
    "door:14",
  ]);
  expect(world.campaign.forced).toEqual(["package:2"]);
});

test("the March perimeter report scratches its first box only while door 67 is sealed", () => {
  const [box] = pack.legacyDeck.find((card) => card.id === "03-01")!.unlocks;
  const sealed = newWorld(5);
  applyUnlock(sealed, box!);
  expect(sealed.campaign.scratched).toEqual(["03-01:1"]);
  const opened = newWorld(5);
  openSeal(opened, { t: "door", id: "67" }, false);
  applyUnlock(opened, box!);
  expect(opened.campaign.scratched).toEqual([]);
});

test("the first pawn at the eastern Pacific haven opens Package 6: 15 new cubes, one Lab card in hand and two in the discard pile", () => {
  const session = late((world, game) => {
    world.campaign.opened = world.campaign.opened.filter((key) => key !== "package:6");
    world.campaign.playerCards = Object.fromEntries(
      Object.entries(world.campaign.playerCards).filter(
        ([, card]) => card.kind !== "event" || card.event !== "portableAntiviralLab",
      ),
    );
    game.players[A]!.location = city("lima");
    world.campaign.edges.push({ a: city("lima"), b: city("haven-eastern-pacific"), kind: "sea" });
    world.campaign.locations[city("haven-eastern-pacific")]!.revealed = true;
  });
  const before = gameOf(session);
  act(session, { a: "drive", to: city("haven-eastern-pacific") });
  const labs = (ids: CardId[]) =>
    ids.filter((id) => {
      const card = worldOf(session).campaign.playerCards[id];
      return card?.kind === "event" && card.event === "portableAntiviralLab";
    });
  expect(worldOf(session).campaign.opened).toContain("package:6");
  expect(gameOf(session).stockpile).toBe(before.stockpile + 15);
  expect(labs(gameOf(session).players[A]!.hand)).toHaveLength(1);
  expect(labs(gameOf(session).playerDiscard)).toHaveLength(2);
});

test("the Pearl lab (door 22) opens on the first arrival at Lake Baikal only once Package 8 is open", () => {
  const reach = (package8: boolean) => {
    const session = late((world, game) => {
      world.campaign.opened = world.campaign.opened.filter(
        (key) => key !== "door:22" && (package8 || key !== "package:8"),
      );
      if (package8 && !world.campaign.opened.includes("package:8"))
        world.campaign.opened.push("package:8");
      game.players[A]!.location = city("seoul");
      world.campaign.locations[city("seoul")]!.revealed = true;
      world.campaign.locations[city("lake-baikal")]!.revealed = true;
      world.campaign.edges.push({ a: city("seoul"), b: city("lake-baikal"), kind: "land" });
    });
    act(session, { a: "drive", to: city("lake-baikal") });
    expect(gameOf(session).players[A]!.location).toBe(city("lake-baikal"));
    return worldOf(session).campaign.opened.includes("door:22");
  };
  expect(reach(false)).toBe(false);
  expect(reach(true)).toBe(true);
});

test("reconning East Asia places Jakarta's Player card in discard and Infection card at Game End", () => {
  const september = campaignAt(9, 7, {
    unexplored: ["package:3"],
    explore: [{ month: 8, seal: { t: "door", id: "52" } }],
  });
  const session = createGameSession({ seed: 7, save: september });
  const chars = Object.values(worldOf(session).campaign.characters).map((entry) => entry.id);
  send(session, {
    type: "START_GAME",
    seating: [
      { seat: A, character: chars[0]! },
      { seat: B, character: chars[1]! },
      { seat: C, character: chars[2]! },
    ],
  });
  send(session, { type: "AUTO_SUPPLY" });
  send(session, { type: "CONFIRM_SUPPLY", player: "host" as PlayerId, done: true });
  while (phase(session) === "setup.infect") send(session, { type: "INFECT" });
  send(session, { type: "CONFIRM_EVENTS" });
  expect(phase(session)).toBe("playing.actions");

  const save = structuredClone(toSave(session));
  const game = save.world.game!;
  // Seat 3 has neither Outrider nor Xenophobia, so East Asia's Recon costs the printed 5 unique black cards.
  const seat = C;
  game.active = seat;
  game.actionsLeft = 4;
  waitOn(save.world);
  const active = game.players[seat]!;
  active.location = city("kolkata");
  game.playerDiscard.push(...active.hand.splice(0));
  const fiveBlack = ["istanbul", "tripoli", "cairo", "baghdad", "riyadh"].map((id) => {
    const card = cityCards(save.world, id)[0]!;
    for (const other of game.seats)
      game.players[other]!.hand = game.players[other]!.hand.filter((entry) => entry !== card);
    game.playerDeck.order = game.playerDeck.order.filter((entry) => entry !== card);
    game.playerDiscard = game.playerDiscard.filter((entry) => entry !== card);
    save.world.campaign.stored.player = save.world.campaign.stored.player.filter(
      (entry) => entry !== card,
    );
    active.hand.push(card);
    return card;
  });
  // Keep playerDeck piles consistent with order after moving five cards to hand.
  game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 0 }];

  const live = createGameSession({ seed: 7, save });
  send(live, {
    type: "ACTION",
    seat,
    action: { a: "recon", route: "hidden:east-asia", cards: fiveBlack },
  });

  const world = worldOf(live);
  const jakartaPlayer = cityCards(world, "jakarta");
  const jakartaInfection = infectionCards(world, "jakarta");
  expect(jakartaPlayer).toHaveLength(1);
  expect(jakartaInfection).toHaveLength(1);
  expect(world.game!.playerDiscard).toContain(jakartaPlayer[0]!);
  expect(world.game!.gameEndArea).toContain(jakartaInfection[0]!);
  const card = world.campaign.playerCards[jakartaPlayer[0]!]!;
  expect(card.kind === "city" && card.search[0]?.result).toEqual({
    t: "companion",
    companion: "builder",
  });
  expect(cityCards(world, "utopia")).toHaveLength(1);
  expect(infectionCards(world, "utopia", 8)).toHaveLength(8);
  expect(violations(world, new Map())).toEqual([]);
});

test("parseSave repairs cities whose printed cards were omitted without resurrecting destroyed Infection cards or Door 21's Frankfurt", () => {
  const september = campaignAt(9, 7, { unexplored: ["package:3"] });
  // Purge a few city Infection cards to verify repair does not resurrect destroyed cards.
  for (const purged of ["cairo", "santiago", "tehran"]) {
    for (const cardId of infectionCards(september.world, purged, 99)) {
      delete september.world.campaign.infectionCards[cardId];
    }
  }
  const session = createGameSession({ seed: 7, save: september });
  const chars = Object.values(worldOf(session).campaign.characters).map((entry) => entry.id);
  send(session, {
    type: "START_GAME",
    seating: [
      { seat: A, character: chars[0]! },
      { seat: B, character: chars[1]! },
    ],
  });
  send(session, { type: "AUTO_SUPPLY" });
  send(session, { type: "CONFIRM_SUPPLY", player: "host" as PlayerId, done: true });
  while (phase(session) === "setup.infect") send(session, { type: "INFECT" });
  send(session, { type: "CONFIRM_EVENTS" });

  // Simulate a live campaign whose printed East Asia / Utopia cards were omitted before reconning East Asia.
  const broken = structuredClone(toSave(session));
  const omitted = new Set(
    pack.cities
      .filter((entry) => entry.region === "east-asia" || entry.id === city("utopia"))
      .map((entry) => entry.id),
  );
  for (const [id, card] of Object.entries(broken.world.campaign.playerCards))
    if (card.kind === "city" && omitted.has(card.city))
      delete broken.world.campaign.playerCards[id as CardId];
  for (const [id, card] of Object.entries(broken.world.campaign.infectionCards))
    if (card.kind === "city" && omitted.has(card.city))
      delete broken.world.campaign.infectionCards[id as CardId];
  openSeal(broken.world, { t: "package", id: 3 }, false, broken.world.game!.active);
  expect(broken.world.game!.connectedThisGame).toContain(city("jakarta"));

  const repaired = parseSave(broken);
  const jakartaPlayer = cityCards(repaired.world, "jakarta");
  const jakartaInfection = infectionCards(repaired.world, "jakarta");
  expect(jakartaPlayer).toHaveLength(1);
  expect(jakartaInfection).toHaveLength(1);
  expect(repaired.world.game!.playerDiscard).toContain(jakartaPlayer[0]!);
  expect(repaired.world.game!.gameEndArea).toContain(jakartaInfection[0]!);
  const jCard = repaired.world.campaign.playerCards[jakartaPlayer[0]!]!;
  expect(jCard.kind === "city" && jCard.search[0]?.result).toEqual({
    t: "companion",
    companion: "builder",
  });

  for (const entry of pack.cities.filter(
    (c) => c.region === "east-asia" && c.id !== city("jakarta"),
  )) {
    const p = cityCards(repaired.world, entry.id);
    const i = infectionCards(repaired.world, entry.id);
    expect(p).toHaveLength(1);
    expect(i).toHaveLength(1);
    expect(repaired.world.game!.playerDiscard).not.toContain(p[0]!);
    expect(repaired.world.game!.gameEndArea).not.toContain(i[0]!);
  }
  expect(cityCards(repaired.world, "utopia")).toHaveLength(1);
  expect(infectionCards(repaired.world, "utopia", 8)).toHaveLength(8);
  for (const purged of ["cairo", "santiago", "tehran"])
    expect(infectionCards(repaired.world, purged)).toHaveLength(0);
  expect(violations(repaired.world, new Map())).toEqual([]);

  // Connecting another East Asia city after repair puts its Player card in discard and Infection card at Game End.
  const next = structuredClone(repaired);
  const seat = next.world.game!.active;
  waitOn(next.world);
  next.world.game!.players[seat]!.location = city("jakarta");
  next.world.game!.players[seat]!.supplies = 4;
  const connected = createGameSession({ seed: 7, save: next });
  send(connected, { type: "ACTION", seat, action: { a: "chartLane", to: city("bangkok") } });
  const bangkokPlayer = cityCards(worldOf(connected), "bangkok")[0]!;
  const bangkokInfection = infectionCards(worldOf(connected), "bangkok")[0]!;
  expect(worldOf(connected).game!.playerDiscard).toContain(bangkokPlayer);
  expect(worldOf(connected).game!.gameEndArea).toContain(bangkokInfection);
  expect(violations(worldOf(connected), new Map())).toEqual([]);

  // A city already on the grid in setup.supply waits for setup to deal its cards instead of duplicating them.
  const setupBroken = campaignAt(9, 7, { unexplored: ["package:3"] });
  openSeal(setupBroken.world, { t: "package", id: 3 }, true);
  for (const [id, card] of Object.entries(setupBroken.world.campaign.playerCards))
    if (card.kind === "city" && omitted.has(card.city))
      delete setupBroken.world.campaign.playerCards[id as CardId];
  for (const [id, card] of Object.entries(setupBroken.world.campaign.infectionCards))
    if (card.kind === "city" && omitted.has(card.city))
      delete setupBroken.world.campaign.infectionCards[id as CardId];
  const setupSession = createGameSession({ seed: 7, save: setupBroken });
  send(setupSession, {
    type: "START_GAME",
    seating: [
      { seat: A, character: chars[0]! },
      { seat: B, character: chars[1]! },
    ],
  });
  const repairedSetup = parseSave(structuredClone(toSave(setupSession)));
  expect(repairedSetup.world.game!.playerDiscard).toEqual([]);
  expect(repairedSetup.world.game!.gameEndArea).toEqual([]);
  const resumedSetup = createGameSession({ seed: 7, save: repairedSetup });
  send(resumedSetup, { type: "AUTO_SUPPLY" });
  send(resumedSetup, { type: "CONFIRM_SUPPLY", player: "host" as PlayerId, done: true });
  while (phase(resumedSetup) === "setup.infect") send(resumedSetup, { type: "INFECT" });
  send(resumedSetup, { type: "CONFIRM_EVENTS" });
  expect(violations(worldOf(resumedSetup), new Map())).toEqual([]);

  // Door 21's destroyed Frankfurt keeps zero Player and Infection cards across parseSave.
  const destroyedSave = campaignAt(6);
  openSeal(destroyedSave.world, { t: "door", id: "21" }, true);
  const afterDestroy = parseSave(structuredClone(destroyedSave));
  expect(cityCards(afterDestroy.world, "frankfurt")).toHaveLength(0);
  expect(infectionCards(afterDestroy.world, "frankfurt")).toHaveLength(0);
  expect(violations(afterDestroy.world, new Map())).toEqual([]);
});

test("only the North America recon completes the January objective", () => {
  const counting = pack.reconRoutes
    .filter((route) => route.counts.includes("reconRegion"))
    .map((route) => route.id);
  expect(counting).toEqual(["north-america"]);
});

test("a stockpile bonus found during a game lands in that game, out of the reserve", () => {
  const world = mutable(late());
  const game = world.game!;
  const before = {
    stockpile: game.stockpile,
    reserve: game.reserve,
    bonus: world.campaign.stockpileBonus,
  };
  applyUnlock(world, { t: "stockpileBonus", amount: 15 });
  expect(game.stockpile).toBe(before.stockpile + 15);
  expect(game.reserve).toBe(before.reserve - 15);
  expect(world.campaign.stockpileBonus).toBe(before.bonus + 15);
});

test("a shelter stops the population loss from a fourth Hollow Man", () => {
  for (const shelter of [true, false]) {
    const world = mutable(late());
    const location = world.game!.locations[city("cairo")]!;
    Object.assign(location, { hollow: 3, shelter });
    const population = world.campaign.locations[city("cairo")]!.population;
    placeHollow(world, city("cairo"), infectionCards(world, "cairo")[0]!);
    expect(world.campaign.locations[city("cairo")]!.population).toBe(
      shelter ? population : population - 1,
    );
  }
});

test("running out of Hollow Men figures loses the game only once the September rule is in", () => {
  for (const withRule of [false, true]) {
    const world = mutable(late());
    world.campaign.rules = world.campaign.rules.filter((rule) => rule !== "hollowSetup");
    if (withRule) world.campaign.rules.push("hollowSetup");
    world.game!.pieces.hollow = 0;
    placeHollow(world, city("cairo"), infectionCards(world, "cairo")[0]!);
    expect(world.game!.outcome?.won).toBe(withRule ? false : undefined);
  }
});

test("the December finale cards wait until after Step 4 spending and the second December loss reads the deck to the end", () => {
  const world = campaignAt(12).world;
  const finaleStart = pack.legacyDeck.findIndex((card) => card.id === "12-05");
  world.campaign.legacyIndex = finaleStart;
  world.campaign.legacyHalt = { kind: "finale", month: 12 };
  world.campaign.attempt = 2;
  // Step 2 (gameEnd) must not read 12-05..12-13 before Step 4 spending finishes.
  readLegacy(world, "gameEnd", false);
  expect(world.campaign.legacyIndex).toBe(finaleStart);
  // First attempt loss in December does not read the finale either.
  world.campaign.attempt = 1;
  readLegacy(world, "finale", false);
  expect(world.campaign.legacyIndex).toBe(finaleStart);
  // Second December loss (after Step 4) reads down to the last card without queuing Unboxing briefing entries.
  world.campaign.attempt = 2;
  readLegacy(world, "finale", false);
  expect(world.campaign.legacyIndex).toBe(pack.legacyDeck.length);
  expect(world.campaign.legacyHalt).toBeNull();
  expect(world.campaign.briefing).toEqual([]);
});

test("finishing December Step 4 spending includes December's result and final population purchases in the score", () => {
  const session = createGameSession({
    seed: 1,
    save: finishedCampaign({
      delivered: true,
      earlyWins: 8,
      lateWins: 2,
      forsaken: 2,
      atUpkeep: true,
    }),
  });
  expect(phase(session)).toBe("upkeep");
  const before = score(worldOf(session).campaign);
  const forsakenCity = pack.cities.find(
    (entry) =>
      entry.kind === "city" &&
      grid(worldOf(session).campaign).has(entry.id) &&
      worldOf(session).campaign.locations[entry.id]!.population === 0,
  )!;
  send(session, { type: "PURCHASE", purchase: { t: "restore", city: forsakenCity.id } });
  send(session, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
  expect(phase(session)).toBe("finished");
  const after = worldOf(session).campaign;
  expect(after.legacyIndex).toBe(pack.legacyDeck.length);
  expect(after.briefing).toEqual([]);
  // Restoring a forsaken city (+1 pop, +5 penalty removed = +6) plus December's result.
  const finalScore = score(after);
  expect(finalScore.population).toBe(before.population + 1);
  expect(finalScore.forsaken).toBe(before.forsaken + 5);
  expect(after.results.some((entry) => entry.month === 12)).toBe(true);
});

test("the final score counts population on the grid only", () => {
  const { campaign } = mutable(late());
  const onGrid = grid(campaign);
  const expected = [...onGrid].reduce((sum, id) => sum + campaign.locations[id]!.population, 0);
  expect(score(campaign).population).toBe(expected);
  const off = pack.cities.find((entry) => !onGrid.has(entry.id))!;
  Object.assign(campaign.locations[off.id]!, { revealed: true, population: 5 });
  expect(score(campaign).population).toBe(expected);
});

test("free ability units are spent at setup on abilities only, and what is left is lost once the supplies go out", () => {
  const save = campaignAt(10);
  save.world.campaign.freeAbilityUnits = 2;
  save.world.campaign.abilitiesForSale = ["scout"];
  const session = createGameSession({ seed: 3, save });
  const cast = Object.values(worldOf(session).campaign.characters).slice(0, 3);
  session.dispatch({
    type: "START_GAME",
    seating: cast.map((entry, index) => ({ seat: [A, B, C][index]!, character: entry.id })),
  });
  expect(phase(session)).toBe("setup.supply");
  const onGrid = [...grid(worldOf(session).campaign)];
  expect(
    reject(worldOf(session), {
      type: "PURCHASE",
      purchase: { t: "population", city: onGrid[5]!, steps: 1 },
    }),
  ).toBe("Not in the spending step");
  send(session, {
    type: "PURCHASE",
    purchase: { t: "ability", ability: "scout", character: cast[2]!.id, slot: 3 },
  });
  expect(worldOf(session).campaign.characters[cast[2]!.id]!.slots[3]).toEqual({
    kind: "ability",
    id: "scout",
  });
  expect(worldOf(session).campaign.freeAbilityUnits).toBe(0);

  const unspent = createGameSession({ seed: 3, save: { ...save, world: { ...save.world } } });
  unspent.dispatch({
    type: "START_GAME",
    seating: cast.map((entry, index) => ({ seat: [A, B, C][index]!, character: entry.id })),
  });
  send(unspent, { type: "AUTO_SUPPLY" });
  send(unspent, { type: "CONFIRM_SUPPLY", player: "host" as PlayerId, done: true });
  expect(worldOf(unspent).campaign.freeAbilityUnits).toBe(0);
});

test("Utopia forced open at December setup puts its Infection cards in the discard pile", () => {
  const world = mutable(late());
  world.campaign.forced.push("package:8");
  world.campaign.attempt = 1;
  setupInfection(world);
  const cards = infectionCards(world, "utopia", 9);
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) {
    expect(world.game!.infectionDeck.order).not.toContain(card);
    expect(world.game!.infectionDiscard).toContain(card);
  }
});

test("before setup builds the Infection deck, the insights show the deck and discard pile it will build", () => {
  const world = mutable(late());
  world.campaign.forced.push("package:8");
  world.campaign.attempt = 1;
  const game = world.game!;
  game.turn = 0;
  game.infectionDeck = { order: [], strata: [] };
  game.infectionDiscard = [];
  const before = insights(world)!.infection;
  setupInfection(world);
  game.infectionsLeft = 0;
  const after = insights(world)!.infection;
  expect(before.strata.map((stratum) => stratum.cards)).toEqual(
    after.strata.map((stratum) => stratum.cards),
  );
  expect(before.discard).toEqual(after.discard);
});

test("Triangulate needs towers in blue, yellow and black, and a red tower does not stand in", () => {
  const scene = (third: string) =>
    late((world, game) => {
      world.campaign.objectives = ["triangulate"];
      world.campaign.required = 1;
      for (const location of Object.values(game.locations)) location.tower = false;
      game.locations[city("london")]!.tower = true;
      game.locations[city("lagos")]!.tower = true;
      game.players[A]!.location = city(third);
      game.players[A]!.supplies = 2;
    });
  const red = scene("shanghai");
  act(red, { a: "buildTower" });
  expect(gameOf(red).progress.triangulate).toBe(2);
  expect(gameOf(red).outcome).toBeNull();
  const black = scene("cairo");
  act(black, { a: "buildTower" });
  expect(gameOf(black).completed).toContain("triangulate");
  expect(worldOf(black).campaign.opened).toContain("door:35");
});

test("a lost early attempt carries completed objectives and Plan steps, not partial progress", () => {
  const world = mutable(late());
  const { campaign } = world;
  const game = world.game!;
  campaign.month = 10;
  campaign.attempt = 1;
  game.outcome = { won: false, reason: "test" };
  game.upkeep = {
    units: 0,
    populationChanges: [],
    summary: [],
    summaryDone: [],
    bought: [],
    done: [],
  };
  game.completed = ["reconEastAsia"];
  game.progress = { reconEastAsia: 1, defect: 2, plan: 2 };
  closeGame(world);
  expect(campaign.attempt as number).toBe(2);
  expect(campaign.carriedProgress).toEqual({ reconEastAsia: 1, plan: 2 });
});

test("a recon objective for a region already reconned counts as complete", () => {
  const save = campaignAt(10);
  const { campaign } = save.world;
  campaign.objectives = ["buildCenters", "reconRegion"];
  campaign.required = 2;
  expect(campaign.opened).toContain("package:1");
  const session = createGameSession({ seed: 3, save });
  const cast = Object.values(worldOf(session).campaign.characters).slice(0, 3);
  session.dispatch({
    type: "START_GAME",
    seating: cast.map((entry, index) => ({ seat: [A, B, C][index]!, character: entry.id })),
  });
  expect(gameOf(session).waived).toEqual([]);
  expect(gameOf(session).completed).toEqual(["reconRegion"]);
  const world = JSON.parse(JSON.stringify(worldOf(session))) as World;
  world.campaign.objectives = ["buildCenters", "reconRegion"];
  world.game!.progress.buildCenters = 2;
  bump(world, "buildCenters");
  expect(world.game!.outcome).toMatchObject({ won: true });
});

test("Data Transfer offers every pair of cards, not only the first in each hand", () => {
  const session = late((world) => {
    give(world, A, cityCards(world, "cairo", 2));
    give(world, B, [...cityCards(world, "lagos", 2), ...cityCards(world, "london")]);
    conjure(world, A, { kind: "event", event: "dataTransfer" });
  });
  const swaps = legalPlays(worldOf(session)).filter((option) => option.play.e === "dataTransfer");
  expect(swaps).toHaveLength(2 * 3);
});

test("an Epidemic waits for a Resilient Population holder before the discard pile is reshuffled", () => {
  let card = "" as CardId;
  const session = late((world, game) => {
    card = conjure(world, B, { kind: "event", event: "resilientPopulation" });
    const epidemic = Object.values(world.campaign.playerCards).find(
      (entry) => entry.kind === "epidemic",
    )!.id;
    give(world, A, [epidemic]);
    game.players[A]!.hand = game.players[A]!.hand.filter((id) => id !== epidemic);
    game.playerDeck.order.unshift(epidemic);
    game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 1 }];
    game.drawsLeft = 2;
  }, "playing.draw");
  send(session, { type: "DRAW" });
  send(session, { type: "DECIDE", decide: { d: "skip" } });
  send(session, { type: "DECIDE", decide: { d: "skip" } });
  const struck = gameOf(session).infectionDiscard.at(-1)!;
  expect(pendingOf(worldOf(session))[0]).toEqual({ t: "intensify" });
  expect(reject(worldOf(session), { type: "DRAW" })).not.toBeNull();
  send(session, {
    type: "PLAY",
    seat: B,
    card,
    play: { e: "resilientPopulation", cards: [struck] },
  });
  expect(pendingOf(worldOf(session))).toEqual([]);
  expect(gameOf(session).infectionDiscard).toEqual([]);
  expect(gameOf(session).gameEndArea).toContain(struck);
  expect(gameOf(session).infectionDeck.order).not.toContain(struck);
});

test("passing on that pause reshuffles the discard pile onto the deck", () => {
  const session = late((world, game) => {
    conjure(world, B, { kind: "event", event: "resilientPopulation" });
    game.infectionDiscard = game.infectionDeck.order.splice(0, 3);
    game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
    waitOn(world, { t: "intensify" });
  });
  const waiting = [...gameOf(session).infectionDiscard];
  send(session, { type: "DECIDE", decide: { d: "skip" } });
  expect(gameOf(session).infectionDiscard).toEqual([]);
  expect(gameOf(session).infectionDeck.order.slice(0, 3).toSorted()).toEqual(waiting.toSorted());
});

test("cubes can be delivered, picked up and transferred in any number, not only one or all", () => {
  const session = late((_, game) => {
    game.players[A]!.supplies = 3;
    game.players[B]!.supplies = 2;
    game.players[B]!.location = game.players[A]!.location;
    game.locations[game.players[A]!.location]!.supplies = 3;
  });
  const offered = legalActions(worldOf(session), A);
  const counts = (pick: (action: Action) => number | null) =>
    offered.flatMap((action) => pick(action) ?? []).toSorted();
  expect(counts((action) => (action.a === "deliver" && !action.to ? action.count : null))).toEqual([
    1, 2, 3,
  ]);
  expect(counts((action) => (action.a === "pickUp" ? action.count : null))).toEqual([1, 2, 3]);
  expect(
    counts((action) =>
      action.a === "transfer" && action.give && action.with === B ? action.count : null,
    ),
  ).toEqual([1, 2, 3]);
  expect(
    counts((action) =>
      action.a === "transfer" && !action.give && action.with === B ? action.count : null,
    ),
  ).toEqual([1, 2]);
});

test("deliveries in a row to one place are one action, and any other action between them starts another", () => {
  const session = late((_, game) => void (game.players[A]!.supplies = 4));
  const before = gameOf(session).actionsLeft;
  act(session, { a: "deliver", count: 1 });
  act(session, { a: "deliver", count: 2 });
  expect(gameOf(session).actionsLeft).toBe(before - 1);
  act(session, { a: "pickUp", count: 1 });
  act(session, { a: "deliver", count: 1 });
  expect(gameOf(session).actionsLeft).toBe(before - 2);
});

test("a supply center build offers each set of cards that wastes none, so the player picks what to keep", () => {
  const session = late((world, game) => {
    game.players[A]!.location = city("cairo");
    game.locations[city("cairo")]!.center = false;
    give(world, A, [
      ...cityCards(world, "cairo", 2),
      ...cityCards(world, "tripoli", 2),
      ...cityCards(world, "istanbul", 2),
    ]);
  });
  const builds = legalActions(worldOf(session), A).filter((action) => action.a === "buildCenter");
  const kept = builds.map((action) => {
    const paid = new Set(action.a === "buildCenter" ? action.cards : []);
    const left = gameOf(session).players[A]!.hand.find((card) => !paid.has(card))!;
    const card = worldOf(session).campaign.playerCards[left]!;
    return card.kind === "city" ? card.city : "";
  });
  expect(kept.toSorted() as string[]).toEqual(["cairo", "istanbul", "tripoli"]);
  for (const build of builds) expect(refuses(session, build)).toBeNull();
});

test("Resilient Population can set aside two discarded Infection cards of one city", () => {
  const session = late((world, game) => {
    conjure(world, A, { kind: "event", event: "resilientPopulation" });
    const wanted = infectionCards(world, "cairo", 2);
    game.infectionDeck.order = game.infectionDeck.order.filter((card) => !wanted.includes(card));
    game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
    game.infectionDiscard = [...wanted, ...infectionCards(world, "lagos", 1)];
  });
  const world = worldOf(session);
  const cairo = infectionCards(world, "cairo", 2);
  const pairs = legalPlays(world).filter(
    (option) => option.play.e === "resilientPopulation" && option.play.cards.length === 2,
  );
  expect(
    pairs.map((option) => (option.play.e === "resilientPopulation" ? option.play.cards : [])),
  ).toEqual([cairo]);
  send(session, { type: "PLAY", ...pairs[0]! });
  expect(gameOf(session).gameEndArea).toEqual(expect.arrayContaining(cairo));
  expect(gameOf(session).infectionDiscard).toHaveLength(1);
});

test("setup says how many cubes are left when a placement asks for more", () => {
  const save = campaignAt(10);
  const session = createGameSession({ seed: 3, save });
  const cast = Object.values(worldOf(session).campaign.characters).slice(0, 3);
  session.dispatch({
    type: "START_GAME",
    seating: cast.map((entry, index) => ({ seat: [A, B, C][index]!, character: entry.id })),
  });
  const left = gameOf(session).stockpile;
  const target = [...grid(worldOf(session).campaign)][3]!;
  expect(reject(worldOf(session), { type: "PLACE_SUPPLY", city: target, count: left + 1 })).toBe(
    `Only ${left} cubes are left to place`,
  );
});

test("infection odds leave out forsaken cities, whose cards are set aside and replaced", () => {
  const session = late((world) => {
    if (!world.campaign.rules.includes("forsaken")) world.campaign.rules.push("forsaken");
    world.campaign.locations[city("cairo")]!.population = 0;
    stackInfection(world, ["cairo", "lagos", "london"]);
  });
  const odds = insights(worldOf(session))!.infection.odds;
  expect(odds[city("cairo")]).toBeUndefined();
  expect(odds[city("lagos")]).toBe(1);
  expect(odds[city("london")]).toBe(1);
});

test("a Courier may deliver any number of cubes to a neighbouring city", () => {
  const session = late((world, game) => {
    character(world, A).slots[1] = { kind: "ability", id: "courier" };
    game.players[A]!.supplies = 3;
  });
  const next = legalActions(worldOf(session), A).flatMap((action) =>
    action.a === "deliver" && action.to ? [action] : [],
  );
  const first = next[0]!.to;
  expect(
    next
      .filter((action) => action.to === first)
      .map((action) => action.count)
      .toSorted(),
  ).toEqual([1, 2, 3]);
});

test("Open Waters charts a free lane from the active player's port, each port offered once", () => {
  let card = "" as CardId;
  const session = late((world) => {
    card = conjure(world, B, { kind: "event", event: "expeditionaryVoyage" });
    const port = pack.candidateEdges.find(
      (edge) =>
        edge.kind === "sea" && checkEdge(world.campaign, edge.a, edge.b, "sea", true) === null,
    )!;
    world.game!.players[A]!.location = port.a;
  });
  const here = gameOf(session).players[A]!.location;
  const targets = legalPlays(worldOf(session)).flatMap((option) =>
    option.play.e === "expeditionaryVoyage" ? [option.play.to] : [],
  );
  expect(targets.length).toBeGreaterThan(0);
  expect(new Set(targets).size).toBe(targets.length);
  send(session, {
    type: "PLAY",
    seat: B,
    card,
    play: { e: "expeditionaryVoyage", to: targets[0]! },
  });
  expect(hasEdge(worldOf(session).campaign, here, targets[0]!)).toBe(true);
});

test("the Sanitation Officer may discard any two cards to salvage, not only the first two", () => {
  const session = late((world, game) => {
    character(world, A).job = "sanitationOfficer";
    give(world, A, [
      ...cityCards(world, "cairo", 1),
      ...cityCards(world, "lagos", 1),
      ...cityCards(world, "london", 1),
    ]);
    game.playerDiscard.push(...cityCards(world, "tripoli", 1));
    game.playerDeck.order = game.playerDeck.order.filter(
      (card) => !game.playerDiscard.includes(card),
    );
    game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 0 }];
  });
  const pairs = legalActions(worldOf(session), A).flatMap((action) =>
    action.a === "salvage" ? [action.discard.toSorted().join("+")] : [],
  );
  expect(new Set(pairs).size).toBe(3);
});

test("the Captain and the Runner may discard any City card, not only the first in hand", () => {
  const session = late((world, game) => {
    character(world, A).job = "captain";
    character(world, A).slots[1] = { kind: "ability", id: "runner" };
    give(world, A, [...cityCards(world, "cairo", 1), ...cityCards(world, "lagos", 1)]);
    game.players[A]!.location = city("haven-mediterranean");
  });
  const offered = legalActions(worldOf(session), A);
  const cards = (kind: "captainSail" | "run") =>
    new Set(offered.flatMap((action) => (action.a === kind ? [action.card] : []))).size;
  expect(cards("captainSail")).toBe(2);
  expect(cards("run")).toBe(2);
});

describe("drawing connections: what a line may not cross", () => {
  const fresh = () => newCampaign(4);
  const reveal = (campaign: World["campaign"], ids: string[]) => {
    for (const id of ids) campaign.locations[city(id)]!.revealed = true;
  };

  test("a supply line may not run over water: the generated pairs leave out lines that would", () => {
    for (const [a, b] of [
      ["istanbul", "lagos"],
      ["jacksonville", "buenos-aires"],
      ["jacksonville", "san-francisco"],
      ["kinshasa", "antananarivo"],
    ])
      expect(isCandidate(city(a!), city(b!), "land")).toBe(false);
    for (const [a, b] of [
      ["washington", "chicago"],
      ["cairo", "khartoum"],
      ["sao-paulo", "buenos-aires"],
    ])
      expect(isCandidate(city(a!), city(b!), "land")).toBe(true);
  });

  test("a supply line may not cross unexplored map, and may once that ground is revealed", () => {
    const campaign = fresh();
    expect(passage(city("cairo"), city("lagos"), "land").through as string[]).toContain("khartoum");
    expect(checkEdge(campaign, city("cairo"), city("lagos"), "land")).toBe(
      "It would cross unexplored map",
    );
    reveal(campaign, passage(city("cairo"), city("lagos"), "land").through);
    expect(checkEdge(campaign, city("cairo"), city("lagos"), "land")).toBeNull();
  });

  test("a supply line may not cross another supply line, and may share a city with one", () => {
    const campaign = fresh();
    reveal(
      campaign,
      pack.cities.map((entry) => entry.id),
    );
    campaign.edges.push({ a: city("cairo"), b: city("lagos"), kind: "land" });
    expect(checkEdge(campaign, city("tripoli"), city("khartoum"), "land")).toBe(
      "It would cross another supply line",
    );
    expect(checkEdge(campaign, city("cairo"), city("khartoum"), "land")).toBeNull();
  });

  test("a supply line may not end at a haven or pass over another city", () => {
    const campaign = fresh();
    reveal(
      campaign,
      pack.cities.map((entry) => entry.id),
    );
    expect(checkEdge(campaign, city("lagos"), city("haven-north-atlantic"), "land")).toBe(
      "Supply lines join cities",
    );
    expect(checkEdge(campaign, city("cairo"), city("dar-es-salaam"), "land")).toContain(
      "No land route",
    );
  });

  test("a sea lane may not cross another sea lane", () => {
    const campaign = fresh();
    expect(isCandidate(city("washington"), city("lagos"), "sea")).toBe(true);
    expect(checkEdge(campaign, city("washington"), city("lagos"), "sea")).toBe(
      "It would cross another sea lane",
    );
    const crossed = (edge: { a: string; b: string }) =>
      segmentsCross(
        pack.positions[city("washington")]!,
        pack.positions[city("lagos")]!,
        pack.positions[city(edge.a)]!,
        pack.positions[city(edge.b)]!,
      );
    campaign.edges = campaign.edges.filter((edge) => !crossed(edge));
    expect(checkEdge(campaign, city("washington"), city("lagos"), "sea")).toBeNull();
  });

  test("a sea lane may cross one printed red line, and Expeditionary Voyage lifts only that limit", () => {
    const campaign = fresh();
    reveal(
      campaign,
      pack.cities.map((entry) => entry.id),
    );
    // Land lines put the two ports on the grid without adding any sea lane to cross.
    campaign.edges.push(
      { a: city("lagos"), b: city("dar-es-salaam"), kind: "land" },
      { a: city("lagos"), b: city("bangkok"), kind: "land" },
    );
    // Door 65's line runs down the Somali coast, between Dar es Salaam and the Indian Ocean haven.
    expect(passage(city("dar-es-salaam"), city("haven-indian-ocean"), "sea").redLines).toBe(1);
    expect(
      checkEdge(campaign, city("dar-es-salaam"), city("haven-indian-ocean"), "sea"),
    ).toBeNull();
    // Bangkok to the Coral Sea crosses door 63's diagonal and door 59's line north of the haven.
    expect(passage(city("bangkok"), city("haven-coral-sea"), "sea").redLines).toBe(2);
    expect(checkEdge(campaign, city("bangkok"), city("haven-coral-sea"), "sea")).toBe(
      "A sea lane may cross only one red line",
    );
    expect(checkEdge(campaign, city("bangkok"), city("haven-coral-sea"), "sea", true)).toBeNull();
  });

  test("a lane round Cape Horn crosses the Drake Passage line printed on the board", () => {
    expect(passage(city("lima"), city("lagos"), "sea").redLines).toBe(1);
  });

  test("a sea lane may not cross unexplored map either", () => {
    const campaign = fresh();
    campaign.locations[city("antananarivo")]!.revealed = true;
    expect(checkEdge(campaign, city("lagos"), city("antananarivo"), "sea")).toBe(
      "It would cross unexplored map",
    );
  });

  test("no supply line crosses Central Asia, which no map sticker ever covers", () => {
    const campaign = fresh();
    reveal(
      campaign,
      pack.cities.map((entry) => entry.id),
    );
    campaign.edges.push({ a: city("istanbul"), b: city("moscow"), kind: "land" });
    expect(checkEdge(campaign, city("moscow"), city("delhi"), "land")).toBe(
      "It would cross unexplored map",
    );
    expect(checkEdge(campaign, city("moscow"), city("tehran"), "land")).not.toBe(
      "It would cross unexplored map",
    );
  });

  test("the Bay of Bengal stays dark until South East Asia is revealed, as the printed board leaves it", () => {
    const campaign = fresh();
    reveal(
      campaign,
      pack.cities.filter((entry) => entry.region !== "east-asia").map((entry) => entry.id),
    );
    campaign.edges.push({ a: city("lagos"), b: city("antananarivo"), kind: "land" });
    expect(checkEdge(campaign, city("antananarivo"), city("kolkata"), "sea")).toBe(
      "It would cross unexplored map",
    );
    reveal(campaign, ["jakarta"]);
    expect(checkEdge(campaign, city("antananarivo"), city("kolkata"), "sea")).toBeNull();
  });

  test("sea lanes can sail around peninsulas and straits to reach ports across at most one red line", () => {
    const campaign = fresh();
    reveal(
      campaign,
      pack.cities.map((entry) => entry.id),
    );
    campaign.edges.push(
      { a: city("lagos"), b: city("kolkata"), kind: "land" },
      { a: city("lagos"), b: city("bangkok"), kind: "land" },
      { a: city("lagos"), b: city("lima"), kind: "land" },
      { a: city("lagos"), b: city("st-petersburg"), kind: "land" },
    );
    for (const [from, to, reds] of [
      ["kolkata", "manila", 1],
      ["kolkata", "hong-kong", 1],
      ["kolkata", "ho-chi-minh-city", 1],
      ["kolkata", "new-mumbai", 0],
      ["bangkok", "ho-chi-minh-city", 1],
      ["bangkok", "manila", 1],
      ["bangkok", "hong-kong", 1],
      ["lima", "buenos-aires", 1],
      ["st-petersburg", "haven-north-atlantic", 0],
    ] as const) {
      expect(passage(city(from), city(to), "sea").redLines).toBe(reds);
      expect(checkEdge(campaign, city(from), city(to), "sea")).toBeNull();
    }
    // Door 56 crosses the Taiwan Strait from China's coast, so Kolkata to Shanghai crosses Door 63 and Door 56.
    expect(passage(city("kolkata"), city("shanghai"), "sea").redLines).toBe(2);
    expect(checkEdge(campaign, city("kolkata"), city("shanghai"), "sea")).toBe(
      "A sea lane may cross only one red line",
    );
    expect(checkEdge(campaign, city("kolkata"), city("shanghai"), "sea", true)).toBeNull();
    // Dar es Salaam and Antananarivo join straight across the Mozambique Channel once Africa opens.
    const africaOnly = fresh();
    reveal(
      africaOnly,
      pack.cities.filter((entry) => entry.region === "africa").map((entry) => entry.id),
    );
    africaOnly.edges.push({ a: city("lagos"), b: city("dar-es-salaam"), kind: "land" });
    expect(passage(city("dar-es-salaam"), city("antananarivo"), "sea").redLines).toBe(0);
    expect(checkEdge(africaOnly, city("dar-es-salaam"), city("antananarivo"), "sea")).toBeNull();
  });

  test("uncharted northern and western-Australian seas stay closed to sea lanes", () => {
    // No Northwest Passage over northern Canada; New York to San Francisco must round Cape Horn (>1 red line).
    expect(passage(city("new-york"), city("san-francisco"), "sea").redLines).toBeGreaterThan(1);
    // No route south of Western Australia bypassing Door 63 and Door 59.
    expect(passage(city("jakarta"), city("wellington"), "sea").redLines).toBe(2);
    // Suez remains closed.
    expect(isCandidate(city("cairo"), city("new-mumbai"), "sea")).toBe(false);
  });

  test("every city can still be joined to something", () => {
    for (const entry of pack.cities)
      expect(pack.candidateEdges.some((edge) => edge.a === entry.id || edge.b === entry.id)).toBe(
        true,
      );
  });
});

test("a character cannot take a scar it already carries", () => {
  const session = late((world) => {
    world.campaign.scars = ["insomniac", "xenophobia"];
    character(world, A).slots[0] = { kind: "scar", id: "insomniac" };
    waitOn(world, { t: "scar", seat: A, at: null });
  });
  expect(
    reject(worldOf(session), {
      type: "DECIDE",
      decide: { d: "scar", scar: "insomniac", target: 1 },
    }),
  ).toBe("This character already carries that scar");
  send(session, { type: "DECIDE", decide: { d: "scar", scar: "xenophobia", target: 1 } });
  expect(character(worldOf(session), A).slots[1]).toEqual({ kind: "scar", id: "xenophobia" });
});

const epidemicOnTop = (world: World, game: World["game"] & object) => {
  const epidemic = Object.values(world.campaign.playerCards).find(
    (entry) => entry.kind === "epidemic",
  )!.id;
  game.playerDeck.order = [epidemic, ...game.playerDeck.order.filter((id) => id !== epidemic)];
  game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 1 }];
  game.drawsLeft = 2;
};
const improve = (world: World, id: string, improvement: "wellStocked" | "lockdown") => {
  const card = world.campaign.infectionCards[infectionCards(world, id)[0]!]!;
  if (card.kind === "city") card.improvement = improvement;
  return card.id;
};
const onBottom = (game: World["game"] & object, card: CardId) => {
  game.infectionDeck.order = [...game.infectionDeck.order.filter((id) => id !== card), card];
  game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
  game.infectionDiscard = game.infectionDiscard.filter((id) => id !== card);
};

test("a draw that cannot be made loses the game", () => {
  const session = late((_, game) => {
    game.playerDeck.order = game.playerDeck.order.slice(0, 1);
    game.playerDeck.piles = [{ size: 1, epidemics: 0 }];
    game.drawsLeft = 2;
  }, "playing.draw");
  send(session, { type: "DRAW" });
  session.dispatch({ type: "DRAW" });
  expect(gameOf(session).outcome).toEqual({ won: false, reason: "The Player deck ran out" });
});

test("Cautious Approach and Monitor need 4 Player cards left to reveal", () => {
  const session = late((world, game) => {
    conjure(world, A, { kind: "event", event: "cautiousApproach" });
    game.locations[game.players[A]!.location]!.tower = true;
    game.playerDeck.order = game.playerDeck.order.slice(0, 3);
    game.playerDeck.piles = [{ size: 3, epidemics: 0 }];
  });
  expect(legalPlays(worldOf(session)).some((option) => option.play.e === "cautiousApproach")).toBe(
    false,
  );
  expect(refuses(session, { a: "monitor", frequency: 0 })).toBe(
    "Fewer than 4 Player cards are left",
  );
});

test("an Epidemic respects the improvement on the card it strikes with", () => {
  const session = late((world, game) => {
    epidemicOnTop(world, game);
    onBottom(game, improve(world, "cairo", "wellStocked"));
    game.locations[city("cairo")]!.supplies = 3;
  }, "playing.draw");
  send(session, { type: "DRAW" });
  send(session, { type: "DECIDE", decide: { d: "skip" } });
  send(session, { type: "DECIDE", decide: { d: "skip" } });
  expect(gameOf(session).locations[city("cairo")]!.supplies).toBe(3);
});

test("an Epidemic waits before the reshuffle when a Lockdown card is in the discard pile", () => {
  let card = "" as CardId;
  const session = late((world, game) => {
    epidemicOnTop(world, game);
    card = improve(world, "cairo", "lockdown");
    onBottom(game, card);
    give(world, B, cityCards(world, "tokyo", 1));
  }, "playing.draw");
  send(session, { type: "DRAW" });
  send(session, { type: "DECIDE", decide: { d: "skip" } });
  send(session, { type: "DECIDE", decide: { d: "skip" } });
  expect(pendingOf(worldOf(session))[0]).toEqual({ t: "intensify" });
  const seat = gameOf(session).seats.find(
    (other) => gameOf(session).players[other]!.hand.length > 0,
  )!;
  send(session, { type: "LOCKDOWN", card, seat, pay: gameOf(session).players[seat]!.hand[0]! });
  expect(worldOf(session).campaign.infectionCards[card]).toBeUndefined();
  send(session, { type: "DECIDE", decide: { d: "skip" } });
  expect(pendingOf(worldOf(session))).toEqual([]);
});

test("no other Event may be played while a drawn card is still being resolved", () => {
  const session = late((world) => {
    conjure(world, A, { kind: "event", event: "strategicReserves" });
    waitOn(world, { t: "shield", city: city("cairo"), color: "black" });
  });
  const card = gameOf(session).players[A]!.hand.at(-1)!;
  expect(
    reject(worldOf(session), { type: "PLAY", seat: A, card, play: { e: "strategicReserves" } }),
  ).toBe("Resolve the card that was just drawn first");
});

test("the Carrier scar covers another scar only when no empty slot or ability is left", () => {
  const session = late((world, game) => {
    if (!world.campaign.rules.includes("carrier")) world.campaign.rules.push("carrier");
    world.campaign.locations[pack.sampleFrom]!.revealed = true;
    game.players[A]!.location = pack.sampleFrom;
    Object.assign(character(world, A), { exposureTrack: ["scar", "empty", "skull"], exposure: 0 });
    character(world, A).slots = [
      { kind: "scar", id: "insomniac" },
      { kind: "scar", id: "xenophobia" },
      { kind: "scar", id: "exhausted" },
      null,
    ];
  });
  act(session, { a: "selfInject" });
  const slots = character(worldOf(session), A).slots;
  expect(slots[3]).toEqual({ kind: "scar", id: "carrier" });
  expect(slots.filter((slot) => slot?.id === "carrier")).toHaveLength(2);
  expect(slots.filter((slot) => slot?.kind === "scar" && slot.id !== "carrier")).toHaveLength(2);
});

test("a city emptied by a fourth Hollow Man is infested at once", () => {
  const world = JSON.parse(JSON.stringify(worldOf(late()))) as World;
  if (!world.campaign.rules.includes("forsaken")) world.campaign.rules.push("forsaken");
  Object.assign(world.campaign.locations[city("cairo")]!, { population: 1, infested: false });
  world.game!.locations[city("cairo")]!.hollow = 3;
  placeHollow(world, city("cairo"), infectionCards(world, "cairo")[0]!);
  expect(world.campaign.locations[city("cairo")]).toMatchObject({ population: 0, infested: true });
});

test("Monitor keeps only cards it revealed, never an older discard", () => {
  const session = late((world, game) => {
    game.locations[game.players[A]!.location]!.tower = true;
    const old = cityCards(world, "london", 1);
    give(world, B, old);
    game.players[B]!.hand = [];
    game.playerDiscard = old;
    const epidemics = Object.values(world.campaign.playerCards)
      .filter((entry) => entry.kind === "epidemic")
      .map((entry) => entry.id);
    game.playerDeck.order = [
      ...epidemics.slice(0, 4),
      ...game.playerDeck.order.filter((id) => !epidemics.includes(id)),
    ];
    game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 4 }];
  });
  const frequency = pack.frequencies.findIndex((reward) => reward && "take" in reward);
  act(session, { a: "monitor", frequency });
  showReveals(session);
  expect(gameOf(session).players[A]!.hand).toEqual([]);
  expect(gameOf(session).playerDiscard).toContain(cityCards(worldOf(session), "london", 1)[0]!);
});

test("the hand limit waits until both cards of the draw are in hand", () => {
  const session = late((world, game) => {
    give(world, A, [
      ...cityCards(world, "cairo", 2),
      ...cityCards(world, "lagos", 2),
      ...cityCards(world, "london", 2),
      ...cityCards(world, "tripoli", 2),
    ]);
    game.drawsLeft = 1;
  }, "playing.draw");
  const card = gameOf(session).players[A]!.hand[0]!;
  expect(
    reject(worldOf(session), {
      type: "DECIDE",
      decide: { d: "discard", seat: A, cards: [card] },
    }),
  ).toBe("Draw both cards first");
});

test("a game needs 2 to 4 seats, and a haven worker only when no living character is free", () => {
  const save = campaignAt(10);
  const session = createGameSession({ seed: 3, save });
  const cast = Object.values(worldOf(session).campaign.characters).filter(
    (entry) => !entry.dead && !entry.worker,
  );
  const start = (seating: { seat: typeof A; character: (typeof cast)[number]["id"] | null }[]) =>
    reject(worldOf(session), { type: "START_GAME", seating });
  expect(start([{ seat: A, character: cast[0]!.id }])).toBe("Seat 2 to 4 players");
  expect(
    start([
      { seat: A, character: cast[0]!.id },
      { seat: B, character: null },
    ]),
  ).toBe("A living character is still free");
  expect(
    start([
      { seat: A, character: cast[0]!.id },
      { seat: B, character: cast[1]!.id },
    ]),
  ).toBeNull();
});

test("population is bought in whole steps", () => {
  const session = late((_, game) => {
    game.outcome = { won: false, reason: "test" };
    game.upkeep = {
      units: 5,
      populationChanges: [],
      summary: [],
      summaryDone: [],
      bought: [],
      done: [],
    };
  }, "upkeep");
  const target = [...grid(worldOf(session).campaign)].find(
    (id) => worldOf(session).campaign.locations[id]!.population < 6,
  )!;
  expect(
    reject(worldOf(session), {
      type: "PURCHASE",
      purchase: { t: "population", city: target, steps: 1.5 },
    }),
  ).toBe("Population is bought in whole steps");
});

test("a game result records who played", () => {
  const world = JSON.parse(JSON.stringify(worldOf(late()))) as World;
  const game = world.game!;
  game.outcome = { won: true, reason: "test" };
  game.upkeep = {
    units: 0,
    populationChanges: [],
    summary: [],
    summaryDone: [],
    bought: [],
    done: [],
  };
  const seated = game.seats.map((seat) => game.players[seat]!.character);
  closeGame(world);
  expect(world.campaign.results.at(-1)!.characters).toEqual(seated);
});

const atSample = (slots: Character["slots"], track: Character["exposureTrack"]) =>
  late((world, game) => {
    if (!world.campaign.rules.includes("carrier")) world.campaign.rules.push("carrier");
    world.campaign.locations[pack.sampleFrom]!.revealed = true;
    game.players[A]!.location = pack.sampleFrom;
    Object.assign(character(world, A), { slots, exposureTrack: track, exposure: 0 });
  });

test("the Carrier scar covers empty slots before it covers an ability", () => {
  const session = atSample(
    [{ kind: "ability", id: "helmsman" }, null, { kind: "ability", id: "foreman" }, null],
    ["scar", "empty", "empty", "empty", "empty", "empty", "skull"],
  );
  act(session, { a: "selfInject" });
  expect(character(worldOf(session), A).slots).toEqual([
    { kind: "ability", id: "helmsman" },
    { kind: "scar", id: "carrier" },
    { kind: "ability", id: "foreman" },
    { kind: "scar", id: "carrier" },
  ]);
});

test("taking the sample scratches exposure boxes until a scar appears", () => {
  const session = atSample(
    [null, null, null, null],
    ["empty", "empty", "scar", "empty", "empty", "empty", "skull"],
  );
  act(session, { a: "selfInject" });
  expect(character(worldOf(session), A)).toMatchObject({ exposure: 3, carrier: true });
});

test("the carrier may pay to enter a city with any card of its colour", () => {
  const session = late((world, game) => {
    character(world, A).carrier = true;
    game.players[A]!.location = city("tripoli");
    give(world, A, [...cityCards(world, "tripoli", 1), ...cityCards(world, "istanbul", 1)]);
  });
  const drives = legalActions(worldOf(session), A).flatMap((action) =>
    action.a === "drive" && action.to === city("cairo") ? [action.card] : [],
  );
  expect(drives.toSorted()).toEqual([...gameOf(session).players[A]!.hand].toSorted());
});

describe("counting aids", () => {
  test("a city's player cards are counted where they are: deck, hands or discard", () => {
    let held = 0;
    const session = late((world, game) => {
      const cards = cityCards(world, "cairo", 9);
      give(world, A, cards);
      held = cards.length - 1;
      game.playerDiscard.push(game.players[A]!.hand.pop()!);
    });
    const cards = insights(worldOf(session))!.playerDeck.cities;
    expect(held).toBeGreaterThan(0);
    expect(cards[city("cairo")]).toEqual({ inDeck: 0, inHands: held, discarded: 1 });
  });
});

/** A two-player January game on its first action step, optionally reshaped before it resumes. */
function january(
  edit?: (world: World, game: Game) => void,
  phase: Phase = "playing.actions",
): GameSession {
  const session = createGameSession({ seed: 42 });
  const havens = pack.cities.filter((candidate) => candidate.kind === "haven" && !candidate.lost);
  session.dispatch({ type: "CREATE_CHARACTER", name: "Ada", job: "farmer", home: havens[0]!.id });
  session.dispatch({
    type: "CREATE_CHARACTER",
    name: "Bo",
    job: "instructor",
    home: havens[0]!.id,
  });
  session.dispatch({ type: "BEGIN_CAMPAIGN" });
  session.dispatch({
    type: "START_GAME",
    seating: Object.values(session.state.world.campaign.characters).map((character, index) => ({
      seat: [A, B][index]!,
      character: character.id,
    })),
  });
  setUp(session);
  const world = structuredClone(session.state.world);
  const game = world.game!;
  game.active = A;
  game.actionsLeft = 4;
  waitOn(world);
  for (const location of Object.values(game.locations))
    Object.assign(location, { supplies: 2, plague: 0 });
  game.incidents = 0;
  edit?.(world, game);
  return createGameSession({ seed: 1, save: toSave(stagePhase(world, phase)) });
}

describe("infection", () => {
  test("a supplied city loses a cube, an empty one takes a plague cube and an incident", () => {
    const session = january((world, game) => {
      stackInfection(world, ["cairo", "lagos"]);
      game.locations[city("lagos")]!.supplies = 0;
      game.infectionsLeft = 2;
    }, "playing.infect");
    const stockpile = gameOf(session).stockpile;
    send(session, { type: "INFECT" });
    expect(gameOf(session).locations[city("cairo")]).toMatchObject({ supplies: 1, plague: 0 });
    expect(gameOf(session).stockpile).toBe(stockpile + 1);
    send(session, { type: "INFECT" });
    expect(gameOf(session).locations[city("lagos")]).toMatchObject({ supplies: 0, plague: 1 });
    expect(gameOf(session).incidents).toBe(1);
    passTurn(session);
    expect(phaseOf(session.state.world)).toBe("playing.actions");
    expect(gameOf(session).active).toBe(B);
  });

  test("a city at 3 plague cubes outbreaks into every neighbour, havens included, and chains", () => {
    const session = january((world, game) => {
      stackInfection(world, ["tripoli"]);
      Object.assign(game.locations[city("tripoli")]!, { supplies: 0, plague: 3 });
      Object.assign(game.locations[city("cairo")]!, { supplies: 0, plague: 3 });
      game.locations[city("haven-mediterranean")]!.supplies = 0;
      game.locations[city("istanbul")]!.supplies = 1;
      game.infectionsLeft = 1;
    }, "playing.infect");
    send(session, { type: "INFECT" });
    const at = (id: string) => gameOf(session).locations[city(id)]!;
    expect(at("tripoli").plague).toBe(3);
    expect(at("haven-mediterranean").plague).toBe(1);
    expect(at("cairo").plague).toBe(3);
    expect(at("istanbul")).toMatchObject({ supplies: 0, plague: 0 });
    expect(gameOf(session).incidents).toBe(1);
  });

  test("the eighth incident loses the game at once", () => {
    const session = january((world, game) => {
      stackInfection(world, ["lagos"]);
      game.locations[city("lagos")]!.supplies = 0;
      game.incidents = 7;
      game.infectionsLeft = 2;
    }, "playing.infect");
    send(session, { type: "INFECT" });
    expect(phaseOf(session.state.world)).toBe("over");
    expect(gameOf(session).outcome).toMatchObject({ won: false });
  });

  test("an epidemic raises the rate, strips the bottom city without a plague cube, and restacks the discards on top", () => {
    const session = january((world, game) => {
      const epidemic = Object.values(world.campaign.playerCards).find(
        (card) => card.kind === "epidemic",
      )!.id;
      game.playerDeck.order = [
        epidemic,
        ...game.playerDeck.order.filter((card) => card !== epidemic),
      ];
      game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 5 }];
      stackInfection(world, ["cairo"]);
      const bottom = game.infectionDeck.order.at(-1)!;
      game.locations[(world.campaign.infectionCards[bottom] as { city: CityId }).city]!.supplies =
        3;
      game.infectionDiscard = [game.infectionDeck.order.shift()!];
      game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
      game.drawsLeft = 2;
    }, "playing.draw");
    const before = gameOf(session);
    const bottomCity = (
      worldOf(session).campaign.infectionCards[before.infectionDeck.order.at(-1)!] as {
        city: CityId;
      }
    ).city;
    send(session, { type: "DRAW" });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    const after = gameOf(session);
    expect(after.rateIndex).toBe(before.rateIndex + 1);
    expect(after.locations[bottomCity]).toMatchObject({ supplies: 0, plague: 0 });
    expect(after.infectionDiscard).toEqual([]);
    expect(after.infectionDeck.strata[0]).toHaveLength(2);
    expect(after.infectionDeck.order.slice(0, 2).toSorted()).toEqual(
      after.infectionDeck.strata[0]!,
    );
  });

  test("a Hollow Men card is a flip of its own that leaves no Event window and puts a figure on the next city flipped instead of infecting it, and leaving them costs an exposure", () => {
    let quiet = "" as CardId;
    const session = january((world, game) => {
      const id = "gather#900" as CardId;
      world.campaign.infectionCards[id] = { id, kind: "gather" };
      stackInfection(world, ["cairo"]);
      game.infectionDeck.order.unshift(id);
      game.infectionDeck.strata[0]!.push(id);
      game.infectionsLeft = 1;
      quiet = conjure(world, B, { kind: "event", event: "oneQuietNight" });
    }, "playing.infect");
    const play = { type: "PLAY", seat: B, card: quiet, play: { e: "oneQuietNight" } } as const;
    expect(reject(worldOf(session), play)).toBeNull();
    send(session, { type: "INFECT" });
    expect(gameOf(session)).toMatchObject({ gathering: true, infectionsLeft: 1 });
    expect(gameOf(session).locations[city("cairo")]).toMatchObject({ supplies: 2, hollow: 0 });
    expect(reject(worldOf(session), play)).not.toBeNull();
    send(session, { type: "INFECT" });
    expect(gameOf(session)).toMatchObject({ gathering: false, infectionsLeft: 0 });
    expect(gameOf(session).locations[city("cairo")]).toMatchObject({ supplies: 2, hollow: 1 });

    const leaving = january((world, game) => {
      game.players[A]!.location = city("cairo");
      game.locations[city("cairo")]!.hollow = 1;
    });
    act(leaving, { a: "drive", to: city("tripoli") });
    expect(
      Object.values(worldOf(leaving).campaign.characters).find(
        (character) => character.name === "Ada",
      )!.exposure,
    ).toBe(1);
  });
});

describe("actions", () => {
  test("movement obeys adjacency, sea routes, and card costs", () => {
    const session = january((world, game) => {
      game.players[A]!.location = city("new-york");
      give(world, A, [...cityCards(world, "cairo", 1), ...cityCards(world, "new-york", 1)]);
    });
    expect(refuses(session, { a: "drive", to: city("cairo") })).toBe("Not adjacent");
    act(session, { a: "sail", card: cityCards(worldOf(session), "cairo", 1)[0]! });
    expect(gameOf(session).players[A]!.location).toBe(city("cairo"));
    expect(
      refuses(session, {
        a: "charter",
        card: cityCards(worldOf(session), "new-york", 1)[0]!,
        to: city("london"),
      }),
    ).toContain("card of the city");
    act(session, { a: "drive", to: city("tripoli") });
    expect(gameOf(session).actionsLeft).toBe(2);
  });

  test("the farmer delivers for free right after making supplies, once per turn", () => {
    const session = january((_, game) => void (game.stockpile = 5));
    act(session, { a: "makeSupplies" });
    act(session, { a: "deliver", count: 1 });
    expect(gameOf(session).actionsLeft).toBe(3);
    act(session, { a: "makeSupplies" });
    act(session, { a: "deliver", count: 1 });
    expect(gameOf(session).actionsLeft).toBe(1);
  });

  test("five cards of the colour build a supply center, and undo takes the action back", () => {
    const session = january((world, game) => {
      game.players[A]!.location = city("cairo");
      emptyHand(world, A);
      give(world, A, [
        ...cityCards(world, "cairo", 3),
        ...cityCards(world, "tripoli", 2),
        ...cityCards(world, "london", 1),
      ]);
    });
    const cards = [
      ...cityCards(worldOf(session), "cairo", 3),
      ...cityCards(worldOf(session), "tripoli", 2),
    ];
    expect(
      refuses(session, {
        a: "buildCenter",
        cards: [...cards.slice(0, 4), cityCards(worldOf(session), "london", 1)[0]!],
      }),
    ).toContain("black");
    act(session, { a: "buildCenter", cards });
    expect(gameOf(session).locations[city("cairo")]!.center).toBe(true);
    expect(gameOf(session).progress.buildCenters).toBe(1);
    send(session, { type: "UNDO" });
    expect(gameOf(session).locations[city("cairo")]!.center).toBe(false);
    expect(gameOf(session).players[A]!.hand).toEqual(expect.arrayContaining(cards));
  });

  test("recon opens the region, connects its printed city, unlocks its actions, and rewards the explorer", () => {
    const session = january((world, game) => {
      game.players[A]!.location = city("washington");
      game.locations[city("washington")]!.center = true;
      give(world, A, [...cityCards(world, "washington", 2), ...cityCards(world, "london", 1)]);
    });
    const cards = [
      ...cityCards(worldOf(session), "washington", 2),
      ...cityCards(worldOf(session), "london", 1),
    ];
    act(session, { a: "recon", route: "north-america", cards });
    const { campaign } = worldOf(session);
    expect(campaign.locations[city("denver")]!.revealed).toBe(true);
    expect(grid(campaign).has(city("chicago"))).toBe(true);
    expect(grid(campaign).has(city("denver"))).toBe(false);
    expect(campaign.actions).toEqual(expect.arrayContaining(["establishLine", "search"]));
    expect(
      Object.values(campaign.playerCards).some(
        (card) => card.kind === "event" && card.mode === "unrationed",
      ),
    ).toBe(true);
    expect(gameOf(session).completed).toContain("reconRegion");
    expect(gameOf(session).playerDiscard).toEqual(
      expect.arrayContaining(cityCards(worldOf(session), "chicago", 2)),
    );
  });

  test("recon Unrationed Event rewards let the table choose any player to receive the card, while Portable Antiviral Lab goes straight to the opener and forced openings grant no reward", () => {
    const session = january((world, game) => {
      game.players[A]!.location = city("washington");
      game.locations[city("washington")]!.center = true;
      give(world, A, [...cityCards(world, "washington", 2), ...cityCards(world, "london", 1)]);
      emptyHand(world, B);
      give(world, B, [
        ...cityCards(world, "cairo", 2),
        ...cityCards(world, "lagos", 2),
        ...cityCards(world, "istanbul", 2),
        ...cityCards(world, "tripoli", 1),
      ]);
    });
    const cards = [
      ...cityCards(worldOf(session), "washington", 2),
      ...cityCards(worldOf(session), "london", 1),
    ];
    act(session, { a: "recon", route: "north-america", cards });
    const reward = Object.values(worldOf(session).campaign.playerCards).find(
      (card) => card.kind === "event" && card.event === "decontaminationKit",
    )!.id;
    expect(pendingOf(worldOf(session))[0]).toEqual({ t: "awardCard", seat: A, card: reward });
    expect(gameOf(session).players[A]!.hand).not.toContain(reward);
    expect(reject(worldOf(session), { type: "DECIDE", decide: { d: "skip" } })).toContain(
      "cannot be skipped",
    );
    expect(reject(worldOf(session), { type: "END_ACTIONS", seat: A })).toContain("pending choice");
    send(session, { type: "DECIDE", decide: { d: "awardCard", to: B } });
    expect(pendingOf(worldOf(session))).toEqual([]);
    expect(gameOf(session).players[B]!.hand).toContain(reward);
    expect(gameOf(session).players[A]!.hand).not.toContain(reward);
    expect(
      legalDecides(worldOf(session)).some((decide) => decide.d === "discard" && decide.seat === B),
    ).toBe(true);

    const direct = late((world, game) => {
      game.players[A]!.location = city("lima");
      world.campaign.opened = world.campaign.opened.filter(
        (key) => key !== "package:6" && key !== "package:2",
      );
      openSeal(world, { t: "package", id: 6 }, false, A);
    });
    expect(pendingOf(worldOf(direct))).toEqual([]);
    expect(
      gameOf(direct).players[A]!.hand.some(
        (id) =>
          worldOf(direct).campaign.playerCards[id]?.kind === "event" &&
          (worldOf(direct).campaign.playerCards[id] as { event?: string }).event ===
            "portableAntiviralLab",
      ),
    ).toBe(true);

    const forced = late((world) => {
      world.campaign.opened = world.campaign.opened.filter((key) => key !== "package:2");
      openSeal(world, { t: "package", id: 2 }, true, A);
    });
    expect(pendingOf(worldOf(forced))).toEqual([]);
  });

  test("completing the required objectives wins immediately", () => {
    const session = january((world, game) => {
      game.progress = { buildCenters: 2 };
      game.completed = ["reconRegion"];
      game.players[A]!.location = city("lagos");
      emptyHand(world, A);
      give(world, A, [...cityCards(world, "lagos", 3), ...cityCards(world, "sao-paulo", 2)]);
    });
    act(session, {
      a: "buildCenter",
      cards: [
        ...cityCards(worldOf(session), "lagos", 3),
        ...cityCards(worldOf(session), "sao-paulo", 2),
      ],
    });
    expect(phaseOf(session.state.world)).toBe("over");
    expect(gameOf(session).outcome).toMatchObject({ won: true });
  });

  test("a supply line needs cubes, a land route, and no crossing, and brings a new city onto the grid", () => {
    const session = january((world, game) => {
      const { campaign } = world;
      campaign.actions.push("establishLine");
      campaign.regions.push("north-america" as never);
      for (const id of ["chicago", "denver", "atlanta"])
        campaign.locations[city(id)]!.revealed = true;
      campaign.edges.push({ a: city("chicago"), b: city("new-york"), kind: "land" });
      campaign.objectives.push("connectCities");
      game.players[A]!.location = city("chicago");
      game.players[A]!.supplies = 1;
    });
    expect(refuses(session, { a: "establishLine", to: city("denver") })).toContain("cubes");
    expect(refuses(session, { a: "establishLine", to: city("london") })).toContain(
      "No land route between them",
    );
    const funded = january((world, game) => {
      const { campaign } = world;
      campaign.actions.push("establishLine");
      for (const id of ["chicago", "denver"]) campaign.locations[city(id)]!.revealed = true;
      campaign.edges.push({ a: city("chicago"), b: city("new-york"), kind: "land" });
      campaign.objectives.push("connectCities");
      game.players[A]!.location = city("chicago");
      game.players[A]!.supplies = 3;
    });
    act(funded, { a: "establishLine", to: city("denver") });
    expect(grid(worldOf(funded).campaign).has(city("denver"))).toBe(true);
    expect(gameOf(funded).players[A]!.supplies).toBe(1);
    expect(gameOf(funded).progress.connectCities).toBe(1);
    expect(gameOf(funded).gameEndArea.length).toBe(
      pack.cities.find((candidate) => candidate.id === "denver")!.population,
    );
  });
});

describe("turn flow", () => {
  test("a hand over the limit blocks the turn until the player discards", () => {
    const session = january((world, game) => {
      give(
        world,
        A,
        game.playerDeck.order
          .filter((card) => world.campaign.playerCards[card]!.kind === "city")
          .slice(0, 5),
      );
      game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 5 }];
    });
    expect(gameOf(session).players[A]!.hand.length).toBeGreaterThan(7);
    expect(reject(worldOf(session), { type: "END_ACTIONS", seat: A })).toContain("pending");
    while (gameOf(session).players[A]!.hand.length > 7)
      send(session, {
        type: "DECIDE",
        decide: { d: "discard", seat: A, cards: [gameOf(session).players[A]!.hand[0]!] },
      });
    send(session, { type: "END_ACTIONS", seat: A });
    expect(phaseOf(session.state.world)).toBe("playing.draw");
  });

  test("starting a turn on a plague cube scratches an exposure box, and a skull kills", () => {
    const session = january((world, game) => {
      const bo = Object.values(world.campaign.characters).find(
        (character) => character.name === "Bo",
      )!;
      bo.exposureTrack = ["skull"];
      game.players[B]!.location = city("cairo");
      game.locations[city("cairo")]!.plague = 1;
      game.players[B]!.supplies = 2;
      stackInfection(world, ["lagos"]);
      game.infectionsLeft = 1;
    }, "playing.infect");
    send(session, { type: "INFECT" });
    passTurn(session);
    expect(gameOf(session).active).toBe(B);
    const bo = Object.values(worldOf(session).campaign.characters).find(
      (character) => character.name === "Bo",
    )!;
    expect(bo).toMatchObject({ dead: true, diedAt: city("cairo") });
    expect(gameOf(session).players[B]).toMatchObject({ hand: [], supplies: 0 });
    expect(gameOf(session).actionsLeft).toBe(0);
    send(session, { type: "DECIDE", decide: { d: "replace", character: null } });
    expect(
      worldOf(session).campaign.characters[gameOf(session).players[B]!.character]!.worker,
    ).toBe(true);
  });
});

describe("between games", () => {
  function lost(edit?: (world: World, game: Game) => void) {
    const session = january((world, game) => {
      game.outcome = { won: false, reason: "test" };
      edit?.(world, game);
    }, "over");
    send(session, { type: "CONTINUE", player: "host" as PlayerId, done: true });
    return session;
  }

  test("plague costs population, a supply center adds it, and the two cancel", () => {
    const session = lost((_, game) => {
      game.locations[city("cairo")]!.plague = 2;
      game.locations[city("lagos")]!.center = true;
      Object.assign(game.locations[city("london")]!, { plague: 1, center: true });
    });
    const population = (id: string) => worldOf(session).campaign.locations[city(id)]!.population;
    expect([population("cairo"), population("lagos"), population("london")]).toEqual([2, 4, 3]);
    expect(gameOf(session).upkeep!.units).toBe(3);
  });

  test("a loss replays the month with more rationing, and a second loss moves on", () => {
    const session = lost();
    send(session, {
      type: "PURCHASE",
      purchase: { t: "population", city: city("cairo"), steps: 2 },
    });
    expect(
      reject(worldOf(session), {
        type: "PURCHASE",
        purchase: { t: "population", city: city("cairo"), steps: 2 },
      }),
    ).toContain("units");
    send(session, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
    expect(worldOf(session).campaign).toMatchObject({ month: 1, attempt: 2, rationing: 6 });
    expect(worldOf(session).campaign.locations[city("cairo")]!.population).toBe(5);
    expect(worldOf(session).game).toBeNull();
  });

  test("February forces North America open with no explorer reward when it was never reconned", () => {
    const session = lost();
    send(session, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
    const seating = Object.values(worldOf(session).campaign.characters).map((character, index) => ({
      seat: [A, B][index]!,
      character: character.id,
    }));
    send(session, { type: "START_GAME", seating });
    setUp(session);
    const second = structuredClone(worldOf(session));
    second.game!.outcome = { won: false, reason: "test" };
    const next = createGameSession({ seed: 1, save: toSave(stagePhase(second, "over")) });
    send(next, { type: "CONTINUE", player: "host" as PlayerId, done: true });
    send(next, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
    expect(worldOf(next).campaign.month).toBe(2);
    send(next, { type: "START_GAME", seating });
    const { campaign } = worldOf(next);
    expect(campaign.forced).toContain("package:1");
    expect(campaign.objectives).toEqual(expect.arrayContaining(["reconNewArea", "connectCities"]));
    expect(
      Object.values(campaign.playerCards).some(
        (card) => card.kind === "event" && card.mode === "unrationed",
      ),
    ).toBe(false);
    expect(worldOf(next).game!.stockpile).toBe(33);
  });

  test("the score adds wins, population, labs and the sample, and charges for forsaken cities", () => {
    const session = january();
    const campaign = structuredClone(worldOf(session).campaign);
    campaign.results = [
      {
        month: 1,
        attempt: 1,
        won: true,
        gridCities: 9,
        rationing: 4,
        characters: [],
        chronicle: null,
      },
      {
        month: 2,
        attempt: 1,
        won: false,
        gridCities: 9,
        rationing: 2,
        characters: [],
        chronicle: null,
      },
      {
        month: 2,
        attempt: 2,
        won: true,
        gridCities: 9,
        rationing: 4,
        characters: [],
        chronicle: null,
      },
    ];
    campaign.locations[city("cairo")]!.population = 0;
    campaign.locations[city("lagos")]!.lab = true;
    campaign.sampleDelivered = true;
    expect(score(campaign)).toMatchObject({
      earlyWins: 50,
      lateWins: 30,
      population: 33,
      sample: 100,
      labs: 25,
      forsaken: -5,
      total: 233,
    });
  });
});

test("a prologue game leaves no permanent mark on the campaign", () => {
  const session = createGameSession({ seed: 7 });
  const havens = pack.cities.filter((candidate) => candidate.kind === "haven" && !candidate.lost);
  session.dispatch({ type: "CREATE_CHARACTER", name: "Ada", job: "farmer", home: havens[0]!.id });
  session.dispatch({
    type: "CREATE_CHARACTER",
    name: "Bo",
    job: "instructor",
    home: havens[0]!.id,
  });
  const before = structuredClone(worldOf(session).campaign);
  send(session, {
    type: "START_GAME",
    seating: Object.values(before.characters).map((character, index) => ({
      seat: [A, B][index]!,
      character: character.id,
    })),
  });
  setUp(session);
  // A JSON round trip, as a save does: structuredClone would keep the restore copy aliased to the live campaign.
  const world = JSON.parse(JSON.stringify(worldOf(session))) as World;
  world.game!.locations[city("london")]!.plague = 2;
  world.game!.outcome = { won: false, reason: "test" };
  Object.values(world.campaign.characters)[0]!.exposure = 3;
  const ended = createGameSession({ seed: 1, save: toSave(stagePhase(world, "over")) });
  send(ended, { type: "CONTINUE", player: "host" as PlayerId, done: true });
  expect(gameOf(ended).upkeep).toEqual({
    units: 0,
    populationChanges: [],
    summary: [],
    summaryDone: [],
    bought: [],
    done: [],
  });
  send(ended, { type: "FINISH_UPKEEP", player: "host" as PlayerId, done: true });
  const after = worldOf(ended).campaign;
  expect(after.locations).toEqual(before.locations);
  expect(after.characters).toEqual(before.characters);
  expect(after).toMatchObject({ month: 0, rationing: before.rationing });
  expect(after.results).toHaveLength(1);
});

test("Resilient Population refuses the same card twice", () => {
  const session = january((world, game) => {
    const id = "resilience#901" as CardId;
    world.campaign.playerCards[id] = {
      id,
      kind: "event",
      event: "resilientPopulation",
      mode: "rationed",
    };
    game.players[A]!.hand.push(id);
    game.infectionDiscard = game.infectionDeck.order.splice(0, 2);
    game.infectionDeck.strata = [game.infectionDeck.order.toSorted()];
  });
  const target = gameOf(session).infectionDiscard[0]!;
  const play = (cards: CardId[]): Command => ({
    type: "PLAY",
    seat: A,
    card: "resilience#901" as CardId,
    play: { e: "resilientPopulation", cards },
  });
  expect(reject(worldOf(session), play([target, target]))).not.toBeNull();
  send(session, play([target]));
  expect(gameOf(session).infectionDiscard).toHaveLength(1);
  expect(gameOf(session).gameEndArea).toEqual([target]);
});

test("both cards are drawn before the hand limit applies", () => {
  const session = january((world, game) => {
    const cards = game.playerDeck.order.filter(
      (card) => world.campaign.playerCards[card]!.kind === "city",
    );
    give(world, A, cards.slice(0, 7 - game.players[A]!.hand.length));
    game.playerDeck.order = [
      ...cards.slice(10, 12),
      ...game.playerDeck.order.filter((card) => !cards.slice(10, 12).includes(card)),
    ];
    game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 5 }];
    game.drawsLeft = 2;
  }, "playing.draw");
  expect(gameOf(session).players[A]!.hand).toHaveLength(7);
  send(session, { type: "DRAW" });
  send(session, { type: "DRAW" });
  expect(gameOf(session).players[A]!.hand).toHaveLength(9);
  expect(phaseOf(session.state.world)).toBe("playing.draw");
  expect(reject(worldOf(session), { type: "INFECT" })).not.toBeNull();
});

test("an objective completed in a lost early attempt starts the late attempt complete, and partial progress does not carry", () => {
  const seats = [A, B, C];
  const start = (carried: World["campaign"]["carriedProgress"]) => {
    const save = campaignAt(10);
    save.world.campaign.attempt = 2;
    save.world.campaign.carriedProgress = carried;
    const session = createGameSession({ seed: 3, save });
    session.dispatch({
      type: "START_GAME",
      seating: Object.values(worldOf(session).campaign.characters)
        .slice(0, 3)
        .map((entry, index) => ({ seat: seats[index]!, character: entry.id })),
    });
    return session;
  };
  expect(worldOf(start({})).campaign.objectives).toContain("defect");
  expect(gameOf(start({ defect: 3 })).completed).toEqual(["defect"]);
  expect(gameOf(start({})).completed).toEqual([]);
});

test("a scar placed over the job switches the job off and still applies", () => {
  const session = january((world, game) => {
    world.campaign.scars = ["insomniac"];
    waitOn(world, { t: "scar", seat: A, at: null });
    game.stockpile = 4;
  });
  send(session, { type: "DECIDE", decide: { d: "scar", scar: "insomniac", target: "job" } });
  expect(handLimit(worldOf(session), A)).toBe(6);
  act(session, { a: "makeSupplies" });
  act(session, { a: "deliver", count: 1 });
  expect(gameOf(session).actionsLeft).toBe(2);
});

test("a plain save resumes mid-game in the same phase and keeps playing identically", () => {
  const original = createGameSession({ seed: 11 });
  const rng = { seed: 5 };
  for (let i = 0; i < 60; i++) original.dispatch(botCommand(original.state.world, rng));
  const state = publicState(original.state);
  expect(state.phase.startsWith("playing")).toBe(true);

  const save: Save = parseSave(JSON.parse(JSON.stringify(toSave(state.world))));
  const resumed = createGameSession({ seed: 999, save });
  expect(phaseOf(resumed.state.world)).toBe(state.phase);

  const rngA = { seed: 77 };
  const rngB = { seed: 77 };
  for (let i = 0; i < 80; i++) {
    original.dispatch(botCommand(original.state.world, rngA));
    resumed.dispatch(botCommand(resumed.state.world, rngB));
  }
  expect(resumed.state.world).toEqual(original.state.world);
  expect(() => parseSave({ phase: "lobby" })).toThrow();
  const older = structuredClone(save) as { world: { table: Partial<World["table"]> } };
  delete older.world.table.start;
  expect(() => parseSave(older)).toThrow("not a campaign save from this build");
});

test("a save and its undo history from before the stack held the game's choices load where the game stood", () => {
  const session = createGameSession({ seed: 11 });
  const rng = { seed: 5 };
  /** The world as an older build wrote it: its choices in `game.pending`, and before the Effect Stack no stack at all. */
  const old = (world: World, stacked: boolean) => ({
    ...world,
    game: world.game && { ...world.game, pending: pendingOf(world) },
    stack: stacked ? world.stack.filter((frame) => frame.t !== "decide") : undefined,
  });
  const seen = new Set<Phase>();
  let undone = false;
  let waited = false;
  for (let step = 0; step < 200; step++) {
    const { world, undo } = session.state;
    const phase = phaseOf(world);
    if (!seen.has(phase) || (undo.length > 0 && !undone) || pendingOf(world).length > 0) {
      seen.add(phase);
      undone ||= undo.length > 0;
      for (const stacked of [false, true]) {
        const save = stacked ? { v: 2, world: old(world, true) } : { v: 1, phase, world: old(world, false) };
        expect(parseSave(JSON.parse(JSON.stringify(save)))).toEqual(toSave(world));
        const kept = undo.map((entry) => ({ ...entry, world: old(entry.world, stacked) }));
        expect(parseUndo(JSON.parse(JSON.stringify(kept)))).toEqual(undo);
      }
    }
    waited ||= pendingOf(world).length > 0;
    session.dispatch(botCommand(world, rng));
  }
  expect(undone && waited).toBe(true);
  expect([...seen].toSorted()).toEqual([
    "lobby",
    "over",
    "playing.actions",
    "playing.draw",
    "playing.infect",
    "setup.events",
    "setup.infect",
    "setup.supply",
    "upkeep",
  ]);
});

describe("scars and the sticker pool", () => {
  const scarred = (world: World, seat: typeof A, id: ScarId) =>
    void (character(world, seat).slots[3] = { kind: "scar", id });
  /** The turn of seat A ends with one Infection card, so seat B begins a turn. */
  const nextTurn = (edit: (world: World, game: Game) => void) => {
    const session = late((world, game) => {
      stackInfection(world, ["lagos"]);
      game.infectionsLeft = 1;
      edit(world, game);
    }, "playing.infect");
    send(session, { type: "INFECT" });
    passTurn(session);
    return session;
  };

  test("a scar a character takes leaves the pool, and a sticker that is bought leaves the shop", () => {
    const session = late((world) => {
      world.campaign.scars = ["insomniac", "weak"];
      waitOn(world, { t: "scar", seat: A, at: null });
    });
    send(session, { type: "DECIDE", decide: { d: "scar", scar: "insomniac", target: 1 } });
    expect(worldOf(session).campaign.scars).toEqual(["weak"]);

    const shop = late((world) => {
      world.campaign.month = 10;
      world.game!.outcome = { won: true, reason: "test" };
      world.campaign.abilitiesForSale = ["architect", "scout"];
    }, "over");
    send(shop, { type: "CONTINUE", player: "host" as PlayerId, done: true });
    const buyer = Object.values(worldOf(shop).campaign.characters)[0]!.id;
    const purchase = { t: "ability", ability: "architect", character: buyer, slot: 1 } as const;
    send(shop, { type: "PURCHASE", purchase });
    expect(worldOf(shop).campaign.abilitiesForSale).toEqual(["scout"]);
    const second = Object.values(worldOf(shop).campaign.characters)[1]!.id;
    expect(
      reject(worldOf(shop), {
        type: "PURCHASE",
        purchase: { ...purchase, character: second },
      }),
    ).toBe("That ability is not available yet");
  });

  test("Embezzler: Make Supplies also moves a cube from the stockpile to the reserve", () => {
    const session = late((world) => {
      scarred(world, A, "embezzler");
      world.campaign.rules = world.campaign.rules.filter((rule) => rule !== "labBreakthroughs");
    });
    const before = gameOf(session);
    act(session, { a: "makeSupplies" });
    expect(gameOf(session).stockpile).toBe(before.stockpile - 2);
    expect(gameOf(session).reserve).toBe(before.reserve + 1);
  });

  test("Missing the Sea and Bacillophobic each cost an action at the start of a turn", () => {
    const session = nextTurn((world, game) => {
      scarred(world, B, "missingTheSea");
      character(world, B).slots[2] = { kind: "scar", id: "bacillophobic" };
      game.players[B]!.location = city("chicago");
      game.locations[city("chicago")]!.plague = 1;
    });
    expect(gameOf(session).active).toBe(B);
    expect(gameOf(session).actionsLeft).toBe(pack.numbers.actionsPerTurn - 2);
  });

  test("Obsessed: a turn that ends on an even hand costs a card", () => {
    const session = nextTurn((world) => {
      scarred(world, A, "obsessed");
      give(world, A, cityCards(world, "london", 2));
    });
    expect(pendingOf(worldOf(session))).toContainEqual({ t: "discard", seat: A, count: 1 });
  });

  test("Demoralized: an Epidemic sends the cubes a character carries back to the stockpile", () => {
    const session = late((world, game) => {
      scarred(world, B, "demoralized");
      game.players[B]!.supplies = 3;
      const epidemic = Object.values(world.campaign.playerCards).find(
        (card) => card.kind === "epidemic",
      )!.id;
      const rest = game.playerDeck.order.filter((id) => id !== epidemic);
      game.playerDeck = {
        order: [epidemic, ...rest],
        piles: [{ size: rest.length + 1, epidemics: 1 }],
      };
      game.drawsLeft = 2;
    }, "playing.draw");
    send(session, { type: "DRAW" });
    send(session, { type: "DECIDE", decide: { d: "skip" } });
    expect(gameOf(session).players[B]!.supplies).toBe(0);
  });

  test("Weak: a character carries at most 3 cubes, and the rest go back to the stockpile", () => {
    const session = late((world, game) => {
      scarred(world, A, "weak");
      game.players[A]!.supplies = 3;
    });
    const stockpile = gameOf(session).stockpile;
    act(session, { a: "makeSupplies" });
    expect(gameOf(session).players[A]!.supplies).toBe(3);
    expect(gameOf(session).stockpile).toBe(stockpile);
  });

  test("Regretful: leaving a city that holds no cubes costs a card", () => {
    const session = late((world, game) => {
      scarred(world, A, "regretful");
      game.players[A]!.location = city("new-york");
      game.locations[city("new-york")]!.supplies = 0;
      give(world, A, cityCards(world, "london", 1));
    });
    act(session, { a: "drive", to: city("washington") });
    expect(pendingOf(worldOf(session))).toEqual([{ t: "discard", seat: A, count: 1 }]);
  });

  test("Hoarder: the last 2 cubes a character carries cannot be delivered", () => {
    const session = late((world, game) => {
      scarred(world, A, "hoarder");
      game.players[A]!.supplies = 3;
    });
    expect(refuses(session, { a: "deliver", count: 2 })).toContain("last 2");
    expect(refuses(session, { a: "deliver", count: 1 })).toBeNull();
  });

  test("Fastidious: a supply center needs 1 more card", () => {
    const session = late((world, game) => {
      scarred(world, A, "fastidious");
      game.players[A]!.location = city("chicago");
      give(world, A, [...cityCards(world, "new-york", 4), ...cityCards(world, "washington", 2)]);
    });
    const hand = gameOf(session).players[A]!.hand;
    expect(refuses(session, { a: "buildCenter", cards: hand.slice(0, 5) })).toContain("Needs 6");
    expect(refuses(session, { a: "buildCenter", cards: hand })).toBeNull();
  });

  test("Overcautious: a character carrying cubes will not leave a haven that holds none", () => {
    const session = late((world, game) => {
      scarred(world, A, "overcautious");
      const haven = city("haven-north-atlantic");
      game.players[A]!.location = haven;
      game.players[A]!.supplies = 1;
      game.locations[haven]!.supplies = 0;
    });
    expect(refuses(session, { a: "drive", to: city("new-york") })).toContain("haven");
    act(session, { a: "deliver", count: 1 });
    expect(refuses(session, { a: "drive", to: city("new-york") })).toBeNull();
  });

  test("Impatient: the City card that was searched is discarded", () => {
    const session = late((world, game) => {
      scarred(world, A, "impatient");
      game.players[A]!.location = city("chicago");
      give(world, A, cityCards(world, "chicago", 1));
    });
    const card = gameOf(session).players[A]!.hand[0]!;
    act(session, { a: "search", card, box: 0 });
    showReveals(session);
    expect(gameOf(session).players[A]!.hand).not.toContain(card);
    expect(gameOf(session).playerDiscard).toContain(card);
  });
});

describe("card states, improvements and companion audit", () => {
  test("search City cards and Utopia cannot buy City Card Improvements, while a plain copy of the same city can", () => {
    const shop = late((world) => {
      world.campaign.month = 8;
      world.game!.outcome = { won: true, reason: "test" };
      world.campaign.cityImprovementsForSale = ["double", "wild"];
      world.campaign.infectionImprovementsForSale = ["wellStocked"];
    }, "over");
    send(shop, { type: "CONTINUE", player: "host" as PlayerId, done: true });
    const world = worldOf(shop);
    const denverCards = Object.values(world.campaign.playerCards).filter(
      (card) => card.kind === "city" && card.city === city("denver"),
    );
    const searchCopy = denverCards.find((card) => card.kind === "city" && card.search.length > 0)!;
    const plainCopy = denverCards.find((card) => card.kind === "city" && card.search.length === 0)!;
    expect(
      reject(world, {
        type: "PURCHASE",
        purchase: { t: "cityImprovement", improvement: "double", card: searchCopy.id },
      }),
    ).toBe("Search cards have no improvement slot");
    expect(
      reject(world, {
        type: "PURCHASE",
        purchase: { t: "cityImprovement", improvement: "double", card: plainCopy.id },
      }),
    ).toBeNull();
    const utopia = Object.values(world.campaign.playerCards).find(
      (card) => card.kind === "city" && card.city === city("utopia"),
    )!;
    expect(
      reject(world, {
        type: "PURCHASE",
        purchase: { t: "cityImprovement", improvement: "double", card: utopia.id },
      }),
    ).toBe("Utopia cannot be improved");
  });

  test("Fastidious exposes the 6-card buildCenter option in legalActions", () => {
    const session = late((world, game) => {
      character(world, A).slots[3] = { kind: "scar", id: "fastidious" };
      game.players[A]!.location = city("chicago");
      give(world, A, [...cityCards(world, "new-york", 4), ...cityCards(world, "washington", 2)]);
    });
    const builds = legalActions(worldOf(session), A).filter((action) => action.a === "buildCenter");
    expect(builds.length).toBeGreaterThan(0);
    expect(builds[0]!.a === "buildCenter" && builds[0]!.cards.length).toBe(6);
  });

  test("Cautious Approach played by another player deals kept City cards to the active player", () => {
    let eventCard = "" as CardId;
    let keptCity = "" as CardId;
    let discardedEvent = "" as CardId;
    const session = late((world, game) => {
      emptyHand(world, A);
      eventCard = conjure(world, B, { kind: "event", event: "cautiousApproach" });
      keptCity = cityCards(world, "london", 1)[0]!;
      const secondCity = cityCards(world, "paris", 1)[0]!;
      const thirdCity = cityCards(world, "cairo", 1)[0]!;
      discardedEvent = Object.values(world.campaign.playerCards).find(
        (card) => card.kind === "event" && card.id !== eventCard,
      )!.id;
      const top4 = [keptCity, discardedEvent, secondCity, thirdCity];
      game.playerDeck.order = [
        ...top4,
        ...game.playerDeck.order.filter((id) => !top4.includes(id)),
      ];
      game.playerDeck.piles = [{ size: game.playerDeck.order.length, epidemics: 0 }];
    });
    send(session, { type: "PLAY", seat: B, card: eventCard, play: { e: "cautiousApproach" } });
    showReveals(session);
    expect(gameOf(session).players[A]!.hand).toContain(keptCity);
    expect(gameOf(session).players[B]!.hand).not.toContain(keptCity);
    expect(gameOf(session).playerDiscard).toContain(discardedEvent);
  });

  test("Portable Antiviral Lab only plays in actions and lets the Immunologist draw from reserve first", () => {
    let surplusCard = "" as CardId;
    const inDraw = late((world, game) => {
      surplusCard = conjure(world, A, { kind: "event", event: "portableAntiviralLab" });
      game.players[A]!.used.push("madeSupplies");
      game.drawsLeft = 2;
    }, "playing.draw");
    expect(
      reject(worldOf(inDraw), {
        type: "PLAY",
        seat: A,
        card: surplusCard,
        play: { e: "portableAntiviralLab" },
      }),
    ).toBe("Play it after you Make Supplies this turn");

    let labCard = "" as CardId;
    const imm = late((world, game) => {
      character(world, A).job = "immunologist";
      character(world, A).jobScar = null;
      labCard = conjure(world, A, { kind: "event", event: "portableAntiviralLab" });
      game.players[A]!.used.push("madeSupplies");
      game.reserve = 2;
      game.stockpile = 5;
      game.players[A]!.supplies = 0;
    });
    send(imm, { type: "PLAY", seat: A, card: labCard, play: { e: "portableAntiviralLab" } });
    expect(gameOf(imm).players[A]!.supplies).toBe(3);
    expect(gameOf(imm).reserve).toBe(0);
    expect(gameOf(imm).stockpile).toBe(4);
  });

  test("Impatient searching Moscow as the last card in hand clears the empty giveCard decision", () => {
    const session = late((world, game) => {
      character(world, A).slots[3] = { kind: "scar", id: "impatient" };
      game.players[A]!.location = city("moscow");
      give(world, A, cityCards(world, "moscow", 1));
    });
    const moscow = gameOf(session).players[A]!.hand[0]!;
    act(session, { a: "search", card: moscow, box: 0 });
    showReveals(session);
    expect(gameOf(session).players[A]!.hand).toEqual([]);
    expect(pendingOf(worldOf(session))).toEqual([]);
  });

  test("Decontamination Kit, Containment Specialist, and Local Resistance refuse cities off the grid", () => {
    let purgeCard = "" as CardId;
    let purifierCard = "" as CardId;
    let marksmanCard = "" as CardId;
    const session = late((world, game) => {
      purgeCard = conjure(world, A, { kind: "event", event: "decontaminationKit" });
      purifierCard = conjure(world, A, { kind: "companion", companion: "containmentSpecialist" });
      marksmanCard = conjure(world, A, { kind: "companion", companion: "localResistance" });
      world.campaign.edges = world.campaign.edges.filter(
        (edge) => edge.a !== city("santiago") && edge.b !== city("santiago"),
      );
      game.locations[city("santiago")]!.plague = 2;
      game.locations[city("santiago")]!.hollow = 1;
    });
    expect(
      reject(worldOf(session), {
        type: "PLAY",
        seat: A,
        card: purgeCard,
        play: { e: "decontaminationKit", city: city("santiago") },
      }),
    ).toBe("Pick a location on the grid with Plague cubes");
    expect(
      reject(worldOf(session), {
        type: "PLAY",
        seat: A,
        card: purifierCard,
        play: { e: "containmentSpecialist", city: city("santiago") },
      }),
    ).toBe("Pick a location on the grid with Plague cubes");
    expect(
      reject(worldOf(session), {
        type: "PLAY",
        seat: A,
        card: marksmanCard,
        play: { e: "localResistance", city: city("santiago") },
      }),
    ).toBe("Pick a location on the grid with Hollow Men");
  });

  test("playable companions discard for reuse across the campaign while unrationed events are permanently destroyed", () => {
    let healer = "" as CardId;
    let unrationed = "" as CardId;
    const session = late((world, game) => {
      game.players[A]!.location = city("london");
      game.locations[city("london")]!.plague = 2;
      healer = conjure(world, A, { kind: "companion", companion: "herbalist" });
      unrationed = conjure(world, A, { kind: "event", event: "decontaminationKit" });
      const eventCard = world.campaign.playerCards[unrationed];
      if (eventCard?.kind === "event") eventCard.mode = "unrationed";
    });
    send(session, { type: "PLAY", seat: A, card: healer, play: { e: "herbalist" } });
    expect(gameOf(session).playerDiscard).toContain(healer);
    expect(worldOf(session).campaign.playerCards[healer]).toBeDefined();

    send(session, {
      type: "PLAY",
      seat: A,
      card: unrationed,
      play: { e: "decontaminationKit", city: city("london") },
    });
    expect(gameOf(session).playerDiscard).not.toContain(unrationed);
    expect(worldOf(session).campaign.playerCards[unrationed]).toBeUndefined();
  });

  test("characters can be renamed in the lobby or while a briefing is open, never mid-game without one", () => {
    const session = createGameSession({ seed: 7 });
    const haven = pack.cities.find((entry) => entry.kind === "haven" && !entry.lost)!.id;
    send(session, { type: "CREATE_CHARACTER", name: "Ada", job: "administrator", home: haven });
    send(session, { type: "CREATE_CHARACTER", name: "Ben", job: "farmer", home: haven });
    const [ada, ben] = Object.values(worldOf(session).campaign.characters);

    send(session, { type: "RENAME_CHARACTER", character: ada!.id, name: "  Mara  " });
    expect(worldOf(session).campaign.characters[ada!.id]!.name).toBe("Mara");
    expect(
      reject(worldOf(session), {
        type: "RENAME_CHARACTER",
        character: ada!.id,
        name: "   ",
      }),
    ).toBe("Names run from 1 to 24 characters");

    send(session, {
      type: "START_GAME",
      seating: [
        { seat: A, character: ada!.id },
        { seat: B, character: ben!.id },
      ],
    });
    expect(
      reject(worldOf(session), {
        type: "RENAME_CHARACTER",
        character: ada!.id,
        name: "Nope",
      }),
    ).toBe("Not available right now");

    const briefed = late((world) => {
      world.campaign.briefing.push({
        t: "card",
        title: "Door 18",
        text: null,
        from: { t: "seal", seal: { t: "door", id: "18" } },
      });
    });
    const who = character(worldOf(briefed), A);
    send(briefed, { type: "RENAME_CHARACTER", character: who.id, name: "Dr. Elena" });
    expect(worldOf(briefed).campaign.characters[who.id]!.name).toBe("Dr. Elena");
  });

  test("the Scout ability and Scout companion stay isolated from each other", () => {
    const withAbilityOnly = late((world, game) => {
      character(world, A).slots[1] = { kind: "ability", id: "scout" };
      game.players[A]!.hand = game.players[A]!.hand.filter(
        (id) =>
          !(
            world.campaign.playerCards[id]?.kind === "city" &&
            world.campaign.playerCards[id]?.companion === "scout"
          ),
      );
    });
    expect(hasAction(worldOf(withAbilityOnly), A, "trade")).toBe(false);

    const withCompanionOnly = late((world, game) => {
      world.campaign.opened = world.campaign.opened.filter((key) => key !== "door:59");
      character(world, A).slots = character(world, A).slots.map((slot) =>
        slot?.id === "scout" ? null : slot,
      );
      conjure(world, A, { kind: "companion", companion: "scout" });
      game.players[A]!.location = city("jakarta");
      game.locations[city("jakarta")]!.center = false;
      give(world, A, [...cityCards(world, "jakarta"), ...cityCards(world, "tokyo")]);
    });
    expect(hasAction(worldOf(withCompanionOnly), A, "trade")).toBe(true);
    expect(
      refuses(withCompanionOnly, {
        a: "recon",
        route: "coral-sea",
        cards: gameOf(withCompanionOnly).players[A]!.hand.filter((id) => {
          const card = worldOf(withCompanionOnly).campaign.playerCards[id];
          return (
            card?.kind === "city" && (card.city === city("jakarta") || card.city === city("tokyo"))
          );
        }),
      }),
    ).toContain("supply center");
  });
});
