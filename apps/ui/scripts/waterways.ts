import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import landTopology from "world-atlas/land-50m.json";
import { crossesLineSegment, redLineCrossings } from "../../../packages/game/src/lanes.ts";
import { FRAME, project, projectPolygons } from "../src/lib/board/projection.ts";
import type { BoardPoint } from "../src/lib/board/projection.ts";

const CELL = 0.3;
const ROWS_PER_CELL = 6;
// A cell is sea when at least this much of it is water. Half keeps Gibraltar and the Bosporus open and
// Panama and Suez shut.
const WET_SHARE = 0.5;
// A lane keeps this far off any coast where it can, so its tube never sits on the shore.
const CLEARANCE = 0.6;
const HARBOUR = 2.5;
// Matches `CITY_RADIUS` in routes.ts: a port disc only touches a second coast when that water lies
// under the rendered disc AND is on the same local ocean (within this water distance of its nearest
// coast, so Madagascar/Bangkok/Java open cleanly while closed canals like Suez stay shut).
const PORT_DISC_RADIUS = 1.9;
const LOCAL_COAST_WATER_LIMIT = 25;
// Gentle repulsion band beyond a city's hard clearance so sea lanes keep clear of discs in open sea
// without being pushed into neighbouring lanes (like Kolkata–Jakarta in the Andaman Sea).
const CITY_REPULSION_BAND = 1.0;
// The Mediterranean's islands are open sea to lanes and lines: Sicily, Sardinia, Crete and Cyprus would otherwise
// wall it into channels no printed lane keeps to, and Midsea could not sail to Istanbul.
const MEDITERRANEAN = { minLat: 30, maxLat: 46, minLon: -6, maxLon: 37 };
const ISLAND = 1.5;
// Tiny open-ocean islets (Andaman/Nicobar specks, Maldives, Ryukyus, atolls) smaller than ~2 grid cells
// should not act as solid reef walls in open sea while keeping major islands (Hainan 1.2, Taiwan 1.3, Sri Lanka 2.3).
const ISLET = 0.2;
// Straits narrower than a cell that real shipping uses, as [lat, lon] courses. They are cut open by hand.
const STRAITS: [number, number][][] = [
  [
    [39.9, 25.9],
    [40.2, 26.4],
    [40.45, 26.7],
    [40.7, 27.6],
    [40.95, 28.9],
    [41.25, 29.1],
  ],
];

type Point = BoardPoint;

const columns = Math.ceil((FRAME.maxX - FRAME.minX) / CELL);
const rows = Math.ceil((FRAME.maxZ - FRAME.minZ) / CELL);
const index = (column: number, row: number) => row * columns + column;
const cellOf = (point: Point) => ({
  column: Math.min(columns - 1, Math.max(0, Math.floor((point.x - FRAME.minX) / CELL))),
  row: Math.min(rows - 1, Math.max(0, Math.floor((point.z - FRAME.minZ) / CELL))),
});
const centre = (column: number, row: number): Point => ({
  x: FRAME.minX + (column + 0.5) * CELL,
  z: FRAME.minZ + (row + 0.5) * CELL,
});

function area(ring: Point[]) {
  let twice = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    twice += p.x * q.z - q.x * p.z;
  });
  return Math.abs(twice / 2);
}

const [southWest, northEast] = [
  project(MEDITERRANEAN.minLat, MEDITERRANEAN.minLon),
  project(MEDITERRANEAN.maxLat, MEDITERRANEAN.maxLon),
];
const mediterraneanIsland = (ring: Point[]) =>
  area(ring) < ISLAND &&
  ring.every(
    (point) =>
      point.x >= Math.min(southWest.x, northEast.x) &&
      point.x <= Math.max(southWest.x, northEast.x) &&
      point.z >= Math.min(southWest.z, northEast.z) &&
      point.z <= Math.max(southWest.z, northEast.z),
  );

