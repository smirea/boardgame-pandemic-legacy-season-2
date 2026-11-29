import { pack } from "./content/pack";
import type { JobId, Seal, SealKey } from "./content/types";
import { sealKey } from "./content/types";
import { documentedEdges } from "./content/world";
import { grid, gridCityCount, hasEdge } from "./helpers";
import type { CityId, SeatId } from "./ids";
import {
  applyUnlock,
  createCharacter,
  newCampaign,
  openSeal,
  readCard,
  readLegacy,
  resolveGameEnd,
} from "./legacy";
import { createGame } from "./flow";
import type { Save } from "./machine";
import type { World } from "./state";
import { newTable } from "./table";
import canonical from "./canonical-save.json";
import { parseSave } from "./machine";

const CAST: [name: string, job: JobId][] = [
  ["Ada", "administrator"],
  ["Bo", "farmer"],
  ["Cy", "instructor"],
  ["Di", "laborer"],
  ["Eve", "radioOperator"],
];

/** What a group that explored on schedule would have opened, by the month they opened it. */
const pkg = (id: number): Seal => ({ t: "package", id });
const door = (id: string): Seal => ({ t: "door", id });
/** A lab the group found by searching its city. */
const lab = (city: string) => ({ lab: city as CityId });
const EXPLORED: Record<number, (Seal | { lab: CityId })[]> = {
  1: [pkg(1)],
  3: [pkg(5), lab("buenos-aires"), door("18"), door("20")],
  4: [door("60"), pkg(6)],
  5: [pkg(4)],
  6: [pkg(7), lab("johannesburg"), door("46")],
  7: [pkg(2), door("65"), door("11")],
  9: [pkg(3), door("59")],
  10: [door("19"), door("17")],
  11: [pkg(8)],
};

const PERMANENT: [city: string, structure: "center" | "tower" | "shelter"][] = [
  ["johannesburg", "center"],
  ["cairo", "center"],
  ["washington", "center"],
  ["shanghai", "center"],
  ["kolkata", "center"],
  ["tripoli", "tower"],
];

/**
 * A campaign that won every month before `month` and stands in that month's lobby: regions explored
 * on schedule, the documented routes drawn between revealed locations, a few permanent structures.
 * The sample lab at Lake Baikal is never pre-connected, so December still has to reach it in play.
 * `unexplored` names bundles this group never opened, and `cast` replaces the usual five characters.
 */
export function campaignAt(
  month: number,
  seed = 12,
  {
    unexplored = [],
    explore = [],
    cast = CAST,
  }: {
    unexplored?: SealKey[];
    /** Seals the group opened on its own at the start of a month, before its Legacy cards are read. */
    explore?: { month: number; seal: Seal }[];
    cast?: [name: string, job: JobId][];
  } = {},
): Save {
  const world: World = { campaign: newCampaign(seed), game: null, table: newTable() };
  const campaign = world.campaign;
  const havens = pack.cities
    .filter((city) => city.kind === "haven" && !city.lost)
    .map((city) => city.id);
  cast.forEach(([name, job], index) =>
    createCharacter(campaign, { name, job, home: havens[index % havens.length]! }),
  );

  for (let played = 1; played < month; played++) {
    campaign.month = played;
    for (const early of explore)
      if (early.month === played && !campaign.opened.includes(sealKey(early.seal)))
        openSeal(world, early.seal, false);
    readLegacy(world, "setup");
    for (const found of EXPLORED[played] ?? []) {
      if ("lab" in found) applyUnlock(world, { t: "lab", city: found.lab });
      else if (!unexplored.includes(sealKey(found))) openSeal(world, found, false);
    }
    readLegacy(world, "gameEnd", true);
    campaign.results.push({
      month: played,
      attempt: 1,
      won: true,
      gridCities: gridCityCount(campaign),
      rationing: campaign.rationing,
      characters: [],
      chronicle: null,
    });
    if (played === 12) readLegacy(world, "finale", true);
  }
  campaign.month = month;
  campaign.attempt = 1;
  campaign.briefing = [];

  const revealed = (city: CityId) => campaign.locations[city]!.revealed;
  for (const edge of documentedEdges) {
    const reachesSample = edge.a === pack.sampleFrom || edge.b === pack.sampleFrom;
    if (
      reachesSample ||
      !revealed(edge.a) ||
      !revealed(edge.b) ||
      hasEdge(campaign, edge.a, edge.b)
    )
      continue;
    campaign.edges.push({ ...edge });
  }
  for (const [city, structure] of PERMANENT) {
    if (revealed(city as CityId)) campaign.locations[city as CityId]!.permanent.push(structure);
  }
  if (cast === CAST) {
    const [ada, bo, cy] = Object.values(campaign.characters);
    ada!.slots[0] = { kind: "ability", id: "helmsman" };
    bo!.slots[0] = { kind: "ability", id: "recordKeeper" };
    cy!.slots[0] = { kind: "ability", id: "courier" };
  }
  return { v: 1, phase: "lobby", world };
}

