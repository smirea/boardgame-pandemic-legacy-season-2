import type { CityId, RegionId } from "../ids";
import type { CityDef, Color, EdgeDef, EdgeKind, RegionDef, Seal } from "./types";

type RegionRow = [id: string, name: string, revealed?: boolean];

const regionRows: RegionRow[] = [
  ["atlantic", "Atlantic", true],
  ["north-america", "North America"],
  ["south-america", "South America"],
  ["europe", "Europe"],
  ["africa", "Africa"],
  ["middle-east", "Middle East and South Asia"],
  ["east-asia", "East Asia"],
  ["coral-sea", "Coral Sea"],
  ["new-zealand", "New Zealand"],
  ["eastern-pacific", "Eastern Pacific"],
  ["indian-ocean", "Indian Ocean"],
  ["utopia", "Utopia"],
];

/** Flags: `p` port, `g` on the grid at campaign start, `i` infested from the start, `l` lost haven. */
type CityRow = [
  id: string,
  name: string,
  lat: number,
  lon: number,
  color: Color | "haven",
  population: number,
  playerCards: number,
  flags?: string,
];

const cityRows: Record<string, CityRow[]> = {
  atlantic: [
    ["haven-north-atlantic", "Northwatch", 45, -40, "haven", 3, 0, "pg"],
    ["haven-mediterranean", "Midsea", 36, -4, "haven", 3, 0, "pg"],
    ["haven-south-atlantic", "Southreach", 3, -25, "haven", 3, 0, "pg"],
    ["new-york", "New York", 40.71, -74.01, "blue", 3, 4, "pg"],
    ["washington", "Washington", 38.91, -77.04, "blue", 3, 4, "pg"],
    ["jacksonville", "Jacksonville", 30.33, -81.66, "yellow", 3, 4, "pg"],
    ["sao-paulo", "São Paulo", -23.55, -46.63, "yellow", 3, 4, "pg"],
    ["london", "London", 51.51, -0.13, "blue", 3, 4, "pg"],
    ["istanbul", "Istanbul", 41.01, 28.98, "black", 3, 4, "pg"],
    ["tripoli", "Tripoli", 32.89, 13.19, "black", 3, 4, "pg"],
    ["cairo", "Cairo", 30.04, 31.24, "black", 3, 4, "pg"],
    ["lagos", "Lagos", 6.52, 3.38, "yellow", 3, 4, "pg"],
  ],
  "north-america": [
    ["chicago", "Chicago", 41.88, -87.63, "blue", 2, 2],
    ["san-francisco", "San Francisco", 37.77, -122.42, "blue", 2, 2, "p"],
    ["denver", "Denver", 39.74, -104.99, "blue", 2, 2],
    ["atlanta", "Atlanta", 33.75, -84.39, "blue", 1, 1],
    ["los-angeles", "Los Angeles", 34.05, -118.24, "yellow", 1, 1, "p"],
    ["mexico-city", "Mexico City", 19.43, -99.13, "yellow", 1, 1],
  ],
  "south-america": [
    ["bogota", "Bogotá", 4.71, -74.07, "yellow", 2, 2],
    ["lima", "Lima", -12.05, -77.04, "yellow", 1, 1, "p"],
    ["santiago", "Santiago", -33.45, -70.67, "yellow", 1, 1],
    ["buenos-aires", "Buenos Aires", -34.6, -58.38, "yellow", 2, 2, "p"],
  ],
  europe: [
    ["paris", "Paris", 48.86, 2.35, "blue", 2, 2],
    ["frankfurt", "Frankfurt", 50.11, 8.68, "blue", 2, 2],
    ["st-petersburg", "St. Petersburg", 59.93, 30.34, "blue", 1, 1, "p"],
    ["moscow", "Moscow", 55.76, 37.62, "black", 1, 1],
  ],
  africa: [
    ["kinshasa", "Kinshasa", -4.44, 15.27, "yellow", 1, 1, "i"],
    ["khartoum", "Khartoum", 15.5, 32.56, "yellow", 1, 1, "i"],
    ["dar-es-salaam", "Dar es Salaam", -6.79, 39.21, "yellow", 2, 2, "pi"],
    ["antananarivo", "Antananarivo", -18.88, 47.51, "black", 2, 2, "p"],
    ["johannesburg", "Johannesburg", -26.2, 28.05, "blue", 2, 2],
  ],
  "middle-east": [
    ["baghdad", "Baghdad", 33.31, 44.36, "black", 2, 2, "i"],
    ["riyadh", "Riyadh", 24.71, 46.68, "black", 2, 2],
    ["tehran", "Tehran", 35.69, 51.39, "black", 1, 1],
    ["delhi", "Delhi", 28.61, 77.21, "black", 1, 1, "i"],
    ["new-mumbai", "New Mumbai", 19.03, 73.03, "black", 2, 2, "pi"],
    ["kolkata", "Kolkata", 22.57, 88.36, "black", 1, 1, "pi"],
  ],
  "east-asia": [
    ["jakarta", "Jakarta", -6.21, 106.85, "red", 1, 1, "p"],
    ["bangkok", "Bangkok", 13.76, 100.5, "red", 1, 1, "p"],
    ["ho-chi-minh-city", "Ho Chi Minh City", 10.82, 106.63, "red", 1, 1, "p"],
    ["manila", "Manila", 14.6, 120.98, "red", 1, 1, "pi"],
    ["hong-kong", "Hong Kong", 22.32, 114.17, "red", 1, 1, "p"],
    ["shanghai", "Shanghai", 31.23, 121.47, "red", 1, 1, "pi"],
    ["seoul", "Seoul", 37.57, 126.98, "red", 1, 1, "p"],
    ["tokyo", "Tokyo", 35.68, 139.69, "red", 1, 1, "pi"],
    ["osaka", "Osaka", 34.69, 135.5, "red", 1, 1, "pi"],
  ],
  "coral-sea": [["haven-coral-sea", "Coralhold", -18, 155, "haven", 1, 0, "pl"]],
  "new-zealand": [["wellington", "Wellington", -41.29, 174.78, "blue", 2, 0, "px"]],
  "eastern-pacific": [["haven-eastern-pacific", "Farwater", -2, -92, "haven", 3, 0, "pl"]],
  "indian-ocean": [["haven-indian-ocean", "Monsoon Rest", -5, 55, "haven", 3, 0, "pl"]],
  utopia: [
    ["utopia", "Utopia", 40, 103, "red", 8, 1],
    ["lake-baikal", "Lake Baikal", 53.5, 108, "red", 1, 0, "lx"],
  ],
};