/** Per cell: how much of it is water, 0 to 1. Scanlines over the projected coast, even-odd. */
function rasterize() {
  const water = new Float32Array(columns * rows);
  const topology = landTopology as unknown as Topology;
  const edges: [Point, Point][] = [];
  for (const polygon of projectPolygons(feature(topology, topology.objects["land"]!))) {
    if (area(polygon[0]!) < ISLET || mediterraneanIsland(polygon[0]!)) continue;
    for (const ring of polygon)
      ring.forEach((point, i) => edges.push([point, ring[(i + 1) % ring.length]!]));
  }
  const lines = rows * ROWS_PER_CELL;
  const crossings: number[][] = Array.from({ length: lines }, () => []);
  const lineZ = (line: number) => FRAME.minZ + ((line + 0.5) * CELL) / ROWS_PER_CELL;
  for (const [a, b] of edges) {
    if (a.z === b.z) continue;
    const low = Math.max(
      0,
      Math.ceil(((Math.min(a.z, b.z) - FRAME.minZ) * ROWS_PER_CELL) / CELL - 0.5),
    );
    const high = Math.min(
      lines - 1,
      Math.floor(((Math.max(a.z, b.z) - FRAME.minZ) * ROWS_PER_CELL) / CELL - 0.5),
    );
    for (let line = low; line <= high; line++) {
      const z = lineZ(line);
      if ((z - a.z) * (z - b.z) > 0) continue;
      crossings[line]!.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x));
    }
  }
  const share = 1 / (CELL * ROWS_PER_CELL);
  const mark = (row: number, from: number, to: number) => {
    const first = Math.max(0, Math.floor((from - FRAME.minX) / CELL));
    const last = Math.min(columns - 1, Math.floor((to - FRAME.minX) / CELL));
    for (let column = first; column <= last; column++) {
      const left = FRAME.minX + column * CELL;
      const covered = Math.min(to, left + CELL) - Math.max(from, left);
      if (covered > 0) water[index(column, row)]! += covered * share;
    }
  };
  for (let line = 0; line < lines; line++) {
    const row = Math.floor(line / ROWS_PER_CELL);
    const xs = crossings[line]!.sort((p, q) => p - q);
    let x = FRAME.minX;
    for (let i = 0; i + 1 < xs.length; i += 2) {
      if (xs[i]! > x) mark(row, x, xs[i]!);
      x = xs[i + 1]!;
    }
    if (x < FRAME.maxX) mark(row, x, FRAME.maxX);
  }
  return water;
}

const water = rasterize();
const wet = Uint8Array.from(water, (share) => (share >= WET_SHARE ? 1 : 0));
for (const strait of STRAITS) {
  const course = strait.map(([lat, lon]) => project(lat, lon));
  for (let i = 1; i < course.length; i++) {
    const a = course[i - 1]!;
    const b = course[i]!;
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL / 3));
    for (let s = 0; s <= steps; s++) {
      const { column, row } = cellOf({
        x: a.x + ((b.x - a.x) * s) / steps,
        z: a.z + ((b.z - a.z) * s) / steps,
      });
      wet[index(column, row)] = 1;
    }
  }
}
/** Whether the point is sea: more than half its cell is water, or it lies in a strait cut open by hand. */
export const isWater = (point: Point) => wet[index(cellOf(point).column, cellOf(point).row)] === 1;
const dry = Uint8Array.from(water, (share) => (share < 0.98 ? 1 : 0));

/** Distance from each cell to the nearest cell with any land in it, in board units (chamfer). */
const shore = (() => {
  const distance = new Float32Array(columns * rows).fill(Number.POSITIVE_INFINITY);
  for (let i = 0; i < distance.length; i++) if (dry[i]) distance[i] = 0;
  const pass = (order: 1 | -1) => {
    const steps: [number, number, number][] =
      order === 1
        ? [
            [-1, 0, 1],
            [0, -1, 1],
            [-1, -1, Math.SQRT2],
            [1, -1, Math.SQRT2],
          ]
        : [
            [1, 0, 1],
            [0, 1, 1],
            [1, 1, Math.SQRT2],
            [-1, 1, Math.SQRT2],
          ];
    for (let r = 0; r < rows; r++) {
      const row = order === 1 ? r : rows - 1 - r;
      for (let c = 0; c < columns; c++) {
        const column = order === 1 ? c : columns - 1 - c;
        let best = distance[index(column, row)]!;
        for (const [dc, dr, cost] of steps) {
          const nc = column + dc;
          const nr = row + dr;
          if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue;
          best = Math.min(best, distance[index(nc, nr)]! + cost * CELL);
        }
        distance[index(column, row)] = best;
      }
    }
  };
  pass(1);
  pass(-1);
  return distance;
})();

class Heap {
  #keys = new Float64Array(4096);
  #vals = new Int32Array(4096);
  #size = 0;
  get size() {
    return this.#size;
  }
  push(key: number, value: number) {
    let i = this.#size++;
    if (i === this.#keys.length) {
      const nextKeys = new Float64Array(i * 2);
      const nextVals = new Int32Array(i * 2);
      nextKeys.set(this.#keys);
      nextVals.set(this.#vals);
      this.#keys = nextKeys;
      this.#vals = nextVals;
    }
    const keys = this.#keys;
    const vals = this.#vals;
    keys[i] = key;
    vals[i] = value;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent]! <= key) break;
      keys[i] = keys[parent]!;
      vals[i] = vals[parent]!;
      keys[parent] = key;
      vals[parent] = value;
      i = parent;
    }
  }
  pop(): number {
    const keys = this.#keys;
    const vals = this.#vals;
    const top = vals[0]!;
    const n = --this.#size;
    if (n > 0) {
      const lastKey = keys[n]!;
      const lastVal = vals[n]!;
      keys[0] = lastKey;
      vals[0] = lastVal;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < n && keys[left]! < keys[smallest]!) smallest = left;
        if (right < n && keys[right]! < keys[smallest]!) smallest = right;
        if (smallest === i) break;
        keys[i] = keys[smallest]!;
        vals[i] = vals[smallest]!;
        keys[smallest] = lastKey;
        vals[smallest] = lastVal;
        i = smallest;
      }
    }
    return top;
  }
}

