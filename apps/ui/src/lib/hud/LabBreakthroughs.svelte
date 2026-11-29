<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { breakthrough, LABS } from "@repo/game";
  import type { Campaign, CityId } from "@repo/game";
  import type { CitySpot } from "#lib/board/types.ts";
  import { cityName } from "./labels.svelte.ts";
  import RichText from "./RichText.svelte";
  import TopTip from "./TopTip.svelte";

  type LabId = keyof typeof LABS;

  type Props = {
    campaign: Campaign;
    /** Discovered lab cities to point at on the board while hovering; never spots undiscovered labs. */
    onspot?: (spots: ReadonlyMap<CityId, CitySpot> | null) => void;
  };

  let { campaign, onspot }: Props = $props();

  const LAB_DEFS: readonly { id: LabId; name: string; ability: string }[] = [
    {
      id: "opal",
      name: "Opal Lab",
      ability: "Make Supplies at a haven or supply center takes +1 Supply cube.",
    },
    {
      id: "jade",
      name: "Jade Lab",
      ability: "Epidemics remove a maximum of 1 Supply cube from the city they strike.",
    },
    {
      id: "topaz",
      name: "Topaz Lab",
      ability:
        "Discard a matching City card when an Infection card is drawn to prevent losing 1 Supply cube from that city.",
    },
  ];

  let open = $state(false);
  let hovered = $state<LabId | null>(null);

  const labs = $derived(
    LAB_DEFS.map((entry) => {
      const discovered = breakthrough(campaign, entry.id);
      const cityId = LABS[entry.id] as CityId;
      return {
        ...entry,
        discovered,
        cityId: discovered ? cityId : null,
        city: discovered ? cityName(cityId) : null,
      };
    }),
  );

  const discoveredCount = $derived(labs.filter((lab) => lab.discovered).length);

  const counterLabel = $derived(
    `Lab breakthroughs: ${discoveredCount} of ${labs.length} discovered (${labs
      .map((lab) => `${lab.name}: ${lab.city ?? "not discovered yet"}`)
      .join(", ")})`,
  );

  $effect(() => {
    if (!open) hovered = null;
  });

  $effect(() => {
    const point = onspot;
    if (!open || !point) return;
    const spots = new Map<CityId, CitySpot>();
    if (hovered) {
      const entry = labs.find((lab) => lab.id === hovered);
      if (entry?.cityId) spots.set(entry.cityId, { tone: "lab", label: null });
    } else {
      for (const entry of labs) {
        if (entry.cityId) spots.set(entry.cityId, { tone: "lab", label: null });
      }
    }
    point(spots.size ? spots : null);
    return () => point(null);
  });
</script>

