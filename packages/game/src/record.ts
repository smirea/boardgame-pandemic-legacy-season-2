import {
  applyPatches,
  diff,
  framesOf as engineFramesOf,
  frozen,
  jsonEqual,
} from "@stefan.inc/boardgame-engine";
import type { Patch, RecordNote } from "@stefan.inc/boardgame-engine";
import type { Command } from "./engine";
import { stackForPhase } from "./engine";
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
  v: 1;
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
    v: 1,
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
  const record = raw as Partial<GameRecord> | null;
  if (
    !record ||
    record.v !== 1 ||
    !Array.isArray(record.steps) ||
    !record.initial ||
    typeof record.initial.phase !== "string" ||
    !record.initial.world
  )
    throw new TypeError("That is not a game recording");
  return withStacks({ ...record, notes: record.notes ?? [] } as GameRecord);
}

/**
 * A recording from before the Effect Stack names the phase of every state and has no `world.stack`. A phase has one
 * stack, so it is written in wherever the phase changes, and the recording then plays, and is added to, like any other.
 */
function withStacks(record: GameRecord): GameRecord {
  if (Array.isArray(record.initial.world.stack)) return record;
  const stacked = (state: PublicState): Patch[] =>
    jsonEqual(state.world.stack, stackForPhase(state.phase))
      ? []
      : [{ p: ["world", "stack"], v: stackForPhase(state.phase) }];
  let frame = applyPatches(record.initial, stacked(record.initial));
  const initial = frame;
  const steps = record.steps.map((step) => {
    const next = applyPatches(frame, step.patch);
    const patch = stacked(next);
    frame = applyPatches(next, patch);
    return patch.length ? { ...step, patch: [...step.patch, ...patch] } : step;
  });
  return { ...record, initial, steps };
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