const NEIGHBOURS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/** Nearest wet cell center to `point`, cached by coordinates. */
const nearestWetCache = new Map<string, { at: Point; distance: number }>();
function nearestWater(point: Point) {
  const key = `${point.x},${point.z}`;
  const known = nearestWetCache.get(key);
  if (known) return known;
  let best = { at: point, distance: Number.POSITIVE_INFINITY };
  for (let i = 0; i < wet.length; i++) {
    if (!wet[i]) continue;
    const at = centre(i % columns, Math.floor(i / columns));
    const distance = Math.hypot(at.x - point.x, at.z - point.z);
    if (distance < best.distance) best = { at, distance };
  }
  nearestWetCache.set(key, best);
  return best;
}

const near = (point: Point, port: Point, radius: number) =>
  Math.hypot(point.x - port.x, point.z - port.z) <= radius;

function distanceToSegment(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const span = dx * dx + dz * dz;
  const t = span
    ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / span))
    : 0;
  return Math.hypot(point.x - a.x - t * dx, point.z - a.z - t * dz);
}

export type Port = {
  at: Point;
  /** True geographic projection before `layoutCities` nudged dense ports apart. */
  anchor?: Point;
};

type Harbour = {
  at: Point;
  radius: number;
  contains: (point: Point) => boolean;
};

/** Wet cells reachable over sea within `maxDist` board units from `startCell`. */
function localSea(startCell: number, maxDist: number): Set<number> {
  const seen = new Map<number, number>([[startCell, 0]]);
  const heap = new Heap();
  heap.push(0, startCell);
  while (heap.size) {
    const cur = heap.pop();
    const d = seen.get(cur)!;
    const col = cur % columns;
    const row = Math.floor(cur / columns);
    for (const [dc, dr, step] of NEIGHBOURS) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue;
      const nxt = index(nc, nr);
      if (!wet[nxt]) continue;
      const nd = d + step * CELL;
      if (nd > maxDist || nd >= (seen.get(nxt) ?? Number.POSITIVE_INFINITY)) continue;
      seen.set(nxt, nd);
      heap.push(nd, nxt);
    }
  }
  return new Set(seen.keys());
}

/**
 * Ground a lane may cross to leave a port: just enough to reach the nearest sea from its laid spot,
 * plus corridors to any other coast under its rendered city disc (`PORT_DISC_RADIUS`) that lies on
 * the same local ocean (e.g. Bangkok's Gulf of Thailand and Andaman Sea, or Antananarivo's east
 * and west Madagascar coasts). Closed continental canals (Cairo's Red Sea, ~120 units away around
 * Africa) stay shut.
 */
const harbourCache = new Map<string, Harbour>();
function harbourOf(port: Port): Harbour {
  const key = `${port.at.x},${port.at.z}|${port.anchor?.x ?? ""},${port.anchor?.z ?? ""}`;
  const known = harbourCache.get(key);
  if (known) return known;
  const laid = nearestWater(port.at);
  const reach = laid.distance + CELL;
  const bridges: Point[] = [];
  const laidCell = cellOf(laid.at);
  const reachable = localSea(index(laidCell.column, laidCell.row), LOCAL_COAST_WATER_LIMIT);
  // Find distinct wet spots whose cell overlaps the port disc and belongs to the same local ocean.
  const c0 = cellOf(port.at);
  const discLimit = PORT_DISC_RADIUS + CELL / 2;
  const span = Math.ceil(discLimit / CELL);
  const discWet: { at: Point; dist: number }[] = [];
  for (let dr = -span; dr <= span; dr++) {
    for (let dc = -span; dc <= span; dc++) {
      const nc = c0.column + dc;
      const nr = c0.row + dr;
      if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue;
      const i = index(nc, nr);
      if (!wet[i] || !reachable.has(i)) continue;
      const at = centre(nc, nr);
      const dist = Math.hypot(at.x - port.at.x, at.z - port.at.z);
      if (dist <= discLimit) discWet.push({ at, dist });
    }
  }
  discWet.sort((x, y) => x.dist - y.dist);
  const seeds: Point[] = [laid.at];
  if (port.anchor) {
    const trueCoast = nearestWater(port.anchor);
    if (
      Math.hypot(trueCoast.at.x - port.at.x, trueCoast.at.z - port.at.z) <= PORT_DISC_RADIUS &&
      Math.hypot(trueCoast.at.x - laid.at.x, trueCoast.at.z - laid.at.z) > 1
    ) {
      bridges.push(trueCoast.at);
      seeds.push(trueCoast.at);
    }
  }
  for (const spot of discWet) {
    if (seeds.every((other) => Math.hypot(spot.at.x - other.x, spot.at.z - other.z) > 1.5)) {
      bridges.push(spot.at);
      seeds.push(spot.at);
    }
  }
  const radius = Math.max(
    reach,
    ...bridges.map((b) => Math.hypot(b.x - port.at.x, b.z - port.at.z) + CELL),
  );
  const result: Harbour = {
    at: port.at,
    radius,
    contains: (point) =>
      near(point, port.at, reach) ||
      bridges.some((bridge) => distanceToSegment(point, port.at, bridge) <= CELL * 1.5),
  };
  harbourCache.set(key, result);
  return result;
}

