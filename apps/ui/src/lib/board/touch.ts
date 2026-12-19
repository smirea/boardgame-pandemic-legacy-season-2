import type { CityId } from "@repo/game";
import { holdToInspect } from "@stefan.inc/boardgame-engine/browser";

type Hit = { city: CityId | null; x: number; y: number };

// The anchors are already projected by the scene. Give small pieces a finger-sized
// target at any zoom, resolving overlapping targets by distance to their centres.
function pieceAt(board: HTMLElement, x: number, y: number): Hit | null {
  let best: Hit | null = null;
  let distance = Infinity;
  for (const anchor of board.querySelectorAll<HTMLElement>(".anchor[data-city], .anchor[data-stockpile]")) {
    const rect = anchor.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const d = Math.hypot(x - cx, y - cy);
    if (d > Math.max(22, rect.width / 2) || d >= distance) continue;
    best = { city: (anchor.dataset.city as CityId | undefined) ?? null, x: cx, y: cy };
    distance = d;
  }
  return best;
}

export function boardTouch(tap: (city: CityId | null) => void, inspect: (hit: Hit) => void) {
  return (board: HTMLElement) => {
    let touch: { x: number; y: number; moved: boolean } | null = null;
    const surface = (event: Event) => {
      const canvas = board.querySelector("canvas");
      // OrbitControls captures the pointer on the canvas's parent. Pawn buttons,
      // recon boxes, drawing tools and the action ring handle their own input.
      return canvas && (event.target === canvas || event.target === canvas.parentElement);
    };
    function start(event: PointerEvent) {
      if (!event.isPrimary) {
        if (touch) touch.moved = true;
        return;
      }
      touch = event.pointerType === "touch" && surface(event)
        ? { x: event.clientX, y: event.clientY, moved: false }
        : null;
    }
    function move(event: PointerEvent) {
      if (touch && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 8)
        touch.moved = true;
    }
    function cancel() {
      if (touch) touch.moved = true;
    }
    function click(event: MouseEvent) {
      if (!touch || !event.detail || !surface(event)) return;
      // Consume the click before the scene can also select a mesh after a pan or pinch.
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!touch.moved) tap(pieceAt(board, touch.x, touch.y)?.city ?? null);
      touch = null;
    }

    const release = holdToInspect((event) => {
      if (!touch || touch.moved || !surface(event)) return false;
      const hit = pieceAt(board, touch.x, touch.y);
      if (!hit) return false;
      touch.moved = true;
      inspect(hit);
    })(board);
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    board.addEventListener("pointerdown", start, options);
    board.addEventListener("pointermove", move, options);
    board.addEventListener("pointercancel", cancel, options);
    board.addEventListener("click", click, options);
    return () => {
      controller.abort();
      release();
    };
  };
}
