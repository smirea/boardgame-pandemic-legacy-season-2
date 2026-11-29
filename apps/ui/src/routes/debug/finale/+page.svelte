<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { ending, finishedCampaign, scoreBreakdown } from "@repo/game";
  import type { FinaleOptions } from "@repo/game";
  import { onDestroy } from "svelte";
  import GameOverlay from "#lib/debug/GameOverlay.svelte";
  import type { FinaleStage } from "#lib/hud/CampaignEnd.svelte";
  import { GameSession } from "#lib/session/session.svelte.ts";

  type Preset = {
    id: string;
    label: string;
    note: string;
    options: FinaleOptions;
  };

  const PRESETS: Preset[] = [
    {
      id: "delivered-851",
      label: "Delivered · 851+ (Light Ahead)",
      note: "11 early wins, 1 late win, all 4 labs, 0 forsaken — soaring victory.",
      options: { delivered: true, earlyWins: 11, lateWins: 1, labs: 4, forsaken: 0, cityPopulation: 5 },
    },
    {
      id: "delivered-701",
      label: "Delivered · 701–850 (Civilization Rekindled)",
      note: "9 early wins, 2 late wins, 3 labs, 3 forsaken — strong hard-won recovery.",
      options: { delivered: true, earlyWins: 9, lateWins: 2, labs: 3, forsaken: 3, cityPopulation: 3 },
    },
    {
      id: "threshold-drop",
      label: "Drama: Threshold Drop! (701 → 551–700)",
      note: "Subtotal crosses above 701, then 8 forsaken cities drag the score back down under 700!",
      options: { delivered: true, earlyWins: 7, lateWins: 3, labs: 3, forsaken: 8, cityPopulation: 2 },
    },
    {
      id: "delivered-551",
      label: "Delivered · 551–700 (The Long Rebuild)",
      note: "6 early wins, 3 late wins, 2 labs, 5 forsaken — resilient rebuild with a cure.",
      options: { delivered: true, earlyWins: 6, lateWins: 3, labs: 2, forsaken: 5, cityPopulation: 3 },
    },
    {
      id: "delivered-401",
      label: "Delivered · 401–550 (On the Front Lines)",
      note: "4 early wins, 2 late wins, 1 lab, 7 forsaken — cure in hand amid collapse.",
      options: { delivered: true, earlyWins: 4, lateWins: 2, labs: 1, forsaken: 7, cityPopulation: 2 },
    },
    {
      id: "delivered-400",
      label: "Delivered · ≤ 400 (Too Little, Too Late)",
      note: "2 early wins, 1 late win, 0 labs, 10 forsaken — heartbreaking note in the ruins.",
      options: { delivered: true, earlyWins: 2, lateWins: 1, labs: 0, forsaken: 10, cityPopulation: 2 },
    },
    {
      id: "failed-851",
      label: "Did Not Deliver · 851+ (Saviors of a New World)",
      note: "12 early wins, 4 labs, 0 forsaken — saved the world, not ourselves.",
      options: { delivered: false, earlyWins: 12, lateWins: 0, labs: 4, forsaken: 0, cityPopulation: 5 },
    },
    {
      id: "failed-701",
      label: "Did Not Deliver · 701–850 (When Everyone Else Gave Up)",
      note: "10 early wins, 1 late win, 3 labs, 2 forsaken.",
      options: { delivered: false, earlyWins: 10, lateWins: 1, labs: 3, forsaken: 2, cityPopulation: 4 },
    },
    {
      id: "failed-551",
      label: "Did Not Deliver · 551–700 (Remember What We Did)",
      note: "7 early wins, 3 late wins, 2 labs, 4 forsaken.",
      options: { delivered: false, earlyWins: 7, lateWins: 3, labs: 2, forsaken: 4, cityPopulation: 3 },
    },
    {
      id: "failed-401",
      label: "Did Not Deliver · 401–550 (We Will Be Gone Soon)",
      note: "5 early wins, 2 late wins, 1 lab, 6 forsaken.",
      options: { delivered: false, earlyWins: 5, lateWins: 2, labs: 1, forsaken: 6, cityPopulation: 3 },
    },
    {
      id: "failed-400",
      label: "Did Not Deliver · ≤ 400 (Found in the Ruins)",
      note: "2 early wins, 2 late wins, 0 labs, 10 forsaken.",
      options: { delivered: false, earlyWins: 2, lateWins: 2, labs: 0, forsaken: 10, cityPopulation: 2 },
    },
  ];

  const computed = PRESETS.map((preset) => {
    const save = finishedCampaign(preset.options);
    const detail = scoreBreakdown(save.world.campaign);
    const end = ending(save.world.campaign);
    return { preset, detail, end };
  });

  let startMode = $state<FinaleStage | "upkeep">("opening");
  let active = $state.raw<{
    title: string;
    session: GameSession;
    finaleStage: FinaleStage | null;
  } | null>(null);

  function launch(preset: Preset, mode: FinaleStage | "upkeep" = startMode) {
    active?.session.close();
    const save = finishedCampaign({ ...preset.options, atUpkeep: mode === "upkeep" });
    active = {
      title: `${preset.label} (${mode === "upkeep" ? "from December Upkeep" : mode})`,
      finaleStage: mode === "upkeep" ? null : mode,
      session: new GameSession({
        mode: "solo",
        secret: "",
        save,
        player: "finale-debug",
      }),
    };
  }

  function close() {
    active?.session.close();
    active = null;
  }

  const params = new URLSearchParams(location.search);
  const queryPreset = params.get("preset");
  const queryStage = params.get("stage") as FinaleStage | "upkeep" | null;
  if (queryPreset) {
    const found = PRESETS.find((entry) => entry.id === queryPreset);
    if (found) launch(found, queryStage ?? "opening");
  }

  onDestroy(() => active?.session.close());
