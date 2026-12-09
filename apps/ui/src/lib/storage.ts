import { createSvelteLocalStorage } from "@stefan.inc/local-storage/svelte";

export const {
  LS,
  state: storage,
  ref: storageRef,
} = createSvelteLocalStorage<{
  playerId: string | null;
  name: string;
  /** Legacy single-campaign save from earlier builds, migrated once into IndexedDB SaveLibrary. */
  save: unknown;
  /** The save as an older build last wrote it, kept when this browser upgrades it, so a bad upgrade can be undone by hand. */
  saveOld: unknown;
  /** The host's current-turn undo stack, tagged by saveId so switching campaigns never mixes undo stacks. */
  undo: { saveId: string; entries: unknown[] } | null;
  debugSnapshot: unknown;
  /** Named saves to return to (`DEBUG.checkpoint`), newest last. */
  checkpoints: { name: string; save: unknown }[];
  /** What the host's table has drawn on the map, keyed by saveId then player. Kept apart from saves: it is not game state. */
  drawings: Record<string, Record<string, unknown[]>>;
  /** The host's recording of the game in progress, played back at `/replay`. */
  record: unknown;
  replay: { speed: number; panel: boolean; bubbles: boolean };
  /** The studio stage's game (`/debug/studio`), kept apart from the campaign so a reload resumes it. */
  studio: unknown;
  studioView: { viewport: { width: number; height: number }; panel: boolean };
  /** Audio mixer volumes, mute and voice acting toggle. */
  audio: unknown;
  /** Fingerprint of the finished campaign whose finale ceremony this browser has already completed. */
  finaleSeen: string;
}>({
  namespace: "legacy",
  getDefaults: () => ({
    playerId: null,
    name: "",
    save: null,
    saveOld: null,
    undo: null,
    debugSnapshot: null,
    checkpoints: [],
    drawings: {},
    record: null,
    replay: { speed: 1, panel: true, bubbles: true },
    studio: null,
    studioView: { viewport: { width: 1440, height: 810 }, panel: false },
    audio: null,
    finaleSeen: "",
  }),
});

export const DEBUG_ID = LS.debugId;
