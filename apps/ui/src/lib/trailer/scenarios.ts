import {
  campaignAt,
  grid,
  isForsaken,
  LABS,
  mapNotes,
  pack,
  breakthrough,
  inoculation,
  SEAT_IDS,
} from "@repo/game";
import type {
  CardId,
  Character,
  CharacterId,
  CityId,
  InfectionCard,
  PlayerCard,
  SeatId,
  World,
} from "@repo/game";
import type { BoardView, CityView, LabInfo, PawnView } from "#lib/board/types.ts";
import { seatColor } from "#lib/hud/labels.svelte.ts";
import type { ScenarioId } from "./storyboard.ts";

const cid = (id: string) => id as CityId;
const SEAT_MAP: Record<string, SeatId> = {
  A: SEAT_IDS[0]!,
  B: SEAT_IDS[1]!,
  C: SEAT_IDS[2]!,
  D: SEAT_IDS[3]!,
};
const sid = (id: string) => SEAT_MAP[id] ?? SEAT_IDS[0]!;

export type ScenarioTelemetry = {
  scenario: ScenarioId;
  monthLabel: string;
  revealedCities: number;
  routes: number;
  suppliesOnBoard: number;
  plagueOnBoard: number;
  hollowMen: number;
  labsDiscovered: number;
  sealsOpened: number;
};

const MONTH_LABELS = [
  "PROLOGUE",
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
] as const;

const LAB_META: Record<string, { id?: keyof typeof LABS; name: string; effect: string | null }> = {
  [LABS.opal]: { id: "opal", name: "Opal Lab", effect: "Make Supplies takes +1 cube." },
  [LABS.jade]: { id: "jade", name: "Jade Lab", effect: "Epidemics remove only 1 supply cube." },
  [LABS.topaz]: { id: "topaz", name: "Topaz Lab", effect: "Discard matching City card to prevent cube loss." },
  "lake-baikal": { name: "Pearl Lab", effect: null },
};

type BoardDecorator = {
  supplies: Record<string, number>;
  plague: Record<string, number>;
  hollow: Record<string, number>;
  structures?: Record<string, ("center" | "tower" | "shelter")[]>;
  forsaken?: readonly string[];
  infested?: readonly string[];
  pawns: readonly { id: string; city: string; name: string; carried: number; active?: boolean; carrier?: boolean }[];
  stockpile: number;
};

