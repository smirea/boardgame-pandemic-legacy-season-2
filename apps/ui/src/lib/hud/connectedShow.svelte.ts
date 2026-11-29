import type { Campaign, CityId, Phase, World } from "@repo/game";
import { ConnectedTracker } from "./connectedCards.ts";
import type { ConnectedBatch } from "./connectedCards.ts";

/**
 * Full-screen card reveal when one or more cities join the grid, driven by `game.log` so every
 * browser at the table sees it without changing the save schema.
 */
export class ConnectedShow {
  active = $state.raw<ConnectedBatch | null>(null);
  open = $state(false);
  remaining = $state(0);

  #tracker = new ConnectedTracker();

  #sync() {
    this.active = this.#tracker.active;
    this.open = this.#tracker.open;
    this.remaining = this.#tracker.remaining;
  }

  observe(world: World, live: boolean, phase: Phase, held: boolean) {
    this.#tracker.observe(world, live, phase, held);
    this.#sync();
  }

  dismiss() {
    this.#tracker.dismiss();
    this.#sync();
  }

  preview(campaign: Campaign, cities: readonly CityId[]) {
    this.#tracker.preview(campaign, cities);
    this.#sync();
  }

  stop() {
    this.#tracker.stop();
    this.#sync();
  }
}
