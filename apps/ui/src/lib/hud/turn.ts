import { neighbours, pack } from "@repo/game";
import type { Action, CardId, CityId, LogEntry, SeatId, World } from "@repo/game";
import { ACTION_NAMES, cardRef, cityRef, cubeCount, seatName } from "./labels.svelte.ts";
import { plain, withGlyphs } from "./rich.ts";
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

type Taken = { seq: number; action: Action; paid: boolean; effects: LogEntry[]; here: CityId };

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

function describe(world: World, seat: SeatId, taken: Taken): { name: string; detail: Rich } {
  const { action, here, effects } = taken;
  const name = ACTION_NAMES[action.a];
  const moved = (pawn: SeatId) =>
    effects.find((entry) => entry.t === "move" && entry.seat === pawn) as
      | Extract<LogEntry, { t: "move" }>
      | undefined;
  const to = (city: CityId): Rich => ["to ", cityRef(city)];
  const at = (city: CityId): Rich => ["in ", cityRef(city)];
  const built = (): CityId =>
    (effects.find((entry) => entry.t === "structure") as Extract<LogEntry, { t: "structure" }>)
      ?.city ?? here;
  const cityOf = (card: CardId) => {
    const def = world.campaign.playerCards[card];
    return def?.kind === "city" ? def.city : null;
  };
  const from = (moveFrom: CityId | undefined): Rich =>
    moveFrom ? [", moved from ", cityRef(moveFrom)] : [];
  switch (action.a) {
    case "drive": {
      const start = moved(seat)?.from;
      const land = !start || neighbours(world.campaign, start, "land").includes(action.to);
      return { name: land ? "Drive" : "Ferry", detail: to(action.to) };
    }
    case "sail": {
      const city = moved(seat)?.to ?? cityOf(action.card);
      return { name, detail: city ? to(city) : [] };
    }
    case "charter":
    case "captainSail":
    case "shuttle":
    case "run":
    case "misinform":
      return { name, detail: to(action.to) };
    case "administratorMove": {
      const city = moved(action.pawn)?.to;
      return {
        name,
        detail: [seatName(world, action.pawn), ...(city ? [" ", ...to(city)] : [])],
      };
    }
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
      return { name, detail: [...at(built()), ...from(action.moveFrom)] };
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
    case "destroyInfection":
      return { name, detail: [cardRef(world, action.card)] };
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
  const game = world.game;
  const log = game?.log ?? [];
  const start = log.findLastIndex((entry) => entry.t === "turn");
  if (!game || start < 0 || log[start]!.t !== "turn" || log[start]!.seat !== seat) return [];
  // Where the pawn stood when it acted: where its next move left from, or where it stands now.
  const hereAt = (index: number): CityId => {
    const next = log.slice(index + 1).find((entry) => entry.t === "move" && entry.seat === seat);
    return next?.t === "move" ? next.from : game.players[seat]!.location;
  };

  const rows: (Taken | Omit<TurnStep, "count">)[] = [];
  let effects: LogEntry[] = [];
  log.forEach((entry, index) => {
    if (index <= start) return;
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
        effects = [];
        return;
      }
      const taken: Taken = {
        seq: entry.seq,
        action: entry.command,
        paid: entry.cost > 0,
        effects,
        here: hereAt(index),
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
      effects = [];
    } else if (entry.t === "event" && entry.seat === seat) {
      const event = pack.events.find((item) => item.id === entry.event);
      rows.push({
        seq: entry.seq,
        name: event?.name ?? entry.event,
        detail: withGlyphs(entry.detail),
        kind: "event",
        paid: false,
      });
      effects = [];
    } else effects.push(entry);
  });

  const steps: TurnStep[] = [];
  for (const row of rows) {
    const step =
      "action" in row
        ? { seq: row.seq, ...describe(world, seat, row), kind: "action" as const, paid: row.paid }
        : row;
    const last = steps.at(-1);
    if (
      last &&
      last.name === step.name &&
      last.kind === step.kind &&
      plain(last.detail) === plain(step.detail)
    ) {
      last.count++;
      last.paid ||= step.paid;
    } else steps.push({ ...step, count: 1 });
  }
  return steps;
}
