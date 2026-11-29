import { neighbours, pack } from "@repo/game";
import type { Action, CardId, CityId, SeatId, World } from "@repo/game";
import { cityColor } from "#lib/board/CityMarker.svelte";
import { ACTION_NAMES, cardRef, cityName, cityRef, cubeCount, seatName } from "./labels.svelte.ts";
import { withGlyphs } from "./rich.ts";
import type { Rich } from "./rich.ts";

/** One thing the active player did this turn, in the order they did it. */
export type TurnStep = {
  seq: number;
  name: string;
  /** What it was done to, said once: where, which card, with whom, how many cubes. */
  detail: Rich;
  kind: "action" | "event";
  /** Whether it spent any of the turn's actions. */
  paid: boolean;
  /** How many times in a row it was taken, which the list shows as one row. */
  count: number;
};

/** An action as the log keeps it: the command, and the city its seat stood in when it took it. */
type Taken = { seq: number; action: Action; paid: boolean; here: CityId };

/** Cubes moved one click at a time to or from one place, which read as one notice with their total. */
function pile(taken: Taken): string | null {
  const { action } = taken;
  switch (action.a) {
    case "deliver":
      return `deliver:${action.to ?? taken.here}`;
    case "pickUp":
      return `pickUp:${taken.here}`;
    case "transfer":
      return `transfer:${action.with}:${action.give}`;
    case "carry":
      return `carry:${action.from}`;
    default:
      return null;
  }
}

function addCubes(action: Action, more: Action): Action {
  if ("count" in action && "count" in more) return { ...action, count: action.count + more.count };
  return action;
}

function describe(world: World, taken: Taken): { name: string; detail: Rich } {
  const { action, here } = taken;
  const name = ACTION_NAMES[action.a];
  const to = (city: CityId): Rich => ["to ", cityRef(city)];
  const at = (city: CityId): Rich => ["in ", cityRef(city)];
  const cityOf = (card: CardId) => {
    const def = world.campaign.playerCards[card];
    return def?.kind === "city" ? def.city : null;
  };
  const from = (moveFrom: CityId | undefined): Rich =>
    moveFrom ? [", moved from ", cityRef(moveFrom)] : [];
  switch (action.a) {
    case "drive": {
      const land = neighbours(world.campaign, here, "land").includes(action.to);
      return { name: land ? "Drive" : "Ferry", detail: to(action.to) };
    }
    case "sail": {
      const city = cityOf(action.card);
      return { name, detail: city ? to(city) : [] };
    }
    case "charter":
    case "captainSail":
    case "shuttle":
    case "run":
    case "misinform":
      return { name, detail: to(action.to) };
    case "administratorMove":
      return {
        name,
        detail: [`${seatName(world, action.pawn)} to ${seatName(world, action.to)}`],
      };
    case "coordinate":
      return { name, detail: [seatName(world, action.pawn), " ", ...to(here)] };
    case "produce":
      return { name, detail: action.mode === "local" ? at(here) : ["system-wide"] };
    case "deliver":
      return { name, detail: [...cubeCount(action.count), " ", ...to(action.to ?? here)] };
    case "pickUp":
      return { name, detail: [...cubeCount(action.count), " ", ...at(here)] };
    case "carry":
      return { name, detail: [...cubeCount(action.count), " from ", cityRef(action.from)] };
    case "transfer":
      return {
        name: action.give ? "Give" : "Take",
        detail: [
          ...cubeCount(action.count),
          ` ${action.give ? "to" : "from"} ${seatName(world, action.with)}`,
        ],
      };
    case "share":
      return {
        name,
        detail: [
          cardRef(world, action.card),
          ` ${action.give ? "to" : "from"} ${seatName(world, action.with)}`,
        ],
      };
    case "facilitate":
      return {
        name,
        detail: [cardRef(world, action.card), ` from ${seatName(world, action.with)}`],
      };
    case "transmit":
      return { name, detail: [cardRef(world, action.card), ` to ${seatName(world, action.to)}`] };
    case "buildCenter":
    case "buildTower":
    case "buildShelter":
      return { name, detail: [...at(here), ...from(action.moveFrom)] };
    case "establishLine":
    case "chartLane":
      return { name, detail: [cityRef(here), " to ", cityRef(action.to)] };
    case "recon": {
      const route = pack.reconRoutes.find((candidate) => candidate.id === action.route);
      return { name, detail: route ? ["from ", cityRef(route.city)] : [] };
    }
    case "search": {
      const card = world.campaign.playerCards[action.card];
      return {
        name,
        detail:
          card?.kind === "city"
            ? [...at(card.city), `, ${card.search[action.box]!.scope} box`]
            : [],
      };
    }
    case "monitor":
      return { name, detail: [`frequency ${pack.frequencyLabels[action.frequency]}`] };
    case "broadcast":
      return { name, detail: ["from ", cityRef(action.from), " ", ...to(action.to)] };
    case "sabotage":
      return { name, detail: at(action.city) };
    case "broker":
    case "trade":
    case "investigate":
      return {
        name,
        detail: [cardRef(world, action.card), " for ", cardRef(world, action.take)],
      };
    case "supply": {
      const city = cityOf(action.card);
      return { name, detail: city ? [cityRef(city)] : [] };
    }
    case "smuggle":
      return { name, detail: ["for ", cardRef(world, action.card)] };
    case "inoculate":
      return { name, detail: [cardRef(world, action.card)] };
    case "destroyInfection":
      // The card is gone from the campaign, and it was always the Infection card of the city its seat stood in.
      return {
        name,
        detail: [{ glyph: "infection", color: cityColor(here), text: cityName(here) }],
      };
    case "salvage":
    case "rehab":
      return { name, detail: [cardRef(world, action.take)] };
    case "makeSupplies":
    case "selfInject":
      return { name, detail: [] };
  }
}

