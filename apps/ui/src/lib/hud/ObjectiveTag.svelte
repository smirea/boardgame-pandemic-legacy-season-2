<script lang="ts" module>
  import type { ObjectiveDef, ObjectiveId } from "@repo/game";

  type Glyph =
    | "center"
    | "recon"
    | "connect"
    | "haven"
    | "search"
    | "tower"
    | "figure"
    | "plan"
    | "vial";

  /** What each objective is about, drawn as a small symbol beside its name and on each step of its track. */
  const GLYPH: Record<ObjectiveId, Glyph> = {
    prologueCenters: "center",
    buildCenters: "center",
    reconRegion: "recon",
    reconNewArea: "recon",
    reconEastAsia: "recon",
    connectCities: "connect",
    lostHaven: "haven",
    searches: "search",
    triangulate: "tower",
    defect: "figure",
    plan: "plan",
    deliverSample: "vial",
  };
</script>

<script lang="ts">
  import { clampToViewport } from "#lib/cards/fit.ts";
  import { previewRegion } from "@stefan.inc/boardgame-engine/browser";
  import type { Campaign, Game } from "@repo/game";
  import { backOut } from "svelte/easing";
  import { fade, scale } from "svelte/transition";
  import LegacyCard from "#lib/cards/LegacyCard.svelte";
  import { objectiveDetail } from "./objectiveDetails.ts";
  import RichText from "./RichText.svelte";

  type Props = {
    objective: ObjectiveDef;
    campaign?: Campaign;
    game?: Game | null;
    progress?: number;
    done?: boolean;
    waived?: boolean;
    align?: "center" | "left" | "right";
  };

  let {
    objective,
    campaign,
    game = null,
    progress = 0,
    done = false,
    waived = false,
    align = "center",
  }: Props = $props();

  const detail = $derived(objectiveDetail(objective, campaign, game));
  const hasAside = $derived(
    Boolean(detail && (detail.rule || detail.rows?.length || detail.routes?.length || detail.cards?.length || detail.footer)),
  );
  let showDetail = $state(false);
</script>

