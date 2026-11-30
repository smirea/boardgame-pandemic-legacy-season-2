import {
  crossesLineSegment as engineCrossesLineSegment,
  polylineCrossingsCount,
  polylineRunsOver,
  polylinesCross,
  polylinesRunAlongside,
  segmentsCross as engineSegmentsCross,
} from "@stefan.inc/boardgame-engine";
import type { Point2D } from "@stefan.inc/boardgame-engine";

export type Point = { x: number; z: number };

const to2D = (point: Point): Point2D => ({ x: point.x, y: point.z });
const toCourse = (course: readonly Point[]): Point2D[] => course.map(to2D);

/** Proper intersection only: segments that merely share an endpoint do not cross. */
export function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  return engineSegmentsCross(to2D(a), to2D(b), to2D(c), to2D(d));
}

/**
 * Whether segment `a->b` crosses polyline leg `c->d` under an infinitesimal shift `+(ε, ε²)` of `c->d`
 * (Simulation of Simplicity), so a path passing directly through an interior polyline vertex still
 * counts as one crossing instead of slipping between the two legs.
 */
export function crossesLineSegment(a: Point, b: Point, c: Point, d: Point): boolean {
  return engineCrossesLineSegment(to2D(a), to2D(b), to2D(c), to2D(d));
}

/** How near a line may pass a location it does not join. */
export const LOCATION_CLEARANCE = 2.5;
const ALONGSIDE = 1.2;
const AWAY_FROM_ENDS = 3.2;
const MAX_ALONGSIDE_LENGTH = 6;
const SAMPLE = 0.3;

export function coursesCross(one: Point[], other: Point[]): boolean {
  return polylinesCross(toCourse(one), toCourse(other), { sharedEndClearance: AWAY_FROM_ENDS });
}

export function runAlongside(one: Point[], other: Point[]): boolean {
  return polylinesRunAlongside(toCourse(one), toCourse(other), {
    alongsideDistance: ALONGSIDE,
    endClearance: AWAY_FROM_ENDS,
    maxSharedLength: MAX_ALONGSIDE_LENGTH,
    sampleStep: SAMPLE,
  });
}

export function runsOver(course: Point[], location: Point): boolean {
  return polylineRunsOver(toCourse(course), to2D(location), LOCATION_CLEARANCE);
}

export function redLineCrossings(course: Point[], lines: readonly Point[][]): number {
  return polylineCrossingsCount(toCourse(course), lines.map(toCourse));
}
