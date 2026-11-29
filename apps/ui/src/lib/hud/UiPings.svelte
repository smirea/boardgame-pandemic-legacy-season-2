<script lang="ts">
  import { inkOn } from "#lib/color.ts";
  import { resolvePingElement, scrollClip, topModal } from "./uiPing.ts";
  import type { UiPingView } from "./uiPing.ts";

  let { pings }: { pings: UiPingView[] } = $props();

  const FADE_MS = 650;

  type PlacedPing = {
    id: string;
    target: string;
    color: string;
    ink: string;
    name: string | null;
    fade: number;
  };

  type PlacedGroup = {
    key: string;
    mode: "box" | "above" | "below";
    left: number;
    top: number;
    width: number;
    height: number;
    radius: string;
    tagSide: "above" | "below";
    tagX: number;
    caretOffset: number;
    sx: number;
    sy: number;
    pings: PlacedPing[];
  };

  let groups = $state.raw<PlacedGroup[]>([]);

  function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
  }

  function snapshot(list: UiPingView[]): PlacedGroup[] {
    const now = performance.now();
    const modal = topModal();
    const byElement = new Map<HTMLElement, { ping: UiPingView; target: string; fade: number }[]>();

    for (const ping of list) {
      const elapsed = now - ping.createdAt;
      if (elapsed >= ping.duration) continue;
      const resolved = resolvePingElement(ping.targets, modal);
      if (!resolved) continue;
      const fade =
        elapsed > ping.duration - FADE_MS
          ? Math.max(0, (ping.duration - elapsed) / FADE_MS)
          : 1;
      const entries = byElement.get(resolved.element) ?? [];
      entries.push({ ping, target: resolved.target, fade });
      byElement.set(resolved.element, entries);
    }

    const out: PlacedGroup[] = [];
    const viewW = window.innerWidth;
    for (const [element, entries] of byElement) {
      const raw = element.getBoundingClientRect();
      const clip = scrollClip(element);
      const rawRadius = getComputedStyle(element).borderRadius;
      const radius = rawRadius && rawRadius !== "0px" ? rawRadius : "5px";
      const mapped: PlacedPing[] = entries.map(({ ping, target, fade }) => ({
        id: ping.id,
        target,
        color: ping.color,
        ink: inkOn(ping.color),
        name: ping.name,
        fade: Math.round(fade * 100) / 100,
      }));
      const key = [...new Set(entries.map((entry) => entry.target))].join("|");

      if (clip && raw.bottom <= clip.top + 4) {
        const cx = clamp(raw.left + raw.width / 2, clip.left + 24, clip.right - 24);
        out.push({
          key: `above:${key}`,
          mode: "above",
          left: Math.round(cx),
          top: Math.round(clip.top + 6),
          width: 0,
          height: 0,
          radius: "999px",
          tagSide: "below",
          tagX: Math.round(cx),
          caretOffset: 0,
          sx: 1,
          sy: 1,
          pings: mapped,
        });
        continue;
      }
      if (clip && raw.top >= clip.bottom - 4) {
        const cx = clamp(raw.left + raw.width / 2, clip.left + 24, clip.right - 24);
        out.push({
          key: `below:${key}`,
          mode: "below",
          left: Math.round(cx),
          top: Math.round(clip.bottom - 6),
          width: 0,
          height: 0,
          radius: "999px",
          tagSide: "above",
          tagX: Math.round(cx),
          caretOffset: 0,
          sx: 1,
          sy: 1,
          pings: mapped,
        });
        continue;
      }

      const left = Math.round(clip ? Math.max(raw.left, clip.left) : raw.left);
      const top = Math.round(clip ? Math.max(raw.top, clip.top) : raw.top);
      const right = Math.round(clip ? Math.min(raw.right, clip.right) : raw.right);
      const bottom = Math.round(clip ? Math.min(raw.bottom, clip.bottom) : raw.bottom);
      const width = Math.max(8, right - left);
      const height = Math.max(8, bottom - top);
      const center = left + width / 2;
      const named = mapped.filter((entry) => entry.name);
      const estWidth =
        named.reduce((sum, entry) => sum + entry.name!.length * 7 + 16, 0) +
        Math.max(0, named.length - 1) * 5;
      const edgePad = Math.min(Math.round(viewW * 0.4), Math.max(24, Math.ceil(estWidth / 2) + 6));
      const tagX = Math.round(clamp(center, edgePad, viewW - edgePad));
      const pad = clamp(Math.min(width, height) * 0.22, 16, 28);

      out.push({
        key,
        mode: "box",
        left,
        top,
        width,
        height,
        radius,
        tagSide: top < 36 ? "below" : "above",
        tagX,
        caretOffset: Math.round(clamp(center - tagX, -20, 20)),
        sx: Number(((width + pad * 2) / width).toFixed(3)),
        sy: Number(((height + pad * 2) / height).toFixed(3)),
        pings: mapped,
      });
    }
    return out;
  }

  function signature(list: PlacedGroup[]): string {
    return list
      .map(
        (group) =>
          `${group.key}:${group.mode}:${group.left},${group.top},${group.width},${group.height}:${group.tagSide}:${group.tagX}:${group.pings.map((p) => `${p.id}@${p.fade}`).join(",")}`,
      )
      .join(";");
  }

  $effect(() => {
    const active = pings;
    if (!active.length) {
      groups = [];
      return;
    }
    let frame = 0;
    let last = "";
    const update = () => {
      const next = snapshot(active);
      const sig = signature(next);
      if (sig !== last) {
        last = sig;
        groups = next;
      }
      frame = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(frame);
  });
</script>

{#if groups.length}
  <div class="ui-pings" aria-hidden="true">
    {#each groups as group (group.key)}
      {#if group.mode === "box"}
        {@const lead = group.pings[group.pings.length - 1]!}
        <div
          class="box"
          data-testid="ui-ping"
          data-ping-target={lead.target}
          style:transform={`translate3d(${group.left}px, ${group.top}px, 0)`}
          style:width={`${group.width}px`}
          style:height={`${group.height}px`}
          style:border-radius={group.radius}
          style:--sx={group.sx}
          style:--sy={group.sy}
        >
          {#each group.pings as ping (ping.id)}
            <div
              class="ring"
              data-ping-id={ping.id}
              style:--color={ping.color}
              style:opacity={ping.fade}
            >
              <span class="wave w1"></span>
              <span class="wave w2"></span>
              <span class="glow"></span>
              <span class="frame"></span>
            </div>
          {/each}
        </div>
        {#if group.pings.some((ping) => ping.name)}
          <div
            class="tags {group.tagSide}"
            style:transform={`translate3d(${group.tagX}px, ${group.tagSide === "above" ? group.top - 8 : group.top + group.height + 8}px, 0)`}
          >
            {#each group.pings as ping (ping.id)}
              {#if ping.name}
                <span
                  class="tag"
                  style:--color={ping.color}
                  style:background={ping.color}
                  style:color={ping.ink}
                  style:opacity={ping.fade}
                  style:--caret={`${group.pings.length === 1 ? group.caretOffset : 0}px`}
                >
                  {ping.name}
                  {#if group.pings.length === 1}
                    <i class="caret"></i>
                  {/if}
                </span>
              {/if}
            {/each}
          </div>
        {/if}
      {:else}
        <div
          class="offscreen {group.mode}"
          data-testid="ui-ping"
          data-ping-target={group.pings[group.pings.length - 1]!.target}
          style:transform={`translate3d(${group.left}px, ${group.top}px, 0)`}
        >
          {#each group.pings as ping (ping.id)}
            <span
              class="edge-pill"
              data-ping-id={ping.id}
              style:background={ping.color}
              style:color={ping.ink}
              style:opacity={ping.fade}
            >
              <span class="arrow">{group.mode === "above" ? "↑" : "↓"}</span>
              {#if ping.name}{ping.name}{/if}
            </span>
          {/each}
        </div>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .ui-pings {
    position: fixed;
    inset: 0;
    z-index: var(--z-ping);
    pointer-events: none;
    overflow: hidden;
  }

  .box {
    position: fixed;
    top: 0;
    left: 0;
    pointer-events: none;
  }

  .ring {
    position: absolute;
    inset: -3px;
    border-radius: inherit;
  }

  .frame {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    border: 2.5px solid var(--color);
    box-shadow:
      0 0 0 1.5px rgb(26 20 14 / 0.82),
      inset 0 0 0 1.5px rgb(26 20 14 / 0.72);
    animation: frame-pop 280ms cubic-bezier(0.2, 1.35, 0.4, 1) both;
  }

  /* Glow breathes via opacity alone so only the compositor works during a ping. */
  .glow {
    position: absolute;
    inset: -2px;
    border-radius: inherit;
    box-shadow:
      0 0 16px 3px color-mix(in srgb, var(--color) 75%, transparent),
      inset 0 0 12px color-mix(in srgb, var(--color) 45%, transparent);
    animation: glow-beat 0.72s ease-in-out infinite alternate;
  }

  .wave {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    border: 2px solid var(--color);
    box-shadow: 0 0 0 1px rgb(26 20 14 / 0.55);
    animation: ripple 1.5s cubic-bezier(0.16, 0.84, 0.44, 1) infinite;
  }

  .wave.w2 {
    animation-delay: -0.75s;
  }

  .tags {
    position: fixed;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    pointer-events: none;
  }

  .tags.above {
    margin-top: 0;
    translate: -50% -100%;
  }

  .tags.below {
    translate: -50% 0;
  }

  .tag {
    position: relative;
    display: inline-flex;
    align-items: center;
    padding: 0.08rem 0.46rem;
    border: 1px solid rgb(26 20 14 / 0.75);
    border-radius: 3px;
    box-shadow: 0 3px 10px rgb(0 0 0 / 0.5);
    font: 600 0.7rem/1.45 var(--font-ui);
    white-space: nowrap;
    animation: tag-bob 0.72s ease-in-out infinite alternate;
  }

  .tags.below .tag {
    animation-name: tag-bob-down;
  }

  .caret {
    position: absolute;
    left: calc(50% + var(--caret, 0px));
    width: 0;
    height: 0;
    translate: -50% 0;
    border-inline: 5px solid transparent;
  }

  .tags.above .caret {
    top: 100%;
    border-top: 5px solid var(--color);
    filter: drop-shadow(0 1px 0 rgb(26 20 14 / 0.85));
  }

  .tags.below .caret {
    bottom: 100%;
    border-bottom: 5px solid var(--color);
    filter: drop-shadow(0 -1px 0 rgb(26 20 14 / 0.85));
  }

  .offscreen {
    position: fixed;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    translate: -50% -50%;
    pointer-events: none;
  }

  .edge-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.12rem 0.5rem;
    border: 1.5px solid rgb(26 20 14 / 0.8);
    border-radius: 999px;
    box-shadow: 0 3px 12px rgb(0 0 0 / 0.55);
    font: 700 0.72rem/1.35 var(--font-ui);
    white-space: nowrap;
    animation: tag-bob 0.65s ease-in-out infinite alternate;
  }

  .offscreen.above .edge-pill {
    animation-name: tag-bob-down;
  }

  .arrow {
    font-size: 0.85em;
    line-height: 1;
  }

  @keyframes frame-pop {
    from {
      transform: scale(0.94);
      opacity: 0.3;
    }
    to {
      transform: scale(1);
      opacity: 1;
    }
  }

  @keyframes glow-beat {
    from {
      opacity: 0.45;
    }
    to {
      opacity: 0.95;
    }
  }

  @keyframes ripple {
    0% {
      transform: scale(1, 1);
      opacity: 0.9;
    }
    100% {
      transform: scale(var(--sx), var(--sy));
      opacity: 0;
    }
  }

  @keyframes tag-bob {
    from {
      transform: translateY(0);
    }
    to {
      transform: translateY(-3px);
    }
  }

  @keyframes tag-bob-down {
    from {
      transform: translateY(0);
    }
    to {
      transform: translateY(3px);
    }
  }
</style>
