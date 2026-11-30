import {
  bubblesAt as engineBubblesAt,
  dwellAt as engineDwellAt,
  saidAt as engineSaidAt,
} from "@stefan.inc/boardgame-engine";
import type { Moment } from "./beats.ts";
import type { SaidNote, TimelineStep } from "./replay.svelte.ts";

export type Paced = { notes: SaidNote[]; timeline: Pick<TimelineStep, "by" | "turn" | "beat">[] };

export function bubblesAt(
  loaded: Paced,
  frame: number,
  follow: string | null,
): Map<string, SaidNote[]> {
  return engineBubblesAt(loaded.notes, frame, { follow });
}

export const saidAt = (loaded: Paced, frame: number) => engineSaidAt(loaded.notes, frame);

const BUSY = new Set<Moment>(["epidemic", "incident", "death", "end", "reveal"]);

export function dwellAt(
  loaded: Paced,
  frame: number,
  options: { bubbles: boolean; follow: string | null },
): number {
  const step = loaded.timeline[frame - 1];
  let baseMs = 1100;
  if (!step) baseMs = 600;
  else if (step.beat.moments.some((moment) => BUSY.has(moment))) baseMs = 2800;
  else if (step.beat.marks.some((mark) => mark.k === "trail")) baseMs = 1500;
  else if (!step.beat.seat && step.turn === 0) baseMs = 450;
  return engineDwellAt({
    notes: loaded.notes,
    frame,
    baseMs,
    bubbles: options.bubbles,
    follow: options.follow,
    stepBy: step?.by ?? null,
  });
}
