import type { Point2D, Stroke as EngineStroke } from "@stefan.inc/boardgame-engine";
import type { PingHit } from "@stefan.inc/boardgame-engine/browser";
import { MapTools as EngineMapTools } from "@stefan.inc/boardgame-engine/svelte";
import type { BoardPoint } from "#lib/board/projection.ts";
import type { SessionView } from "#lib/session/session.svelte.ts";

const to2D = (point: BoardPoint): Point2D => ({ x: point.x, y: point.z });
const toBoard = (point: Point2D): BoardPoint => ({ x: point.x, z: point.y });

export class MapTools {
  readonly #inner: EngineMapTools;
  pinging = $state(false);

  constructor(
    sessionNow: () => SessionView,
    enabled: () => boolean,
    pointerNow: (client?: { x: number; y: number } | null) => BoardPoint | null,
  ) {
    this.#inner = new EngineMapTools({
      sink: () => {
        const session = sessionNow();
        return {
          get selfId() {
            return session.player;
          },
          get drawings(): Readonly<Record<string, readonly EngineStroke[]>> {
            return Object.fromEntries(
              Object.entries(session.drawings).map(([owner, strokes]) => [
                owner,
                strokes.map((stroke) => ({ id: stroke.id, points: stroke.points.map(to2D) })),
              ]),
            );
          },
          pointer: (presence) =>
            session.pointer(
              presence
                ? {
                    x: presence.x,
                    z: presence.y,
                    ...(presence.tool ? { tool: presence.tool } : {}),
                  }
                : null,
            ),
          stroke: (id, point) => session.stroke(id, toBoard(point)),
          redraw: (owner, strokes) =>
            session.redraw(
              owner,
              strokes.map((stroke) => ({ id: stroke.id, points: stroke.points.map(toBoard) })),
            ),
          clearMyDrawings: () => session.clearMyDrawings(),
          ping: (point) => session.ping(toBoard(point)),
          pingUi: (targets) => session.pingUi([...targets]),
        };
      },
      enabled,
      pointerToBoard: (client) => {
        const point = pointerNow(client);
        return point ? to2D(point) : null;
      },
    });
  }

  get penHeld() {
    return this.#inner.penHeld;
  }

  get hasDrawings() {
    return this.#inner.hasDrawings;
  }

  get hasOwnDrawings() {
    return this.#inner.hasOwnDrawings;
  }

  get tool() {
    return this.#inner.tool;
  }

  where(): BoardPoint | null {
    const point = this.#inner.where();
    return point ? toBoard(point) : null;
  }

  pointer(point: BoardPoint | null) {
    this.#inner.pointer(point ? to2D(point) : null);
  }

  holdPen() {
    this.pinging = false;
    this.#inner.holdPen();
  }

  releasePen() {
    this.#inner.releasePen();
  }

  toggleEraser() {
    this.pinging = false;
    if (this.penHeld) this.releasePen();
    this.#inner.toggleEraser();
  }

  dropEraser() {
    return this.#inner.dropEraser();
  }

  togglePing() {
    this.releasePen();
    this.dropEraser();
    this.pinging = !this.pinging;
  }

  // Use the same hit as Tab. Intercept before the tapped button or map piece can act.
  capturePing = (event: MouseEvent) => {
    if (!this.pinging || !event.detail || (event.target as Element).closest("[data-ping-tool]")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.pinging = false;
    this.ping();
  };

  drawStart = (point: BoardPoint) => this.#inner.drawStart(to2D(point));
  drawMove = (point: BoardPoint) => this.#inner.drawMove(to2D(point));
  drawEnd = () => this.#inner.drawEnd();
  eraseStart = (point: BoardPoint, radius: number) => this.#inner.eraseStart(to2D(point), radius);
  eraseMove = (point: BoardPoint, radius: number) => this.#inner.eraseMove(to2D(point), radius);
  eraseEnd = () => this.#inner.eraseEnd();
  clear = () => this.#inner.clear();
  trackPointer = (event: PointerEvent) => {
    if (event.isPrimary) this.#inner.trackPointer(event);
  };
  pingTarget = (): PingHit => this.#inner.pingTarget();
  ping = (hit?: PingHit) => this.#inner.ping(hit);
  letGo = () => {
    this.pinging = false;
    this.#inner.letGo();
  };
}
