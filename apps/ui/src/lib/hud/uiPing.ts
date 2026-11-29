import type { World } from "@repo/game";
import { SEAT_COLORS, seatColor } from "./labels.svelte.ts";

export type PingHit =
  | { kind: "ui"; targets: string[] }
  | { kind: "board" }
  | { kind: "none" };

export type UiPingView = {
  id: string;
  targets: string[];
  color: string;
  name: string | null;
  createdAt: number;
  duration: number;
};

export type PlayerDirectory = {
  readonly player: string;
  readonly peers: readonly { id: string; name: string }[];
};

/** The colour a player's cursors, drawings and pings wear, matching their seat in both the lobby and play. */
export function playerColor(world: World, session: PlayerDirectory, player: string): string {
  const seat = world.table.seats.find((entry) => entry.player === player)?.seat;
  const game = world.game;
  if (seat && (!game || game.seats.includes(seat))) return seatColor(seat);
  if (player === session.player) return SEAT_COLORS[0]!;
  const peer = session.peers.findIndex((entry) => entry.id === player);
  return SEAT_COLORS[(Math.max(0, peer) + 1) % SEAT_COLORS.length]!;
}

export function playerName(world: World, session: PlayerDirectory, player: string): string {
  return (
    world.table.seats.find((entry) => entry.player === player)?.name ??
    session.peers.find((peer) => peer.id === player)?.name ??
    "Player"
  );
}

/** The topmost visible modal covering the table, or null when the board is exposed (including Show board). */
export function topModal(): Element | null {
  const modals = document.querySelectorAll('[aria-modal="true"], .tabletop-unboxing');
  for (let index = modals.length - 1; index >= 0; index--) {
    const node = modals[index]!;
    const style = getComputedStyle(node);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.pointerEvents === "none"
    )
      continue;
    const rect = node.getBoundingClientRect();
    if (rect.width >= 1 && rect.height >= 1) return node;
  }
  return null;
}

function splitTokens(raw: string | undefined): string[] {
  return raw ? raw.split(/\s+/).filter(Boolean) : [];
}

/**
 * Classifies what lies under the pointer for a Tab ping: a pingable UI element (collecting its target and any
 * fallback containers), the map itself when unobstructed, or nothing.
 */
export function targetsAt(x: number, y: number): PingHit {
  const hit = document.elementFromPoint(x, y);
  if (!(hit instanceof Element)) return { kind: "none" };
  const targets: string[] = [];
  const seen = new Set<string>();
  const add = (value: string) => {
    if (value && !seen.has(value)) {
      seen.add(value);
      targets.push(value);
    }
  };
  for (let node: Element | null = hit; node && node !== document.body; node = node.parentElement) {
    if (!(node instanceof HTMLElement)) continue;
    const exact = node.dataset["ping"];
    if (exact) add(exact);
    for (const token of splitTokens(node.dataset["pingGroup"])) add(token);
    // Fallbacks only attach once an actual pingable element inside the container was hit.
    if (targets.length > 0) {
      for (const token of splitTokens(node.dataset["pingFallback"])) add(token);
    }
  }
  if (targets.length > 0) return { kind: "ui", targets: targets.slice(0, 8) };
  if (hit.closest(".board") && !hit.closest(".ring") && !topModal()) return { kind: "board" };
  return { kind: "none" };
}

function isVisible(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  const style = getComputedStyle(element);
  return (
    style.visibility !== "hidden" &&
    style.display !== "none" &&
    parseFloat(style.opacity) > 0.01
  );
}

function isReachable(element: HTMLElement, modal: Element | null): boolean {
  if (!isVisible(element)) return false;
  if (!modal) return true;
  return modal.contains(element) || Boolean(element.closest("header.bar"));
}

/** Finds the most specific visible DOM anchor matching `targets`, preferring exact matches over group piles. */
export function resolvePingElement(
  targets: readonly string[],
  modal: Element | null,
): { element: HTMLElement; target: string } | null {
  for (const target of targets) {
    const escaped = CSS.escape(target);
    for (const node of document.querySelectorAll<HTMLElement>(`[data-ping="${escaped}"]`)) {
      if (isReachable(node, modal)) return { element: node, target };
    }
    for (const node of document.querySelectorAll<HTMLElement>(`[data-ping-group~="${escaped}"]`)) {
      if (isReachable(node, modal)) return { element: node, target };
    }
  }
  return null;
}

/** Tightest clipping rect of any vertically scrolling ancestor around `element`, or null when unclipped. */
export function scrollClip(element: HTMLElement): DOMRect | null {
  let clip: DOMRect | null = null;
  for (
    let parent = element.parentElement;
    parent && parent !== document.body && parent !== document.documentElement;
    parent = parent.parentElement
  ) {
    const style = getComputedStyle(parent);
    if (
      /(auto|scroll)/.test(style.overflowY) &&
      parent.scrollHeight > parent.clientHeight + 2
    ) {
      const box = parent.getBoundingClientRect();
      if (!clip) {
        clip = box;
      } else {
        const left = Math.max(clip.left, box.left);
        const top = Math.max(clip.top, box.top);
        const right = Math.min(clip.right, box.right);
        const bottom = Math.min(clip.bottom, box.bottom);
        clip = new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
      }
    }
  }
  return clip;
}