/**
 * Spatial index of all city positions so A* and curve validation can test clearance against every
 * intermediate city in O(1). Because cities stay >= 7.5 board units apart, at most 3 can lie within
 * the repulsion radius of any cell.
 */
export type CityField = {
  locations: readonly Point[];
  clearance: number;
  cellDistance: (cell: number, excludeA: number, excludeB: number) => number;
  pointClear: (point: Point, excludeA: number, excludeB: number, margin?: number) => boolean;
};

export function createCityField(locations: readonly Point[], clearance: number): CityField {
  const maxRadius = clearance + CITY_REPULSION_BAND;
  const slots = 3;
  const ids = new Int16Array(columns * rows * slots).fill(-1);
  const dists = new Float32Array(columns * rows * slots).fill(Number.POSITIVE_INFINITY);
  const span = Math.ceil(maxRadius / CELL) + 1;
  for (let id = 0; id < locations.length; id++) {
    const p = locations[id]!;
    const c0 = cellOf(p);
    const minC = Math.max(0, c0.column - span);
    const maxC = Math.min(columns - 1, c0.column + span);
    const minR = Math.max(0, c0.row - span);
    const maxR = Math.min(rows - 1, c0.row + span);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const at = centre(c, r);
        const d = Math.hypot(at.x - p.x, at.z - p.z);
        if (d > maxRadius + CELL) continue;
        const base = index(c, r) * slots;
        for (let s = 0; s < slots; s++) {
          if (ids[base + s] === -1) {
            ids[base + s] = id;
            dists[base + s] = d;
            break;
          }
        }
      }
    }
  }
  return {
    locations,
    clearance,
    cellDistance(cell, excludeA, excludeB) {
      const base = cell * slots;
      let best = Number.POSITIVE_INFINITY;
      for (let s = 0; s < slots; s++) {
        const id = ids[base + s]!;
        if (id === -1) break;
        if (id === excludeA || id === excludeB) continue;
        const d = dists[base + s]!;
        if (d < best) best = d;
      }
      return best;
    },
    pointClear(point, excludeA, excludeB, margin = 0) {
      const { column, row } = cellOf(point);
      const base = index(column, row) * slots;
      const limit = clearance + margin;
      for (let s = 0; s < slots; s++) {
        const id = ids[base + s]!;
        if (id === -1) break;
        if (id === excludeA || id === excludeB) continue;
        const p = locations[id]!;
        if (Math.hypot(point.x - p.x, point.z - p.z) < limit) return false;
      }
      return true;
    },
  };
}

export type RedLineIndex = {
  lines: readonly Point[][];
  stepCrossings: (fromCell: number, toCell: number) => number;
  minCrossings: (a: Harbour, b: Harbour, ground: Ground) => number;
};