/**
 * The actions and events `seat` has taken since its turn began. Cubes moved to or from one place in a row add up to
 * one notice, and the same notice again in a row is folded into one.
 */
export function turnSteps(world: World, seat: SeatId): TurnStep[] {
  const log = world.game?.log ?? [];
  const start = log.findLastIndex((entry) => entry.t === "turn");
  if (start < 0 || log[start]!.t !== "turn" || log[start]!.seat !== seat) return [];
  const rows: (Taken | Omit<TurnStep, "count">)[] = [];
  for (const entry of log.slice(start + 1)) {
    if (entry.t === "action" && entry.seat === seat) {
      // Recordings play back as written, and the log kept no command before these notices said what they did to.
      if (!(entry.command as Action | undefined)) {
        rows.push({
          seq: entry.seq,
          name: ACTION_NAMES[entry.action],
          detail: [],
          kind: "action",
          paid: entry.cost > 0,
        });
        continue;
      }
      const taken: Taken = {
        seq: entry.seq,
        action: entry.command,
        paid: entry.cost > 0,
        here: entry.at,
      };
      const last = rows.at(-1);
      const key = pile(taken);
      if (last && "action" in last && key && pile(last) === key)
        rows[rows.length - 1] = {
          ...last,
          action: addCubes(last.action, taken.action),
          paid: last.paid || taken.paid,
        };
      else rows.push(taken);
    } else if (entry.t === "event" && entry.seat === seat) {
      const event = pack.events.find((item) => item.id === entry.event);
      rows.push({
        seq: entry.seq,
        name: event?.name ?? entry.event,
        detail: withGlyphs(entry.detail),
        kind: "event",
        paid: false,
      });
    }
  }

  const steps: TurnStep[] = [];
  for (const row of rows) {
    const step =
      "action" in row
        ? { seq: row.seq, ...describe(world, row), kind: "action" as const, paid: row.paid }
        : row;
    const last = steps.at(-1);
    if (
      last &&
      last.name === step.name &&
      last.kind === step.kind &&
      JSON.stringify(last.detail) === JSON.stringify(step.detail)
    ) {
      last.count++;
      last.paid ||= step.paid;
    } else steps.push({ ...step, count: 1 });
  }
  return steps;
}
