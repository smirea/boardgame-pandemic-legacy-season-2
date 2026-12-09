import { createSaveLibrary } from "@stefan.inc/boardgame-engine/browser";
import { parseSave, phaseOf, SAVE_VERSION } from "@repo/game";
import type { PublicState, Save } from "@repo/game";
import { MONTHS } from "#lib/hud/labels.svelte.ts";
import { DEBUG_ID, LS } from "#lib/storage.ts";

export type CampaignSaveMeta = {
  month: number;
  attempt: 1 | 2;
  phase: string;
  wins: number;
  losses: number;
};

function monthLabel(month: number): string {
  if (month === 0) return "Prologue";
  return MONTHS[month] ?? (month > 12 ? "Campaign complete" : `Month ${month}`);
}

export function describePhase(state: Pick<PublicState, "phase" | "world">): string {
  const { phase, world } = state;
  const { campaign, game } = world;
  if (phase === "finished") return "Campaign complete";
  const m = monthLabel(campaign.month);
  const attempt = campaign.attempt === 2 ? " (2nd attempt)" : "";
  if (phase === "lobby") return `${m}${attempt} · In lobby`;
  if (phase === "upkeep") return `${m}${attempt} · Between games`;
  if (phase === "over") return `${m}${attempt} · ${game?.outcome?.won ? "Victory" : "Defeat"}`;
  if (phase.startsWith("setup")) return `${m}${attempt} · Setting up`;
  return `${m}${attempt} · Turn ${game?.turn ?? 1}`;
}

function describeSave(save: Save) {
  const { campaign, table } = save.world;
  const phase = phaseOf(save.world);
  const m = monthLabel(campaign.month);
  const seatNames = [...new Set(table.seats.map((entry) => entry.name.trim()).filter(Boolean))];
  const fallbackNames = Object.values(campaign.characters)
    .filter((entry) => !entry.dead)
    .map((entry) => entry.name);
  const wins = campaign.results.filter((entry) => entry.won).length;
  const losses = campaign.results.length - wins;
  return {
    defaultName: campaign.month === 0 ? "New campaign" : `${m} campaign`,
    subtitle: describePhase({ phase, world: save.world }),
    players: seatNames.length > 0 ? seatNames : fallbackNames,
    meta: {
      month: campaign.month,
      attempt: campaign.attempt,
      phase,
      wins,
      losses,
    } satisfies CampaignSaveMeta,
  };
}

export const saveLibrary = createSaveLibrary<Save, CampaignSaveMeta>({
  dbName: "legacy-saves",
  debugId: DEBUG_ID || null,
  parseSave,
  describe: describeSave,
  debounceMs: 400,
});

let migrated = false;

/** Migrates a legacy single-slot `LS.save` into IndexedDB SaveLibrary once so existing campaigns survive the upgrade. */
export async function migrateLegacySave(): Promise<void> {
  if (migrated || typeof window === "undefined") return;
  migrated = true;
  const raw = LS.get("save");
  if (!raw) return;
  try {
    if ((raw as { v?: unknown }).v !== SAVE_VERSION) {
      LS.set({ saveOld: raw });
    }
    const parsed = parseSave(raw);
    await saveLibrary.put({ id: crypto.randomUUID(), save: parsed });
  } catch (error) {
    console.warn("Could not migrate legacy save:", error);
  } finally {
    LS.delete("save");
  }
}
