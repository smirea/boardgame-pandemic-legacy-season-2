<!--
	Start-of-month briefing reports from the Legacy deck, ordered newest/current month first so the active month opens
	right away and players can step back through earlier months without seeing unread future content.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { Campaign } from "@repo/game";
  import Briefing from "../Briefing.svelte";
  import { keepViewState as keep } from "@stefan.inc/boardgame-engine/svelte";
  import { monthSummaries } from "./monthSummaries.ts";

  type Props = { campaign: Campaign };

  let { campaign }: Props = $props();

  const summaries = $derived(monthSummaries(campaign));
  let picked = $state<number | null>(null);
  let body = $state<HTMLElement>();

  // Reset to the newly read month if the campaign advances or switches while the box is open.
  let lastLatest = untrack(() => summaries[0]?.month ?? null);
  $effect(() => {
    const nextLatest = summaries[0]?.month ?? null;
    if (nextLatest !== lastLatest) {
      lastLatest = nextLatest;
      picked = null;
    }
  });

  keep(
    "month-summaries",
    () => ({ month: picked }),
    (saved) => {
      picked = typeof saved.month === "number" ? saved.month : null;
    },
  );

  const selectedIndex = $derived.by(() => {
    if (picked === null) return 0;
    const index = summaries.findIndex((entry) => entry.month === picked);
    return index >= 0 ? index : 0;
  });
  const selected = $derived(summaries[selectedIndex] ?? null);
  const older = $derived(summaries[selectedIndex + 1] ?? null);
  const newer = $derived(summaries[selectedIndex - 1] ?? null);

  function pick(month: number) {
    picked = month === summaries[0]?.month ? null : month;
    body?.scrollTo({ top: 0 });
  }
</script>

<div
  class="summaries"
  {@attach feedback("Month summaries", () => ({
    month: selected?.month ?? null,
    months: summaries.length,
  }))}
>
  <nav
    class="months"
    aria-label="Months"
    {@attach feedback("Month list", () => ({
      count: summaries.length,
      selected: selected?.month ?? null,
    }))}
  >
    <ol>
      {#each summaries as entry (entry.month)}
        <li>
          <button
            type="button"
            class="month-btn"
            aria-current={selected?.month === entry.month ? "true" : undefined}
            data-summary-month={entry.month}
            onclick={() => pick(entry.month)}
          >
            <span class="month-name">{entry.name}</span>
            {#if entry.month === campaign.month}
              <span class="tag">Current</span>
            {/if}
          </button>
        </li>
      {/each}
    </ol>
  </nav>

  <article
    class="summary"
    aria-label={selected ? `${selected.name} summary` : "Month summary"}
    {@attach feedback("Month summary", () => ({
      month: selected?.month ?? null,
      name: selected?.name ?? null,
    }))}
  >
    {#if selected}
      <header class="summary-head">
        <div class="title-block">
          <div class="title-row">
            <h3>{selected.name}</h3>
            {#if selected.month === campaign.month}
              <span class="current-pill">Current month</span>
            {/if}
          </div>
          <p class="meta">
            {selected.month === 0 ? "Prologue" : "Start-of-month report"} · {selected.required} mandatory
            objective{selected.required === 1 ? "" : "s"} · {selected.projectedSupplies} projected
            supplies{#if selected.forced}
              · Perimeter report triggered{/if}
          </p>
        </div>
        <div class="steppers" role="group" aria-label="Switch month">
          <button
            type="button"
            class="step"
            disabled={!older}
            onclick={() => older && pick(older.month)}
            aria-label={older ? `Earlier month: ${older.name}` : "No earlier month"}
          >
            <span aria-hidden="true">←</span>
            {older ? older.name : "Earliest"}
          </button>
          <button
            type="button"
            class="step"
            disabled={!newer}
            onclick={() => newer && pick(newer.month)}
            aria-label={newer ? `Later month: ${newer.name}` : "Already on latest month"}
          >
            {newer ? newer.name : "Latest"}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </header>
      <div class="body" bind:this={body}>
        <Briefing
          briefing={selected.briefing}
          {campaign}
          objectives={selected.objectives}
          required={selected.required}
          embedded
        />
      </div>
    {:else}
      <p class="empty">No month summaries have been read yet.</p>
    {/if}
  </article>
</div>

<style>
  .summaries {
    display: grid;
    flex: 1;
    grid-template-columns: 13.5rem minmax(0, 1fr);
    gap: 1.4rem;
    min-height: 0;
  }

  .months {
    min-height: 0;
    padding-right: 0.9rem;
    overflow: auto;
    border-right: 1px solid var(--slip-line);
  }

  ol {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  button {
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .month-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
    padding: 0.42rem 0.65rem;
    border-radius: 2px;
    font-size: 0.92rem;
    text-align: left;
  }

  .month-btn:hover {
    background: rgb(60 44 28 / 0.09);
  }

  .month-btn:focus-visible,
  .step:focus-visible {
    outline: 2px solid var(--paper-ink);
    outline-offset: 1px;
  }

  .month-btn[aria-current="true"] {
    background: var(--paper-ink);
    color: var(--paper);
    font-weight: 600;
  }

  .tag {
    padding: 0.06rem 0.4rem;
    border: 1px solid rgb(60 44 28 / 0.3);
    border-radius: 999px;
    color: var(--paper-muted);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .month-btn[aria-current="true"] .tag {
    border-color: rgb(255 246 226 / 0.45);
    color: var(--paper);
  }

  .summary {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .summary-head {
    display: flex;
    flex: none;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding-bottom: 0.65rem;
    border-bottom: 1px solid var(--slip-line);
  }

  .title-block {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  h3 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.6rem;
    font-weight: 400;
    line-height: 1.05;
  }

  .current-pill {
    padding: 0.1rem 0.5rem;
    border: 1px solid rgb(60 44 28 / 0.32);
    border-radius: 999px;
    background: rgb(60 44 28 / 0.08);
    color: var(--paper-ink);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .meta {
    margin: 0;
    color: var(--paper-muted);
    font-size: 0.84rem;
  }

  .steppers {
    display: flex;
    flex: none;
    gap: 0.4rem;
  }

  .step {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.28rem 0.65rem;
    border: 1px solid rgb(60 44 28 / 0.35);
    border-radius: 2px;
    font-size: 0.84rem;
    white-space: nowrap;
  }

  .step:hover:not(:disabled) {
    border-color: var(--paper-ink);
    background: rgb(60 44 28 / 0.08);
  }

  .step:disabled {
    opacity: 0.38;
    cursor: default;
  }

  .body {
    flex: 1;
    min-height: 0;
    padding: 0.9rem 0.5rem 0.4rem 0;
    overflow: auto;
  }

  .empty {
    margin: 0.5rem 0 0;
    color: var(--paper-muted);
    font-style: italic;
  }
</style>
