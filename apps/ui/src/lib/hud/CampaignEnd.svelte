<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { Campaign, CityId, LegacyCardDef } from "@repo/game";
  import { onDestroy, untrack } from "svelte";
  import { backOut } from "svelte/easing";
  import { fade, fly, scale } from "svelte/transition";
  import Beacon from "#lib/Beacon.svelte";
  import { ambientMusic } from "#lib/audio/music.ts";
  import { sfxCardFlip } from "#lib/audio/sfx.ts";
  import type { CitySpot, FxKind } from "#lib/board/types.ts";
  import LegacyCard from "#lib/cards/LegacyCard.svelte";
  import { onButton, typing } from "#lib/keys.ts";
  import { LS } from "#lib/storage.ts";
  import { CAST } from "#lib/story/cast.ts";
  import { STORY_SCENES } from "#lib/story/script.ts";
  import { voicePlayer } from "#lib/story/voice.svelte.ts";
  import { buildFinaleData } from "./campaignEnd.ts";
  import CloseButton from "./CloseButton.svelte";
  import FinaleFateMeter from "./FinaleFateMeter.svelte";
  import FinaleTally from "./FinaleTally.svelte";
  import LabGemIcon from "./LabGemIcon.svelte";
  import Portrait from "./Portrait.svelte";
  import { keep } from "./viewState.ts";

  export type FinaleStage = "opening" | "outcome" | "tally" | "epilogue" | "summary";
  type SummaryTab = "year" | "crew" | "cards";

  type Props = {
    campaign: Campaign;
    spectator?: boolean;
    canReset?: boolean;
    /** True when this browser watched December finish live (always plays the ceremony from Act I). */
    live?: boolean;
    /** Optional initial stage override (used by /debug/finale). */
    startStage?: FinaleStage | null;
    onspot: (spots: ReadonlyMap<CityId, CitySpot> | null) => void;
    onpulse: (city: CityId, kind: FxKind) => void;
    onvoicing?: (voicing: boolean) => void;
    onpeek: () => void;
    onbox: () => void;
    onexport: () => void;
    onnew?: () => void;
  };

  let {
    campaign,
    spectator = false,
    canReset = false,
    live = false,
    startStage = null,
    onspot,
    onpulse,
    onvoicing,
    onpeek,
    onbox,
    onexport,
    onnew,
  }: Props = $props();

  const data = $derived(buildFinaleData(campaign));

  const still =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function pickInitialStage(): FinaleStage {
    if (startStage) return startStage;
    if (spectator) return "summary";
    if (live) return "opening";
    if (still) return "summary";
    return LS.get("finaleSeen", "") === data.fingerprint ? "summary" : "opening";
  }

  let stage = $state<FinaleStage>(untrack(pickInitialStage));
  let outcomeBeat = $state(0);
  let tab = $state<SummaryTab>("year");
  let tallyRun = $state(0);
  let hoveredRow = $state<"population" | "sample" | "labs" | "forsaken" | null>(null);
  let inspectedCard = $state<{ card: LegacyCardDef; side: "a" | "b"; caption: string } | null>(
    null,
  );
  let tallyRef = $state<FinaleTally>();
  let beatTimer: ReturnType<typeof setTimeout> | null = null;

  keep(
    "campaign-end",
    () => ({ stage, outcomeBeat, tab }),
    (saved) => {
      stage = saved.stage;
      outcomeBeat = saved.outcomeBeat;
      tab = saved.tab;
    },
  );

  const openingScene = STORY_SCENES["12-05"]!;
  const outcomeScene = $derived(STORY_SCENES[data.outcomeCardId]!);
  const activeOutcomeBeat = $derived(
    outcomeScene.beats[outcomeBeat] ?? outcomeScene.beats[0]!,
  );
  const outcomeLeft = $derived(CAST.mara);
  const outcomeRight = $derived(data.delivered ? CAST.amaya : CAST.tomas);
  const outcomeCard = $derived(data.cards[1]!.card);
  const openingCard = $derived(data.cards[0]!.card);
  const tierCard = $derived(data.cards[3]!.card);

  function clearBeatTimer() {
    if (beatTimer !== null) {
      clearTimeout(beatTimer);
      beatTimer = null;
    }
  }

  function markSeen() {
    if (!spectator) LS.set({ finaleSeen: data.fingerprint });
  }

  function go(next: FinaleStage) {
    clearBeatTimer();
    voicePlayer.stop();
    onspot(null);
    inspectedCard = null;
    hoveredRow = null;
    if (next === "outcome") outcomeBeat = 0;
    if (next === "tally") tallyRun += 1;
    if (next === "summary") markSeen();
    if (!still && (next === "outcome" || next === "epilogue")) sfxCardFlip();
    stage = next;
  }

  function advanceOutcome() {
    clearBeatTimer();
    voicePlayer.stop();
    if (outcomeBeat < outcomeScene.beats.length - 1) {
      outcomeBeat += 1;
    } else {
      go("tally");
    }
  }

  function replayVoice(beatId: string) {
    clearBeatTimer();
    voicePlayer.stop();
    voicePlayer.play(beatId);
  }

  // Tell Game.svelte when narration is speaking so ambient music ducks gracefully under the voices.
  $effect(() => {
    onvoicing?.(stage === "opening" || stage === "outcome" || stage === "epilogue");
  });

  // Trigger stage-appropriate voiceovers and board spotlights for opening, outcome, and epilogue.
  $effect(() => {
    const current = stage;
    const beatIdx = outcomeBeat;
    const delivered = data.delivered;
    const epilogueVoice = data.epilogueVoiceId;
    const scene = outcomeScene;
    clearBeatTimer();

    return untrack(() => {
      if (spectator) return;

      if (current === "opening") {
        onspot(null);
        voicePlayer.play(openingScene.beats[0]!.id);
      } else if (current === "outcome") {
        const beat = scene.beats[beatIdx];
        if (beatIdx === 0) {
          ambientMusic.accent(delivered ? "triumph" : "setback");
          if (delivered) {
            onspot(new Map([["johannesburg" as CityId, { tone: "lab", label: "Sample" }]]));
          }
        }
        if (beat) {
          voicePlayer.play(beat.id, () => {
            if (stage === "outcome" && outcomeBeat === beatIdx && beatIdx < scene.beats.length - 1) {
              beatTimer = setTimeout(() => {
                if (stage === "outcome" && outcomeBeat === beatIdx) outcomeBeat += 1;
              }, 850);
            }
          });
        }
      } else if (current === "epilogue") {
        onspot(null);
        voicePlayer.play(epilogueVoice);
      }
    });
  });

  // In the settled Campaign Dossier, hovering a score row spotlights those exact locations on the live map.
  $effect(() => {
    if (stage !== "summary") return;
    const row = hoveredRow;
    if (!row) {
      onspot(null);
      return;
    }
    const next = new Map<CityId, CitySpot>();
    if (row === "population") {
      for (const group of data.populationGroups) {
        for (const loc of group.cities) {
          next.set(loc.city, { tone: "warn", label: `+${loc.population}` });
        }
      }
    } else if (row === "sample" && data.delivered) {
      next.set("johannesburg" as CityId, { tone: "lab", label: "+100" });
    } else if (row === "labs") {
      for (const lab of data.labs) {
        next.set(lab.city, { tone: "lab", label: "+25" });
      }
    } else if (row === "forsaken") {
      for (const city of data.forsaken) {
        next.set(city.city, { tone: "danger", label: "−5" });
      }
    }
    onspot(next.size ? next : null);
  });

  onDestroy(() => {
    clearBeatTimer();
    voicePlayer.stop();
    onvoicing?.(false);
    onspot(null);
  });

  function onkeydown(event: KeyboardEvent) {
    if (typing(event)) return;
    if (event.key === "Escape" && inspectedCard) {
      event.preventDefault();
      inspectedCard = null;
      return;
    }
    if ((event.key === " " || event.key === "Enter") && !onButton(event)) {
      if (stage === "opening") {
        event.preventDefault();
        go("outcome");
      } else if (stage === "outcome") {
        event.preventDefault();
        advanceOutcome();
      } else if (stage === "tally") {
        event.preventDefault();
        tallyRef?.advance();
      } else if (stage === "epilogue") {
        event.preventDefault();
        go("summary");
      }
    }
  }
