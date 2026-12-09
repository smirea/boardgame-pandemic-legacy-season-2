import { gameIndexOf, parseRecord, parseUndo } from "@repo/game";
import type { GameRecord, Save, UndoEntry } from "@repo/game";
import { createPeerId, peerId } from "@stefan.inc/game-networking";
import { DEBUG_ID, LS } from "../storage";
import { parseMsg } from "./protocol";
import type { Stroke } from "./protocol";

export type ActiveGameSession =
  | { mode: "solo"; saveId: string; title: string }
  | { mode: "host"; room: string; saveId: string; title: string; password?: string }
  | { mode: "join"; room: string; password?: string };

const ACTIVE_KEY = DEBUG_ID ? `legacy-active-DEBUG_ID=${DEBUG_ID}` : "legacy-active";

/** The id this browser keeps across reloads, which is who it is at the table. */
export function storedId() {
  const existing = LS.get("playerId");
  if (existing) return peerId(existing);
  const created = createPeerId();
  LS.set({ playerId: created });
  return created;
}

/** Per-tab active session stored in sessionStorage so reloading resumes the exact room without colliding across tabs. */
export function readActiveSession(): ActiveGameSession | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveGameSession> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (
      parsed.mode === "solo" &&
      typeof parsed.saveId === "string" &&
      typeof parsed.title === "string"
    ) {
      return { mode: "solo", saveId: parsed.saveId, title: parsed.title };
    }
    if (
      parsed.mode === "host" &&
      typeof parsed.room === "string" &&
      typeof parsed.saveId === "string" &&
      typeof parsed.title === "string"
    ) {
      return {
        mode: "host",
        room: parsed.room,
        saveId: parsed.saveId,
        title: parsed.title,
        ...(typeof parsed.password === "string" && parsed.password
          ? { password: parsed.password }
          : {}),
      };
    }
    if (parsed.mode === "join" && typeof parsed.room === "string") {
      return {
        mode: "join",
        room: parsed.room,
        ...(typeof parsed.password === "string" && parsed.password
          ? { password: parsed.password }
          : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeActiveSession(session: ActiveGameSession | null) {
  if (typeof sessionStorage === "undefined") return;
  try {
    if (!session) sessionStorage.removeItem(ACTIVE_KEY);
    else sessionStorage.setItem(ACTIVE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage failures
  }
}

/** The recording kept from an earlier page load, if it is of the game the save is in. */
export function storedRecord(save: Save | null): GameRecord | null {
  const raw = LS.get("record");
  if (!raw || !save) return null;
  try {
    const record = parseRecord(raw);
    return gameIndexOf(record.initial) === save.world.campaign.results.length ? record : null;
  } catch {
    return null;
  }
}

export const storedName = () => LS.get("name", "").trim() || "Player";

export function storedUndo(saveId: string | null): UndoEntry[] {
  if (!saveId) return [];
  const kept = LS.get("undo");
  if (!kept || typeof kept !== "object" || kept.saveId !== saveId) return [];
  return parseUndo(kept.entries);
}

export function saveStoredUndo(saveId: string | null, entries: UndoEntry[]) {
  if (!saveId) return;
  LS.set({ undo: { saveId, entries } });
}

/** What the host's table had drawn on the map for this campaign before a reload, checked as strictly as wire strokes. */
export function storedDrawings(saveId: string | null): Record<string, Stroke[]> {
  if (!saveId) return {};
  const all = LS.get("drawings") ?? {};
  const table = all[saveId];
  if (!table || typeof table !== "object") return {};
  const kept: Record<string, Stroke[]> = {};
  for (const [player, strokes] of Object.entries(table)) {
    try {
      const msg = parseMsg({ t: "strokes", player, strokes });
      if (msg.t === "strokes" && msg.strokes.length) kept[player] = msg.strokes;
    } catch (error) {
      console.warn(`Dropping ${player}'s kept drawings:`, error);
    }
  }
  return kept;
}

export function saveStoredDrawings(saveId: string | null, drawings: Record<string, Stroke[]>) {
  if (!saveId) return;
  const all = { ...LS.get("drawings") };
  if (Object.keys(drawings).length === 0) delete all[saveId];
  else all[saveId] = drawings;
  LS.set({ drawings: all });
}
