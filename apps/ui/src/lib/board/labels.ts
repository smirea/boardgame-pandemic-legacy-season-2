import { layoutMapLabels, layoutMapNotes, WEST_NOTE_ANGLES } from "@stefan.inc/boardgame-engine";
import type { CityId } from "@repo/game";
import type { BoardPoint } from "./projection";

export type Placement = { x: number; z: number; leader: boolean };

/** Cap height of a printed name, in board units. */
export const NAME_SIZE = 2.7;
/** The disc's reach, which a leader line starts from. */
export const DISC_REACH = 2.2;

export function layoutLabels(
  cities: { id: CityId; width: number; at: BoardPoint }[],
): Map<CityId, Placement> {
  const placed = layoutMapLabels(
    cities.map((city) => ({
      id: city.id,
      width: city.width,
      at: { x: city.at.x, y: city.at.z },
    })),
    { labelHeight: NAME_SIZE, nodeRadius: DISC_REACH },
  );
  return new Map(
    [...placed].map(([id, spot]) => [id, { x: spot.x, z: spot.y, leader: spot.leader }]),
  );
}

/** A rectangle on the board by its centre and full size. */
export type Box = { x: number; z: number; width: number; depth: number };

/** West first: a note on a red line stands to its left, over the sea it governs, as players look for it. */
export const WEST_ANGLES = WEST_NOTE_ANGLES;

export function layoutNotes(
  notes: {
    id: string;
    at: BoardPoint;
    width: number;
    depth: number;
    hidden: boolean;
    seen?: boolean;
    angles?: readonly number[];
  }[],
  taken: Box[],
  revealed: (point: BoardPoint) => boolean = () => true,
): Map<string, BoardPoint> {
  const placed = layoutMapNotes(
    notes.map((note) => ({
      id: note.id,
      at: { x: note.at.x, y: note.at.z },
      width: note.width,
      height: note.depth,
      preferCenter: note.hidden,
      mustBeVisible: note.seen,
      angles: note.angles,
    })),
    taken.map((box) => ({ x: box.x, y: box.z, width: box.width, height: box.depth })),
    {
      minReach: DISC_REACH,
      isVisible: (point) => revealed({ x: point.x, z: point.y }),
    },
  );
  return new Map([...placed].map(([id, spot]) => [id, { x: spot.x, z: spot.y }]));
}
