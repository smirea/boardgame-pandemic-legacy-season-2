import { pack, reconned, sealDef, unlocksBehind } from "@repo/game";
import type {
  Campaign,
  CityId,
  Color,
  Game,
  LegacyCardDef,
  ObjectiveDef,
  ReconRoute,
} from "@repo/game";
import { CITY_COLOR, cityColor, cityGlyph } from "#lib/board/CityMarker.svelte";
import { cityName } from "./labels.svelte.ts";
import type { Rich } from "./rich.ts";

export type ObjectiveStatusRow = {
  label: string;
  value: string;
  tone?: "good" | "warn" | "bad" | null;
};

export type ObjectiveRouteRow = {
  name: string;
  cost: Rich;
  status?: { text: string; tone: "good" | "warn" } | null;
};

export type ObjectiveCardNote = {
  kicker: string;
  title: string;
  tone: "rule" | "scar";
  lines: Rich[];
};

export type ObjectiveDetail = {
  card?: LegacyCardDef;
  rule?: Rich;
  rows?: ObjectiveStatusRow[];
  routes?: ObjectiveRouteRow[];
  cards?: ObjectiveCardNote[];
  footer?: Rich;
};

const JOHANNESBURG = "johannesburg" as CityId;
const LAKE_BAIKAL = "lake-baikal" as CityId;
const SIGNAL_COLORS: readonly { color: Color; label: string }[] = [
  { color: "blue", label: "Blue tower" },
  { color: "yellow", label: "Yellow tower" },
  { color: "black", label: "Black tower" },
];

const legacyCard = (id: string) => pack.legacyDeck.find((card) => card.id === id);

const cityRef = (id: CityId) => ({
  glyph: cityGlyph(id),
  color: cityColor(id),
  text: cityName(id),
});

function routeName(route: ReconRoute): string {
  const inside = route.opens ? unlocksBehind(route.opens) : [];
  const regions = inside.flatMap((unlock) => (unlock.t === "region" ? [unlock.region] : []));
  if (regions.length) return pack.regions.find((region) => region.id === regions[0])!.name;
  return route.opens ? sealDef(route.opens).name : route.id;
}

function routeRow(route: ReconRoute, game?: Game | null): ObjectiveRouteRow {
  const cards = `${route.color} card${route.count === 1 ? "" : "s"}`;
  const cost: Rich = [
    `${route.count}${route.unique ? " different" : ""} `,
    { glyph: "card", color: CITY_COLOR[route.color], text: cards },
    " at ",
    cityRef(route.city),
    ...(route.needsCenter ? [" (+ ", { glyph: "center" as const, text: "center" }, ")"] : []),
  ];
  const status =
    game && route.needsCenter
      ? game.locations[route.city]?.center
        ? { text: "Center built", tone: "good" as const }
        : { text: "Needs center", tone: "warn" as const }
      : !route.needsCenter
        ? { text: "No center needed", tone: "good" as const }
        : null;
  return { name: routeName(route), cost, status };
}

/**
 * Extra details and related cards shown on hover for objectives whose tag title alone is not self-explanatory.
 * Returns null for straightforward objectives (supply centers, connect cities, searches).
 */
