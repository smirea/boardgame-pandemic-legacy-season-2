import { createReplayLibrary } from "@stefan.inc/boardgame-engine/browser";
import { framesOf, pack, parseRecord } from "@repo/game";
import type { GameRecord, IndexGame, PublicState, ReplayIndex } from "@repo/game";
import { DEBUG_ID, LS } from "#lib/storage.ts";

/** The `run` of the index built from this browser's games, which the replay page links home from differently. */
export const LIBRARY_RUN = "browser";

/** A recording keeps its start for good, while its id moves from the prologue lobby to January. */
const keyOf = (record: GameRecord) => `${record.startedAt}`;

/** Each seat of the game, as who sat there and the character they played. A seat nobody claimed goes by its character. */
function playersIn(state: PublicState): IndexGame["players"] {
  const { game, campaign, table } = state.world;
  if (!game) return [];
  return game.seats.map((seat) => {
    const character = campaign.characters[game.players[seat]!.character];
    const job = pack.jobs.find((entry) => entry.id === character?.job)?.name ?? "No occupation";
    const name = character?.name ?? seat;
    return {
      name: table.seats.find((entry) => entry.seat === seat)?.name ?? name,
      character: name,
      job,
    };
  });
}

function summarize(
  record: GameRecord,
  state: PublicState,
  previous: IndexGame | undefined,
): IndexGame | null {
  const game = state.world.game;
  if (!game && !previous) return null;
  return {
    id: keyOf(record),
    file: keyOf(record),
    month: record.month,
    attempt: record.attempt,
    outcome: game ? game.outcome : (previous?.outcome ?? null),
    turns: game ? game.turn : (previous?.turns ?? 0),
    steps: record.steps.length,
    startedAt: record.startedAt,
    endedAt: record.steps.at(-1)?.at ?? record.startedAt,
    players: game ? playersIn(state) : previous!.players,
    notes: null,
  };
}

const library = createReplayLibrary<GameRecord, PublicState, IndexGame, "file">({
  dbName: "legacy-replays",
  keyPath: "file",
  debugId: DEBUG_ID || null,
  keyOf,
  stepCountOf: (record) => record.steps.length,
  summarize,
  summaryStepsOf: (summary) => summary.steps,
});

export const keepGame = library.keep;
export const flushGames = library.flush;
export const keepSoon = library.keepSoon;

export async function keepStoredGame() {
  const raw = LS.get("record");
  if (raw) await keepRecord(raw);
}

export async function keepRecord(raw: unknown): Promise<string> {
  const record = parseRecord(raw);
  const frames = framesOf(record);
  await keepGame(record, frames.findLast((frame) => frame.world.game) ?? frames.at(-1)!);
  return keyOf(record);
}

export async function libraryIndex(): Promise<ReplayIndex> {
  const games = await library.list();
  return {
    run: LIBRARY_RUN,
    title: "Games played in this browser",
    updatedAt: Math.max(0, ...games.map((game) => game.endedAt)),
    games: games.toSorted((a, b) => a.startedAt - b.startedAt),
  };
}

export async function libraryRecord(file: string): Promise<GameRecord> {
  return library.get(file);
}
