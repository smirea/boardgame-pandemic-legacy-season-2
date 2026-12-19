import { FRAME } from "./projection";
import type { BoardPoint } from "./projection";

export type ReconRect = { x: number; z: number; width: number; depth: number };

export type ReconArea = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  anchor: BoardPoint;
};

export type ReconBoxInput = {
  route: string;
  from: BoardPoint;
  toward: BoardPoint | null;
  size?: { width: number; depth: number };
};

/** Rendered CSS width of `ReconBox.svelte` in rem. */
export const RECON_BOX_WIDTH_REM = 11;
/** Maximum board-unit width of a recon box at the fitted view so boxes stay proportional and fit fog pockets on laptops. */
export const MAX_RECON_BOARD_WIDTH = 21;
const MIN_RECON_SCALE = 0.6;

/** Estimated resting footprint of a recon box in rem, matching `ReconBox.svelte` (11rem wide, taller when its title wraps). */
export function reconBoxRem(box: { unique?: boolean; name: string }): {
  width: number;
  height: number;
} {
  return {
    width: RECON_BOX_WIDTH_REM,
    height: box.name.length > 18 ? 4.6 : 3.5,
  };
}

/** Scale applied at the fitted view so a recon box never balloons past `MAX_RECON_BOARD_WIDTH` board units on smaller viewports. */
export function reconPlanScale(unitsPerPixel: number, rem: number): number {
  const rawWidth = RECON_BOX_WIDTH_REM * rem * unitsPerPixel;
  if (rawWidth <= MAX_RECON_BOARD_WIDTH) return 1;
  return Math.max(MIN_RECON_SCALE, MAX_RECON_BOARD_WIDTH / rawWidth);
}

// Compact tables may put the north Pacific under a seat. The fog west of
// Australia has room for the remaining Plan routes even on a fully explored map.
const INDIAN_OCEAN: ReconArea = {
  minX: 37,
  maxX: 72,
  minZ: 8,
  maxZ: 38,
  anchor: { x: 52, z: 16 },
};

/**
 * Curated general areas for each of the 12 recon routes, ordered by preference.
 * Every area sits over fog of war or empty water away from city clusters and shipping lanes,
 * with secondary areas for edge/HUD-panel cases (e.g. Kolkata at the right edge or top-right Objectives).
 */
