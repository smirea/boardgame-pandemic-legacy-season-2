import { resolvePlayerColor, resolvePlayerName } from "@stefan.inc/boardgame-engine";
import type { World } from "@repo/game";
import { SEAT_COLORS, seatColor } from "./labels.svelte.ts";

export type PlayerDirectory = {
  readonly player: string;
  readonly peers: readonly { id: string; name: string }[];
};

/** The colour a player's cursors, drawings and pings wear, matching their seat in both the lobby and play. */
export function playerColor(world: World, session: PlayerDirectory, player: string): string {
  return resolvePlayerColor({
    player,
    seats: world.table.seats,
    activeSeats: world.game?.seats,
    directory: { selfId: session.player, peers: session.peers },
    colorOfSeat: seatColor,
    fallbackPalette: SEAT_COLORS,
  });
}

export function playerName(world: World, session: PlayerDirectory, player: string): string {
  return resolvePlayerName({
    player,
    seats: world.table.seats,
    directory: { selfId: session.player, peers: session.peers },
  });
}