</script>

<svelte:head>
  <title>Legacy: debug finale</title>
</svelte:head>

{#if active}
  {#key active}
    <GameOverlay
      session={active.session}
      title={active.title}
      back="Back to Finale presets"
      finaleStage={active.finaleStage}
      onclose={close}
    />
  {/key}
{:else}
  <main {@attach feedback("Finale debug", () => ({ startMode, presets: PRESETS.length }))}>
    <header class="top">
      <div>
        <a class="back" href="/debug">← Debug tools</a>
        <h1>Campaign Finale &amp; Final Reckoning</h1>
        <p class="lead">
          Launch any ending scenario on the real game screen, starting from December Step 4 Upkeep,
          Act I (“At Last”), the suspenseful Final Reckoning tally, the Epilogue, or the settled
          Campaign Dossier.
        </p>
      </div>
    </header>

    <div class="mode-bar" role="radiogroup" aria-label="Starting stage">
      <span>Start at:</span>
      {#each [
        { id: "upkeep", label: "December Upkeep → Finale" },
        { id: "opening", label: "Act I · At Last (12-05)" },
        { id: "tally", label: "Act II · Final Reckoning Tally" },
        { id: "epilogue", label: "Act III · Epilogue" },
        { id: "summary", label: "Act IV · Campaign Dossier" },
      ] as const as option (option.id)}
        <button
          type="button"
          class:on={startMode === option.id}
          aria-pressed={startMode === option.id}
          onclick={() => (startMode = option.id)}
          data-testid={`start-mode-${option.id}`}
        >
          {option.label}
        </button>
      {/each}
    </div>

    <div class="grid">
      {#each computed as { preset, detail, end } (preset.id)}
        <article class="card" class:delivered={preset.options.delivered}>
          <div class="card-head">
            <h2>{preset.label}</h2>
            <strong>{detail.total} pts</strong>
          </div>
          <p class="note">{preset.note}</p>
          <p class="math">
            Wins {detail.gamesWon} + Pop {detail.population.total} + Sample {detail.sample.points} +
            Labs {detail.labs.points} = <b>{detail.subtotal}</b>
            {#if detail.forsaken.points < 0}
              · Forsaken <span class="bad">{detail.forsaken.points}</span>
            {/if}
            → <b>{end.bracket}</b>
          </p>
          <div class="actions">
            <button
              type="button"
              class="launch"
              onclick={() => launch(preset)}
              data-testid={`launch-${preset.id}`}
            >
              Launch
            </button>
            <button
              type="button"
              class="sub"
              onclick={() => launch(preset, "tally")}
              data-testid={`launch-tally-${preset.id}`}
            >
              Tally only
            </button>
          </div>
        </article>
      {/each}
    </div>
  </main>
{/if}

<style>
  main {
    min-height: 100vh;
    padding: 2.2rem max(1.5rem, calc(50vw - 36rem));
    background: var(--table);
    color: var(--ink);
    font-family: var(--font-ui);
  }

  .back {
    color: var(--muted);
    font-size: 0.85rem;
    text-decoration: none;
  }

  .back:hover {
    color: var(--ink);
  }

  h1 {
    margin: 0.3rem 0 0.4rem;
    font-family: var(--font-display);
    font-size: 2.35rem;
    font-weight: 400;
  }

  .lead {
    margin: 0 0 1.25rem;
    max-width: 52rem;
    color: var(--muted);
    font-size: 0.94rem;
    line-height: 1.45;
  }

  .mode-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    margin-bottom: 1.3rem;
    padding: 0.65rem 0.85rem;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--wash);
  }

  .mode-bar span {
    margin-right: 0.3rem;
    color: var(--muted);
    font-size: 0.82rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  .mode-bar button {
    padding: 0.32rem 0.72rem;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.84rem;
    cursor: pointer;
  }

  .mode-bar button.on {
    border-color: var(--warn);
    background: rgb(214 165 73 / 0.18);
    color: #fff2ce;
    font-weight: 600;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr));
    gap: 0.75rem;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.9rem 1rem;
    border: 1px solid var(--line);
    border-left: 3px solid var(--danger);
    border-radius: 4px;
    background: rgb(25 22 18 / 0.88);
  }

  .card.delivered {
    border-left-color: var(--good);
  }

  .card-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.6rem;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.15rem;
    font-weight: 400;
    color: #f4ead6;
  }

  .card-head strong {
    flex: none;
    color: var(--warn);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }

  .note {
    margin: 0;
    color: var(--muted);
    font-size: 0.84rem;
    line-height: 1.38;
  }

  .math {
    margin: 0;
    color: rgb(231 220 198 / 0.75);
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }

  .math .bad {
    color: #f48c74;
    font-weight: 700;
  }

  .actions {
    display: flex;
    gap: 0.45rem;
    margin-top: auto;
    padding-top: 0.35rem;
  }

  .launch,
  .sub {
    padding: 0.34rem 0.8rem;
    border-radius: 3px;
    font: inherit;
    font-size: 0.84rem;
    cursor: pointer;
  }

  .launch {
    border: 1px solid #e8c774;
    background: linear-gradient(180deg, #e5c678, #c49841);
    color: #1c140a;
    font-weight: 700;
  }

  .sub {
    border: 1px solid var(--line-strong);
    background: transparent;
    color: var(--ink);
  }

  .sub:hover {
    border-color: var(--paper);
  }
</style>