const DECORATORS: Record<ScenarioId, BoardDecorator> = {
  "month1-atlantic": {
    supplies: {
      "new-york": 3,
      washington: 2,
      jacksonville: 2,
      london: 3,
      istanbul: 2,
      tripoli: 2,
      cairo: 2,
      lagos: 2,
      "sao-paulo": 2,
    },
    plague: {},
    hollow: {},
    structures: {
      "new-york": ["center"],
      london: ["center"],
      cairo: ["center"],
    },
    pawns: [
      { id: "A", city: "haven-north-atlantic", name: "Maren", carried: 3, active: true },
      { id: "B", city: "new-york", name: "Kael", carried: 2 },
      { id: "C", city: "haven-mediterranean", name: "Sora", carried: 2 },
      { id: "D", city: "lagos", name: "Taro", carried: 1 },
    ],
    stockpile: 22,
  },
  "month4-expansion": {
    supplies: {
      "new-york": 2,
      washington: 3,
      chicago: 2,
      denver: 1,
      "san-francisco": 2,
      london: 3,
      paris: 2,
      frankfurt: 2,
      "st-petersburg": 1,
      moscow: 2,
      istanbul: 2,
      tripoli: 2,
      cairo: 3,
      lagos: 2,
      "sao-paulo": 2,
      "buenos-aires": 2,
      lima: 1,
      johannesburg: 2,
      khartoum: 1,
    },
    plague: {
      tripoli: 1,
      lagos: 1,
    },
    hollow: {},
    structures: {
      washington: ["center"],
      london: ["center"],
      paris: ["center"],
      cairo: ["center", "tower"],
      tripoli: ["tower"],
      "buenos-aires": ["center"],
    },
    pawns: [
      { id: "A", city: "london", name: "Maren", carried: 2, active: true },
      { id: "B", city: "washington", name: "Kael", carried: 3 },
      { id: "C", city: "cairo", name: "Sora", carried: 2 },
      { id: "D", city: "buenos-aires", name: "Taro", carried: 2 },
    ],
    stockpile: 14,
  },
  "month8-infection": {
    supplies: {
      "new-york": 2,
      london: 2,
      paris: 2,
      frankfurt: 2,
      istanbul: 1,
      cairo: 2,
      tripoli: 1,
      lagos: 2,
      baghdad: 1,
      moscow: 2,
    },
    plague: {
      tripoli: 1,
      lagos: 1,
    },
    hollow: {
      baghdad: 1,
    },
    structures: {
      london: ["center"],
      paris: ["center"],
      cairo: ["center", "tower"],
      tripoli: ["tower"],
    },
    pawns: [
      { id: "A", city: "paris", name: "Maren", carried: 2, active: true },
      { id: "B", city: "london", name: "Kael", carried: 1 },
      { id: "C", city: "cairo", name: "Sora", carried: 2 },
      { id: "D", city: "lagos", name: "Taro", carried: 1 },
    ],
    stockpile: 9,
  },
  "month9-crisis": {
    supplies: {
      "new-york": 2,
      london: 2,
      paris: 2,
      istanbul: 1,
      cairo: 2,
      baghdad: 1,
      kolkata: 2,
      johannesburg: 3,
    },
    plague: {
      frankfurt: 2,
      istanbul: 2,
      lagos: 2,
      khartoum: 1,
    },
    hollow: {
      baghdad: 2,
      riyadh: 2,
      tehran: 1,
    },
    structures: {
      washington: ["center"],
      london: ["center"],
      cairo: ["center", "tower"],
      tripoli: ["tower"],
      kolkata: ["center", "tower"],
      johannesburg: ["center"],
      shanghai: ["center"],
    },
    pawns: [
      { id: "A", city: "cairo", name: "Maren", carried: 1, active: true },
      { id: "B", city: "kolkata", name: "Kael", carried: 2 },
      { id: "C", city: "london", name: "Sora", carried: 1 },
      { id: "D", city: "johannesburg", name: "Taro", carried: 2 },
    ],
    stockpile: 8,
  },
  "month11-cataclysm": {
    supplies: {
      "new-york": 1,
      washington: 2,
      london: 1,
      paris: 1,
      cairo: 1,
      johannesburg: 2,
      kolkata: 1,
      shanghai: 2,
      tokyo: 2,
    },
    plague: {
      frankfurt: 3,
      istanbul: 3,
      lagos: 3,
      cairo: 2,
      moscow: 2,
      tripoli: 2,
      khartoum: 2,
      baghdad: 2,
      delhi: 2,
      shanghai: 2,
    },
    hollow: {
      frankfurt: 2,
      istanbul: 2,
      baghdad: 2,
      riyadh: 2,
      utopia: 2,
      shanghai: 1,
      "st-petersburg": 1,
    },
    structures: {
      washington: ["center"],
      london: ["center"],
      cairo: ["center", "tower"],
      tripoli: ["tower"],
      johannesburg: ["center"],
      kolkata: ["center", "tower"],
      shanghai: ["center", "shelter"],
      moscow: ["shelter"],
    },
    forsaken: ["frankfurt"],
    infested: ["frankfurt", "istanbul", "lagos", "baghdad"],
    pawns: [
      { id: "A", city: "paris", name: "Maren", carried: 1, active: true },
      { id: "B", city: "cairo", name: "Kael", carried: 1 },
      { id: "C", city: "shanghai", name: "Sora", carried: 2, carrier: true },
      { id: "D", city: "johannesburg", name: "Taro", carried: 2 },
    ],
    stockpile: 4,
  },
  "month12-finale": {
    supplies: {
      "new-york": 2,
      washington: 2,
      "san-francisco": 2,
      london: 2,
      paris: 2,
      cairo: 2,
      johannesburg: 3,
      kolkata: 2,
      shanghai: 2,
      tokyo: 2,
      "sao-paulo": 2,
      "buenos-aires": 2,
    },
    plague: {
      istanbul: 2,
      lagos: 2,
      baghdad: 1,
      utopia: 2,
    },
    hollow: {
      utopia: 2,
      riyadh: 1,
    },
    forsaken: ["frankfurt"],
    structures: {
      washington: ["center"],
      london: ["center"],
      cairo: ["center", "tower"],
      tripoli: ["tower"],
      johannesburg: ["center"],
      kolkata: ["center", "tower"],
      shanghai: ["center", "shelter"],
    },
    pawns: [
      { id: "A", city: "lake-baikal", name: "Maren", carried: 2, active: true, carrier: true },
      { id: "B", city: "johannesburg", name: "Kael", carried: 2 },
      { id: "C", city: "london", name: "Sora", carried: 2 },
      { id: "D", city: "washington", name: "Taro", carried: 2 },
    ],
    stockpile: 11,
  },
};

