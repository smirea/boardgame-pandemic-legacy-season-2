import { tableVoters as engineTableVoters, waitingOn } from "@stefan.inc/boardgame-engine";
import type { Voter } from "@stefan.inc/boardgame-engine";
import { SEAT_IDS } from "@repo/game";
import type { PlayerId, Table } from "@repo/game";
import { seatColor } from "./labels.svelte.ts";

export { waitingOn };
export type { Voter };

/** Everyone at the table in seat order, each in the colour of the first seat they took, and whether they agreed. */
export function tableVoters(table: Table, voted: (player: PlayerId) => boolean): Voter[] {
  return engineTableVoters(table, {
    seatOrder: SEAT_IDS,
    colorOfSeat: seatColor,
    hasVoted: voted,
  });
}
