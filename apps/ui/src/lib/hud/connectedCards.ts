import { cityDef } from "@repo/game";
import type {
  Campaign,
  CityId,
  InfectionCard,
  LogEntry,
  Phase,
  PlayerCard,
  RegionId,
  World,
} from "@repo/game";
import { sortHand, sortInfection } from "./handOrder.ts";
import { LogWatch } from "@stefan.inc/boardgame-engine";

// Mirrors UTOPIA_REGION in packages/game/src/flow.ts (`settleGrid`), where Utopia's Infection cards enter the discard pile.
const UTOPIA_REGION = "utopia" as RegionId;

export type ConnectedBatch = {
  key: number;
  cities: CityId[];
  playerDiscard: PlayerCard[];
  gameEnd: InfectionCard[];
  infectionDiscard: InfectionCard[];
};

const cityCardName = (card: PlayerCard | InfectionCard) =>
  card.kind === "city" ? cityDef(card.city).name : "";

/**
 * Cards `settleGrid` adds when `cities` join the grid: Player city cards to the Player discard pile
 * and Infection city cards to Game End (or to the Infection discard pile for Utopia). Returns null
 * when none of the connected locations have cards (lost havens, Wellington, Lake Baikal).
 */
export function connectedCardsFor(
  campaign: Campaign,
  cities: readonly CityId[],
  key = 0,
): ConnectedBatch | null {
  const unique: CityId[] = [];
  const seen = new Set<CityId>();
  for (const city of cities) {
    if (seen.has(city)) continue;
    seen.add(city);
    unique.push(city);
  }
  if (!unique.length) return null;

  const playerDiscard: PlayerCard[] = [];
  const gameEnd: InfectionCard[] = [];
  const infectionDiscard: InfectionCard[] = [];
  const withCards = new Set<CityId>();

  for (const card of Object.values(campaign.playerCards)) {
    if (card.kind === "city" && seen.has(card.city)) {
      playerDiscard.push(card);
      withCards.add(card.city);
    }
  }
  for (const card of Object.values(campaign.infectionCards)) {
    if (card.kind === "city" && seen.has(card.city)) {
      const pile = cityDef(card.city).region === UTOPIA_REGION ? infectionDiscard : gameEnd;
      pile.push(card);
      withCards.add(card.city);
    }
  }

  if (!playerDiscard.length && !gameEnd.length && !infectionDiscard.length) return null;

  return {
    key,
    cities: unique.filter((city) => withCards.has(city)),
    playerDiscard: sortHand(playerDiscard, cityCardName),
    gameEnd: sortInfection(gameEnd, cityCardName),
    infectionDiscard: sortInfection(infectionDiscard, cityCardName),
  };
}

const gameIdentity = (world: World) =>
  world.game
    ? `${world.campaign.month}:${world.campaign.attempt}:${world.campaign.results.length}`
    : null;

const activeGamePhase = (phase: Phase) =>
  phase !== "lobby" && phase !== "finished" && phase !== "upkeep";

/**
 * Tracks newly connected cities from `game.log` across state updates, queueing reveals while
 * higher-priority covers are active and clearing on undo, game switch, or non-live jumps.
 */
export class ConnectedTracker {
  #log = new LogWatch<LogEntry>();
  #queue: ConnectedBatch[] = [];
  #held = false;
  #hadGame = false;
  #gameId: string | null = null;
  #previewKey = -1;

  get active(): ConnectedBatch | null {
    return this.#held ? null : (this.#queue[0] ?? null);
  }

  get open(): boolean {
    return this.#queue.length > 0;
  }

  get remaining(): number {
    return Math.max(0, this.#queue.length - 1);
  }

  observe(world: World, live: boolean, phase: Phase, held: boolean): void {
    this.#held = held;
    const game = world.game;
    const nextGameId = gameIdentity(world);
    const hadGame = this.#hadGame;
    const prevGameId = this.#gameId;
    this.#hadGame = game !== null;
    this.#gameId = nextGameId;

    const fresh = this.#log.take(game?.log, live);
    if (!game || !live || !activeGamePhase(phase) || fresh === null) {
      this.#queue = [];
      return;
    }

    const switchedGame = prevGameId !== null && nextGameId !== prevGameId;
    const loadedInProgress = !hadGame && game.log.length > 0;
    if (switchedGame || loadedInProgress) {
      this.#queue = [];
      return;
    }

    const connected = fresh.flatMap((entry) => (entry.t === "connected" ? [entry] : []));
    if (!connected.length) return;
    if (fresh.some((entry) => entry.t === "turn")) {
      this.#queue = [];
      return;
    }

    const batch = connectedCardsFor(
      world.campaign,
      connected.map((entry) => entry.city),
      connected[0]!.seq,
    );
    if (batch) this.#queue = [...this.#queue, batch];
  }

  dismiss(): void {
    if (this.#held || !this.#queue.length) return;
    this.#queue = this.#queue.slice(1);
  }

  preview(campaign: Campaign, cities: readonly CityId[]): void {
    const batch = connectedCardsFor(campaign, cities, this.#previewKey--);
    this.#queue = batch ? [batch] : [];
  }

  stop(): void {
    this.#queue = [];
    this.#held = false;
  }
}
