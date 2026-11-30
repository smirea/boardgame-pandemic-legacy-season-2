import { createTabletopKeyHandler } from "@stefan.inc/boardgame-engine/browser";
import type { Covers } from "@stefan.inc/boardgame-engine/browser";
import type { Command, Phase, PlayerId, World } from "@repo/game";
import type { MapTools } from "./mapTools.svelte.ts";
import type { createTurnAdmin } from "./turnAdmin.svelte.ts";

export type KeySource = {
  readonly world: World;
  readonly phase: Phase;
  readonly canUndo: boolean;
  readonly canAct: boolean;
  readonly spectator: boolean;
  readonly player: PlayerId;
  readonly tools: MapTools;
  readonly admin: ReturnType<typeof createTurnAdmin>;
  readonly covers: Covers;
  readonly escapes: (() => boolean)[];
  cancel(): void;
  toggleHotkeys(): void;
  fitMap(): void;
  send(command: Command): void;
  toast(text: string): void;
};

export function createGameKeys(source: KeySource) {
  return createTabletopKeyHandler({
    tools: source.tools,
    covers: source.covers,
    spectator: () => source.spectator,
    escapes: source.escapes,
    onCancel: () => {
      const vote = source.world.table.undoVote;
      if (vote && (!vote.by || vote.by === source.player)) {
        source.send({ type: "CANCEL_UNDO_VOTE", player: source.player });
        return;
      }
      source.cancel();
    },
    onToggleHotkeys: () => source.toggleHotkeys(),
    onFitMap: () => source.fitMap(),
    onUndo: () => {
      if (!source.world.game || !source.canUndo || !source.canAct) return false;
      source.send({ type: "UNDO", by: source.player });
      return true;
    },
    onAdvance: () => {
      const game = source.world.game;
      if (!game) return false;
      if (source.admin.opening) {
        if (source.admin.action && !source.admin.action.busy) source.admin.action.onclick();
        return true;
      }
      if (!source.canAct) return false;
      if (source.admin.epidemic) {
        source.admin.start();
        return true;
      }
      if (source.phase !== "playing.actions") {
        if (source.admin.action && !source.admin.action.busy) source.admin.action.onclick();
        return true;
      }
      if (game.actionsLeft === 0) source.send({ type: "END_ACTIONS", seat: game.active });
      else
        source.toast(
          `${game.actionsLeft} action${game.actionsLeft === 1 ? "" : "s"} left. Click End actions to end your turn early.`,
        );
      return true;
    },
  });
}
