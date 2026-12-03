import { applyPatches, diff, framesOf as engineFramesOf, frozen } from "@stefan.inc/boardgame-engine";
import type { Patch, RecordNote } from "@stefan.inc/boardgame-engine";
import type { Command } from "./engine";
import { upgradeWorld } from "./engine";
import type { PublicState } from "./view";

export { applyPatches, diff, frozen };
export type { Patch, RecordNote };

export type RecordStep = {
  at: number;
  /** The player who sent it, when the recorder knows. */
  by: string | null;
  /** Null when the recorder saw the state change without seeing what caused it. */
  command: Command | null;
  patch: Patch[];
};

/**
 * A whole game as it was played: the state it started from and every change after, in order. It
 * stores the changes themselves, so a recording still plays back exactly after the rules change.
 */
export type GameRecord = {
  v: 2;
  id: string;
  month: number;
  attempt: 1 | 2;
  startedAt: number;
  initial: PublicState;
  steps: RecordStep[];
  notes: RecordNote[];
};

const recordId = (state: PublicState) => {
  const { campaign } = state.world;
  return `g${String(campaign.results.length).padStart(2, "0")}-m${String(campaign.month).padStart(2, "0")}a${campaign.attempt}`;
};

/** Which game a state belongs to. The lobby before a game belongs to the game about to start. */
export const gameIndexOf = (state: PublicState) => state.world.campaign.results.length;

export function startRecord(initial: PublicState, at: number): GameRecord {
  const { campaign } = initial.world;
  return {
    v: 2,
    id: recordId(initial),
    month: campaign.month,
    attempt: campaign.attempt,
    startedAt: at,
    initial,
    steps: [],
    notes: [],
  };
}

/** Adds one state change to a recording. A change that left the state as it was is not recorded. */
export function recordStep(
  record: GameRecord,
  before: PublicState,
  after: PublicState,
  entry: { at: number; by: string | null; command: Command | null },
): boolean {
  const patch = diff(before, after);
  if (patch.length === 0) return false;
  record.steps.push({ ...entry, patch });
  // The lobby before a game names it for good only once the game starts: the prologue lobby becomes January there.
  if (gameIndexOf(after) === gameIndexOf(record.initial)) {
    record.id = recordId(after);
    record.month = after.world.campaign.month;
    record.attempt = after.world.campaign.attempt;
  }
  return true;
}

/** Every state of the recording in order. Index 0 is the start, index n is the state after step n. */
export function framesOf(record: GameRecord): PublicState[] {
  return engineFramesOf(record);
}

export function parseRecord(raw: unknown): GameRecord {
  const record = raw as (Omit<Partial<GameRecord>, "v"> & { v?: unknown }) | null;
  if (
    !record ||
    (record.v !== 1 && record.v !== 2) ||
    !Array.isArray(record.steps) ||
    !record.initial ||
    typeof record.initial.phase !== "string" ||
    !record.initial.world
  )
    throw new TypeError("That is not a game recording");
  const read = { ...record, v: 2, notes: record.notes ?? [] } as GameRecord;
  return record.v === 1 ? upgraded(read) : read;
}

/**
 * A recording from before the Effect Stack held everything the game waits on: every state is brought up to date
 * (`upgradeWorld`) and the changes between them are worked out again, so it plays, and is added to, like any other.
 */
function upgraded(record: GameRecord): GameRecord {
  const frames = engineFramesOf(record).map((state) => ({
    ...state,
    world: upgradeWorld(state.world, state.phase) as PublicState["world"],
  }));
  return {
    ...record,
    initial: frames[0]!,
    steps: record.steps.map((step, index) => ({
      ...step,
      patch: diff(frames[index]!, frames[index + 1]!),
    })),
  };
}

/** What the group wrote about one game: shown beside its replay. */
export type GameNotes = {
  summary: string;
  story: string;
  highlights: string[];
  parity: string;
  findings: { finding: string; kind: string; fix: string }[];
};

export type IndexGame = {
  id: string;
  file: string;
  month: number;
  attempt: 1 | 2;
  outcome: { won: boolean; reason: string } | null;
  turns: number;
  steps: number;
  startedAt: number;
  endedAt: number;
  players: { name: string; character: string; job: string }[];
  notes: GameNotes | null;
};

/** The list a campaign page is built from: every recorded game of one run, oldest first. */
export type ReplayIndex = { run: string; title: string; updatedAt: number; games: IndexGame[] };

/** One playtest run as the runs page lists it. */
export type RunSummary = {
  run: string;
  games: number;
  won: number;
  lost: number;
  updatedAt: number;
};
