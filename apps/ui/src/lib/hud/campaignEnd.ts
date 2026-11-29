import {
  cityDef,
  ending,
  grid,
  LABS,
  pack,
  SCORE_TIERS,
  scoreBreakdown,
} from "@repo/game";
import type { Campaign, Character, CityId, LegacyCardDef, ScoreBreakdown } from "@repo/game";
import { cityColor } from "#lib/board/CityMarker.svelte";
import { ENDING_TIERS } from "#lib/story/script.ts";
import { cityName, MONTHS } from "./labels.svelte.ts";

export type LabGem = "opal" | "jade" | "topaz" | "pearl";

export type FateBand = {
  /** Left-to-right meter index: 0 (≤ 400) .. 4 (851+). */
  rank: number;
  /** Index into SCORE_TIERS / ENDING_TIERS: 0 (851+) .. 4 (≤ 400). */
  tierIndex: number;
  min: number;
  max: number;
  short: string;
  label: string;
};

/** The five score brackets ordered low-to-high for the horizontal Fate Meter. */
export const FATE_BANDS: readonly FateBand[] = [...SCORE_TIERS]
  .toReversed()
  .map((tier, rank) => ({
    rank,
    tierIndex: tier.index,
    min: tier.min,
    max: tier.max,
    short: tier.short,
    label: tier.label,
  }));

const EPILOGUE_VOICE_IDS = {
  delivered: ["12_11_851", "12_11_701", "12_12_551", "12_12_401", "12_12_400"],
  failed: ["12_09_851", "12_09_701", "12_10_551", "12_10_401", "12_10_400"],
} as const;

const EPILOGUE_TITLES = {
  delivered: [
    "Light Ahead",
    "Civilization Rekindled",
    "The Long Rebuild",
    "On the Front Lines",
    "Too Little, Too Late",
  ],
  failed: [
    "Saviors of a New World",
    "When Everyone Else Gave Up",
    "Remember What We Did",
    "We Will Be Gone Soon",
    "Found in the Ruins",
  ],
} as const;

const LAB_INFO: Record<string, { gem: LabGem; name: string; color: string }> = {
  [LABS.opal]: { gem: "opal", name: "Opal Lab", color: "#5ecfd4" },
  [LABS.jade]: { gem: "jade", name: "Jade Lab", color: "#4ac784" },
  [LABS.topaz]: { gem: "topaz", name: "Topaz Lab", color: "#efb544" },
  "lake-baikal": { gem: "pearl", name: "Pearl Lab", color: "#d4e6f4" },
};

const REGION_SHORT: Record<string, string> = {
  havens: "Havens",
  atlantic: "Atlantic",
  "north-america": "N. America",
  "south-america": "S. America",
  europe: "Europe",
  africa: "Africa",
  "middle-east": "Mid. East & S. Asia",
  "east-asia": "East Asia",
  "new-zealand": "New Zealand",
  utopia: "Utopia",
};

/** Maps any score onto 0..100 across five equal-width 20% bracket segments (thresholds at 20/40/60/80%). */
export function meterPercent(score: number): number {
  if (score <= 0) return 0;
  if (score <= 400) return (score / 400) * 20;
  if (score <= 550) return 20 + ((score - 400) / 150) * 20;
  if (score <= 700) return 40 + ((score - 550) / 150) * 20;
  if (score <= 850) return 60 + ((score - 700) / 150) * 20;
  return Math.min(100, 80 + ((score - 850) / 150) * 20);
}

/** Left-to-right meter rank (0 = ≤400, 1 = 401–550, 2 = 551–700, 3 = 701–850, 4 = 851+). */
export function meterRank(score: number): number {
  if (score >= 851) return 4;
  if (score >= 701) return 3;
  if (score >= 551) return 2;
  if (score >= 401) return 1;
  return 0;
}

/** Compact deterministic fingerprint for remembering whether this browser already watched this campaign's ceremony. */
export function campaignFingerprint(campaign: Campaign): string {
  const detail = scoreBreakdown(campaign);
  const results = campaign.results
    .map((entry) => `${entry.month}.${entry.attempt}${entry.won ? "W" : "L"}`)
    .join(",");
  const cast = Object.values(campaign.characters)
    .map((entry) => `${entry.id}:${entry.name}:${entry.dead ? "x" : "a"}`)
    .join(",");
  return `${detail.total}|${campaign.sampleDelivered ? 1 : 0}|${results}|${cast}`;
}

export type PopulationSweepGroup = {
  id: string;
  name: string;
  shortName: string;
  color: string;
  population: number;
  cities: { city: CityId; name: string; population: number }[];
};