/** How the campaign answered what the Legacy deck asks of it before a reading. */
export type ReadingChoices = {
  /**
   * Whether each seal a card asks about had been opened by then. Opened, the group opened it itself at the start of
   * the month the deck first asks; sealed, the explorers the schedule sends never open it, and the deck forces it.
   */
  explored?: Partial<Record<SealKey, boolean>>;
  delivered?: boolean;
};

/**
 * What the Legacy deck asks of the campaign, month by month: whether a package or door is still sealed (a perimeter
 * report forces it, a scratch-off box waits on it), and in December whether the sample was delivered. `open` is
 * what the schedule `campaignAt` plays gives, and `fixed` says the deck itself has opened the seal by then, so it
 * cannot be left sealed.
 */
export type LegacyQuestion =
  | { t: "sealed"; month: number; seal: Seal; cards: string[]; open: boolean; fixed: boolean }
  | { t: "delivered"; month: number; cards: string[] };

let questions: LegacyQuestion[] | null = null;
export function legacyQuestions(): LegacyQuestion[] {
  if (questions) return questions;
  const found: LegacyQuestion[] = [];
  for (const card of pack.legacyDeck) {
    for (const unlock of card.unlocks) {
      const seal =
        unlock.t === "perimeter" ? unlock.seal : unlock.t === "scratch" ? unlock.unlessOpen : null;
      if (!seal) continue;
      const key = sealKey(seal);
      const same = found.find(
        (question) =>
          question.t === "sealed" && question.month === card.month && sealKey(question.seal) === key,
      );
      if (same) {
        same.cards.push(card.id);
        continue;
      }
      const openBy = (unexplored: SealKey[]) =>
        campaignAt(card.month, 12, { unexplored }).world.campaign.opened.includes(key);
      found.push({
        t: "sealed",
        month: card.month,
        seal,
        cards: [card.id],
        open: openBy([]),
        fixed: openBy([key]),
      });
    }
    if (card.when) {
      const same = found.find(
        (question) => question.t === "delivered" && question.month === card.month,
      );
      if (same) same.cards.push(card.id);
      else found.push({ t: "delivered", month: card.month, cards: [card.id] });
    }
  }
  questions = found;
  return found;
}

const sealOf = (key: SealKey): Seal => {
  const [t, id] = key.split(":") as ["package" | "door", string];
  return t === "package" ? { t, id: Number(id) } : { t, id };
};

/**
 * The campaign as it stands when the Legacy deck is read from card `index`: the months before won as `campaignAt`
 * plays them, the cards of its month before `index` already read, and the reading from `index` to the next halt
 * waiting on the table to be unpacked. The two Prologue cards are in play from the start and never read.
 */
export function readingFrom(index: number, choices: ReadingChoices = {}): Save {
  const card = pack.legacyDeck[index];
  if (!card || card.month === 0) throw new Error(`No Legacy reading starts at card ${index}`);
  const answers = Object.entries(choices.explored ?? {}) as [SealKey, boolean][];
  const firstAsked = new Map(
    legacyQuestions().flatMap((question) =>
      question.t === "sealed" ? [[sealKey(question.seal), question.month] as const] : [],
    ),
  );
  const explore = answers.flatMap(([key, open]) =>
    open ? [{ month: firstAsked.get(key) ?? 1, seal: sealOf(key) }] : [],
  );
  const save = campaignAt(card.month, 12, {
    unexplored: answers.flatMap(([key, open]) => (open ? [] : [key])),
    explore,
  });
  const { world } = save;
  const campaign = world.campaign;
  if (campaign.legacyIndex > index)
    throw new Error(`Card ${card.id} was read before its month's lobby`);
  for (const early of explore)
    if (early.month === card.month && !campaign.opened.includes(sealKey(early.seal)))
      openSeal(world, early.seal, false);
  campaign.sampleDelivered = choices.delivered ?? false;
  while (campaign.legacyIndex < index) readCard(world, pack.legacyDeck[campaign.legacyIndex]!);
  campaign.briefing = [];
  campaign.legacyHalt = null;
  readLegacy(world, "setup");
  return save;
}