</script>

<svelte:window {onkeydown} />

<div
  class="finale-shell"
  class:delivered={data.delivered}
  data-testid="campaign-end"
  data-stage={stage}
  {@attach feedback("Campaign end", () => ({
    stage,
    score: data.breakdown.total,
    delivered: data.delivered,
    bracket: data.bracket,
  }))}
>
  {#if stage === "opening"}
    <section
      class="act-stage opening-stage"
      aria-label="At Last — Campaign Complete"
      in:fade={{ duration: 360 }}
      {@attach feedback("Opening ceremony", () => ({ card: "12-05" }))}
    >
      <div class="act-card-col" in:scale={{ start: 0.92, duration: 420, easing: backOut }}>
        <div class="card-frame">
          <LegacyCard card={openingCard} side="b" size="full" {campaign} />
        </div>
        <span class="scan-hint">Hold O to view original print</span>
      </div>

      <div class="act-copy">
        <span class="kicker">YEAR 71 OF THE FALL · LEGACY CARD 12-05</span>
        <h1>At Last</h1>
        <p class="monologue">“{openingScene.beats[0]!.text}”</p>
        <div class="voice-row">
          <span class="speaker-tag">{CAST.chronicler.name}</span>
          <button
            type="button"
            class="voice-btn"
            onclick={() => replayVoice(openingScene.beats[0]!.id)}
            aria-label="Replay Chronicler narration"
          >
            ↻ Replay voice
          </button>
        </div>

        <div class="act-actions">
          <button
            type="button"
            class="primary-cta"
            onclick={() => go("outcome")}
            data-testid="finale-opening-next"
          >
            Continue <kbd>Space</kbd>
            <Beacon gap="0.18rem" turns={4} />
          </button>
          <button
            type="button"
            class="quiet-btn"
            onclick={() => go("tally")}
            data-testid="finale-skip-tally"
          >
            Jump to score tally
          </button>
          <button
            type="button"
            class="quiet-btn muted"
            onclick={() => go("summary")}
            data-testid="finale-skip-summary"
          >
            Skip to dossier
          </button>
        </div>
      </div>
    </section>
  {:else if stage === "outcome"}
    <section
      class="act-stage outcome-stage"
      aria-label={data.delivered ? "We Are Here to Stay" : "Please Remember Us"}
      in:fade={{ duration: 340 }}
      {@attach feedback("Sample outcome", () => ({
        card: data.outcomeCardId,
        delivered: data.delivered,
        beat: outcomeBeat,
      }))}
    >
      <div class="flanks" aria-hidden="true">
        {#if outcomeLeft.image}
          <img
            class="cutout left"
            class:active={activeOutcomeBeat.speaker === outcomeLeft.id}
            src={outcomeLeft.image}
            alt=""
          />
        {/if}
        {#if outcomeRight.image}
          <img
            class="cutout right"
            class:active={activeOutcomeBeat.speaker === outcomeRight.id}
            src={outcomeRight.image}
            alt=""
          />
        {/if}
      </div>

      <div class="outcome-center">
        <div
          class="outcome-plate"
          class:delivered={data.delivered}
          in:scale={{ start: 0.9, duration: 420, easing: backOut }}
        >
          <span class="plate-kicker">
            {data.delivered
              ? "SAMPLE DELIVERED TO JOHANNESBURG · 12-07"
              : "SAMPLE NOT DELIVERED · 12-06"}
          </span>
          <h1>{data.delivered ? "We Are Here to Stay" : "Please Remember Us"}</h1>
        </div>

        <div class="outcome-body">
          <div class="card-frame small">
            <LegacyCard card={outcomeCard} side="b" size="full" {campaign} />
          </div>

          <div class="dialogue-panel">
            <div class="speaker-head" style:--speaker-color={CAST[activeOutcomeBeat.speaker].accent}>
              <strong>{CAST[activeOutcomeBeat.speaker].name}</strong>
              <span>{CAST[activeOutcomeBeat.speaker].title}</span>
              <span class="beat-dots" aria-hidden="true">
                {#each outcomeScene.beats as _, idx (idx)}
                  <i class:on={idx === outcomeBeat}></i>
                {/each}
              </span>
            </div>

            {#key activeOutcomeBeat.id}
              <p class="dialogue-text" in:fly={{ y: 8, duration: 240 }}>
                “{activeOutcomeBeat.text}”
              </p>
            {/key}

            <div class="dialogue-foot">
              <button
                type="button"
                class="voice-btn"
                onclick={() => replayVoice(activeOutcomeBeat.id)}
                aria-label="Replay character dialogue"
              >
                ↻ Replay voice
              </button>

              <div class="act-actions">
                {#if outcomeBeat < outcomeScene.beats.length - 1}
                  <button
                    type="button"
                    class="primary-cta"
                    onclick={advanceOutcome}
                    data-testid="finale-outcome-next"
                  >
                    Next line <kbd>Space</kbd>
                    <Beacon gap="0.18rem" turns={4} />
                  </button>
                {:else}
                  <button
                    type="button"
                    class="primary-cta"
                    onclick={() => go("tally")}
                    data-testid="finale-begin-tally"
                  >
                    Begin The Final Reckoning <kbd>Space</kbd>
                    <Beacon gap="0.18rem" turns={4} />
                  </button>
                {/if}
                <button
                  type="button"
                  class="quiet-btn muted"
                  onclick={() => go("summary")}
                  data-testid="finale-skip-summary"
                >
                  Skip to dossier
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  {:else if stage === "tally"}
    {#key tallyRun}
      <FinaleTally
        bind:this={tallyRef}
        {data}
        {onspot}
        {onpulse}
        onrevealEpilogue={() => go("epilogue")}
        onskip={() => go("summary")}
      />
    {/key}
  {:else if stage === "epilogue"}
    <section
      class="act-stage epilogue-stage"
      aria-label={`Fate of the World: ${data.epilogueTitle}`}
      in:fade={{ duration: 360 }}
      {@attach feedback("World fate epilogue", () => ({
        card: data.tierCardId,
        bracket: data.bracket,
        score: data.breakdown.total,
      }))}
    >
      <div class="act-card-col" in:scale={{ start: 0.9, duration: 420, easing: backOut }}>
        <div class="card-frame">
          <LegacyCard card={tierCard} side={data.tierCardSide} size="full" {campaign} />
        </div>
        <span class="scan-hint">Card {data.tierCardId} · Hold O for printed original</span>
      </div>

      <div class="epilogue-panel" class:triumphant={data.triumphant}>
        <div class="epi-head">
          <div class="epi-meta">
            <span class="kicker">THE FATE OF YOUR WORLD · {data.bracket.toUpperCase()}</span>
            <h1>{data.epilogueTitle}</h1>
          </div>
          <div class="epi-score">
            <span>FINAL SCORE</span>
            <strong>{data.breakdown.total}</strong>
          </div>
        </div>

        <blockquote class="epi-quote" data-testid="finale-epilogue-text">
          {data.epilogueText}
        </blockquote>

        <div class="voice-row">
          <span class="speaker-tag">{CAST.chronicler.name}</span>
          <button
            type="button"
            class="voice-btn"
            onclick={() => replayVoice(data.epilogueVoiceId)}
            aria-label="Replay epilogue narration"
          >
            ↻ Replay voice
          </button>
        </div>

        <p class="congrats-line">
          <b>Congratulations</b> — you have reached the end of the Legacy deck for Pandemic Legacy:
          Season 2.
        </p>

        <div class="act-actions">
          <button
            type="button"
            class="primary-cta"
            onclick={() => go("summary")}
            data-testid="finale-open-dossier"
          >
            View Campaign Dossier <kbd>Space</kbd>
            <Beacon gap="0.18rem" turns={4} />
          </button>
          <button
            type="button"
            class="quiet-btn"
            onclick={() => go("tally")}
            data-testid="finale-replay-tally"
          >
            Replay tally
          </button>
        </div>
      </div>
    </section>
  {:else}
    <!-- Stage 5: Settled Campaign End Dossier -->
    <section
      class="dossier"
      class:triumphant={data.triumphant}
      aria-label="Campaign Complete — Final Reckoning Dossier"
      data-testid="campaign-dossier"
      in:fade={{ duration: 280 }}
      {@attach feedback("Campaign dossier", () => ({
        score: data.breakdown.total,
        bracket: data.bracket,
        tab,
      }))}
    >
      <header class="dossier-head">
        <div class="dossier-title">
          <div class="badge-row">
            <span class="kicker">YEAR 71 OF THE FALL · CAMPAIGN COMPLETE</span>
            <span class="sample-pill" class:yes={data.delivered} class:no={!data.delivered}>
              {data.delivered ? "Sample Delivered" : "Sample Not Delivered"}
            </span>
          </div>
          <h1>{data.epilogueTitle}</h1>
          <p class="bracket-sub">{data.bracket}</p>
        </div>

        <div class="dossier-score-box" {@attach feedback("Final score", () => data.breakdown.total)}>
          <div class="score-readout">
            <span class="score-kicker">FINAL SCORE</span>
            <strong data-testid="final-score">{data.breakdown.total}</strong>
          </div>
          <div class="head-meter">
            <FinaleFateMeter
              score={data.breakdown.total}
              delivered={data.delivered}
              locked
              compact
            />
          </div>
        </div>
      </header>

      <div class="dossier-body">
        <!-- Left Column: Epilogue + Interactive Final Reckoning Ledger -->
        <div class="left-col">
          <article
            class="epilogue-card"
            {@attach feedback("Epilogue", () => ({ title: data.epilogueTitle, bracket: data.bracket }))}
          >
            <div class="card-top">
              <h2>The Fate of Your World</h2>
              <button
                type="button"
                class="voice-btn compact"
                onclick={() => replayVoice(data.epilogueVoiceId)}
                aria-label="Play epilogue narration"
              >
                ▶ Listen
              </button>
            </div>
            <p data-testid="dossier-epilogue-text">{data.epilogueText}</p>
          </article>

          <section
            class="summary-ledger"
            aria-label="Score breakdown"
            {@attach feedback("Score ledger", () => ({
              total: data.breakdown.total,
              subtotal: data.breakdown.subtotal,
            }))}
          >
            <div class="ledger-head">
              <h2>Final Reckoning Ledger</h2>
              <span class="hover-hint">Hover a row to spotlight on the map</span>
            </div>

            <dl class="score-dl">
              <div class="dl-row">
                <dt>
                  <b>Months won early</b>
                  <small>{data.breakdown.earlyWins.count} × 50</small>
                </dt>
                <dd class="good">+{data.breakdown.earlyWins.points}</dd>
              </div>
              <div class="dl-row">
                <dt>
                  <b>Months won late</b>
                  <small>{data.breakdown.lateWins.count} × 30</small>
                </dt>
                <dd class="good">+{data.breakdown.lateWins.points}</dd>
              </div>
              <div
                class="dl-row interactive"
                class:lit={hoveredRow === "population"}
                role="group"
                onpointerenter={() => (hoveredRow = "population")}
                onpointerleave={() => hoveredRow === "population" && (hoveredRow = null)}
              >
                <dt>
                  <b>World population</b>
                  <small>{data.breakdown.population.locations.length} on-grid locations</small>
                </dt>
                <dd class="good">+{data.breakdown.population.total}</dd>
              </div>
              <div
                class="dl-row"
                class:interactive={data.delivered}
                class:lit={hoveredRow === "sample"}
                role="group"
                onpointerenter={() => data.delivered && (hoveredRow = "sample")}
                onpointerleave={() => hoveredRow === "sample" && (hoveredRow = null)}
              >
                <dt>
                  <b>Sample delivered</b>
                  <small>{data.delivered ? "Johannesburg" : "Not delivered"}</small>
                </dt>
                <dd class:bonus={data.delivered} class:zero={!data.delivered}>
                  {data.delivered ? "+100" : "0"}
                </dd>
              </div>
              <div
                class="dl-row"
                class:interactive={data.labs.length > 0}
                class:lit={hoveredRow === "labs"}
                role="group"
                onpointerenter={() => data.labs.length > 0 && (hoveredRow = "labs")}
                onpointerleave={() => hoveredRow === "labs" && (hoveredRow = null)}
              >
                <dt>
                  <b>Laboratories found</b>
                  <span class="inline-gems">
                    {#each data.labs as lab (lab.city)}
                      <LabGemIcon gem={lab.gem} size="0.88rem" />
                    {/each}
                    <small>{data.labs.length} × 25</small>
                  </span>
                </dt>
                <dd class:bonus={data.labs.length > 0} class:zero={data.labs.length === 0}>
                  {data.breakdown.labs.points > 0 ? `+${data.breakdown.labs.points}` : "0"}
                </dd>
              </div>

              <div class="dl-row subtotal">
                <dt><b>Subtotal</b></dt>
                <dd class="gold">{data.breakdown.subtotal}</dd>
              </div>

              <div
                class="dl-row"
                class:interactive={data.forsaken.length > 0}
                class:lit={hoveredRow === "forsaken"}
                role="group"
                onpointerenter={() => data.forsaken.length > 0 && (hoveredRow = "forsaken")}
                onpointerleave={() => hoveredRow === "forsaken" && (hoveredRow = null)}
              >
                <dt>
                  <b>Forsaken cities</b>
                  <small>{data.forsaken.length} × −5</small>
                </dt>
                <dd class:bad={data.forsaken.length > 0} class:good={data.forsaken.length === 0}>
                  {data.breakdown.forsaken.points < 0
                    ? `−${Math.abs(data.breakdown.forsaken.points)}`
                    : "0"}
                </dd>
              </div>

              <div class="dl-row grand">
                <dt><b>Grand Total</b></dt>
                <dd class="gold">{data.breakdown.total}</dd>
              </div>
            </dl>
          </section>
        </div>

        <!-- Right Column: Tabbed Campaign Keepsake -->
        <div
          class="right-col"
          {@attach feedback("Campaign keepsake", () => ({ tab, games: data.stats.gamesPlayed }))}
        >
          <div class="tabs" role="tablist" aria-label="Campaign archive">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "year"}
              class:on={tab === "year"}
              onclick={() => (tab = "year")}
              data-testid="dossier-tab-year"
            >
              The Year
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "crew"}
              class:on={tab === "crew"}
              onclick={() => (tab = "crew")}
              data-testid="dossier-tab-crew"
            >
              The Crew ({data.crew.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "cards"}
              class:on={tab === "cards"}
              onclick={() => (tab = "cards")}
              data-testid="dossier-tab-cards"
            >
              Finale Cards
            </button>
          </div>

          <div class="tab-panel" role="tabpanel">
            {#if tab === "year"}
              <div class="year-grid">
                {#each data.months as entry (entry.month)}
                  <div class="month-tile {entry.outcome}" data-month={entry.month}>
                    <div class="mt-head">
                      <strong>{entry.short}</strong>
                      <span class="mt-pts">
                        {entry.points > 0
                          ? `+${entry.points}`
                          : entry.outcome === "lost"
                            ? "Lost"
                            : "—"}
                      </span>
                    </div>
                    <span class="mt-label">
                      {#if entry.outcome === "early"}
                        Early win
                      {:else if entry.outcome === "late"}
                        Late win
                      {:else if entry.outcome === "lost"}
                        Missed
                      {:else}
                        Unplayed
                      {/if}
                    </span>
                    {#if entry.turns > 0 || entry.deaths > 0}
                      <span class="mt-meta">
                        {#if entry.turns > 0}{entry.turns}t{/if}
                        {#if entry.deaths > 0} · {entry.deaths} fallen{/if}
                      </span>
                    {/if}
                  </div>
                {/each}
              </div>

              <div class="stats-grid" aria-label="Campaign totals">
                <div class="stat">
                  <b>{data.stats.wins}–{data.stats.losses}</b>
                  <span>Win–Loss</span>
                </div>
                <div class="stat">
                  <b>{data.stats.gridCities}</b>
                  <span>Grid cities</span>
                </div>
                <div class="stat">
                  <b>{data.stats.regionsCharted}/{data.stats.totalRegions}</b>
                  <span>Regions</span>
                </div>
                <div class="stat">
                  <b>{data.stats.permanentStructures}</b>
                  <span>Permanent</span>
                </div>
                {#if data.stats.turns > 0}
                  <div class="stat">
                    <b>{data.stats.turns}</b>
                    <span>Turns</span>
                  </div>
                  <div class="stat">
                    <b>{data.stats.incidents}</b>
                    <span>Incidents</span>
                  </div>
                  <div class="stat">
                    <b>{data.stats.epidemics}</b>
                    <span>Epidemics</span>
                  </div>
                {/if}
                <div class="stat" class:warn={data.stats.fallen > 0}>
                  <b>{data.stats.fallen}</b>
                  <span>Fallen</span>
                </div>
              </div>
            {:else if tab === "crew"}
              <div class="crew-list">
                {#each data.crew as member (member.character.id)}
                  <article
                    class="crew-card"
                    class:fallen={member.character.dead}
                    {@attach feedback("Crew member", () => ({
                      name: member.character.name,
                      job: member.jobName,
                      dead: member.character.dead,
                    }))}
                  >
                    <div class="crew-face">
                      <Portrait
                        portrait={member.character.portrait}
                        color={member.character.dead ? "#585049" : "#b89552"}
                        job={member.character.job}
                        dead={member.character.dead}
                      />
                    </div>
                    <div class="crew-info">
                      <div class="crew-head">
                        <strong>{member.character.name}</strong>
                        <span class="crew-job">{member.jobName}</span>
                        {#if member.character.dead}
                          <span class="fallen-tag">
                            Fallen{member.diedAtName ? ` · ${member.diedAtName}` : ""}
                          </span>
                        {/if}
                      </div>
                      <p class="crew-meta">
                        {member.games} game{member.games === 1 ? "" : "s"}
                        {#if member.games > 0} · {member.wins} won{/if}
                      </p>
                      {#if member.abilities.length || member.scars.length}
                        <div class="crew-traits">
                          {#each member.abilities as ability (ability)}
                            <span class="trait good">{ability}</span>
                          {/each}
                          {#each member.scars as scar (scar)}
                            <span class="trait bad">{scar}</span>
                          {/each}
                        </div>
                      {/if}
                    </div>
                  </article>
                {/each}
              </div>
            {:else}
              <p class="cards-hint">
                Click any closing Legacy card to inspect it full-size. Hold <b>O</b> for the printed
                original.
              </p>
              <div class="cards-gallery">
                {#each data.cards as entry (entry.card.id)}
                  <button
                    type="button"
                    class="gallery-card"
                    onclick={() => (inspectedCard = entry)}
                    aria-label={`Inspect Legacy card ${entry.card.id}: ${entry.caption}`}
                    {@attach feedback("Finale card", () => ({
                      id: entry.card.id,
                      caption: entry.caption,
                    }))}
                  >
                    <span class="thumb-wrap">
                      <LegacyCard card={entry.card} side={entry.side} size="thumb" {campaign} />
                    </span>
                    <b>{entry.card.id}</b>
                    <span>{entry.caption}</span>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        </div>
      </div>

      <footer class="dossier-foot" {@attach feedback("Dossier actions", () => ({ canReset }))}>
        <div class="foot-left">
          <button
            type="button"
            class="primary-cta compact"
            onclick={() => go("tally")}
            data-testid="replay-tally"
          >
            ↻ Replay Final Reckoning
          </button>
          <button
            type="button"
            class="quiet-btn"
            onclick={() => go("opening")}
            data-testid="replay-full-finale"
          >
            Replay Full Finale
          </button>
        </div>

        <div class="foot-right">
          <button type="button" class="quiet-btn" onclick={onpeek} data-testid="dossier-show-board">
            Show board
          </button>
          <button type="button" class="quiet-btn" onclick={onbox} data-testid="dossier-open-box">
            Box &amp; Logbook
          </button>
          <button type="button" class="quiet-btn" onclick={onexport} data-testid="dossier-export">
            Export save
          </button>
          {#if canReset && onnew}
            <button type="button" class="quiet-btn danger" onclick={onnew} data-testid="dossier-new">
              New campaign
            </button>
          {/if}
        </div>
      </footer>
    </section>

    {#if inspectedCard}
      <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
      <div
        class="card-zoom"
        role="dialog"
        aria-modal="true"
        aria-label={`Legacy card ${inspectedCard.card.id}: ${inspectedCard.caption}`}
        tabindex="-1"
        onclick={(event) => event.target === event.currentTarget && (inspectedCard = null)}
        transition:fade={{ duration: 160 }}
      >
        <div class="zoom-inner" in:scale={{ start: 0.92, duration: 220, easing: backOut }}>
          <div class="zoom-head">
            <span>{inspectedCard.card.id} · {inspectedCard.caption}</span>
            <CloseButton label="Close card preview" onclick={() => (inspectedCard = null)} />
          </div>
          <LegacyCard
            card={inspectedCard.card}
            side={inspectedCard.side}
            size="full"
            {campaign}
          />
          <span class="scan-hint">Hold O to view printed original</span>
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  .finale-shell {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    padding: 0.7rem 1.1rem;
    box-sizing: border-box;
    overflow: hidden;
    color: var(--ink);
  }

  /* === Shared ceremony typography & buttons === */
  .kicker {
    display: block;
    color: var(--warn);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .primary-cta {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.55rem 1.2rem;
    border: 1px solid #e8c774;
    border-radius: 3px;
    background: linear-gradient(180deg, #e5c678, #c49841);
    color: #1c140a;
    font: inherit;
    font-size: 0.92rem;
    font-weight: 700;
    cursor: pointer;
    transition: transform 150ms ease, filter 150ms ease;
  }

  .primary-cta.compact {
    padding: 0.42rem 0.95rem;
    font-size: 0.84rem;
  }

  .primary-cta:hover,
  .primary-cta:focus-visible {
    transform: translateY(-1px);
    filter: brightness(1.06);
    outline: none;
  }

  .primary-cta kbd {
    padding: 0.04rem 0.34rem;
    border: 1px solid rgb(28 20 10 / 0.35);
    border-radius: 2px;
    font-family: inherit;
    font-size: 0.7rem;
  }

  .quiet-btn {
    padding: 0.42rem 0.85rem;
    border: 1px solid var(--line-strong);
    border-radius: 3px;
    background: rgb(255 248 232 / 0.04);
    color: var(--ink);
    font: inherit;
    font-size: 0.84rem;
    cursor: pointer;
    transition:
      border-color 140ms ease,
      background-color 140ms ease,
      color 140ms ease;
  }

  .quiet-btn:hover,
  .quiet-btn:focus-visible {
    border-color: var(--paper);
    background: rgb(255 248 232 / 0.1);
    outline: none;
  }

  .quiet-btn.muted {
    border-color: var(--line);
    color: var(--muted);
  }

  .quiet-btn.danger:hover,
  .quiet-btn.danger:focus-visible {
    border-color: var(--danger);
    color: #ff9c86;
  }

  .voice-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .speaker-tag {
    color: var(--warn);
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .voice-btn {
    padding: 0.22rem 0.62rem;
    border: 1px solid rgb(226 195 106 / 0.35);
    border-radius: 999px;
    background: rgb(226 195 106 / 0.08);
    color: #f0ddb2;
    font: inherit;
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      border-color 140ms ease,
      background-color 140ms ease;
  }

  .voice-btn:hover,
  .voice-btn:focus-visible {
    border-color: #e8c774;
    background: rgb(226 195 106 / 0.18);
    outline: none;
  }

  .voice-btn.compact {
    padding: 0.16rem 0.55rem;
    font-size: 0.74rem;
  }

  .act-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
  }

  .card-frame {
    display: inline-flex;
    border-radius: 7px;
    box-shadow: 0 1.4rem 3.5rem rgb(0 0 0 / 0.72);
  }

  .card-frame.small :global(.legacy-card) {
    font-size: 0.82rem;
  }

  .scan-hint {
    color: var(--muted);
    font-size: 0.74rem;
    text-align: center;
  }

  /* === Stage 1 (Opening) & Stage 4 (Epilogue) === */
  .opening-stage,
  .epilogue-stage {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 1.6rem;
    width: min(58rem, calc(100vw - 2.6rem));
    max-height: 100%;
    padding: 1.4rem 1.75rem;
    border: 1px solid rgb(226 195 106 / 0.32);
    border-radius: 5px;
    background: linear-gradient(160deg, rgb(28 24 19 / 0.96), rgb(16 13 10 / 0.97));
    box-shadow: 0 2rem 5rem rgb(0 0 0 / 0.75);
    overflow: auto;
  }

  .act-card-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
  }

  .act-copy,
  .epilogue-panel {
    display: flex;
    flex-direction: column;
    gap: 0.95rem;
    min-width: 0;
  }

  .act-copy h1,
  .epilogue-panel h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(2.1rem, 3.2vw, 2.8rem);
    font-weight: 400;
    line-height: 1.05;
    color: #fff3d6;
  }

  .monologue {
    margin: 0;
    padding: 0.85rem 1.05rem;
    border-left: 3px solid var(--warn);
    background: rgb(255 244 214 / 0.04);
    font-family: var(--font-display);
    font-size: 1.25rem;
    line-height: 1.48;
    color: #f3e6cc;
  }

  .epi-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
  }

  .epi-score {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    padding: 0.35rem 0.75rem;
    border: 1px solid rgb(226 195 106 / 0.45);
    border-radius: 4px;
    background: rgb(42 32 16 / 0.65);
  }

  .epi-score span {
    color: var(--warn);
    font-size: 0.64rem;
    font-weight: 700;
    letter-spacing: 0.12em;
  }

  .epi-score strong {
    font-family: var(--font-display);
    font-size: 2.15rem;
    font-weight: 400;
    line-height: 1;
    color: #fff3d2;
  }

  .epi-quote {
    margin: 0;
    padding: 0.95rem 1.15rem;
    border-left: 3px solid var(--danger);
    border-radius: 2px;
    background: rgb(255 244 214 / 0.045);
    font-size: 1.03rem;
    line-height: 1.56;
    color: #f5ead4;
  }

  .epilogue-panel.triumphant .epi-quote {
    border-left-color: var(--good);
  }

  .congrats-line {
    margin: 0;
    color: var(--muted);
    font-size: 0.84rem;
  }

  .congrats-line b {
    color: #f0ddb2;
  }

  /* === Stage 2 (Outcome — 12-06 / 12-07 with Cast Cutouts) === */
  .outcome-stage {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
  }

  .flanks {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
  }

  .cutout {
    position: absolute;
    bottom: -1rem;
    height: min(78vh, 38rem);
    max-width: 28vw;
    object-fit: contain;
    opacity: 0.35;
    filter: brightness(0.68) saturate(0.75);
    transition:
      opacity 300ms ease,
      transform 320ms ease,
      filter 300ms ease;
  }

  .cutout.left {
    left: 1vw;
    transform: translateX(-0.5rem);
  }

  .cutout.right {
    right: 1vw;
    transform: translateX(0.5rem);
  }

  .cutout.active {
    opacity: 0.95;
    filter: brightness(1) saturate(1);
    transform: translateX(0) scale(1.03);
  }

  .outcome-center {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.85rem;
    width: min(52rem, calc(100vw - 3.6rem));
    max-height: 100%;
  }

  .outcome-plate {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.16rem;
    padding: 0.62rem 1.9rem 0.72rem;
    border: 1px solid rgb(207 91 62 / 0.55);
    border-radius: 4px;
    background: linear-gradient(180deg, rgb(48 19 16 / 0.94), rgb(24 12 10 / 0.96));
    box-shadow: 0 1.4rem 3.5rem rgb(0 0 0 / 0.72);
    text-align: center;
  }

  .outcome-plate.delivered {
    border-color: rgb(141 181 156 / 0.6);
    background: linear-gradient(180deg, rgb(22 46 36 / 0.94), rgb(14 24 20 / 0.96));
  }

  .plate-kicker {
    color: #f3a18d;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }

  .outcome-plate.delivered .plate-kicker {
    color: #9fe0be;
  }

  .outcome-plate h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(2rem, 3.6vw, 3rem);
    font-weight: 400;
    line-height: 1.04;
    color: #fff4d8;
  }

  .outcome-body {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 1.15rem;
    width: 100%;
    padding: 1rem 1.25rem;
    border: 1px solid rgb(226 195 106 / 0.28);
    border-radius: 5px;
    background: linear-gradient(165deg, rgb(27 23 18 / 0.95), rgb(16 14 11 / 0.96));
    box-shadow: 0 1.6rem 4rem rgb(0 0 0 / 0.74);
  }

  .dialogue-panel {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    min-width: 0;
  }

  .speaker-head {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.2rem 0.65rem;
    padding-bottom: 0.45rem;
    border-bottom: 1px solid rgb(231 220 198 / 0.14);
  }

  .speaker-head strong {
    color: var(--speaker-color, #e8c774);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 400;
  }

  .speaker-head span {
    color: var(--muted);
    font-size: 0.8rem;
  }

  .beat-dots {
    display: inline-flex;
    gap: 0.3rem;
    margin-left: auto;
  }

  .beat-dots i {
    width: 0.44rem;
    height: 0.44rem;
    border-radius: 50%;
    background: rgb(231 220 198 / 0.25);
  }

  .beat-dots i.on {
    background: #e8c774;
  }

  .dialogue-text {
    margin: 0;
    font-size: 1.05rem;
    line-height: 1.54;
    color: #f4ead6;
  }

  .dialogue-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding-top: 0.3rem;
  }

  /* === Stage 5 (Settled Campaign Dossier) === */
  .dossier {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    width: min(74rem, calc(100vw - 2.4rem));
    height: min(44rem, 100%);
    max-height: 100%;
    padding: 0.9rem 1.2rem 0.78rem;
    border: 1px solid rgb(226 195 106 / 0.32);
    border-radius: 5px;
    background: linear-gradient(165deg, rgb(28 24 19 / 0.96), rgb(16 14 11 / 0.97));
    box-shadow:
      0 2rem 5rem rgb(0 0 0 / 0.74),
      inset 0 1px 0 rgb(255 240 200 / 0.08);
    overflow: hidden;
  }

  .dossier-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(24rem, 31rem);
    align-items: center;
    gap: 1rem;
    padding-bottom: 0.58rem;
    border-bottom: 1px solid rgb(231 220 198 / 0.14);
    flex: none;
  }

  .badge-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.55rem;
  }

  .sample-pill {
    padding: 0.08rem 0.52rem;
    border: 1px solid transparent;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .sample-pill.yes {
    border-color: rgb(141 181 156 / 0.55);
    background: rgb(61 107 85 / 0.28);
    color: #a6e4c1;
  }

  .sample-pill.no {
    border-color: rgb(207 91 62 / 0.5);
    background: rgb(125 40 28 / 0.28);
    color: #f3a18d;
  }

  .dossier-title h1 {
    margin: 0.1rem 0 0;
    font-family: var(--font-display);
    font-size: clamp(1.5rem, 2.2vw, 2.05rem);
    font-weight: 400;
    line-height: 1.05;
    color: #fff4d8;
  }

  .bracket-sub {
    margin: 0.12rem 0 0;
    color: var(--muted);
    font-size: 0.82rem;
  }

  .dossier-score-box {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 0.8rem;
    padding: 0.42rem 0.72rem;
    border: 1px solid rgb(226 195 106 / 0.34);
    border-radius: 4px;
    background: rgb(14 11 8 / 0.76);
  }

  .score-readout {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    padding-right: 0.72rem;
    border-right: 1px solid rgb(231 220 198 / 0.14);
  }

  .score-kicker {
    color: var(--warn);
    font-size: 0.6rem;
    font-weight: 700;
    letter-spacing: 0.13em;
  }

  .score-readout strong {
    font-family: var(--font-display);
    font-size: 2.15rem;
    font-weight: 400;
    line-height: 0.95;
    color: #fff3cf;
    font-variant-numeric: tabular-nums;
  }

  .dossier-body {
    display: grid;
    grid-template-columns: minmax(0, 1.04fr) minmax(0, 1fr);
    gap: 0.95rem;
    flex: 1 1 0;
    min-height: 0;
  }

  .left-col,
  .right-col {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    min-height: 0;
  }

  .epilogue-card {
    padding: 0.56rem 0.82rem;
    border: 1px solid rgb(231 220 198 / 0.14);
    border-left: 3px solid var(--danger);
    border-radius: 3px;
    background: rgb(15 13 10 / 0.62);
    flex: none;
  }

  .dossier.triumphant .epilogue-card {
    border-left-color: var(--good);
  }

  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.24rem;
  }

  .card-top h2,
  .ledger-head h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1rem;
    font-weight: 400;
    color: #f3e8d2;
  }

  .epilogue-card p {
    margin: 0;
    font-size: 0.81rem;
    line-height: 1.42;
    color: #e9dec7;
  }

  .summary-ledger {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.52rem 0.82rem;
    border: 1px solid rgb(231 220 198 / 0.14);
    border-radius: 3px;
    background: rgb(15 13 10 / 0.62);
    flex: 1 1 0;
    min-height: 0;
    overflow: auto;
  }

  .ledger-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .hover-hint {
    color: var(--muted);
    font-size: 0.71rem;
  }

  .score-dl {
    display: flex;
    flex-direction: column;
    gap: 0.06rem;
    margin: 0;
  }

  .dl-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.16rem 0.4rem;
    margin-inline: -0.4rem;
    border-radius: 3px;
    transition: background-color 140ms ease;
  }

  .dl-row.interactive {
    cursor: default;
  }

  .dl-row.interactive.lit {
    background: rgb(226 195 106 / 0.12);
  }

  .dl-row.subtotal {
    margin-top: 0.1rem;
    padding-top: 0.24rem;
    border-top: 1px solid rgb(231 220 198 / 0.16);
  }

  .dl-row.grand {
    margin-top: 0.08rem;
    padding-top: 0.26rem;
    border-top: 1px double rgb(226 195 106 / 0.45);
  }

  .dl-row dt {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.15rem 0.48rem;
  }

  .dl-row dt b {
    font-weight: 600;
    color: #efe4ce;
    font-size: 0.84rem;
  }

  .dl-row dt small {
    color: var(--muted);
    font-size: 0.73rem;
  }

  .inline-gems {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
  }

  .dl-row dd {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.1rem;
    font-variant-numeric: tabular-nums;
  }

  .dl-row.grand dd {
    font-size: 1.36rem;
  }

  .dl-row dd.good {
    color: #9dd4b2;
  }

  .dl-row dd.bonus,
  .dl-row dd.gold {
    color: #f5d882;
  }

  .dl-row dd.bad {
    color: #f48c74;
  }

  .dl-row dd.zero {
    color: var(--muted);
  }

  /* Right column tabs */
  .tabs {
    display: flex;
    gap: 0.35rem;
    flex: none;
  }

  .tabs button {
    padding: 0.36rem 0.85rem;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: rgb(15 13 10 / 0.5);
    color: var(--muted);
    font: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      border-color 140ms ease,
      color 140ms ease,
      background-color 140ms ease;
  }

  .tabs button:hover,
  .tabs button:focus-visible {
    border-color: var(--line-strong);
    color: var(--ink);
    outline: none;
  }

  .tabs button.on {
    border-color: rgb(226 195 106 / 0.58);
    background: rgb(226 195 106 / 0.14);
    color: #fff2ce;
  }

  .tab-panel {
    display: flex;
    flex-direction: column;
    gap: 0.52rem;
    flex: 1 1 0;
    min-height: 0;
    padding: 0.6rem 0.75rem;
    border: 1px solid rgb(231 220 198 / 0.14);
    border-radius: 3px;
    background: rgb(15 13 10 / 0.62);
    overflow: auto;
  }

  .year-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.34rem;
  }

  .month-tile {
    display: flex;
    flex-direction: column;
    gap: 0.06rem;
    padding: 0.32rem 0.46rem;
    border: 1px solid rgb(231 220 198 / 0.12);
    border-left: 3px solid rgb(231 220 198 / 0.25);
    border-radius: 3px;
    background: rgb(24 20 16 / 0.85);
  }

  .month-tile.early {
    border-left-color: var(--good);
  }

  .month-tile.late {
    border-left-color: var(--warn);
  }

  .month-tile.lost {
    border-left-color: var(--danger);
  }

  .mt-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.3rem;
  }

  .mt-head strong {
    font-family: var(--font-display);
    font-size: 1rem;
    font-weight: 400;
    color: #f3e7cf;
  }

  .mt-pts {
    font-size: 0.8rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .month-tile.early .mt-pts {
    color: #9fe0be;
  }

  .month-tile.late .mt-pts {
    color: #f3d284;
  }

  .month-tile.lost .mt-pts {
    color: #f18d76;
  }

  .mt-label {
    color: var(--muted);
    font-size: 0.74rem;
  }

  .mt-meta {
    color: rgb(231 220 198 / 0.55);
    font-size: 0.69rem;
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.34rem;
    margin-top: auto;
  }

  .stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0.34rem 0.28rem;
    border: 1px solid rgb(231 220 198 / 0.1);
    border-radius: 3px;
    background: rgb(11 9 7 / 0.58);
    text-align: center;
  }

  .stat b {
    font-family: var(--font-display);
    font-size: 1.14rem;
    font-weight: 400;
    color: #f5ebd5;
    font-variant-numeric: tabular-nums;
  }

  .stat.warn b {
    color: #f48c74;
  }

  .stat span {
    color: var(--muted);
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .crew-list {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .crew-card {
    display: grid;
    grid-template-columns: 3rem minmax(0, 1fr);
    align-items: center;
    gap: 0.7rem;
    padding: 0.46rem 0.62rem;
    border: 1px solid rgb(231 220 198 / 0.14);
    border-radius: 3px;
    background: rgb(24 20 16 / 0.82);
  }

  .crew-card.fallen {
    border-color: rgb(207 91 62 / 0.35);
    background: rgb(32 18 16 / 0.78);
  }

  .crew-face {
    position: relative;
    width: 3rem;
    height: 3rem;
    border: 1px solid rgb(231 220 198 / 0.22);
    border-radius: 50%;
    overflow: hidden;
  }

  .crew-info {
    display: flex;
    flex-direction: column;
    gap: 0.16rem;
    min-width: 0;
  }

  .crew-head {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.2rem 0.5rem;
  }

  .crew-head strong {
    font-family: var(--font-display);
    font-size: 1.12rem;
    font-weight: 400;
    color: #f6ecd7;
  }

  .crew-job {
    color: var(--warn);
    font-size: 0.78rem;
  }

  .fallen-tag {
    margin-left: auto;
    padding: 0.05rem 0.42rem;
    border: 1px solid rgb(207 91 62 / 0.48);
    border-radius: 2px;
    background: rgb(125 38 26 / 0.35);
    color: #f5a08c;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .crew-meta {
    margin: 0;
    color: var(--muted);
    font-size: 0.78rem;
  }

  .crew-traits {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin-top: 0.12rem;
  }

  .trait {
    padding: 0.06rem 0.38rem;
    border-radius: 2px;
    font-size: 0.72rem;
  }

  .trait.good {
    border: 1px solid rgb(141 181 156 / 0.35);
    background: rgb(61 107 85 / 0.22);
    color: #b4e4c9;
  }

  .trait.bad {
    border: 1px solid rgb(207 91 62 / 0.38);
    background: rgb(125 40 28 / 0.24);
    color: #f3a694;
  }

  .cards-hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.78rem;
  }

  .cards-gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7.8rem, 1fr));
    gap: 0.55rem;
  }

  .gallery-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.28rem;
    padding: 0.5rem 0.4rem;
    border: 1px solid rgb(231 220 198 / 0.14);
    border-radius: 4px;
    background: rgb(24 20 16 / 0.78);
    color: var(--ink);
    font: inherit;
    text-align: center;
    cursor: pointer;
    transition:
      border-color 150ms ease,
      transform 160ms ease;
  }

  .gallery-card:hover,
  .gallery-card:focus-visible {
    border-color: #e8c774;
    transform: translateY(-2px);
    outline: none;
  }

  .thumb-wrap {
    display: inline-flex;
    pointer-events: none;
  }

  .gallery-card b {
    color: var(--warn);
    font-size: 0.72rem;
    letter-spacing: 0.05em;
  }

  .gallery-card span:last-child {
    color: var(--muted);
    font-size: 0.72rem;
    line-height: 1.25;
  }

  /* Footer */
  .dossier-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.55rem;
    padding-top: 0.52rem;
    border-top: 1px solid rgb(231 220 198 / 0.14);
    flex: none;
  }

  .foot-left,
  .foot-right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }

  /* Full-size Legacy card lightbox inside dossier */
  .card-zoom {
    position: absolute;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: rgb(10 8 6 / 0.82);
  }

  .zoom-inner {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.65rem;
    padding: 1rem 1.25rem;
    border: 1px solid rgb(226 195 106 / 0.4);
    border-radius: 5px;
    background: #181410;
    box-shadow: 0 2rem 5rem rgb(0 0 0 / 0.85);
  }

  .zoom-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    width: 100%;
    color: #f3e8d2;
    font-family: var(--font-display);
    font-size: 1.1rem;
  }

  @media (max-width: 820px) {
    .finale-shell {
      padding: 0.5rem;
    }

    .opening-stage,
    .epilogue-stage,
    .outcome-body {
      grid-template-columns: minmax(0, 1fr);
      width: calc(100vw - 1rem);
      padding: 1rem;
      gap: 1rem;
      overflow-y: auto;
    }

    .flanks {
      display: none;
    }

    .outcome-center {
      width: calc(100vw - 1rem);
      overflow-y: auto;
    }

    .dossier {
      width: calc(100vw - 1rem);
      height: 100%;
      padding: 0.72rem 0.78rem;
      overflow-y: auto;
    }

    .dossier-head {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.65rem;
    }

    .dossier-score-box {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.45rem;
    }

    .score-readout {
      flex-direction: row;
      align-items: baseline;
      justify-content: space-between;
      padding-right: 0;
      padding-bottom: 0.35rem;
      border-right: none;
      border-bottom: 1px solid rgb(231 220 198 / 0.14);
    }

    .dossier-body {
      grid-template-columns: minmax(0, 1fr);
      flex: none;
    }

    .summary-ledger,
    .tab-panel {
      flex: none;
      overflow: visible;
    }

    .year-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .stats-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