export function createRedLineIndex(lines: readonly Point[][]): RedLineIndex {
  const legs: [Point, Point][] = [];
  const nearRed = new Uint8Array(columns * rows);
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      legs.push([a, b]);
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL / 2)));
      for (let s = 0; s <= steps; s++) {
        const p = { x: a.x + ((b.x - a.x) * s) / steps, z: a.z + ((b.z - a.z) * s) / steps };
        const c0 = cellOf(p);
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const nc = c0.column + dc;
            const nr = c0.row + dr;
            if (nc >= 0 && nr >= 0 && nc < columns && nr < rows) nearRed[index(nc, nr)] = 1;
          }
        }
      }
    }
  }
  const stepCrossings = (fromCell: number, toCell: number) => {
    if (!nearRed[fromCell] && !nearRed[toCell]) return 0;
    const a = centre(fromCell % columns, Math.floor(fromCell / columns));
    const b = centre(toCell % columns, Math.floor(toCell / columns));
    let count = 0;
    for (const [c, d] of legs) if (crossesLineSegment(a, b, c, d)) count++;
    return count;
  };
  // Lower bound on red-line crossings between two harbours on `ground`, ignoring intermediate cities:
  // flood-fill 0-crossing ocean basins once per `ground`, then BFS the tiny basin adjacency graph.
  const basinCache = new WeakMap<
    Ground,
    { basin: Int32Array; adj: Map<number, Map<number, number>> }
  >();
  const basinsOf = (ground: Ground) => {
    let cached = basinCache.get(ground);
    if (cached) return cached;
    const gMask = maskOf(ground);
    const basin = new Int32Array(columns * rows).fill(-1);
    const queue = new Int32Array(columns * rows);
    let count = 0;
    for (let start = 0; start < basin.length; start++) {
      if (basin[start] !== -1 || !wet[start] || !gMask[start]) continue;
      const id = count++;
      let head = 0;
      let tail = 0;
      basin[start] = id;
      queue[tail++] = start;
      while (head < tail) {
        const cur = queue[head++]!;
        const col = cur % columns;
        const row = Math.floor(cur / columns);
        for (const [dc, dr] of NEIGHBOURS) {
          const nc = col + dc;
          const nr = row + dr;
          if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue;
          const nxt = index(nc, nr);
          if (basin[nxt] !== -1 || !wet[nxt] || !gMask[nxt]) continue;
          if (stepCrossings(cur, nxt) > 0) continue;
          basin[nxt] = id;
          queue[tail++] = nxt;
        }
      }
    }
    const adj = new Map<number, Map<number, number>>();
    for (let cur = 0; cur < basin.length; cur++) {
      const b1 = basin[cur]!;
      if (b1 === -1 || !nearRed[cur]) continue;
      const col = cur % columns;
      const row = Math.floor(cur / columns);
      for (const [dc, dr] of NEIGHBOURS) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue;
        const nxt = index(nc, nr);
        const b2 = basin[nxt]!;
        if (b2 === -1 || b2 === b1) continue;
        const w = stepCrossings(cur, nxt);
        let rowMap = adj.get(b1);
        if (!rowMap) adj.set(b1, (rowMap = new Map()));
        if (w < (rowMap.get(b2) ?? Number.POSITIVE_INFINITY)) rowMap.set(b2, w);
      }
    }
    cached = { basin, adj };
    basinCache.set(ground, cached);
    return cached;
  };
  const portBasins = (port: Harbour, basin: Int32Array) => {
    const c0 = cellOf(port.at);
    const span = Math.ceil((port.radius + CELL) / CELL);
    const set = new Set<number>();
    for (let dr = -span; dr <= span; dr++)
      for (let dc = -span; dc <= span; dc++) {
        const nc = c0.column + dc;
        const nr = c0.row + dr;
        if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue;
        const i = index(nc, nr);
        if (basin[i] !== -1 && port.contains(centre(nc, nr))) set.add(basin[i]!);
      }
    return [...set];
  };
  return {
    lines,
    stepCrossings,
    minCrossings(a, b, ground) {
      const { basin, adj } = basinsOf(ground);
      const starts = portBasins(a, basin);
      const goals = new Set(portBasins(b, basin));
      const dist = new Map<number, number>();
      const queue: number[] = [];
      for (const s of starts) {
        dist.set(s, 0);
        queue.push(s);
      }
      let best = Number.POSITIVE_INFINITY;
      while (queue.length) {
        const cur = queue.shift()!;
        const d = dist.get(cur)!;
        if (d >= best) continue;
        if (goals.has(cur)) {
          best = d;
          continue;
        }
        const edges = adj.get(cur);
        if (!edges) continue;
        for (const [nxt, w] of edges) {
          if (d + w < (dist.get(nxt) ?? Number.POSITIVE_INFINITY)) {
            dist.set(nxt, d + w);
            queue.push(nxt);
          }
        }
      }
      return best;
    },
  };
}

type Avoidance = {
  field: CityField;
  excludeA: number;
  excludeB: number;
};

const groundMaskCache = new WeakMap<Ground, Uint8Array>();
function maskOf(ground: Ground): Uint8Array {
  let mask = groundMaskCache.get(ground);
  if (mask) return mask;
  mask = new Uint8Array(columns * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) if (ground(centre(c, r))) mask[index(c, r)] = 1;
  groundMaskCache.set(ground, mask);
  return mask;
}

let searchCapacity = 0;
let searchCost = new Float64Array(0);
let searchPrev = new Int32Array(0);
let searchSeen = new Int32Array(0);
let searchClosed = new Int32Array(0);
let searchGen = 0;