export function objectiveDetail(
  objective: ObjectiveDef,
  campaign?: Campaign,
  game?: Game | null,
): ObjectiveDetail | null {
  switch (objective.id) {
    case "prologueCenters":
    case "buildCenters":
    case "connectCities":
    case "searches":
      return null;

    case "plan": {
      const card = campaign ? legacyCard("11-05") : undefined;
      return card ? { card } : null;
    }

    case "deliverSample": {
      const card = campaign ? legacyCard("12-04") : undefined;
      const totalDoses = pack.numbers.selfInfectDoses;
      const dosesLeft = campaign ? Math.max(0, totalDoses - campaign.dosesUsed) : totalDoses;
      const hasCarrierRule = Boolean(campaign?.rules.includes("carrier"));
      const carrier =
        campaign && game
          ? game.seats
              .map((seat) => campaign.characters[game.players[seat]!.character])
              .find((character) => character?.carrier && !character.dead)
          : undefined;
      const hasCenter = game
        ? Boolean(game.locations[JOHANNESBURG]?.center)
        : Boolean(campaign?.locations[JOHANNESBURG]?.permanent.includes("center"));

      const rows: ObjectiveStatusRow[] = [];
      if (campaign) {
        if (carrier) {
          rows.push({ label: "Sample", value: `Carried by ${carrier.name}`, tone: "good" });
        } else if (hasCarrierRule) {
          rows.push(
            dosesLeft > 0
              ? {
                  label: "Sample",
                  value: `At ${cityName(LAKE_BAIKAL)} · ${dosesLeft}/${totalDoses} doses left`,
                  tone: "warn",
                }
              : { label: "Sample", value: `No doses left (0/${totalDoses})`, tone: "bad" },
          );
        } else {
          rows.push({
            label: "Sample",
            value: campaign.locations[LAKE_BAIKAL]?.revealed
              ? `Reach PEARL lab at ${cityName(LAKE_BAIKAL)}`
              : "PEARL lab not reached yet",
            tone: "warn",
          });
        }
        rows.push({
          label: cityName(JOHANNESBURG),
          value: hasCenter ? "Supply center built" : "Needs a supply center",
          tone: hasCenter ? "good" : "warn",
        });
      }

      const cards: ObjectiveCardNote[] | undefined = hasCarrierRule
        ? [
            {
              kicker: "Door Q · Action",
              title: "Self-Infect",
              tone: "rule",
              lines: [
                [
                  "At ",
                  cityRef(LAKE_BAIKAL),
                  `, spend 1 of ${totalDoses} doses (${dosesLeft} left): scratch exposures until you reveal a `,
                  { glyph: "scar", text: "scar" },
                  " (Carrier) or skull (death).",
                ],
              ],
            },
            {
              kicker: "Door 27 · 2-slot scar",
              title: "Carrier",
              tone: "scar",
              lines: [
                [
                  "Covers 2 slots on your character card (sparing other ",
                  { glyph: "scar", text: "scars" },
                  " if possible).",
                ],
                ["Moves only by Drive or Ferry — no other abilities or events can move you."],
                [
                  "Must discard a ",
                  { glyph: "card", text: "City card" },
                  " matching each city’s colour to enter it (havens are free).",
                ],
                ["At game end, win or lose, destroy this character."],
              ],
            },
          ]
        : undefined;

      return {
        ...(card ? { card } : {}),
        ...(!card
          ? {
              rule: [
                "Carry the sample from ",
                cityRef(LAKE_BAIKAL),
                " to a ",
                { glyph: "center", text: "supply center" },
                " in ",
                cityRef(JOHANNESBURG),
                ".",
              ],
            }
          : {}),
        ...(rows.length ? { rows } : {}),
        ...(cards ? { cards } : {}),
      };
    }

    case "triangulate": {
      const rows: ObjectiveStatusRow[] = game
        ? SIGNAL_COLORS.map(({ color, label }) => {
            const built = pack.cities
              .filter((city) => city.color === color && game.locations[city.id]?.tower)
              .map((city) => cityName(city.id));
            return {
              label,
              value: built.length ? built.join(", ") : "Needed",
              tone: built.length ? "good" : "warn",
            };
          })
        : [];
      return {
        rule: [
          "Have a ",
          { glyph: "tower", text: "satellite tower" },
          " in a blue, yellow, and black city at the same time.",
        ],
        ...(rows.length ? { rows } : {}),
        footer: [
          "Completing this opens ",
          { glyph: "door", text: "door 35" },
          ". Destroyed at game end once completed.",
        ],
      };
    }

    case "defect": {
      const held = game
        ? pack.cities
            .filter((city) => city.kind === "haven" && (game.locations[city.id]?.hollow ?? 0) > 0)
            .map((city) => cityName(city.id))
        : null;
      return {
        rule: [
          "Have at least 1 ",
          { glyph: "hollow", text: "Hollow Man" },
          " on 3 different ",
          { glyph: "haven", text: "havens" },
          " at the same time.",
        ],
        ...(held
          ? {
              rows: [
                {
                  label: `Havens (${held.length}/3)`,
                  value: held.length ? held.join(", ") : "None hold Hollow Men yet",
                  tone: held.length >= 3 ? "good" : held.length > 0 ? "warn" : null,
                },
              ],
            }
          : {}),
        footer: ["Counts as complete in October’s second game if completed in a lost first game."],
      };
    }

    case "reconRegion": {
      const route = pack.reconRoutes.find((candidate) => candidate.id === "north-america");
      return {
        ...(route ? { routes: [routeRow(route, game)] } : {}),
        footer: ["Counts as complete in January’s second game if completed in a lost first game."],
      };
    }

    case "reconEastAsia": {
      const route = pack.reconRoutes.find((candidate) => candidate.id === "hidden:east-asia");
      const known = !campaign || campaign.routes.includes("hidden:east-asia");
      return {
        ...(known && route
          ? { routes: [routeRow(route, game)] }
          : {
              rule: [
                "Recon route from ",
                cityRef("kolkata" as CityId),
                " is not known yet — Monitor frequencies at a ",
                { glyph: "tower", text: "satellite tower" },
                " to uncover it.",
              ],
            }),
        footer: ["Counts as complete in September’s second game if completed in a lost first game."],
      };
    }

    case "reconNewArea": {
      const routes = pack.reconRoutes
        .filter(
          (route) =>
            route.counts.includes("reconNewArea") &&
            (!campaign ||
              (campaign.routes.includes(route.id) &&
                !reconned(campaign, route) &&
                Boolean(campaign.locations[route.city]?.revealed))),
        )
        .map((route) => routeRow(route, game));
      return {
        rule: ["Perform any Recon action to explore an unknown region:"],
        ...(routes.length
          ? { routes }
          : { rows: [{ label: "Routes", value: "No known un-reconned regions", tone: null }] }),
      };
    }

    case "lostHaven": {
      const found = campaign
        ? pack.cities
            .filter(
              (city) =>
                city.kind === "haven" && city.lost && Boolean(campaign.locations[city.id]?.revealed),
            )
            .map((city) => cityName(city.id))
        : null;
      return {
        rule: ["Move a pawn into a lost ", { glyph: "haven", text: "haven" }, "."],
        ...(found
          ? {
              rows: [
                {
                  label: "On the map",
                  value: found.length ? found.join(", ") : "None revealed yet — find via sea Searches",
                  tone: found.length ? "good" : "warn",
                },
              ],
            }
          : {}),
        footer: ["Destroyed at game end once completed."],
      };
    }
  }
}
