import type { BoardPoint } from "./projection";

export type ReconRect = { x: number; z: number; width: number; depth: number };

/** Room left between a box and its own city, and around anything else printed on the board. */
const GAP = 4;
const MARGIN = 2.5;
const TURNS = [0, 20, -20, 40, -40, 60, -60, 90, -90, 120, -120, 150, -150, 180];
const REACHES = [GAP, GAP + 3, GAP + 7, GAP + 12];

const overlaps = (a: ReconRect, b: ReconRect) =>
  Math.abs(a.x - b.x) * 2 < a.width + b.width && Math.abs(a.z - b.z) * 2 < a.depth + b.depth;

/**
 * Where each recon box is printed: beside its city, reaching toward what it reveals (north when it reveals nothing),
 * turned aside as little as it takes to keep clear of what is already on the board and of each other. `taken` is what
 * a box must not cover: `pieces` (city discs, the stockpile) that players click, and `print` (names, notes) that it
 * may lie over when nothing on screen is clear. `size` is a box's footprint in board units at the current zoom, since a box keeps one size on screen. The fitted
 * view frames the cities, not the boxes, so `inView` says whether a box there shows whole in it, clear of the
 * screen's edges and the panels over the board: a box beside a city at the edge of the screen turns inward.
 */
export function placeReconBoxes(
  boxes: { route: string; from: BoardPoint; toward: BoardPoint | null }[],
  taken: { pieces: BoardPoint[]; print: BoardPoint[] },
  size: { width: number; depth: number },
  inView: (rect: ReconRect) => boolean,
): Map<string, ReconRect> {
  const placed = new Map<string, ReconRect>();
  const pad = (rect: ReconRect) => ({
    ...rect,
    width: rect.width + MARGIN * 2,
    depth: rect.depth + MARGIN * 2,
  });
  const clearOf = (points: BoardPoint[]) => (rect: ReconRect) => {
    const padded = pad(rect);
    return (
      points.every((point) => !overlaps(padded, { ...point, width: 0, depth: 0 })) &&
      [...placed.values()].every((other) => !overlaps(padded, other))
    );
  };
  const clearOfPlaced = clearOf([]);
  const clearOfPieces = clearOf(taken.pieces);
  const clear = clearOf([...taken.pieces, ...taken.print]);
  for (const box of boxes) {
    const dx = box.toward ? box.toward.x - box.from.x : 0;
    const dz = box.toward ? box.toward.z - box.from.z : -1;
    const heading = Math.atan2(dz, dx);
    const at = (turn: number, reach: number): ReconRect => {
      const angle = heading + (turn * Math.PI) / 180;
      const ux = Math.cos(angle);
      const uz = Math.sin(angle);
      // From the city's centre to the box's nearest edge along the heading, then on to the box's centre.
      const span = reach + (Math.abs(ux) * size.width) / 2 + (Math.abs(uz) * size.depth) / 2;
      return { x: box.from.x + ux * span, z: box.from.z + uz * span, ...size };
    };
    const spots = TURNS.flatMap((turn) => REACHES.map((reach) => at(turn, reach)));
    // A busy city (e.g. multiple Plan routes at Shanghai) or one at the screen's edge may leave no spot clear of every
    // neighbour: a box that shows whole over a name beats one off the screen, and boxes stay clear of one another.
    const choice =
      spots.find((rect) => inView(rect) && clear(rect)) ??
      spots.find((rect) => inView(rect) && clearOfPieces(rect)) ??
      spots.find((rect) => inView(rect) && clearOfPlaced(rect)) ??
      spots.find(clear) ??
      spots.find(clearOfPlaced) ??
      at(0, GAP);
    placed.set(box.route, choice);
  }
  return placed;
}
