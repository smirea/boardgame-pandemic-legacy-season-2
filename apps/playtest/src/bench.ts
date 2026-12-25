import {
  botCommand,
  campaignAt,
  createGameSession,
  pendingOf,
  phaseOf,
  toSave,
} from "@repo/game";
import type { Save } from "@repo/game";
import type { CDPSession } from "playwright";

/* What the measuring scripts share: the game they stand a browser on, and the window they open it in. */

/**
 * A game of `month` standing at a player's action step with its briefing read, which is where a table spends its
 * time. The bot plays the campaign's lobby and the setup up to there.
 */
export function actionSave(month: number): Save {
  const rng = { seed: 7 };
  const session = createGameSession({ seed: 12, save: campaignAt(month) });
  for (let step = 0; step < 400; step++) {
    const { world } = session.state;
    const idle = phaseOf(world) === "playing.actions" && pendingOf(world).length === 0;
    if (idle && world.campaign.briefing.length === 0) return toSave(world);
    session.dispatch(idle ? { type: "ACK_BRIEFING" } : botCommand(world, rng, 4));
  }
  throw new Error(`month ${month} never reached an action step`);
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Chromium's counters for a page, by name. */
export const pageMetrics = async (client: CDPSession) => {
  const { metrics } = (await client.send("Performance.getMetrics")) as {
    metrics: { name: string; value: number }[];
  };
  return Object.fromEntries(metrics.map((metric) => [metric.name, metric.value]));
};

/**
 * Chromium flags for a real, GPU-backed window that keeps drawing whatever covers it: a window another one hides
 * stops drawing, which would read as an idle game.
 */
export const WINDOW_ARGS = [
  "--ignore-gpu-blocklist",
  "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  "--disable-features=CalculateNativeWinOcclusion",
];