/** What the first pawn to arrive opens. */
const arrivals: Record<string, Seal> = {
  "haven-eastern-pacific": { t: "package", id: 6 },
  "haven-indian-ocean": { t: "door", id: "11" },
  "lake-baikal": { t: "door", id: "22" },
};
const arrivalsAfter: Record<string, Seal> = { "lake-baikal": { t: "package", id: 8 } };

export const regions: RegionDef[] = regionRows.map(([id, name, revealed = false]) => ({
  id: id as RegionId,
  name,
  startsRevealed: revealed,
}));

/**
 * Paris is the only location between the Channel and the Sahara, so a plain nearest-location split hands
 * it the Bay of Biscay, Iberia and the western Mediterranean, and fogs the water the starting lanes sail
 * from Midsea. It claims less, enough to leave that water to the Atlantic.
 */
const groundWeights: Record<string, number> = { paris: -16, "haven-mediterranean": 30 };

export const cities: CityDef[] = Object.entries(cityRows).flatMap(([region, rows]) =>
  rows.map(([id, name, lat, lon, color, population, playerCards, flags = ""]) => ({
    id: id as CityId,
    name,
    region: region as RegionId,
    lat,
    lon,
    kind: color === "haven" ? ("haven" as const) : ("city" as const),
    color: color === "haven" ? null : color,
    port: flags.includes("p"),
    population,
    playerCards,
    startsOnGrid: flags.includes("g"),
    ...(flags.includes("l") ? { lost: true } : {}),
    ...(flags.includes("i") ? { startsInfested: true } : {}),
    ...(flags.includes("x") ? { noInfectionCards: true } : {}),
    ...(arrivals[id] ? { arrival: arrivals[id] } : {}),
    ...(arrivalsAfter[id] ? { arrivalAfter: arrivalsAfter[id] } : {}),
    ...(groundWeights[id] ? { groundWeight: groundWeights[id] } : {}),
  })),
);