export type LabTallyEntry = {
  city: CityId;
  cityName: string;
  gem: LabGem;
  name: string;
  color: string;
  points: number;
};

export type ForsakenTallyEntry = {
  city: CityId;
  name: string;
  points: number;
};

export type MonthTallyEntry = {
  month: number;
  name: string;
  short: string;
  outcome: "early" | "late" | "lost" | "unplayed";
  points: number;
  turns: number;
  deaths: number;
  scars: number;
};

export type CrewRecord = {
  character: Character;
  jobName: string;
  games: number;
  wins: number;
  abilities: string[];
  scars: string[];
  diedAtName: string | null;
};

export type FinaleData = {
  fingerprint: string;
  breakdown: ScoreBreakdown;
  delivered: boolean;
  tierIndex: number;
  rank: number;
  rangeLabel: string;
  shortRange: string;
  bracket: string;
  epilogueTitle: string;
  epilogueText: string;
  epilogueVoiceId: string;
  outcomeCardId: "12-06" | "12-07";
  tierCardId: "12-09" | "12-10" | "12-11" | "12-12";
  tierCardSide: "a" | "b";
  triumphant: boolean;
  months: MonthTallyEntry[];
  populationGroups: PopulationSweepGroup[];
  labs: LabTallyEntry[];
  forsaken: ForsakenTallyEntry[];
  crew: CrewRecord[];
  cards: { card: LegacyCardDef; side: "a" | "b"; caption: string }[];
  stats: {
    gamesPlayed: number;
    wins: number;
    losses: number;
    gridCities: number;
    regionsCharted: number;
    totalRegions: number;
    permanentStructures: number;
    turns: number;
    incidents: number;
    epidemics: number;
    fallen: number;
  };
};

const byWestToEast = (a: CityId, b: CityId) =>
  (pack.positions[a]?.x ?? 0) - (pack.positions[b]?.x ?? 0);

const cardById = (id: string) => pack.legacyDeck.find((entry) => entry.id === id)!;