const worldCache = new Map<ScenarioId, World>();
const boardCache = new Map<ScenarioId, BoardView>();
const telemetryCache = new Map<ScenarioId, ScenarioTelemetry>();

function buildWorld(id: ScenarioId): World {
  const cached = worldCache.get(id);
  if (cached) return cached;
  const monthMap: Record<ScenarioId, number> = {
    "month1-atlantic": 1,
    "month4-expansion": 6,
    "month8-infection": 8,
    "month9-crisis": 9,
    "month11-cataclysm": 11,
    "month12-finale": 12,
  };
  const save = campaignAt(monthMap[id], 42);
  const { world } = save;
  // For Month 12 finale, ensure PEARL Lab (Lake Baikal) & Utopia glow fully charted on the world map.
  if (id === "month12-finale") {
    world.campaign.locations[cid("lake-baikal")]!.revealed = true;
    world.campaign.locations[cid("lake-baikal")]!.lab = true;
    world.campaign.locations[cid("utopia")]!.revealed = true;
  }
  worldCache.set(id, world);
  return world;
}

export function getScenarioWorld(id: ScenarioId): World {
  return buildWorld(id);
}

/** Builds a cached production `BoardView` straight from the live `@repo/game` engine state. */
export function getScenarioBoardView(id: ScenarioId): BoardView {
  const cached = boardCache.get(id);
  if (cached) return cached;

  const world = buildWorld(id);
  const { campaign } = world;
  const dec = DECORATORS[id];
  const onGrid = grid(campaign);
  const stocks = inoculation(world);
  const storageLeaks = campaign.rules.includes("epidemicFromStorage");
  const forsakenSet = new Set(dec.forsaken ?? []);
  const infestedSet = new Set(dec.infested ?? []);

  const cities = Object.fromEntries(
    pack.cities.map((city): [CityId, CityView] => {
      const record = campaign.locations[city.id]!;
      const extraStructures = dec.structures?.[city.id] ?? [];
      const labMeta = record.lab ? LAB_META[city.id] : undefined;
      const labActive = labMeta?.id ? breakthrough(campaign, labMeta.id) : false;
      const labInfo: LabInfo | null = record.lab
        ? {
            name: labMeta?.name ?? "Lab",
            effect: labActive ? (labMeta?.effect ?? null) : null,
            active: labActive,
          }
        : null;
      const supplies = dec.supplies[city.id] ?? 0;
      const plague = dec.plague[city.id] ?? 0;
      const hollow = dec.hollow[city.id] ?? 0;
      const isCityForsaken = forsakenSet.has(city.id) || isForsaken(campaign, city.id);
      return [
        city.id,
        {
          name: city.name,
          revealed: record.revealed,
          onGrid: onGrid.has(city.id),
          supplies,
          plague,
          hollow,
          population: isCityForsaken ? 0 : record.population,
          port: city.port,
          haven: city.kind === "haven",
          structures: (["center", "tower", "shelter"] as const)
            .map((kind) => ({
              kind,
              permanent: record.permanent.includes(kind),
              placed: record.permanent.includes(kind) || extraStructures.includes(kind),
            }))
            .filter((entry) => entry.permanent || entry.placed),
          inGame: true,
          infested: record.infested || infestedSet.has(city.id),
          forsaken: isCityForsaken,
          lab: record.lab,
          labInfo,
          highlight: null,
          spot: null,
          picks: 0,
          infection: null,
          cards: null,
          stock: stocks[city.id] ?? null,
          inoculated: (stocks[city.id]?.stored ?? 0) > 0 && stocks[city.id]!.inPlay === 0,
          storageLeaks,
        },
      ];
    }),
  ) as Record<CityId, CityView>;

  const pawns: PawnView[] = dec.pawns.map((p) => ({
    id: p.id,
    city: cid(p.city),
    color: seatColor(sid(p.id)),
    name: p.name,
    active: Boolean(p.active),
    lit: false,
    pickable: false,
    carried: p.carried,
    carrier: Boolean(p.carrier),
    travel: "land",
    course: null,
  }));

  const view: BoardView = {
    cities,
    edges: campaign.edges,
    ghostEdges: [],
    pawns,
    stockpile: dec.stockpile,
    reserve: 0,
    recon: [],
    notes: mapNotes(campaign).slice(0, 2),
    cursors: [],
    drawings: [],
    pings: [],
    fx: [],
    skull: null,
  };
  boardCache.set(id, view);
  return view;
}