function acquireSearchBuffers(size: number) {
  if (size > searchCapacity) {
    searchCapacity = size;
    searchCost = new Float64Array(size);
    searchPrev = new Int32Array(size);
    searchSeen = new Int32Array(size);
    searchClosed = new Int32Array(size);
    searchGen = 0;
  }
  searchGen++;
  if (searchGen === 0x7fffffff) {
    searchSeen.fill(0);
    searchClosed.fill(0);
    searchGen = 1;
  }
  return searchGen;
}

/** A* over water from one port to another. Cells near coasts or intermediate cities cost more. */
function search(
  a: Harbour,
  b: Harbour,
  ground: Ground,
  avoid?: Avoidance,
  red?: { index: RedLineIndex; max: number },
): number[] | null {
  const gMask = maskOf(ground);
  const passable = (i: number) => {
    if (!gMask[i]) return false;
    if (avoid && avoid.field.cellDistance(i, avoid.excludeA, avoid.excludeB) < avoid.field.clearance)
      return false;
    if (wet[i] === 1) return true;
    const at = centre(i % columns, Math.floor(i / columns));
    return a.contains(at) || b.contains(at);
  };
  const weight = (i: number) => {
    let w = 1 + 2.5 * Math.max(0, 1 - shore[i]! / 2);
    if (avoid) {
      const d = avoid.field.cellDistance(i, avoid.excludeA, avoid.excludeB);
      if (d < avoid.field.clearance + CITY_REPULSION_BAND)
        w += 1.5 * Math.max(0, 1 - (d - avoid.field.clearance) / CITY_REPULSION_BAND);
    }
    return w;
  };
  const start = cellOf(a.at);
  const goal = cellOf(b.at);
  const startIndex = index(start.column, start.row);
  const goalIndex = index(goal.column, goal.row);
  const states = red ? red.max + 1 : 1;
  const gen = acquireSearchBuffers(columns * rows * states);
  const startState = startIndex * states;
  searchSeen[startState] = gen;
  searchCost[startState] = 0;
  searchPrev[startState] = -1;
  const heap = new Heap();
  heap.push(0, startState);
  while (heap.size) {
    const current = heap.pop();
    if (searchClosed[current] === gen) continue;
    searchClosed[current] = gen;
    const cell = states === 1 ? current : Math.floor(current / states);
    const crossings = states === 1 ? 0 : current - cell * states;
    if (cell === goalIndex) {
      const path = [cell];
      let trace = searchPrev[current]!;
      while (trace !== -1) {
        path.push(states === 1 ? trace : Math.floor(trace / states));
        trace = searchPrev[trace]!;
      }
      return path.reverse();
    }
    const column = cell % columns;
    const row = Math.floor(cell / columns);
    const baseCost = searchCost[current]!;
    for (const [dc, dr, step] of NEIGHBOURS) {
      const nc = column + dc;
      const nr = row + dr;
      if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue;
      const nextCell = index(nc, nr);
      if (!passable(nextCell)) continue;
      let nextCrossings = crossings;
      if (red) {
        nextCrossings += red.index.stepCrossings(cell, nextCell);
        if (nextCrossings > red.max) continue;
      }
      const nextState = states === 1 ? nextCell : nextCell * states + nextCrossings;
      if (searchClosed[nextState] === gen) continue;
      const total = baseCost + step * CELL * weight(nextCell);
      if (searchSeen[nextState] === gen && total >= searchCost[nextState]!) continue;
      searchSeen[nextState] = gen;
      searchCost[nextState] = total;
      searchPrev[nextState] = current;
      heap.push(total + Math.hypot(nc - goal.column, nr - goal.row) * CELL, nextState);
    }
  }
  return null;
}

export function length(path: Point[]) {
  let sum = 0;
  for (let i = 1; i < path.length; i++)
    sum += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z);
  return sum;
}

/** Whether every point along the polyline is open sea, a cell the search itself went through, or a port's reach. */
function sails(path: Point[], allowed: (point: Point) => boolean) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL / 3)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (!allowed({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false;
    }
  }
  return true;
}

const rounded = (path: Point[]) =>
  path.map((point) => ({ x: Math.round(point.x * 100) / 100, z: Math.round(point.z * 100) / 100 }));

/** Open sea well off any coast, or the ground a lane may cross to leave either port. */
function openSea(a: Harbour, b: Harbour, avoid?: Avoidance) {
  return (point: Point) => {
    if (avoid && !avoid.field.pointClear(point, avoid.excludeA, avoid.excludeB)) return false;
    if (a.contains(point) || b.contains(point)) return true;
    const i = index(cellOf(point).column, cellOf(point).row);
    if (!wet[i]) return false;
    // Leaving harbour, a lane has to pass close to the coast it starts from.
    return (
      shore[i]! >= CLEARANCE ||
      near(point, a.at, a.radius + HARBOUR) ||
      near(point, b.at, b.radius + HARBOUR)
    );
  };
}

