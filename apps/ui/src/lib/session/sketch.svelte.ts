import { PING_DURATION_MS, SketchStore } from "@stefan.inc/boardgame-engine";
import type {
  Point2D,
  SketchMsg as EngineSketchMsg,
  Stroke as EngineStroke,
  UiPing,
} from "@stefan.inc/boardgame-engine";
import type { Point, SketchMsg, Stroke } from "./protocol";

export { PING_DURATION_MS };
export type { UiPing };

export type MapPing = {
  id: string;
  player: string;
  x: number;
  z: number;
  createdAt: number;
  duration: number;
};

const to2D = (point: Point): Point2D => ({ x: point.x, y: point.z });
const toPoint = (point: Point2D): Point => ({ x: point.x, z: point.y });
const toEngineStroke = (stroke: Stroke): EngineStroke => ({
  id: stroke.id,
  points: stroke.points.map(to2D),
});
const toWireStroke = (stroke: EngineStroke): Stroke => ({
  id: stroke.id,
  points: stroke.points.map(toPoint),
});

function toWireMsg(msg: EngineSketchMsg): SketchMsg | null {
  switch (msg.t) {
    case "stroke":
      return { t: "stroke", player: msg.player, id: msg.id, points: msg.points.map(toPoint) };
    case "strokes":
      return { t: "strokes", player: msg.player, strokes: msg.strokes.map(toWireStroke) };
    case "draw-clear":
      return { t: "draw-clear" };
    case "draw-ask":
      return null;
    case "ping":
      return { t: "ping", id: msg.id, player: msg.player, x: msg.x, z: msg.y };
    case "ui-ping":
      return { t: "ui-ping", id: msg.id, player: msg.player, targets: [...msg.targets] };
  }
}

function toEngineMsg(msg: SketchMsg): EngineSketchMsg {
  switch (msg.t) {
    case "stroke":
      return { t: "stroke", player: msg.player, id: msg.id, points: msg.points.map(to2D) };
    case "strokes":
      return { t: "strokes", player: msg.player, strokes: msg.strokes.map(toEngineStroke) };
    case "draw-clear":
      return { t: "draw-clear" };
    case "ping":
      return { t: "ping", id: msg.id, player: msg.player, x: msg.x, y: msg.z };
    case "ui-ping":
      return { t: "ui-ping", id: msg.id, player: msg.player, targets: msg.targets };
  }
}

export class Sketch {
  drawings = $state.raw<Record<string, Stroke[]>>({});
  pings = $state.raw<MapPing[]>([]);
  uiPings = $state.raw<UiPing[]>([]);

  readonly #store: SketchStore;
  readonly #unsub: () => void;
  readonly #strokeCache = new WeakMap<readonly Point2D[], Point[]>();

  constructor(self: string, send: (msg: SketchMsg) => void, onchange: () => void = () => {}) {
    this.#store = new SketchStore({
      self,
      send: (msg) => {
        const wire = toWireMsg(msg);
        if (wire) send(wire);
      },
      onDrawingsChange: onchange,
    });
    this.#unsub = this.#store.subscribe((snap) => {
      const mapped: Record<string, Stroke[]> = {};
      for (const [player, strokes] of Object.entries(snap.drawings)) {
        mapped[player] = strokes.map((stroke) => {
          let pts = this.#strokeCache.get(stroke.points);
          if (!pts) {
            pts = stroke.points.map(toPoint);
            this.#strokeCache.set(stroke.points, pts);
          }
          return { id: stroke.id, points: pts };
        });
      }
      this.drawings = mapped;
      this.pings = snap.pings.map((ping) => ({
        id: ping.id,
        player: ping.player,
        x: ping.x,
        z: ping.y,
        createdAt: ping.createdAt,
        duration: ping.duration,
      }));
      this.uiPings = [...snap.uiPings];
    });
  }

  restore(drawings: Record<string, Stroke[]>) {
    const engine: Record<string, EngineStroke[]> = {};
    for (const [player, strokes] of Object.entries(drawings)) {
      engine[player] = strokes.map(toEngineStroke);
    }
    this.#store.restore(engine);
  }

  flush() {
    this.#store.flush();
  }

  stroke(id: string, point: Point) {
    this.#store.stroke(id, to2D(point));
  }

  redraw(player: string, strokes: Stroke[]) {
    this.#store.redraw(player, strokes.map(toEngineStroke));
  }

  clearMine() {
    this.#store.clearMine();
  }

  ping(point: Point) {
    this.#store.ping(to2D(point));
  }

  pingUi(targets: string[]) {
    this.#store.pingUi(targets);
  }

  receive(msg: SketchMsg) {
    this.#store.receive(toEngineMsg(msg));
  }

  whole(): SketchMsg[] {
    return this.#store
      .whole()
      .map(toWireMsg)
      .filter((msg): msg is SketchMsg => msg !== null);
  }

  dispose() {
    this.#unsub();
    this.#store.dispose();
  }
}