export function getScenarioTelemetry(id: ScenarioId): ScenarioTelemetry {
  const cached = telemetryCache.get(id);
  if (cached) return cached;
  const world = buildWorld(id);
  const view = getScenarioBoardView(id);
  let revealedCities = 0;
  let suppliesOnBoard = 0;
  let plagueOnBoard = 0;
  let hollowMen = 0;
  let labsDiscovered = 0;
  for (const c of Object.values(view.cities)) {
    if (c.revealed) revealedCities++;
    suppliesOnBoard += c.supplies;
    plagueOnBoard += c.plague;
    hollowMen += c.hollow;
    if (c.lab) labsDiscovered++;
  }
  const data: ScenarioTelemetry = {
    scenario: id,
    monthLabel: MONTH_LABELS[world.campaign.month] ?? `MONTH ${world.campaign.month}`,
    revealedCities,
    routes: view.edges.length,
    suppliesOnBoard,
    plagueOnBoard,
    hollowMen,
    labsDiscovered,
    sealsOpened: world.campaign.opened.length,
  };
  telemetryCache.set(id, data);
  return data;
}

/** Curated crew of 3 living Season 2 survivors for Shot 03 (`CharacterSheet.svelte`) & Shot 09b. */
export const TRAILER_CREW: readonly {
  character: Character;
  color: string;
  supplies: number;
  seatLabel: string;
}[] = [
  {
    color: seatColor(sid("A")),
    supplies: 3,
    seatLabel: "PLAYER 1 · NORTHWATCH",
    character: {
      id: "trailer-maren" as CharacterId,
      name: "Maren Vance",
      job: "radioOperator",
      jobScar: null,
      home: cid("haven-north-atlantic"),
      portrait: 2,
      slots: [
        { kind: "ability", id: "helmsman" },
        { kind: "ability", id: "navigator" },
        null,
        null,
      ],
      exposureTrack: ["empty", "empty", "scar", "empty", "scar", "skull"],
      exposure: 1,
      dead: false,
      diedAt: null,
      scarred: {},
      worker: false,
      carrier: false,
      player: null,
    },
  },
  {
    color: seatColor(sid("B")),
    supplies: 2,
    seatLabel: "PLAYER 2 · MIDSEA",
    character: {
      id: "trailer-kael" as CharacterId,
      name: "Kael Osei",
      job: "captain",
      jobScar: null,
      home: cid("haven-mediterranean"),
      portrait: 5,
      slots: [
        { kind: "ability", id: "runner" },
        { kind: "scar", id: "exhausted" },
        { kind: "ability", id: "scout" },
        null,
      ],
      exposureTrack: ["empty", "scar", "scar", "empty", "scar", "skull"],
      exposure: 2,
      dead: false,
      diedAt: null,
      scarred: { exhausted: { at: cid("istanbul"), month: 6 } },
      worker: false,
      carrier: false,
      player: null,
    },
  },
  {
    color: seatColor(sid("C")),
    supplies: 2,
    seatLabel: "PLAYER 3 · SOUTHREACH",
    character: {
      id: "trailer-sora" as CharacterId,
      name: "Dr. Sora Lin",
      job: "immunologist",
      jobScar: null,
      home: cid("haven-south-atlantic"),
      portrait: 6,
      slots: [
        { kind: "ability", id: "soldier" },
        { kind: "ability", id: "lookout" },
        null,
        null,
      ],
      exposureTrack: ["empty", "empty", "scar", "empty", "skull"],
      exposure: 1,
      dead: false,
      diedAt: null,
      scarred: {},
      worker: false,
      carrier: true,
      player: null,
    },
  },
];