export function buildFinaleData(campaign: Campaign): FinaleData {
  const breakdown = scoreBreakdown(campaign);
  const end = ending(campaign);
  const delivered = campaign.sampleDelivered;
  const branch = delivered ? "delivered" : "failed";
  const tierStory = ENDING_TIERS[branch][end.tierIndex] ?? ENDING_TIERS.failed[4]!;

  const months: MonthTallyEntry[] = breakdown.months.map((entry) => {
    const games = campaign.results.filter((result) => result.month === entry.month);
    return {
      month: entry.month,
      name: MONTHS[entry.month] ?? `Month ${entry.month}`,
      short: (MONTHS[entry.month] ?? `M${entry.month}`).slice(0, 3),
      outcome: entry.outcome,
      points: entry.points,
      turns: games.reduce((sum, result) => sum + (result.chronicle?.turns ?? 0), 0),
      deaths: games.reduce((sum, result) => sum + (result.chronicle?.deaths.length ?? 0), 0),
      scars: games.reduce((sum, result) => sum + (result.chronicle?.scars.length ?? 0), 0),
    };
  });

  // Group on-grid locations with >0 population by region (havens together) and order west-to-east for the map sweep.
  const regionBuckets = new Map<
    string,
    { name: string; color: string; cities: { city: CityId; name: string; population: number }[] }
  >();
  for (const loc of breakdown.population.locations) {
    if (loc.population <= 0) continue;
    const def = cityDef(loc.city);
    const key = def.kind === "haven" ? "havens" : def.region;
    let bucket = regionBuckets.get(key);
    if (!bucket) {
      const regionName =
        key === "havens"
          ? "The Havens"
          : (pack.regions.find((region) => region.id === key)?.name ?? key);
      bucket = {
        name: regionName,
        color: key === "havens" ? "#89c2b8" : cityColor(loc.city),
        cities: [],
      };
      regionBuckets.set(key, bucket);
    }
    bucket.cities.push({ city: loc.city, name: cityName(loc.city), population: loc.population });
  }
  const populationGroups: PopulationSweepGroup[] = [...regionBuckets.entries()]
    .map(([id, bucket]) => {
      bucket.cities.sort((a, b) => byWestToEast(a.city, b.city));
      const meanX =
        bucket.cities.reduce((sum, entry) => sum + (pack.positions[entry.city]?.x ?? 0), 0) /
        Math.max(1, bucket.cities.length);
      return {
        meanX,
        group: {
          id,
          name: bucket.name,
          shortName: REGION_SHORT[id] ?? bucket.name,
          color: bucket.color,
          population: bucket.cities.reduce((sum, entry) => sum + entry.population, 0),
          cities: bucket.cities,
        },
      };
    })
    .toSorted((a, b) => a.meanX - b.meanX)
    .map((entry) => entry.group);

  const labs: LabTallyEntry[] = [...breakdown.labs.cities].toSorted(byWestToEast).map((city) => {
    const meta = LAB_INFO[city] ?? { gem: "opal" as const, name: "Laboratory", color: "#5ecfd4" };
    return {
      city,
      cityName: cityName(city),
      gem: meta.gem,
      name: meta.name,
      color: meta.color,
      points: 25,
    };
  });

  const forsaken: ForsakenTallyEntry[] = [...breakdown.forsaken.cities]
    .toSorted(byWestToEast)
    .map((city) => ({ city, name: cityName(city), points: -5 }));

  const crew: CrewRecord[] = Object.values(campaign.characters)
    .filter(
      (character) =>
        !character.worker ||
        campaign.results.some((result) => result.characters.includes(character.id)),
    )
    .map((character) => {
      const played = campaign.results.filter(
        (result) => result.month >= 1 && result.characters.includes(character.id),
      );
      const jobName =
        pack.jobs.find((job) => job.id === character.job)?.name ??
        (character.worker ? "Haven Worker" : "Survivor");
      const abilities = character.slots.flatMap((slot) =>
        slot?.kind === "ability"
          ? [pack.abilities.find((entry) => entry.id === slot.id)?.name ?? slot.id]
          : [],
      );
      const scars = character.slots.flatMap((slot) =>
        slot?.kind === "scar"
          ? [pack.scars.find((entry) => entry.id === slot.id)?.name ?? slot.id]
          : [],
      );
      return {
        character,
        jobName,
        games: played.length,
        wins: played.filter((result) => result.won).length,
        abilities,
        scars,
        diedAtName: character.diedAt ? cityName(character.diedAt) : null,
      };
    })
    .toSorted(
      (a, b) =>
        Number(a.character.dead) - Number(b.character.dead) ||
        b.games - a.games ||
        a.character.name.localeCompare(b.character.name),
    );

  const onGrid = grid(campaign);
  const campaignGames = campaign.results.filter((result) => result.month >= 1);
  const permanentStructures = Object.values(campaign.locations).reduce(
    (sum, loc) => sum + loc.permanent.length,
    0,
  );

  const cards: { card: LegacyCardDef; side: "a" | "b"; caption: string }[] = [
    { card: cardById("12-05"), side: "b", caption: "At Last" },
    {
      card: cardById(end.outcome),
      side: "b",
      caption: delivered ? "Sample Delivered" : "Sample Not Delivered",
    },
    { card: cardById("12-08"), side: "b", caption: "The Final Reckoning" },
    { card: cardById(end.tier), side: end.side, caption: end.bracket },
    { card: cardById("12-13"), side: "a", caption: "End of the Legacy Deck" },
  ];

  return {
    fingerprint: campaignFingerprint(campaign),
    breakdown,
    delivered,
    tierIndex: end.tierIndex,
    rank: 4 - end.tierIndex,
    rangeLabel: end.range,
    shortRange: end.short,
    bracket: end.bracket,
    epilogueTitle: EPILOGUE_TITLES[branch][end.tierIndex]!,
    epilogueText: tierStory.text,
    epilogueVoiceId: EPILOGUE_VOICE_IDS[branch][end.tierIndex]!,
    outcomeCardId: end.outcome,
    tierCardId: end.tier,
    tierCardSide: end.side,
    triumphant: delivered && end.tierIndex <= 2,
    months,
    populationGroups,
    labs,
    forsaken,
    crew,
    cards,
    stats: {
      gamesPlayed: campaignGames.length,
      wins: campaignGames.filter((result) => result.won).length,
      losses: campaignGames.filter((result) => !result.won).length,
      gridCities: pack.cities.filter((city) => city.kind === "city" && onGrid.has(city.id)).length,
      regionsCharted: campaign.regions.length,
      totalRegions: pack.regions.length,
      permanentStructures,
      turns: campaignGames.reduce((sum, result) => sum + (result.chronicle?.turns ?? 0), 0),
      incidents: campaignGames.reduce((sum, result) => sum + (result.chronicle?.incidents ?? 0), 0),
      epidemics: campaignGames.reduce((sum, result) => sum + (result.chronicle?.epidemics ?? 0), 0),
      fallen: Object.values(campaign.characters).filter((character) => character.dead).length,
    },
  };
}