/**
 * Over water from rim to rim, as straight as the coasts allow: the corners of the shortest way, and a
 * test for whether a line between them is still at sea.
 */
function waterway(
  a: Harbour,
  b: Harbour,
  ground: Ground,
  avoid?: Avoidance,
  red?: { index: RedLineIndex; max: number },
): { corners: Point[]; water: (point: Point) => boolean } | null {
  const cells = search(a, b, ground, avoid, red);
  if (!cells) return null;
  const visited = new Set(cells);
  const open = openSea(a, b, avoid);
  const cityClear = (point: Point) =>
    !avoid || avoid.field.pointClear(point, avoid.excludeA, avoid.excludeB);
  const allowed = (point: Point) =>
    cityClear(point) &&
    (open(point) || visited.has(index(cellOf(point).column, cellOf(point).row))) &&
    ground(point);
  const raw = [
    a.at,
    ...cells.slice(1, -1).map((i) => centre(i % columns, Math.floor(i / columns))),
    b.at,
  ];
  const cumCrossings = red ? new Int32Array(raw.length) : null;
  if (red && cumCrossings) {
    for (let i = 1; i < raw.length; i++)
      cumCrossings[i] =
        cumCrossings[i - 1]! + redLineCrossings([raw[i - 1]!, raw[i]!], red.index.lines);
  }
  // String pulling: from each corner, run straight to the furthest later point still in open water
  // (without adding red-line crossings when a red-line limit is active).
  const corners = [raw[0]!];
  let from = 0;
  while (from < raw.length - 1) {
    let to = raw.length - 1;
    while (
      to > from + 1 &&
      (!sails([raw[from]!, raw[to]!], allowed) ||
        (red &&
          cumCrossings &&
          redLineCrossings([raw[from]!, raw[to]!], red.index.lines) >
            cumCrossings[to]! - cumCrossings[from]!))
    )
      to--;
    corners.push(raw[to]!);
    from = to;
  }
  return {
    corners,
    water: (point) =>
      cityClear(point) &&
      (open(point) ||
        visited.has(index(cellOf(point).column, cellOf(point).row)) ||
        isWater(point)) &&
      ground(point),
  };
}

/**
 * A smooth curve through `points`: one cubic per stretch, with each handle along the direction through
 * its point and `reach` of a third of the stretch long, so the curve never kinks at a point.
 */
function spline(points: Point[], reach: number): Point[] {
  const direction = (i: number) => {
    const before = points[Math.max(0, i - 1)]!;
    const after = points[Math.min(points.length - 1, i + 1)]!;
    const span = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    return { x: (after.x - before.x) / span, z: (after.z - before.z) / span };
  };
  const out: Point[] = [points[0]!];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    const handle = (span / 3) * reach;
    const p = { x: a.x + direction(i).x * handle, z: a.z + direction(i).z * handle };
    const q = { x: b.x - direction(i + 1).x * handle, z: b.z - direction(i + 1).z * handle };
    out.push(...bezier(a, p, q, b, Math.max(6, Math.ceil(span / 1.2))).slice(1));
  }
  return out;
}

function bezierAt(a: Point, p: Point, q: Point, b: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * a.x + 3 * u * u * t * p.x + 3 * u * t * t * q.x + t * t * t * b.x,
    z: u * u * u * a.z + 3 * u * u * t * p.z + 3 * u * t * t * q.z + t * t * t * b.z,
  };
}

function bezier(a: Point, p: Point, q: Point, b: Point, steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => bezierAt(a, p, q, b, i / steps));
}

const SWEEP_PROBES = [0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875];

// Scaling a cubic Bézier by `chord` scales its length linearly, so the shortest-first ordering of
// all 5,625 sweep shapes is fixed once for every port pair.
const SWEEP_SHAPES: readonly [along: number, back: number, first: number, second: number][] = (() => {
  const unitA = { x: 0, z: 0 };
  const unitB = { x: 1, z: 0 };
  const shapes: { shape: [number, number, number, number]; len: number }[] = [];
  for (const along of [0.2, 0.35, 0.5])
    for (const back of [0.5, 0.65, 0.8])
      for (let first = -12; first <= 12; first++)
        for (let second = -12; second <= 12; second++) {
          const p = { x: along, z: first * 0.08 };
          const q = { x: back, z: second * 0.08 };
          shapes.push({
            shape: [along, back, first * 0.08, second * 0.08],
            len: length(bezier(unitA, p, q, unitB, 16)),
          });
        }
  return shapes.sort((x, y) => x.len - y.len).map(({ shape }) => shape);
})();

