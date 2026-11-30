import {
  eraseStrokesAlong as engineEraseStrokesAlong,
  eraseStrokesAt as engineEraseStrokesAt,
} from "@stefan.inc/boardgame-engine";
import type { Point2D, Stroke as EngineStroke } from "@stefan.inc/boardgame-engine";
import type { Stroke } from "#lib/session/protocol.ts";
import type { BoardPoint } from "./projection";

const to2D = (point: BoardPoint): Point2D => ({ x: point.x, y: point.z });
const toBoard = (point: Point2D): BoardPoint => ({ x: point.x, z: point.y });

function mapBack(original: Stroke[], next: EngineStroke[]): Stroke[] {
  const byId = new Map(original.map((stroke) => [stroke.id, stroke]));
  return next.map((stroke) => {
    const kept = byId.get(stroke.id);
    return kept ?? { id: stroke.id, points: stroke.points.map(toBoard) };
  });
}

function toEngine(strokes: Stroke[]): EngineStroke[] {
  return strokes.map((stroke) => ({ id: stroke.id, points: stroke.points.map(to2D) }));
}

export function eraseStrokesAt(
  strokes: Stroke[],
  center: BoardPoint,
  radius: number,
  nextId: () => string,
): { strokes: Stroke[]; changed: boolean } {
  const result = engineEraseStrokesAt(toEngine(strokes), to2D(center), radius, nextId);
  if (!result.changed) return { strokes, changed: false };
  return { strokes: mapBack(strokes, result.strokes), changed: true };
}

export function eraseStrokesAlong(
  strokes: Stroke[],
  from: BoardPoint | null,
  to: BoardPoint,
  radius: number,
  nextId: () => string,
): { strokes: Stroke[]; changed: boolean } {
  const result = engineEraseStrokesAlong(
    toEngine(strokes),
    from ? to2D(from) : null,
    to2D(to),
    radius,
    nextId,
  );
  if (!result.changed) return { strokes, changed: false };
  return { strokes: mapBack(strokes, result.strokes), changed: true };
}
