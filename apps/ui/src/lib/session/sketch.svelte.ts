import type { Point, SketchMsg, Stroke } from "./protocol";

export const PING_DURATION_MS = 10_000;

export type MapPing = {
  id: string;
  player: string;
  x: number;
  z: number;
  createdAt: number;
  duration: number;
};

export type UiPing = {
  id: string;
  player: string;
  targets: string[];
  createdAt: number;
  duration: number;
};

/** A pen sends its new points this often, and an eraser what it left. Both feel live and neither floods the link. */
const PEN_INTERVAL_MS = 33;
const ERASE_INTERVAL_MS = 100;

/**
 * What the table draws on the map and points at, shared live. It is not game state: nothing here is saved, and a
 * browser that joins is sent what is on the map at that moment. A pen stroke travels as the points added to it, so
 * a long drawing costs no more to extend than a short one.
 */
export class Sketch {
  drawings = $state.raw<Record<string, Stroke[]>>({});
  pings = $state.raw<MapPing[]>([]);
  uiPings = $state.raw<UiPing[]>([]);

  readonly #self: string;
  readonly #send: (msg: SketchMsg) => void;
  readonly #onchange: () => void;
  /** Points drawn here and not yet sent, by stroke. */
  readonly #pen = new Map<string, Point[]>();
  /** Players whose strokes an eraser here changed and whose new strokes are not yet sent. */
  readonly #erased = new Set<string>();
  #timer: ReturnType<typeof setTimeout> | null = null;
  #lastSent = -Infinity;
  #pingSeq = 0;
  readonly #pingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  /** `onchange` hears of every change to the strokes on the map, from here or from another browser. */
  constructor(self: string, send: (msg: SketchMsg) => void, onchange: () => void = () => {}) {
    this.#self = self;
    this.#send = send;
    this.#onchange = onchange;
  }

  #set(player: string, strokes: Stroke[]) {
    const { [player]: _gone, ...rest } = this.drawings;
    this.drawings = strokes.length ? { ...rest, [player]: strokes } : rest;
    this.#onchange();
  }

  /** Puts back strokes kept from before a reload, before anyone has joined to be sent them. */
  restore(drawings: Record<string, Stroke[]>) {
    this.drawings = drawings;
  }

  #extend(player: string, id: string, points: Point[]) {
    const strokes = this.drawings[player] ?? [];
    const index = strokes.findIndex((stroke) => stroke.id === id);
    const next = strokes.slice();
    if (index < 0) next.push({ id, points });
    else next[index] = { id, points: [...strokes[index]!.points, ...points] };
    this.#set(player, next);
  }

  #schedule(interval: number) {
    if (this.#timer !== null) return;
    this.#timer = setTimeout(
      () => this.flush(),
      Math.max(0, this.#lastSent + interval - performance.now()),
    );
  }

  /** Sends whatever was drawn or erased here since the last send. */
  flush() {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    this.#lastSent = performance.now();
    // An erase replaces a player's strokes whole, so it goes before any points drawn after it.
    for (const player of this.#erased)
      this.#send({ t: "strokes", player, strokes: this.drawings[player] ?? [] });
    this.#erased.clear();
    for (const [id, points] of this.#pen)
      this.#send({ t: "stroke", player: this.#self, id, points });
    this.#pen.clear();
  }

  /** Adds a point to this player's stroke `id`, starting it if it is new. */
  stroke(id: string, point: Point) {
    this.#extend(this.#self, id, [point]);
    this.#pen.set(id, [...(this.#pen.get(id) ?? []), point]);
    this.#schedule(PEN_INTERVAL_MS);
  }

  /** Puts `strokes` in place of a player's strokes, as an eraser does to whoever's lines it crosses. */
  redraw(player: string, strokes: Stroke[]) {
    this.#set(player, strokes);
    this.#erased.add(player);
    this.#schedule(ERASE_INTERVAL_MS);
  }

  /** Takes this player's strokes off the map and leaves everyone else's. */
  clearMine() {
    this.#pen.clear();
    if (!this.drawings[this.#self]) return;
    this.redraw(this.#self, []);
    this.flush();
  }

  ping(point: Point) {
    const msg = {
      t: "ping" as const,
      id: `${this.#self}-${Date.now()}-${++this.#pingSeq}`,
      player: this.#self,
      ...point,
    };
    this.receive(msg);
    this.#send(msg);
  }

  pingUi(targets: string[]) {
    if (!targets.length) return;
    const msg = {
      t: "ui-ping" as const,
      id: `${this.#self}-${Date.now()}-${++this.#pingSeq}`,
      player: this.#self,
      targets: targets.slice(0, 8),
    };
    this.receive(msg);
    this.#send(msg);
  }

  /** Takes in what another browser drew, erased or pointed at. */
  receive(msg: SketchMsg) {
    if (msg.t === "stroke") this.#extend(msg.player, msg.id, msg.points);
    else if (msg.t === "strokes") this.#set(msg.player, msg.strokes);
    else if (msg.t === "draw-clear") {
      this.#pen.clear();
      this.#erased.clear();
      this.drawings = {};
      this.#onchange();
    } else if (msg.t === "ui-ping") {
      const primary = msg.targets[0];
      const kept: UiPing[] = [];
      for (const entry of this.uiPings) {
        if (entry.player === msg.player && entry.targets[0] === primary) {
          const old = this.#pingTimers.get(entry.id);
          if (old !== undefined) clearTimeout(old);
          this.#pingTimers.delete(entry.id);
        } else {
          kept.push(entry);
        }
      }
      const ping: UiPing = {
        id: msg.id,
        player: msg.player,
        targets: msg.targets,
        createdAt: performance.now(),
        duration: PING_DURATION_MS,
      };
      this.uiPings = [...kept, ping];
      const timer = setTimeout(() => {
        this.#pingTimers.delete(ping.id);
        this.uiPings = this.uiPings.filter((entry) => entry.id !== ping.id);
      }, PING_DURATION_MS + 80);
      this.#pingTimers.set(ping.id, timer);
    } else {
      const ping = {
        id: msg.id,
        player: msg.player,
        x: msg.x,
        z: msg.z,
        createdAt: performance.now(),
      };
      this.pings = [...this.pings, { ...ping, duration: PING_DURATION_MS }];
      const timer = setTimeout(() => {
        this.#pingTimers.delete(ping.id);
        this.pings = this.pings.filter((entry) => entry.id !== ping.id);
      }, PING_DURATION_MS + 80);
      this.#pingTimers.set(ping.id, timer);
    }
  }

  /** Everything on the map now, for a browser that just joined. */
  whole(): SketchMsg[] {
    this.flush();
    return Object.entries(this.drawings).map(([player, strokes]) => ({
      t: "strokes",
      player,
      strokes,
    }));
  }

  dispose() {
    if (this.#timer !== null) clearTimeout(this.#timer);
    for (const timer of this.#pingTimers.values()) clearTimeout(timer);
    this.#pingTimers.clear();
  }
}
