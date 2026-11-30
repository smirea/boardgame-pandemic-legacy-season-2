import { entriesSince } from "@stefan.inc/boardgame-engine";
import { createAnnouncements as createEngineAnnouncements } from "@stefan.inc/boardgame-engine/svelte";
import type { Banner, Toast } from "@stefan.inc/boardgame-engine/svelte";
import { pack, sealKey } from "@repo/game";
import type { Campaign, CityId, Game } from "@repo/game";
import { untrack } from "svelte";
import type { Fx, FxKind } from "#lib/board/types.ts";
import { cityName } from "./labels.svelte.ts";

export type { Banner, Toast };

export type AnnouncementSource = {
  readonly game: Game | null;
  readonly campaign: Campaign;
  readonly spectator: boolean;
  /** False when a spectator jumped rather than stepped, so the events in between are not announced. */
  readonly announce: boolean;
};

const PULSE_MS = 4000;

export function createAnnouncements(source: AnnouncementSource) {
  const store = createEngineAnnouncements();
  let fx = $state.raw<Fx[]>([]);
  let lastSeq = untrack(() => source.game?.log.at(-1)?.seq ?? 0);
  let lastGame = untrack(() => source.campaign.results.length);
  let nextFxId = 1;

  function pulse(city: CityId, kind: FxKind) {
    const id = nextFxId++;
    fx = [...fx, { id, city, kind, delay: 0 }];
    setTimeout(() => (fx = fx.filter((entry) => entry.id !== id)), PULSE_MS);
  }

  $effect(() => {
    const { game, campaign, spectator } = source;
    const log = game?.log ?? [];
    const newest = log.at(-1)?.seq ?? 0;
    const jumped = spectator && (newest < lastSeq || !untrack(() => source.announce));
    const index = campaign.results.length;
    if (newest < lastSeq) lastSeq = spectator || index === lastGame ? newest : 0;
    lastGame = index;
    if (jumped) {
      lastSeq = newest;
      untrack(() => {
        store.clear();
        fx = [];
      });
      return;
    }
    const fresh = entriesSince(log, lastSeq);
    if (fresh.length === 0) return;
    lastSeq = newest;
    untrack(() => {
      store.clearHeld();
      const added: Fx[] = [];
      const mark = (city: CityId, kind: FxKind) =>
        added.push({ id: nextFxId++, city, kind, delay: added.length * 240 });
      for (const entry of fresh) {
        if (entry.t === "connected") mark(entry.city, "connected");
        else if (entry.t === "structure") mark(entry.city, "build");
        else if (entry.t === "epidemic") {
          if (entry.city)
            store.toast(
              entry.removed > 0
                ? `Epidemic: ${cityName(entry.city)} loses ${entry.removed} cube${entry.removed === 1 ? "" : "s"}`
                : `Epidemic: ${cityName(entry.city)} had no cubes to lose`,
              "bad",
            );
        } else if (entry.t === "unlock")
          store.toast(
            `Opened: ${pack.seals.find((def) => sealKey(def.seal) === entry.seal)?.name}`,
            "good",
          );
        else if (
          entry.t === "note" &&
          !fresh.some((other) => other.t === "action" && other.action === "selfInject")
        )
          store.toast(entry.text, "good");
      }
      fx = [...fx, ...added];
      const ids = new Set(added.map((entry) => entry.id));
      setTimeout(() => (fx = fx.filter((entry) => !ids.has(entry.id))), 6000);
    });
  });

  return {
    get fx() {
      return fx;
    },
    get toasts() {
      return store.toasts;
    },
    get banner() {
      return store.banner;
    },
    toast: store.toast,
    pulse,
    raise: store.raise,
    restore: store.restore,
  };
}