export const edge = (a: string, b: string, kind: EdgeKind): EdgeDef => ({
  a: a as CityId,
  b: b as CityId,
  kind,
});

export const startingEdges: EdgeDef[] = [
  ["new-york", "washington"],
  ["washington", "jacksonville"],
  ["new-york", "haven-north-atlantic"],
  ["london", "haven-north-atlantic"],
  ["haven-north-atlantic", "haven-south-atlantic"],
  ["haven-north-atlantic", "haven-mediterranean"],
  ["jacksonville", "haven-south-atlantic"],
  ["new-york", "jacksonville"],
  ["haven-mediterranean", "tripoli"],
  ["haven-mediterranean", "istanbul"],
  ["istanbul", "cairo"],
  ["tripoli", "cairo"],
  ["haven-mediterranean", "haven-south-atlantic"],
  ["haven-south-atlantic", "lagos"],
  ["haven-south-atlantic", "sao-paulo"],
  ["lagos", "sao-paulo"],
].map(([a, b]) => edge(a!, b!, "sea"));

/** Routes that documented campaigns drew. They seed the candidate list alongside the geographic scan. */
export const documentedEdges: EdgeDef[] = [
  ...(
    [
      ["chicago", "washington"],
      ["paris", "london"],
      ["kinshasa", "lagos"],
      ["baghdad", "cairo"],
      ["jacksonville", "atlanta"],
      ["chicago", "denver"],
      ["denver", "los-angeles"],
      ["los-angeles", "san-francisco"],
      ["los-angeles", "mexico-city"],
      ["sao-paulo", "lima"],
      ["lima", "bogota"],
      ["istanbul", "frankfurt"],
      ["st-petersburg", "frankfurt"],
      ["frankfurt", "moscow"],
      ["moscow", "tehran"],
      ["tehran", "delhi"],
      ["tehran", "kolkata"],
      ["baghdad", "new-mumbai"],
      ["new-mumbai", "kolkata"],
      ["cairo", "khartoum"],
      ["kinshasa", "johannesburg"],
      ["johannesburg", "dar-es-salaam"],
      ["kolkata", "ho-chi-minh-city"],
      ["ho-chi-minh-city", "hong-kong"],
      ["seoul", "shanghai"],
      ["shanghai", "utopia"],
      ["utopia", "lake-baikal"],
    ] as const
  ).map(([a, b]) => edge(a, b, "land")),
  ...(
    [
      ["jakarta", "kolkata"],
      ["jakarta", "haven-coral-sea"],
      ["haven-coral-sea", "wellington"],
      ["lima", "haven-eastern-pacific"],
      ["los-angeles", "haven-eastern-pacific"],
      ["london", "st-petersburg"],
      ["new-mumbai", "haven-indian-ocean"],
      ["dar-es-salaam", "haven-indian-ocean"],
      ["lagos", "antananarivo"],
      ["antananarivo", "haven-indian-ocean"],
      ["hong-kong", "manila"],
      ["ho-chi-minh-city", "seoul"],
      ["ho-chi-minh-city", "tokyo"],
      ["ho-chi-minh-city", "osaka"],
      ["jakarta", "bangkok"],
      ["osaka", "seoul"],
      ["osaka", "shanghai"],
      // A real campaign drew these lanes round Cape Horn and the Cape of Good Hope.
      ["lima", "lagos"],
      ["buenos-aires", "sao-paulo"],
      ["lagos", "dar-es-salaam"],
    ] as const
  ).map(([a, b]) => edge(a, b, "sea")),
];