{#snippet glyph(kind: Glyph)}
  <svg viewBox="0 0 16 16" aria-hidden="true" class="glyph">
    {#if kind === "center"}
      <path d="M2 8 8 2.5 14 8h-2v5.5H4V8Z" />
    {:else if kind === "recon"}
      <circle cx="8" cy="8" r="5.5" fill="none" stroke-width="1.6" />
      <path d="M8 3.5 9.6 8 8 12.5 6.4 8Z" />
    {:else if kind === "connect"}
      <circle cx="3.5" cy="12" r="2.2" /><circle cx="12.5" cy="4" r="2.2" />
      <path d="M3.5 12 12.5 4" fill="none" stroke-width="1.6" />
    {:else if kind === "haven"}
      <path d="M8 1.8 13.4 4.9v6.2L8 14.2 2.6 11.1V4.9Z" />
    {:else if kind === "search"}
      <circle cx="6.8" cy="6.8" r="4" fill="none" stroke-width="1.8" />
      <path d="m9.8 9.8 4 4" fill="none" stroke-width="2.2" stroke-linecap="round" />
    {:else if kind === "tower"}
      <path d="M8 6 5 14h1.6L8 10l1.4 4H11Z" />
      <path d="M5 4.5a4 4 0 0 1 6 0M3.2 2.6a6.5 6.5 0 0 1 9.6 0" fill="none" stroke-width="1.3" />
    {:else if kind === "figure"}
      <path d="M8 2 12.5 14h-9Z" />
    {:else if kind === "plan"}
      <path d="M3 2h10v12H3Z" fill="none" stroke-width="1.5" />
      <path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3" fill="none" stroke-width="1.3" />
    {:else}
      <path d="M6.5 2h3v4.2l3.4 6.2a1.2 1.2 0 0 1-1 1.6H4.1a1.2 1.2 0 0 1-1-1.6l3.4-6.2Z" />
    {/if}
  </svg>
{/snippet}

{#snippet tagInner()}
  <span class="face">
    {@render glyph(GLYPH[objective.id])}
    <span class="name">{objective.name}</span>
    {#if done}
      <svg
        class="check"
        viewBox="0 0 16 16"
        aria-label="done"
        in:scale={{ duration: 420, easing: backOut }}
      >
        <path d="M2.5 8.5 6.2 12 13.5 4" />
      </svg>
    {:else if objective.target > 1}
      <span class="steps" aria-label={`${progress} of ${objective.target}`}>
        {#each { length: objective.target } as _, step (step)}
          <i class:on={step < progress}>{@render glyph(GLYPH[objective.id])}</i>
        {/each}
      </span>
    {:else}
      <span class="box" aria-label="not yet"></span>
    {/if}
  </span>
  {#if objective.mandatory}
    <span class="must">mandatory</span>
  {/if}
{/snippet}

{#if detail}
  <span
    class="tag-wrap"
    role="group"
    aria-label={objective.name}
    {@attach previewRegion(".inspectable", (node) => (showDetail = !!node))}
  >
    <span
      class="objective inspectable"
      class:done
      class:waived
      class:mandatory={objective.mandatory}
      role="button"
      tabindex="0"
      aria-expanded={showDetail}
      data-objective={objective.id}
    >
      {@render tagInner()}
    </span>
    {#if showDetail}
      <div
        class="obj-pop"
        class:paired={Boolean(detail.card && detail.cards?.length)}
        class:stacked={Boolean(detail.card && hasAside && !detail.cards?.length)}
        data-align={align}
        role="tooltip"
        data-hover-menu
        data-testid={objective.id === "plan" ? "plan-card-preview" : `objective-tip-${objective.id}`}
        transition:fade={{ duration: 140 }}
        {@attach clampToViewport}
      >
        {#if detail.card && campaign}
          <LegacyCard card={detail.card} side="b" size="full" {campaign} />
        {/if}

        {#if hasAside}
          <div class="detail-stack">
            {#if !detail.card || detail.rule || detail.rows?.length || detail.routes?.length || detail.footer}
              <div class="slip">
                {#if !detail.card}
                  <div class="slip-head">
                    <span class="kicker">
                      {objective.mandatory ? "Mandatory objective" : "Objective"}
                    </span>
                    <strong>{objective.name}</strong>
                  </div>
                {/if}
                {#if detail.rule}
                  <p class="rule"><RichText text={detail.rule} /></p>
                {/if}
                {#if detail.rows?.length}
                  <dl class="rows">
                    {#each detail.rows as row (row.label)}
                      <dt>{row.label}</dt>
                      <dd class={row.tone ?? ""}>{row.value}</dd>
                    {/each}
                  </dl>
                {/if}
                {#if detail.routes?.length}
                  <ul class="routes">
                    {#each detail.routes as route (route.name)}
                      <li>
                        <div class="route-head">
                          <b>{route.name}</b>
                          {#if route.status}
                            <span class={`badge ${route.status.tone}`}>{route.status.text}</span>
                          {/if}
                        </div>
                        <span class="route-cost"><RichText text={route.cost} /></span>
                      </li>
                    {/each}
                  </ul>
                {/if}
                {#if detail.footer}
                  <p class="foot"><RichText text={detail.footer} /></p>
                {/if}
              </div>
            {/if}

            {#if detail.cards?.length}
              {#each detail.cards as note (note.title)}
                <div class={`note-card ${note.tone}`}>
                  <div class="note-head">
                    <span class="note-kicker">{note.kicker}</span>
                    <b>{note.title}</b>
                  </div>
                  {#if note.lines.length === 1}
                    <p><RichText text={note.lines[0]!} /></p>
                  {:else}
                    <ul>
                      {#each note.lines as line, idx (idx)}
                        <li><RichText text={line} /></li>
                      {/each}
                    </ul>
                  {/if}
                </div>
              {/each}
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </span>
{:else}
  <span
    class="objective"
    class:done
    class:waived
    class:mandatory={objective.mandatory}
    data-objective={objective.id}
  >
    {@render tagInner()}
  </span>
{/if}

<style>
  .tag-wrap {
    position: relative;
    display: inline-flex;
    height: 100%;
  }

  .obj-pop {
    position: absolute;
    top: calc(100% + 0.5rem);
    left: 50%;
    z-index: var(--z-tooltip);
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    translate: -50% 0;
    white-space: normal;
    pointer-events: none;
  }

  @media (max-width: 1100px), (max-height: 660px) {
    .obj-pop {
      max-width: calc(100vw - 1.6rem);
      max-height: calc(100dvh - 13rem);
      overflow: auto;
      overscroll-behavior: contain;
      pointer-events: auto;
    }

    .obj-pop > :global(*) {
      flex: none;
    }
  }

  .obj-pop[data-align="left"] {
    left: 0;
    translate: 0 0;
  }

  .obj-pop[data-align="right"] {
    right: 0;
    left: auto;
    translate: 0 0;
  }

  .obj-pop.stacked {
    flex-direction: column;
    align-items: stretch;
    gap: 0.4rem;
  }

  .obj-pop.stacked .detail-stack {
    width: 100%;
  }

  .detail-stack {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    width: min(22.5rem, calc(100vw - 1.5rem));
  }

  .slip {
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
    padding: 0.52rem 0.72rem 0.58rem;
    border: 1px solid rgb(42 32 23 / 0.24);
    border-radius: 3px;
    background: var(--slip);
    color: var(--slip-ink);
    box-shadow: var(--slip-shadow);
    font-size: 0.77rem;
    line-height: 1.34;
    text-align: left;
  }

  .slip-head {
    display: flex;
    flex-direction: column;
    gap: 0.04rem;
  }

  .kicker {
    color: var(--slip-muted);
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }

  .slip-head strong {
    font-family: var(--font-display);
    font-size: 1.08rem;
    font-weight: 400;
    line-height: 1.15;
  }

  .rule,
  .foot,
  .note-card p {
    margin: 0;
  }

  .rows {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.2rem 0.65rem;
    align-items: baseline;
    margin: 0;
  }

  .rows dt {
    color: var(--slip-muted);
    font-size: 0.72rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .rows dd {
    margin: 0;
    font-weight: 600;
    text-align: right;
  }

  .rows dd.good {
    color: var(--ink-good);
  }

  .rows dd.warn {
    color: #8c5611;
  }

  .rows dd.bad {
    color: var(--danger);
  }

  .routes {
    display: flex;
    flex-direction: column;
    gap: 0.34rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .routes li {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding-top: 0.3rem;
    border-top: 1px solid var(--slip-line);
  }

  .routes li:first-child {
    padding-top: 0;
    border-top: 0;
  }

  .route-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .route-head b {
    font-size: 0.78rem;
    font-weight: 700;
  }

  .route-cost {
    font-size: 0.75rem;
  }

  .badge {
    padding: 0.03rem 0.34rem;
    border-radius: 2px;
    font-size: 0.65rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .badge.good {
    background: rgb(61 107 85 / 0.14);
    color: var(--ink-good);
  }

  .badge.warn {
    background: rgb(166 105 24 / 0.14);
    color: #8c5611;
  }

  .foot {
    padding-top: 0.32rem;
    border-top: 1px solid var(--slip-line);
    color: var(--slip-muted);
    font-size: 0.72rem;
  }

  /* Related rule and scar cards shown beside Deliver the Sample. */
  .note-card {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.48rem 0.68rem 0.54rem;
    border-radius: 3px;
    box-shadow: var(--slip-shadow);
    font-size: 0.74rem;
    line-height: 1.32;
    text-align: left;
  }

  .note-card.rule {
    border: 1px solid rgb(120 88 46 / 0.45);
    background: linear-gradient(180deg, #efe3c4, #e2d3ad);
    color: #2a2017;
  }

  .note-card.scar {
    border: 1.5px solid #9e6514;
    background: linear-gradient(180deg, #f6cf59, #e5b233);
    color: #23180c;
  }

  .note-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .note-head b {
    font-family: var(--font-display);
    font-size: 1rem;
    font-weight: 400;
    line-height: 1.1;
  }

  .note-kicker {
    font-size: 0.6rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    opacity: 0.76;
    order: 2;
    white-space: nowrap;
  }

  .note-card ul {
    display: flex;
    flex-direction: column;
    gap: 0.16rem;
    margin: 0;
    padding-left: 1rem;
  }

  @media (max-width: 780px) {
    .obj-pop.paired {
      flex-direction: column;
      align-items: center;
      gap: 0.4rem;
    }

    .obj-pop :global(.legacy-card.landscape) {
      --w: min(23.5rem, calc(100vw - 1.5rem));
      --h: calc(var(--w) * 16.5 / 23.5);
      --fs: calc(var(--w) / 23.04);
    }
  }

  /* Each objective is a paper tag: its symbol, its name, then its track. A finished one turns green and gets a check. */
  .objective {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: 0.18rem 0.55rem 0.18rem 0.45rem;
    border: 0;
    border-radius: 2px;
    background: var(--slip);
    color: var(--slip-ink);
    font: inherit;
    white-space: nowrap;
    box-shadow: var(--slip-shadow);
    cursor: default;
    transition:
      background 400ms ease,
      color 400ms ease,
      box-shadow 180ms ease;
  }

  .objective.inspectable:hover,
  .objective.inspectable:focus-visible {
    box-shadow:
      0 0 0 1px rgb(240 223 180 / 0.75),
      var(--slip-shadow);
    outline: none;
  }

  .face {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .must {
    margin-top: -0.05rem;
    font-size: 0.56rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    line-height: 1.1;
    text-transform: uppercase;
    opacity: 0.7;
  }

  .objective.mandatory {
    background: #f0dfb4;
  }

  .objective.done {
    background: #a9d0ae;
    color: #1f5134;
    animation: stamped 500ms cubic-bezier(0.2, 1.4, 0.4, 1);
  }

  @keyframes stamped {
    from {
      scale: 1.25;
    }
  }

  .objective.waived {
    opacity: 0.45;
    text-decoration: line-through;
  }

  .glyph {
    width: 0.95rem;
    height: 0.95rem;
    flex: none;
    fill: currentcolor;
    stroke: currentcolor;
  }

  .steps {
    display: inline-flex;
    gap: 1px;
  }

  .steps i {
    display: flex;
    opacity: 0.28;
    transition:
      opacity 300ms ease,
      transform 300ms cubic-bezier(0.3, 1.6, 0.5, 1);
  }

  .steps i .glyph {
    width: 0.78rem;
    height: 0.78rem;
  }

  .steps i.on {
    opacity: 1;
    transform: scale(1.1);
  }

  .box {
    width: 0.7rem;
    height: 0.7rem;
    border: 1.5px solid currentcolor;
    border-radius: 1px;
    opacity: 0.6;
  }

  .check {
    width: 0.85rem;
    height: 0.85rem;
    fill: none;
    stroke: currentcolor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  @media (max-width: 1100px) {
    .tag-wrap,
    .objective,
    .face {
      min-width: 0;
      max-width: 100%;
      line-height: 1.1;
    }

    .face {
      gap: 0.25rem;
    }

    .objective {
      padding-inline: 0.35rem;
      min-height: 2.4rem;
      white-space: normal;
      text-align: center;
    }
  }
</style>