export const RECON_AREAS: Record<string, readonly ReconArea[]> = {
  "north-america": [
    // Interior North America & Northern Canada fog west/northwest of Washington.
    { minX: -84, maxX: -48, minZ: -41, maxZ: -12, anchor: { x: -68, z: -24 } },
    // Gulf of Mexico / Central America fog southwest of Washington (clear of top-left seat).
    { minX: -78, maxX: -46, minZ: -8, maxZ: 6, anchor: { x: -62, z: -2 } },
  ],
  "south-america": [
    // Interior South America / Andes / Eastern Pacific fog west & northwest of São Paulo.
    { minX: -74, maxX: -44, minZ: 4, maxZ: 26, anchor: { x: -54, z: 16 } },
    // Open South Atlantic east of São Paulo, clear of the Stockpile.
    { minX: -28, maxX: -8, minZ: 8, maxZ: 18, anchor: { x: -18, z: 13 } },
  ],
  europe: [
    // Unexplored Northern / Eastern Europe & Baltic fog east of London.
    { minX: 4, maxX: 28, minZ: -41, maxZ: -29, anchor: { x: 11, z: -34 } },
    // Open North Atlantic / Iceland water northwest of London when top-right Objectives covers NE.
    { minX: -40, maxX: -16, minZ: -42, maxZ: -33, anchor: { x: -24, z: -37 } },
  ],
  africa: [
    // Unexplored Central & Southern Africa fog east & southeast of Lagos.
    { minX: 4, maxX: 26, minZ: 2, maxZ: 24, anchor: { x: 14, z: 11 } },
    // Gulf of Guinea & South Atlantic water/fog south of Lagos.
    { minX: -12, maxX: 12, minZ: 10, maxZ: 26, anchor: { x: 0, z: 15 } },
  ],
  "middle-east": [
    // Unexplored Arabia / Iran / South Asia fog east of Cairo.
    { minX: 22, maxX: 46, minZ: -24, maxZ: -4, anchor: { x: 32, z: -14 } },
    // Unexplored Central Asia / Caspian fog northeast of Cairo.
    { minX: 22, maxX: 46, minZ: -38, maxZ: -22, anchor: { x: 32, z: -29 } },
    // Unexplored Arabian Sea / Horn of Africa fog southeast of Cairo.
    { minX: 22, maxX: 46, minZ: -4, maxZ: 14, anchor: { x: 32, z: 4 } },
  ],
  "hidden:east-asia": [
    // Unexplored East Asia fog east of Kolkata when the viewport has room east.
    { minX: 58, maxX: 78, minZ: -18, maxZ: 6, anchor: { x: 65, z: -7 } },
    // Unexplored Bay of Bengal & Eastern Indian Ocean fog south of Kolkata (fits when Kolkata is the eastern edge).
    { minX: 40, maxX: 62, minZ: 2, maxZ: 20, anchor: { x: 50, z: 9 } },
    // Unexplored Tibet / Mongolia / Central Asia fog north of Kolkata.
    { minX: 30, maxX: 60, minZ: -38, maxZ: -24, anchor: { x: 46, z: -29 } },
  ],
  "coral-sea": [
    // Unexplored Coral Sea & Australia fog east/southeast of Jakarta.
    { minX: 66, maxX: 90, minZ: 14, maxZ: 30, anchor: { x: 75, z: 21 } },
    // Unexplored Eastern Indian Ocean & West Australia fog south/southwest of Jakarta.
    { minX: 38, maxX: 68, minZ: 14, maxZ: 28, anchor: { x: 48, z: 20 } },
    // Open Western Pacific fog east-northeast of Jakarta, well east of Manila.
    { minX: 78, maxX: 96, minZ: 0, maxZ: 14, anchor: { x: 85, z: 7 } },
  ],
  "new-zealand": [
    // Tasman Sea, New Zealand & Southern Australia fog south/southwest of Coralhold.
    { minX: 62, maxX: 98, minZ: 22, maxZ: 40, anchor: { x: 78, z: 28 } },
    // Western Australia & Indian Ocean fog west-southwest of Coralhold.
    { minX: 48, maxX: 76, minZ: 18, maxZ: 30, anchor: { x: 66, z: 24 } },
    // Open Western Pacific / Coral Sea water & fog north of Coralhold.
    { minX: 78, maxX: 102, minZ: -10, maxZ: 10, anchor: { x: 86, z: 2 } },
  ],
  // Four simultaneous late-game Plan routes at Shanghai fan into the Siberia, Central Asia and Pacific fog pockets.
  "hidden:plan-red": [
    { minX: 52, maxX: 78, minZ: -43, maxZ: -30, anchor: { x: 63, z: -38 } },
    { minX: 24, maxX: 98, minZ: -43, maxZ: -28, anchor: { x: 58, z: -36 } },
  ],
  "hidden:plan-black": [
    { minX: 24, maxX: 52, minZ: -43, maxZ: -26, anchor: { x: 38, z: -35 } },
    { minX: 20, maxX: 76, minZ: -43, maxZ: -26, anchor: { x: 36, z: -35 } },
    INDIAN_OCEAN,
  ],
  "hidden:plan-yellow": [
    { minX: 78, maxX: 106, minZ: -8, maxZ: 12, anchor: { x: 89, z: 2 } },
    { minX: 78, maxX: 106, minZ: -26, maxZ: -6, anchor: { x: 91, z: -16 } },
    { minX: 22, maxX: 56, minZ: -34, maxZ: -20, anchor: { x: 38, z: -26 } },
  ],
  "hidden:plan-blue": [
    { minX: 76, maxX: 106, minZ: -43, maxZ: -26, anchor: { x: 88, z: -35 } },
    { minX: 78, maxX: 106, minZ: -26, maxZ: -10, anchor: { x: 91, z: -18 } },
    { minX: 20, maxX: 60, minZ: -43, maxZ: -22, anchor: { x: 30, z: -34 } },
    INDIAN_OCEAN,
  ],
};

const PIECE_CLEARANCE = 2.6;
const PRINT_CLEARANCE = 1.4;
const BOX_GAP = 1.2;
const AREA_STEP = 1;

const GAP = 4;
const TURNS = [0, 20, -20, 40, -40, 60, -60, 90, -90, 120, -120, 150, -150, 180];
const REACHES = [GAP, GAP + 3, GAP + 7, GAP + 12];

const overlaps = (a: ReconRect, b: ReconRect, gap = 0) =>
  Math.abs(a.x - b.x) * 2 < a.width + b.width + gap * 2 &&
  Math.abs(a.z - b.z) * 2 < a.depth + b.depth + gap * 2;

const pointDistance = (point: BoardPoint, rect: ReconRect) => {
  const dx = Math.max(0, Math.abs(point.x - rect.x) - rect.width / 2);
  const dz = Math.max(0, Math.abs(point.z - rect.z) - rect.depth / 2);
  return Math.hypot(dx, dz);
};

const fitsFrame = (rect: ReconRect) =>
  rect.x - rect.width / 2 >= FRAME.minX &&
  rect.x + rect.width / 2 <= FRAME.maxX &&
  rect.z - rect.depth / 2 >= FRAME.minZ &&
  rect.z + rect.depth / 2 <= FRAME.maxZ;