/** Cubic Béziers from `a` to `b` whose handles swing out to either side and keep to `water`, shortest first. */
function* sweeps(a: Point, b: Point, water: (point: Point) => boolean): Generator<Point[]> {
  const chord = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const nx = -dz / chord;
  const nz = dx / chord;
  const steps = Math.max(12, Math.ceil(chord / 1.2));
  for (const [along, back, first, second] of SWEEP_SHAPES) {
    const p = { x: a.x + dx * along + nx * first * chord, z: a.z + dz * along + nz * first * chord };
    const q = { x: a.x + dx * back + nx * second * chord, z: a.z + dz * back + nz * second * chord };
    let ok = true;
    for (const t of SWEEP_PROBES) {
      if (!water(bezierAt(a, p, q, b, t))) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const curve = bezier(a, p, q, b, steps);
    if (sails(curve, water)) yield curve;
  }
}

/** Where a course may go at all, besides the sea: every point it passes must be on this ground. */
export type Ground = (point: Point) => boolean;

export type SeaOptions = {
  ground?: Ground;
  avoid?: Avoidance;
  red?: { index: RedLineIndex; max: number };
};

const asPort = (port: Port | Point): Port => ("at" in port ? port : { at: port });

/**
 * The courses a sea lane may sail between two ports, best first: the `arches` that keep to open sea,
 * then the shortest smooth curve that keeps to the sea (one Bézier sweep or a curve through the corners
 * of the way around the coasts), then every other curve that keeps to the sea, shortest first. Lazy, so
 * taking the first costs what it always did. Nothing when no water on `ground` joins them.
 */
export function* seaCourses(
  aInput: Port | Point,
  bInput: Port | Point,
  arches: Point[][],
  options: Ground | SeaOptions = {},
): Generator<Point[]> {
  const { ground = () => true, avoid, red }: SeaOptions =
    typeof options === "function" ? { ground: options } : options;
  const a = harbourOf(asPort(aInput));
  const b = harbourOf(asPort(bInput));
  const openWater = openSea(a, b, avoid);
  const open = (point: Point) => openWater(point) && ground(point);
  for (const arch of arches) if (sails(arch, open)) yield rounded(arch);
  const way = waterway(a, b, ground, avoid);
  if (!way) return;
  const splines = [0.75, 0.5, 0.25].map((reach) => spline(way.corners, reach));
  const smooth = splines.find((curve) => sails(curve, way.water));
  const fallbackCourse = smooth ?? way.corners;
  const fallbackLength = length(fallbackCourse);
  // Pull only the shortest sweep curves we need to beat `fallbackCourse` (and find an open one).
  const sweepIter = sweeps(a.at, b.at, way.water);
  const pulled: Point[][] = [];
  let firstOpen: Point[] | undefined;
  let firstWater: Point[] | undefined;
  for (const curve of sweepIter) {
    pulled.push(curve);
    if (!firstWater) firstWater = curve;
    if (!firstOpen && sails(curve, open)) firstOpen = curve;
    if (firstOpen || length(curve) >= fallbackLength) break;
  }
  const best = [firstOpen, firstWater, fallbackCourse]
    .filter((curve) => curve !== undefined)
    .toSorted((x, y) => length(x) - length(y))[0]!;
  yield rounded(best);
  if (red && redLineCrossings(best, red.index.lines) > red.max) {
    const withinPulled = pulled.find(
      (curve) => curve !== best && redLineCrossings(curve, red.index.lines) <= red.max,
    );
    if (withinPulled) yield rounded(withinPulled);
    if (
      redLineCrossings(way.corners, red.index.lines) > red.max &&
      red.index.minCrossings(a, b, ground) <= red.max
    ) {
      const within = waterway(a, b, ground, avoid, red);
      if (within) {
        const withinSplines = [0.75, 0.5, 0.25]
          .map((reach) => spline(within.corners, reach))
          .filter(
            (curve) =>
              sails(curve, within.water) && redLineCrossings(curve, red.index.lines) <= red.max,
          );
        for (const curve of withinSplines) yield rounded(curve);
        yield rounded(within.corners);
      }
    }
    for (const curve of splines) if (curve !== best && sails(curve, way.water)) yield rounded(curve);
    if (best !== way.corners) yield rounded(way.corners);
    return;
  }
  for (const curve of pulled) if (curve !== best) yield rounded(curve);
  for (const curve of sweepIter) yield rounded(curve);
  for (const curve of splines) if (curve !== best && sails(curve, way.water)) yield rounded(curve);
  if (best !== way.corners) yield rounded(way.corners);
}

/** The best of `seaCourses`, or null when no water on `ground` joins the two ports. */
export function seaCourse(
  a: Port | Point,
  b: Port | Point,
  arches: Point[][],
  options?: Ground | SeaOptions,
): { path: Point[]; length: number } | null {
  const first = seaCourses(a, b, arches, options).next();
  return first.done ? null : { path: first.value, length: length(first.value) };
}