/**
 * The red region lines printed on the board and its map stickers, as `[lat, lon]` corners. A sea lane may
 * cross at most one. Each starts on the coast or just inland, as printed. Where the printed line stops at ocean the board leaves
 * dark, it runs on into the uncharted ground (`uncharted`) to the edge of the chart, so no course slips round its end.
 * The southern ones run well past the frame, because a course rounding a cape may bow a little beyond it.
 * Longitudes run past 180 where the chart does (it is centred on 11°E). The board's note on what they mean stands by
 * the first one in sight: the Cape line south of Johannesburg, where the table looks for it, and before Africa is
 * revealed the others in the order players come upon them (100°W beside Mexico City, then the Drake Passage).
 */
export const redLines: { printed: string; corners: [lat: number, lon: number][] }[] = [
  // South from the Cape of Good Hope, below Johannesburg.
  {
    printed: "door 57",
    corners: [
      [-34.3, 20],
      [-75, 20],
    ],
  },
  // From the Mexican coast, as printed beneath it, so none of it runs over Mexico City's ground.
  {
    printed: "door 60",
    corners: [
      [16.95, -100],
      [-75, -100],
    ],
  },
  // Through the Magellan Strait and Tierra del Fuego, then across the Drake Passage.
  {
    printed: "board",
    corners: [
      [-52, -68.4],
      [-75, -68.4],
    ],
  },
  // Down the Somali coast to the northern tip of Madagascar, west of the Indian Ocean haven.
  {
    printed: "door 65",
    corners: [
      [10.5, 50.6],
      [-12.6, 49.3],
    ],
  },
  // From beside Ho Chi Minh City across Borneo to the north-west coast of Australia.
  {
    printed: "door 63",
    corners: [
      [9.2, 105.1],
      [-16, 128.5],
    ],
  },
  // From the Chinese coast across the Taiwan Strait and southern Taiwan, east across the Pacific,
  // south of Shanghai and Japan, north of Hong Kong and Manila.
  {
    printed: "door 56",
    corners: [
      [23, 116.2],
      [23, 190.9],
    ],
  },
  // From Queensland east, north of the Coral Sea haven.
  {
    printed: "door 59",
    corners: [
      [-16, 145],
      [-16, 190.9],
    ],
  },
];

/**
 * Ground the printed board leaves dark: sea and land no map sticker covers, so no line may cross it. Each owns the
 * ground nearest it, beside the locations, in the one partition that decides what is unexplored, and lies under the
 * fog. The Bay of Bengal is covered by the South East Asia sticker, which prints the lane from Kolkata to Jakarta
 * across it, so it opens with Jakarta; the rest stay dark for good. Central Asia lies between the Europe sticker,
 * which ends just east of Moscow, and the Middle East sticker, whose top edge runs above Tehran and Delhi; Tibet and
 * Myanmar between that sticker's east edge, past Kolkata, and the East Asia stickers.
 * Longitudes run past 180 where the chart does.
 */
export const uncharted: { id: string; lat: number; lon: number; revealedWith: string | null }[] = [
  { id: "bay-of-bengal", lat: 12, lon: 88, revealedWith: "jakarta" },
  { id: "indian-ocean", lat: -15, lon: 80, revealedWith: null },
  { id: "west-australia", lat: -30, lon: 112, revealedWith: null },
  { id: "central-asia", lat: 47, lon: 64, revealedWith: null },
  { id: "tibet", lat: 34, lon: 88, revealedWith: null },
  { id: "myanmar", lat: 24, lon: 93, revealedWith: null },
  { id: "north-pacific", lat: 20, lon: 160, revealedWith: null },
  { id: "south-pacific", lat: -25, lon: 182, revealedWith: null },
  { id: "east-pacific", lat: 5, lon: -135, revealedWith: null },
  { id: "northeast-pacific", lat: 35, lon: -160, revealedWith: null },
  { id: "southeast-pacific", lat: -35, lon: -125, revealedWith: null },
  { id: "northern-canada", lat: 64, lon: -105, revealedWith: null },
  { id: "arctic-russia", lat: 68, lon: 150, revealedWith: null },
];