export type FinaleOptions = {
  delivered?: boolean;
  /** Number of months (1..12) won on the first attempt (+50 pts each). */
  earlyWins?: number;
  /** Number of months (1..12) won on the second attempt (+30 pts each). */
  lateWins?: number;
  /** How many laboratories are on the board (0..4, +25 pts each). */
  labs?: number;
  /** How many grid cities are forsaken (-5 pts each). */
  forsaken?: number;
  /** Population cap/delta applied to non-forsaken grid cities to dial in exact score brackets. */
  cityPopulation?: number;
  /** When true, stops at December Step 4 Upkeep right before finishing the campaign. */
  atUpkeep?: boolean;
};

const LAB_ORDER = ["buenos-aires", "johannesburg", "wellington", "lake-baikal"] as CityId[];

/**
 * A realistic completed 12-month campaign (or December Step 4 Upkeep right before finishing),
 * parameterized so debug tools and Studio can preview every score bracket and sample outcome.
 */
export function finishedCampaign(options: FinaleOptions = {}): Save {
  const {
    delivered = true,
    earlyWins = 9,
    lateWins = 2,
    labs = 3,
    forsaken = 3,
    cityPopulation,
    atUpkeep = false,
  } = options;
  const save = campaignAt(12, 42);
  const { world } = save;
  const { campaign } = world;
  campaign.month = 12;
  campaign.attempt = 1;
  readLegacy(world, "setup");
  campaign.briefing = [];
  campaign.sampleDelivered = delivered;

  // Connect Lake Baikal when Pearl Lab is counted or the sample was delivered.
  if (labs >= 4 || delivered) {
    campaign.locations["lake-baikal" as CityId]!.revealed = true;
    for (const edge of documentedEdges) {
      if (
        (edge.a === pack.sampleFrom || edge.b === pack.sampleFrom) &&
        campaign.locations[edge.a]!.revealed &&
        campaign.locations[edge.b]!.revealed &&
        !hasEdge(campaign, edge.a, edge.b)
      ) {
        campaign.edges.push({ ...edge });
      }
    }
  }

  for (const city of pack.cities) campaign.locations[city.id]!.lab = false;
  for (const id of LAB_ORDER.slice(0, Math.max(0, Math.min(4, labs)))) {
    campaign.locations[id]!.revealed = true;
    campaign.locations[id]!.lab = true;
  }

  const onGrid = grid(campaign);
  const gridCities = pack.cities.filter((city) => city.kind === "city" && onGrid.has(city.id));
  if (cityPopulation !== undefined) {
    for (const city of gridCities) {
      campaign.locations[city.id]!.population = Math.max(1, Math.min(8, cityPopulation));
    }
  }
  const forsakable = [
    ...gridCities.filter((city) => !campaign.locations[city.id]!.permanent.includes("center")),
    ...gridCities.filter((city) => campaign.locations[city.id]!.permanent.includes("center")),
  ];
  const toForsake = forsakable.slice(0, Math.max(0, Math.min(forsakable.length, forsaken)));
  for (const city of toForsake) {
    campaign.locations[city.id]!.population = 0;
    campaign.locations[city.id]!.infested = true;
  }

  // Enrich the roster with realistic scars and one honored fallen character.
  const roster = Object.values(campaign.characters);
  if (roster[1]) {
    roster[1].slots[1] = { kind: "scar", id: "exhausted" };
    roster[1].scarred.exhausted = { at: "cairo" as CityId, month: 6 };
  }
  if (roster[4]) {
    roster[4].dead = true;
    roster[4].diedAt = "shanghai" as CityId;
    roster[4].exposure = roster[4].exposureTrack.length;
  }
  const activeCrew = roster.filter((entry) => !entry.dead).slice(0, 4);
  const playerNames = ["Stefan", "Alex", "Jordan", "Sam"];

  // Build realistic month-by-month results for months 1..11 (or 1..12 when already finished).
  const clampedEarly = Math.max(0, Math.min(12, earlyWins));
  const clampedLate = Math.max(0, Math.min(12 - clampedEarly, lateWins));
  const outcomes: ("early" | "late" | "lost")[] = Array.from({ length: 12 }, (_, index) => {
    if (index < clampedEarly) return "early";
    if (index < clampedEarly + clampedLate) return "late";
    return "lost";
  });
  // If delivered, ensure December itself was a win (swapping a win into month 12 if available).
  if (delivered && outcomes[11] === "lost") {
    const swap = outcomes.findIndex((entry) => entry !== "lost");
    if (swap >= 0) [outcomes[swap], outcomes[11]] = ["lost", outcomes[swap]!];
    else outcomes[11] = "early";
  }

  campaign.results = [];
  const lastRecordedMonth = atUpkeep ? 11 : 12;
  for (let m = 1; m <= lastRecordedMonth; m++) {
    const kind = outcomes[m - 1]!;
    const crew = (m <= 9 && roster[4] ? [roster[0]!, roster[1]!, roster[2]!, roster[4]!] : activeCrew).map(
      (member, idx) => ({
        character: member.name,
        job: member.job,
        player: playerNames[idx] ?? null,
      }),
    );
    const charIds = (
      m <= 9 && roster[4] ? [roster[0]!, roster[1]!, roster[2]!, roster[4]!] : activeCrew
    ).map((member) => member.id);
    const makeChronicle = (won: boolean, attempt: 1 | 2) => ({
      reason: won
        ? m === 12 && delivered
          ? "Sample delivered to Johannesburg"
          : "Objectives completed"
        : "Too many incidents",
      turns: 11 + ((m * 3 + attempt) % 7),
      incidents: won ? 2 + (m % 4) : 8,
      epidemics: 3 + (m % 3),
      crew,
      deaths: m === 9 && attempt === 1 && roster[4] ? [{ character: roster[4].name, at: "shanghai" as CityId }] : [],
      scars:
        m === 6 && attempt === 1 && roster[1]
          ? [{ character: roster[1].name, scar: "exhausted" as const, at: "cairo" as CityId }]
          : [],
      objectives: [],
      opened: [],
      built: [],
      connected: [],
      revealed: [],
      population: [],
    });
    if (kind === "early") {
      campaign.results.push({
        month: m,
        attempt: 1,
        won: true,
        gridCities: gridCityCount(campaign),
        rationing: campaign.rationing,
        characters: charIds,
        chronicle: makeChronicle(true, 1),
      });
    } else if (kind === "late") {
      campaign.results.push(
        {
          month: m,
          attempt: 1,
          won: false,
          gridCities: gridCityCount(campaign),
          rationing: campaign.rationing,
          characters: charIds,
          chronicle: makeChronicle(false, 1),
        },
        {
          month: m,
          attempt: 2,
          won: true,
          gridCities: gridCityCount(campaign),
          rationing: campaign.rationing,
          characters: charIds,
          chronicle: makeChronicle(true, 2),
        },
      );
    } else {
      campaign.results.push(
        {
          month: m,
          attempt: 1,
          won: false,
          gridCities: gridCityCount(campaign),
          rationing: campaign.rationing,
          characters: charIds,
          chronicle: makeChronicle(false, 1),
        },
        {
          month: m,
          attempt: 2,
          won: false,
          gridCities: gridCityCount(campaign),
          rationing: campaign.rationing,
          characters: charIds,
          chronicle: makeChronicle(false, 2),
        },
      );
    }
  }

  if (atUpkeep) {
    const decKind = outcomes[11]!;
    campaign.month = 12;
    campaign.attempt = decKind === "early" ? 1 : 2;
    if (decKind !== "early") {
      campaign.results.push({
        month: 12,
        attempt: 1,
        won: false,
        gridCities: gridCityCount(campaign),
        rationing: campaign.rationing,
        characters: activeCrew.map((member) => member.id),
        chronicle: null,
      });
    }
    const seating = activeCrew.slice(0, 2).map((member, index) => ({
      seat: `seat-${index + 1}` as SeatId,
      character: member.id,
    }));
    createGame(world, seating);
    world.game!.outcome = {
      won: decKind !== "lost",
      reason:
        decKind !== "lost"
          ? delivered
            ? "Sample delivered to Johannesburg"
            : "Objectives completed"
          : "Too many incidents",
    };
    resolveGameEnd(world);
    campaign.briefing = [];
    world.game!.upkeep!.populationChanges = [];
    return { v: 1, phase: "upkeep", world };
  }

  readLegacy(world, "finale", outcomes[11] !== "lost");
  campaign.briefing = [];
  campaign.legacyIndex = pack.legacyDeck.length;
  campaign.legacyHalt = null;
  campaign.month = 13;
  campaign.attempt = 1;
  world.game = null;
  return { v: 1, phase: "finished", world };
}

/** Our own group's campaign at the September lobby, as the deployed game exported it. */
export const canonicalSave = () => parseSave(structuredClone(canonical));

/** The saves the game's menu can load. `campaignAt` is for tests and tools, which need a month of their choosing. */
export const scenarios = { canonical: canonicalSave };