{#snippet labGlyph(id: LabId, discovered: boolean, scope: "bar" | "tip")}
  <svg class="glyph" class:discovered viewBox="0 0 20 20" aria-hidden="true">
    {#if discovered}
      <defs>
        {#if id === "opal"}
          <linearGradient id={`lab-${scope}-opal`} x1="20%" y1="5%" x2="80%" y2="95%">
            <stop offset="0%" stop-color="#e8fffd" />
            <stop offset="45%" stop-color="#7ce2dc" />
            <stop offset="100%" stop-color="#227d87" />
          </linearGradient>
        {:else if id === "jade"}
          <linearGradient id={`lab-${scope}-jade`} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stop-color="#a6f4c1" />
            <stop offset="50%" stop-color="#37b371" />
            <stop offset="100%" stop-color="#175d3c" />
          </linearGradient>
        {:else}
          <linearGradient id={`lab-${scope}-topaz`} x1="20%" y1="5%" x2="80%" y2="95%">
            <stop offset="0%" stop-color="#fff2b2" />
            <stop offset="50%" stop-color="#efb034" />
            <stop offset="100%" stop-color="#9e5a0e" />
          </linearGradient>
        {/if}
      </defs>
    {/if}

    {#if id === "opal"}
      <path
        class="body"
        d="M10 1.8 C12.6 5.5 16.4 8.7 16.4 12.6 A6.4 6.4 0 1 1 3.6 12.6 C3.6 8.7 7.4 5.5 10 1.8 Z"
        fill={discovered ? `url(#lab-${scope}-opal)` : "var(--hollow-fill)"}
        stroke={discovered ? "var(--opal-stroke)" : "var(--opal-hollow)"}
      />
      {#if discovered}
        <path class="facet" d="M10 5.4 L12.9 11.7 L10 15.8 L7.1 11.7 Z" />
        <path class="glint" d="M8.6 8.8 L10 5.8 L11.1 8.8 Z" />
      {/if}
    {:else if id === "jade"}
      {#if discovered}
        <path
          class="body"
          fill-rule="evenodd"
          d="M6.7 2.2 H13.3 L17.8 6.7 V13.3 L13.3 17.8 H6.7 L2.2 13.3 V6.7 Z M10 7.3 A2.7 2.7 0 1 0 10 12.7 A2.7 2.7 0 1 0 10 7.3 Z"
          fill={`url(#lab-${scope}-jade)`}
          stroke="var(--jade-stroke)"
        />
        <path class="bevel" d="M3.4 7.2 L7.2 3.4 H12.8" />
        <circle class="core-ring" cx="10" cy="10" r="2.7" />
      {:else}
        <path
          class="body"
          d="M6.7 2.2 H13.3 L17.8 6.7 V13.3 L13.3 17.8 H6.7 L2.2 13.3 V6.7 Z"
          fill="var(--hollow-fill)"
          stroke="var(--jade-hollow)"
        />
        <circle class="hollow-core" cx="10" cy="10" r="2.7" stroke="var(--jade-hollow)" />
      {/if}
    {:else}
      <path
        class="body"
        d="M10 1.4 L12.9 7.1 L18.6 10 L12.9 12.9 L10 18.6 L7.1 12.9 L1.4 10 L7.1 7.1 Z"
        fill={discovered ? `url(#lab-${scope}-topaz)` : "var(--hollow-fill)"}
        stroke={discovered ? "var(--topaz-stroke)" : "var(--topaz-hollow)"}
      />
      {#if discovered}
        <path class="facet" d="M10 5.4 L12.4 10 L10 14.6 L7.6 10 Z" />
        <path class="glint" d="M10 5.4 L12.4 10 L10 9.6 L7.6 10 Z" />
      {/if}
    {/if}
  </svg>
{/snippet}

<TopTip
  name="lab-breakthroughs"
  testid="lab-breakthroughs"
  dest="labs"
  ping="hud:labs"
  label={counterLabel}
  title="Lab breakthroughs"
  width="23.5rem"
  align="left"
  bind:open
  {@attach feedback("Lab breakthroughs", () => ({
    discovered: labs.filter((lab) => lab.discovered).map((lab) => lab.id),
    undiscovered: labs.filter((lab) => !lab.discovered).map((lab) => lab.id),
    hovered,
  }))}
>
  {#snippet counter()}
    <span class="labs-strip">
      {#each labs as lab (lab.id)}
        <span
          class="lab-slot"
          class:discovered={lab.discovered}
          class:hovered={hovered === lab.id}
          role="img"
          aria-label={`${lab.name}: ${lab.city ?? "not discovered yet"}`}
          data-lab={lab.id}
          data-testid={`lab-${lab.id}`}
          data-discovered={lab.discovered}
          data-ping={`hud:lab-${lab.id}`}
          data-ping-fallback="hud:labs"
          onpointerenter={() => (hovered = lab.id)}
          onpointerleave={() => {
            if (hovered === lab.id) hovered = null;
          }}
        >
          {@render labGlyph(lab.id, lab.discovered, "bar")}
        </span>
      {/each}
    </span>
  {/snippet}

  <ul class="lab-list">
    {#each labs as lab (lab.id)}
      <li
        class="lab-row"
        class:discovered={lab.discovered}
        class:active={hovered === lab.id}
        data-lab={lab.id}
        data-discovered={lab.discovered}
      >
        <span class="tip-icon" class:discovered={lab.discovered} data-lab={lab.id}>
          {@render labGlyph(lab.id, lab.discovered, "tip")}
        </span>
        <div class="lab-body">
          <div class="lab-head">
            <b>{lab.name}</b>
            {#if lab.city}
              <span class="status discovered">{lab.city}</span>
            {:else}
              <span class="status locked">Not discovered yet</span>
            {/if}
          </div>
          <p class="ability"><RichText text={lab.ability} /></p>
        </div>
      </li>
    {/each}
  </ul>
</TopTip>

<style>
  .labs-strip {
    --hollow-fill: rgb(10 9 7 / 0.65);
    --opal-stroke: #c4faf6;
    --opal-hollow: rgb(138 206 208 / 0.48);
    --jade-stroke: #b5f8ce;
    --jade-hollow: rgb(118 190 148 / 0.48);
    --topaz-stroke: #ffe799;
    --topaz-hollow: rgb(224 180 96 / 0.48);

    display: inline-flex;
    align-items: center;
    gap: 0.24rem;
    padding: 0.16rem 0.24rem;
    border: 1px solid rgb(231 220 198 / 0.16);
    border-radius: 3px;
    background: linear-gradient(180deg, rgb(18 16 12 / 0.92), rgb(29 25 20 / 0.88));
    box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.55);
  }

  .lab-slot {
    display: inline-grid;
    place-items: center;
    width: 1.42rem;
    height: 1.42rem;
    border: 1px solid rgb(231 220 198 / 0.1);
    border-radius: 2px;
    background: rgb(11 10 8 / 0.58);
    box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.6);
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      transform 150ms ease;
  }

  .lab-slot.discovered[data-lab="opal"] {
    border-color: rgb(124 226 220 / 0.45);
    background: radial-gradient(circle at 50% 45%, rgb(62 178 184 / 0.28), rgb(16 34 38 / 0.85));
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.45);
  }

  .lab-slot.discovered[data-lab="jade"] {
    border-color: rgb(92 212 146 / 0.45);
    background: radial-gradient(circle at 50% 45%, rgb(48 168 104 / 0.28), rgb(14 34 24 / 0.85));
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.45);
  }

  .lab-slot.discovered[data-lab="topaz"] {
    border-color: rgb(242 184 72 / 0.48);
    background: radial-gradient(circle at 50% 45%, rgb(212 148 38 / 0.28), rgb(38 26 11 / 0.85));
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.45);
  }

  .lab-slot.hovered {
    transform: translateY(-1px);
  }

  .lab-slot.hovered:not(.discovered) {
    border-color: rgb(231 220 198 / 0.32);
    background: rgb(28 24 19 / 0.8);
  }

  .lab-slot.discovered.hovered[data-lab="opal"] {
    border-color: #9bf2ec;
  }

  .lab-slot.discovered.hovered[data-lab="jade"] {
    border-color: #8ceab3;
  }

  .lab-slot.discovered.hovered[data-lab="topaz"] {
    border-color: #ffd97d;
  }

  @container topbar (width < 1000px) {
    .labs-strip {
      gap: 0.18rem;
      padding: 0.12rem 0.18rem;
    }

    .lab-slot {
      width: 1.28rem;
      height: 1.28rem;
    }
  }

  .glyph {
    width: 1.08rem;
    height: 1.08rem;
    overflow: visible;
  }

  .glyph .body {
    stroke-width: 1.55;
    stroke-linejoin: round;
  }

  .glyph.discovered .body {
    stroke-width: 1.05;
  }

  .glyph .facet {
    fill: rgb(255 255 255 / 0.26);
  }

  .glyph .glint {
    fill: rgb(255 255 255 / 0.48);
  }

  .glyph .bevel {
    fill: none;
    stroke: rgb(230 255 238 / 0.48);
    stroke-width: 0.9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .glyph .core-ring {
    fill: none;
    stroke: rgb(181 248 206 / 0.55);
    stroke-width: 0.85;
  }

  .glyph .hollow-core {
    fill: none;
    stroke-width: 1.15;
    opacity: 0.72;
  }

  .lab-list {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .lab-row {
    --hollow-fill: rgb(42 32 23 / 0.06);
    --opal-stroke: #1b656e;
    --opal-hollow: rgb(40 100 106 / 0.62);
    --jade-stroke: #155939;
    --jade-hollow: rgb(36 98 66 / 0.62);
    --topaz-stroke: #8f500b;
    --topaz-hollow: rgb(142 90 22 / 0.62);

    display: grid;
    grid-template-columns: auto 1fr;
    align-items: start;
    gap: 0.55rem;
    margin-inline: -0.35rem;
    padding: 0.34rem 0.35rem 0.36rem 0.42rem;
    border-left: 2px solid transparent;
    border-radius: 2px;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      opacity 140ms ease;
  }

  .lab-row + .lab-row {
    border-top: 1px solid var(--slip-line);
  }

  .lab-row:not(.discovered) {
    opacity: 0.72;
  }

  .lab-row.active {
    background: rgb(42 32 23 / 0.085);
    opacity: 1;
  }

  .lab-row.active[data-lab="opal"] {
    border-left-color: #2c8f99;
  }

  .lab-row.active[data-lab="jade"] {
    border-left-color: #2b8f5c;
  }

  .lab-row.active[data-lab="topaz"] {
    border-left-color: #bd7a18;
  }

  .tip-icon {
    display: inline-grid;
    place-items: center;
    width: 1.65rem;
    height: 1.65rem;
    margin-top: 0.04rem;
    border: 1px solid rgb(42 32 23 / 0.14);
    border-radius: 3px;
    background: rgb(42 32 23 / 0.04);
  }

  .tip-icon.discovered[data-lab="opal"] {
    border-color: rgb(36 125 135 / 0.35);
    background: rgb(62 178 184 / 0.12);
  }

  .tip-icon.discovered[data-lab="jade"] {
    border-color: rgb(35 128 82 / 0.35);
    background: rgb(52 168 106 / 0.12);
  }

  .tip-icon.discovered[data-lab="topaz"] {
    border-color: rgb(178 112 20 / 0.38);
    background: rgb(224 156 42 / 0.14);
  }

  .tip-icon .glyph {
    width: 1.2rem;
    height: 1.2rem;
  }

  .lab-body {
    display: flex;
    flex-direction: column;
    gap: 0.14rem;
    min-width: 0;
  }

  .lab-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .lab-head b {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--slip-ink);
  }

  .status {
    font-size: 0.69rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  .status.discovered {
    padding: 0.04rem 0.36rem;
    border-radius: 2px;
    background: rgb(61 107 85 / 0.14);
    color: var(--ink-good);
  }

  .status.locked {
    color: var(--slip-muted);
    font-weight: 500;
    font-style: italic;
  }

  .ability {
    margin: 0;
    color: var(--slip-ink);
    font-size: 0.77rem;
    line-height: 1.32;
  }

  .lab-row:not(.discovered) .ability {
    color: var(--slip-muted);
  }
</style>