/** Real PlayerCard & InfectionCard specimens for Shot 04 ("Unseal the Legacy") & Shot 06 ("It's Wearing Off"). */
export const TRAILER_CARDS = {
  citySanFrancisco: {
    id: "tr-sf" as CardId,
    kind: "city",
    city: "san-francisco" as CityId,
    improvement: "double",
    search: [],
    companion: null,
  } satisfies PlayerCard,
  cityCairo: {
    id: "tr-cairo" as CardId,
    kind: "city",
    city: "cairo" as CityId,
    improvement: "wild",
    search: [],
    companion: null,
  } satisfies PlayerCard,
  searchParis: {
    id: "tr-search-paris" as CardId,
    kind: "city",
    city: "paris" as CityId,
    improvement: null,
    search: [
      {
        scope: "land",
        result: { t: "companion", companion: "engineer" },
        scratched: true,
      },
    ],
    companion: null,
  } satisfies PlayerCard,
  companionOsaka: {
    id: "tr-osaka" as CardId,
    kind: "city",
    city: "osaka" as CityId,
    improvement: null,
    search: [],
    companion: "localResistance",
  } satisfies PlayerCard,
  eventAirlift: {
    id: "tr-airlift" as CardId,
    kind: "event",
    event: "airlift",
    mode: "rationed",
  } satisfies PlayerCard,
  eventBiodome: {
    id: "tr-biodome" as CardId,
    kind: "event",
    event: "biodomePrototype",
    mode: "unrationed",
  } satisfies PlayerCard,
  epidemics: Array.from(
    { length: 5 },
    (_, i): PlayerCard => ({ id: `tr-ep-${i}` as CardId, kind: "epidemic" }),
  ),
  hollowGather: {
    id: "tr-hollow" as CardId,
    kind: "gather",
  } satisfies InfectionCard,
  infectFrankfurt: {
    id: "tr-inf-frankfurt" as CardId,
    kind: "city",
    city: "frankfurt" as CityId,
    improvement: null,
  } satisfies InfectionCard,
  infectIstanbul1: {
    id: "tr-inf-ist-1" as CardId,
    kind: "city",
    city: "istanbul" as CityId,
    improvement: null,
  } satisfies InfectionCard,
  infectIstanbul2: {
    id: "tr-inf-ist-2" as CardId,
    kind: "city",
    city: "istanbul" as CityId,
    improvement: null,
  } satisfies InfectionCard,
};