function areaCandidates(area: ReconArea, size: { width: number; depth: number }): ReconRect[] {
  const candidates: { rect: ReconRect; distance: number }[] = [];
  const push = (x: number, z: number) => {
    const rect = { x, z, ...size };
    if (!fitsFrame(rect)) return;
    candidates.push({ rect, distance: Math.hypot(x - area.anchor.x, z - area.anchor.z) });
  };
  push(area.anchor.x, area.anchor.z);
  for (let x = area.minX; x <= area.maxX + 1e-6; x += AREA_STEP) {
    for (let z = area.minZ; z <= area.maxZ + 1e-6; z += AREA_STEP) {
      if (x === area.anchor.x && z === area.anchor.z) continue;
      push(x, z);
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  return candidates.map((entry) => entry.rect);
}

function polarCandidates(
  box: ReconBoxInput,
  size: { width: number; depth: number },
): ReconRect[] {
  const dx = box.toward ? box.toward.x - box.from.x : 0;
  const dz = box.toward ? box.toward.z - box.from.z : -1;
  const heading = Math.atan2(dz, dx);
  return TURNS.flatMap((turn) =>
    REACHES.map((reach) => {
      const angle = heading + (turn * Math.PI) / 180;
      const ux = Math.cos(angle);
      const uz = Math.sin(angle);
      const halfExtent =
        1 / Math.max(Math.abs(ux) / (size.width / 2), Math.abs(uz) / (size.depth / 2));
      const span = reach + halfExtent;
      return { x: box.from.x + ux * span, z: box.from.z + uz * span, ...size };
    }),
  ).filter(fitsFrame);
}

/**
 * Places each recon box inside its route's curated fog-of-war / open-water general areas (`RECON_AREAS`),
 * keeping clear of clickable pieces (`taken.pieces`), other boxes, screen edges and HUD panels (`inView`),
 * and printed city names / map notes (`taken.print`). If a panel or edge blocks every in-view spot in a
 * route's areas, staying clear of city discs in its fog/water area takes priority over burying a city disc.
 */
export function placeReconBoxes(
  boxes: ReconBoxInput[],
  taken: { pieces: BoardPoint[]; print: BoardPoint[] },
  size: { width: number; depth: number },
  inView: (rect: ReconRect) => boolean,
): Map<string, ReconRect> {
  const placed = new Map<string, ReconRect>();
  const clearOfPlaced = (rect: ReconRect) =>
    [...placed.values()].every((other) => !overlaps(rect, other, BOX_GAP));
  const clearOfPieces = (rect: ReconRect) =>
    taken.pieces.every((point) => pointDistance(point, rect) >= PIECE_CLEARANCE) &&
    clearOfPlaced(rect);
  const clear = (rect: ReconRect) =>
    taken.print.every((point) => pointDistance(point, rect) >= PRINT_CLEARANCE) &&
    clearOfPieces(rect);

  for (const box of boxes) {
    const boxSize = box.size ?? size;
    const areas = RECON_AREAS[box.route] ?? [];
    // Only generate and sort fallback positions when the preferred area is blocked.
    const areaLists: ReconRect[][] = [];
    const pickInAreas = (predicate: (rect: ReconRect) => boolean) => {
      for (const [i, area] of areas.entries()) {
        const list = (areaLists[i] ??= areaCandidates(area, boxSize));
        const found = list.find(predicate);
        if (found) return found;
      }
      return null;
    };
    const polar = areas.length ? [] : polarCandidates(box, boxSize);
    const pickFallback = (predicate: (rect: ReconRect) => boolean) =>
      polar.find(predicate) ?? null;

    const choice =
      pickInAreas((rect) => inView(rect) && clear(rect)) ??
      pickInAreas((rect) => inView(rect) && clearOfPieces(rect)) ??
      pickInAreas(clear) ??
      pickInAreas(clearOfPieces) ??
      pickFallback((rect) => inView(rect) && clear(rect)) ??
      pickFallback((rect) => inView(rect) && clearOfPieces(rect)) ??
      pickFallback(clear) ??
      pickFallback(clearOfPieces) ??
      pickInAreas((rect) => inView(rect) && clearOfPlaced(rect)) ??
      pickInAreas(clearOfPlaced) ??
      pickFallback((rect) => inView(rect) && clearOfPlaced(rect)) ??
      pickFallback(clearOfPlaced) ??
      (areas[0]
        ? { x: areas[0].anchor.x, z: areas[0].anchor.z, ...boxSize }
        : (polar[0] ?? { x: box.from.x, z: box.from.z - GAP - boxSize.depth / 2, ...boxSize }));
    placed.set(box.route, choice);
  }
  return placed;
}
