<script lang="ts">
  import { touchAvailable } from "#lib/input.ts";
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
  import { isOnButton as onButton, isTyping as typing } from "@stefan.inc/boardgame-engine/browser";
  import { CloseButton, keepViewState as keep } from "@stefan.inc/boardgame-engine/svelte";
  import { LS } from "#lib/storage.ts";
  import { CAST, type SpeakerId } from "#lib/story/cast.ts";
  import { STORY_SCENES } from "#lib/story/script.ts";
  import { voicePlayer } from "#lib/story/voice.svelte.ts";
  import { buildFinaleData } from "./campaignEnd.ts";
  import FinaleTally from "./FinaleTally.svelte";
  import Portrait from "./Portrait.svelte";

  export type FinaleStage = "story" | "tally" | "epilogue";
  type KeepsakeTab = "year" | "crew" | "cards";
  type StoryLine = {
    id: string;
    speaker: SpeakerId;
    text: string;
    phase: "atLast" | "outcome";
  };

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
    if (spectator || still) return "epilogue";
    if (live) return "story";
    return LS.get("finaleSeen", "") === data.fingerprint ? "epilogue" : "story";
  }

  const initialStage = untrack(pickInitialStage);
  let stage = $state<FinaleStage>(initialStage);
  let storyBeat = $state(0);
  let tab = $state<KeepsakeTab>("year");
  let tallyRun = $state(0);
  let tallyInstant = $state(false);
  let tallyRevisit = $state(false);
  let playEpoch = $state(0);
  // Only voice the epilogue automatically when arriving fresh from the tally (or explicitly launched at epilogue in debug).
  let epiloguePendingVoice = $state(
    untrack(() => !spectator && (startStage === "epilogue" || initialStage !== "epilogue")),
  );
  let inspectedCard = $state<{ card: LegacyCardDef; side: "a" | "b"; caption: string } | null>(
    null,
  );
  let tallyRef = $state<FinaleTally>();
  let beatTimer: ReturnType<typeof setTimeout> | null = null;
  let lastVoicedKey = "";

  keep(
    "campaign-end",
    () => ({ stage, storyBeat, tab }),
    (saved) => {
      if (saved.stage === "story" || saved.stage === "tally" || saved.stage === "epilogue")
        stage = saved.stage;
      if (typeof saved.storyBeat === "number") storyBeat = saved.storyBeat;
      if (saved.tab === "year" || saved.tab === "crew" || saved.tab === "cards") tab = saved.tab;
    },
  );

  const storyLines = $derived.by((): StoryLine[] => {
    const opening = STORY_SCENES["12-05"]!.beats[0]!;
    const outcome = STORY_SCENES[data.outcomeCardId]!.beats;
    return [
      { id: opening.id, speaker: opening.speaker, text: opening.text, phase: "atLast" },
      ...outcome.map((beat) => ({
        id: beat.id,
        speaker: beat.speaker,
        text: beat.text,
        phase: "outcome" as const,
      })),
    ];
  });

  const activeLine = $derived(storyLines[storyBeat] ?? storyLines[0]!);
  const outcomeLeft = $derived(CAST.mara);
  const outcomeRight = $derived(data.delivered ? CAST.amaya : CAST.tomas);
  const isFinalStoryBeat = $derived(storyBeat >= storyLines.length - 1);

  function clearBeatTimer() {
    if (beatTimer !== null) {
      clearTimeout(beatTimer);
      beatTimer = null;
    }
  }

  function markSeen() {
    if (!spectator) LS.set({ finaleSeen: data.fingerprint });
  }

  function openTally(instant = false, revisit = false) {
    clearBeatTimer();
    voicePlayer.stop();
    onspot(null);
    inspectedCard = null;
    tallyInstant = instant;
    tallyRevisit = revisit;
    tallyRun += 1;
    stage = "tally";
  }

  function enterEpilogue() {
    clearBeatTimer();
    voicePlayer.stop();
    onspot(null);
    inspectedCard = null;
    const returningFromBreakdown = tallyRevisit;
    tallyRevisit = false;
    tallyInstant = false;
    if (!returningFromBreakdown && !still) sfxCardFlip();
    markSeen();
    stage = "epilogue";
  }

  function replayFinale() {
    clearBeatTimer();
    voicePlayer.stop();
    onspot(null);
    inspectedCard = null;
    storyBeat = 0;
    tallyInstant = false;
    tallyRevisit = false;
    epiloguePendingVoice = !spectator;
    lastVoicedKey = "";
    playEpoch += 1;
    stage = "story";
  }

  function selectStoryBeat(index: number) {
    clearBeatTimer();
    voicePlayer.stop();
    lastVoicedKey = "";
    storyBeat = Math.max(0, Math.min(storyLines.length - 1, index));
    playEpoch += 1;
  }

  function advanceStory() {
    clearBeatTimer();
    voicePlayer.stop();
    if (storyBeat < storyLines.length - 1) {
      storyBeat += 1;
    } else {
      openTally(false, false);
    }
  }

  function replayVoice(beatId: string) {
    clearBeatTimer();
    voicePlayer.stop();
    voicePlayer.play(beatId);
  }

  // Duck ambient music while narration is actively speaking, then let it swell back once the ending settles.
  $effect(() => {
    const voicing =
      stage === "story" ||
      (stage === "epilogue" && voicePlayer.playingId === data.epilogueVoiceId);
    onvoicing?.(voicing);
  });

  // Trigger each voice clip strictly once per stage/beat transition; never tracks `campaign` or `data` references.
  $effect(() => {
    const current = stage;
    const beatIdx = storyBeat;
    const epoch = playEpoch;
    const shouldVoiceEpilogue = epiloguePendingVoice;
    clearBeatTimer();

    untrack(() => {
      if (spectator) return;

      if (current === "story") {
        const key = `${epoch}:story:${beatIdx}`;
        if (key === lastVoicedKey) return;
        lastVoicedKey = key;

        const lines = storyLines;
        const line = lines[beatIdx];
        if (!line) return;

        if (beatIdx === 0) {
          onspot(null);
        } else if (beatIdx === 1) {
          ambientMusic.accent(data.delivered ? "triumph" : "setback");
          if (data.delivered) {
            onspot(new Map([["johannesburg" as CityId, { tone: "lab", label: "Sample" }]]));
          }
        }

        voicePlayer.play(line.id, () => {
          if (stage === "story" && storyBeat === beatIdx && beatIdx < lines.length - 1) {
            beatTimer = setTimeout(() => {
              if (stage === "story" && storyBeat === beatIdx) storyBeat += 1;
            }, 700);
          }
        });
      } else if (current === "epilogue") {
        onspot(null);
        markSeen();
        if (!shouldVoiceEpilogue) return;
        const key = `${epoch}:epilogue`;
        if (key === lastVoicedKey) return;
        lastVoicedKey = key;
        epiloguePendingVoice = false;
        voicePlayer.play(data.epilogueVoiceId);
      }
    });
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
      if (stage === "story") {
        event.preventDefault();
        advanceStory();
      } else if (stage === "tally") {
        event.preventDefault();
        tallyRef?.advance();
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
  {#if stage === "story"}
    <section
      class="story-stage"
      aria-label={activeLine.phase === "atLast"
        ? "At Last — Campaign Complete"
        : data.delivered
          ? "We Are Here to Stay"
          : "Please Remember Us"}
      in:fade={{ duration: 340 }}
      {@attach feedback("Finale story", () => ({
        beat: storyBeat,
        delivered: data.delivered,
        line: activeLine.id,
      }))}
    >
      <div class="flanks" aria-hidden="true">
        {#if outcomeLeft.image}
          <img
            class="cutout left"
            class:present={activeLine.phase === "outcome"}
            class:active={activeLine.speaker === outcomeLeft.id}
            src={outcomeLeft.image}
            alt=""
          />
        {/if}
        {#if outcomeRight.image}
          <img
            class="cutout right"
            class:present={activeLine.phase === "outcome"}
            class:active={activeLine.speaker === outcomeRight.id}
            src={outcomeRight.image}
            alt=""
          />
        {/if}
      </div>

      <div class="story-center">
        <div
          class="story-plate"
          class:at-last={activeLine.phase === "atLast"}
          class:delivered={activeLine.phase === "outcome" && data.delivered}
          class:failed={activeLine.phase === "outcome" && !data.delivered}
          in:scale={{ start: 0.92, duration: 380, easing: backOut }}
        >
          {#if activeLine.phase === "atLast"}
            <span class="plate-kicker">YEAR 71 OF THE FALL · CAMPAIGN COMPLETE</span>
            <h1>At Last</h1>
          {:else}
            <span class="plate-kicker">
              {data.delivered ? "SAMPLE DELIVERED TO JOHANNESBURG" : "SAMPLE NOT DELIVERED"}
            </span>
            <h1>{data.delivered ? "We Are Here to Stay" : "Please Remember Us"}</h1>
          {/if}
        </div>

        <div class="dialogue-panel">
          <div class="speaker-head" style:--speaker-color={CAST[activeLine.speaker].accent}>
            <strong>{CAST[activeLine.speaker].name}</strong>
            <span>{CAST[activeLine.speaker].title}</span>
            <div class="beat-dots" role="tablist" aria-label="Story lines">
              {#each storyLines as line, idx (line.id)}
                <button
                  type="button"
                  role="tab"
                  class="beat-dot"
                  class:on={idx === storyBeat}
                  class:done={idx < storyBeat}
                  aria-selected={idx === storyBeat}
                  aria-label={`Line ${idx + 1} of ${storyLines.length}: ${CAST[line.speaker].name}`}
                  onclick={() => selectStoryBeat(idx)}
                ></button>
              {/each}
            </div>
          </div>

          {#key activeLine.id}
            <p
              class="dialogue-text"
              class:chronicler={activeLine.phase === "atLast"}
              data-testid="finale-story-text"
              in:fly={{ y: 8, duration: 240 }}
            >
              “{activeLine.text}”
            </p>
          {/key}

          <div class="dialogue-foot">
            <button
              type="button"
              class="voice-btn"
              class:speaking={voicePlayer.playingId === activeLine.id}
              onclick={() => replayVoice(activeLine.id)}
              aria-label="Replay voice line"
              data-testid="finale-replay-line"
            >
              {voicePlayer.playingId === activeLine.id ? "● Speaking…" : "↻ Replay voice"}
            </button>

            <div class="act-actions">
              {#if !isFinalStoryBeat}
                <button
                  type="button"
                  class="primary-cta"
                  onclick={advanceStory}
                  data-testid="finale-story-next"
                >
                  Next <kbd>Space</kbd>
                </button>
                <button
                  type="button"
                  class="quiet-btn muted"
                  onclick={() => openTally(false, false)}
                  data-testid="finale-skip-tally"
                >
                  Skip to score
                </button>
              {:else}
                <button
                  type="button"
                  class="primary-cta"
                  onclick={() => openTally(false, false)}
                  data-testid="finale-begin-tally"
                >
                  Begin The Final Reckoning <kbd>Space</kbd>
                  <Beacon gap="0.18rem" turns={4} />
                </button>
              {/if}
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
        instant={tallyInstant}
        revisit={tallyRevisit}
        {onspot}
        {onpulse}
        onrevealEpilogue={enterEpilogue}
      />
    {/key}
  {:else}
    <!-- Act III: The Fate of Your World — single settled campaign ending screen -->
    <section
      class="ending"
      class:triumphant={data.triumphant}
      aria-label={`Campaign Complete — ${data.epilogueTitle}`}
      data-testid="campaign-ending"
      in:fade={{ duration: 300 }}
      {@attach feedback("Campaign ending", () => ({
        score: data.breakdown.total,
        bracket: data.bracket,
        tab,
      }))}
    >
      <header class="ending-head">
        <div class="ending-title">
          <div class="badge-row">
            <span class="kicker">YEAR 71 OF THE FALL · CAMPAIGN COMPLETE</span>
            <span class="sample-pill" class:yes={data.delivered} class:no={!data.delivered}>
              {data.delivered ? "Sample Delivered" : "Sample Not Delivered"}
            </span>
          </div>
          <h1>{data.epilogueTitle}</h1>
        </div>

        <button
          type="button"
          class="score-pill"
          onclick={() => openTally(true, true)}
          data-testid="ending-score-pill"
          aria-label={`Final score ${data.breakdown.total}, ${data.rangeLabel}. View score breakdown`}
          {@attach feedback("Final score", () => data.breakdown.total)}
        >
          <span class="score-pill-meta">
            <span class="score-kicker">FINAL SCORE · {data.shortRange.toUpperCase()}</span>
            <span class="score-link">Score breakdown →</span>
          </span>
          <strong data-testid="final-score">{data.breakdown.total}</strong>
        </button>
      </header>

      <article
        class="epilogue-hero"
        {@attach feedback("World fate epilogue", () => ({
          card: data.tierCardId,
          bracket: data.bracket,
          score: data.breakdown.total,
        }))}
      >
        <div class="epi-top">
          <span class="epi-kicker">THE FATE OF YOUR WORLD · {data.bracket.toUpperCase()}</span>
          <button
            type="button"
            class="voice-btn compact"
            class:speaking={voicePlayer.playingId === data.epilogueVoiceId}
            onclick={() => replayVoice(data.epilogueVoiceId)}
            aria-label="Play epilogue narration"
            data-testid="epilogue-voice-btn"
          >
            {voicePlayer.playingId === data.epilogueVoiceId ? "● Speaking…" : "▶ Listen"}
          </button>
        </div>
        <blockquote class="epi-quote" data-testid="finale-epilogue-text">
          {data.epilogueText}
        </blockquote>
        <p class="congrats-line">
          <b>Congratulations</b> — you have reached the end of Pandemic Legacy: Season 2.
        </p>
      </article>

      <div
        class="keepsake"
        {@attach feedback("Campaign keepsake", () => ({ tab, games: data.stats.gamesPlayed }))}
      >
        <div class="tabs" role="tablist" aria-label="Campaign chronicle">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "year"}
            class:on={tab === "year"}
            onclick={() => (tab = "year")}
            data-testid="ending-tab-year"
          >
            The Year
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "crew"}
            class:on={tab === "crew"}
            onclick={() => (tab = "crew")}
            data-testid="ending-tab-crew"
          >
            The Crew ({data.crew.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "cards"}
            class:on={tab === "cards"}
            onclick={() => (tab = "cards")}
            data-testid="ending-tab-cards"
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
                    <span class="mt-badge">
                      {#if entry.outcome === "early"}
                        Early win
                      {:else if entry.outcome === "late"}
                        Late win
                      {:else if entry.outcome === "lost"}
                        Missed
                      {:else}
                        —
                      {/if}
                    </span>
                  </div>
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
            <div class="crew-grid">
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
                      {#if member.jobName !== member.character.name}
                        <span class="crew-job">{member.jobName}</span>
                      {/if}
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

      <footer class="ending-foot" {@attach feedback("Ending actions", () => ({ canReset }))}>
        <div class="foot-left">
          <button
            type="button"
            class="quiet-btn"
            onclick={() => openTally(true, true)}
            data-testid="view-score-breakdown"
          >
            Score breakdown
          </button>
          <button
            type="button"
            class="quiet-btn"
            onclick={replayFinale}
            data-testid="replay-full-finale"
          >
            ↻ Replay finale
          </button>
        </div>

        <div class="foot-right">
          <button type="button" class="quiet-btn" onclick={onpeek} data-testid="ending-show-board">
            Show board
          </button>
          <button type="button" class="quiet-btn" onclick={onbox} data-testid="ending-open-box">
            Box &amp; Logbook
          </button>
          <button type="button" class="quiet-btn" onclick={onexport} data-testid="ending-export">
            Export save
          </button>
          {#if canReset && onnew}
            <button type="button" class="quiet-btn danger" onclick={onnew} data-testid="ending-new">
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
          <span class="scan-hint">{touchAvailable.current ? "Menu → Show printed originals" : "Hold O to view printed original"}</span>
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

  .kicker {
    display: block;
    color: var(--warn);
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .primary-cta {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.52rem 1.15rem;
    border: 1px solid #e8c774;
    border-radius: 3px;
    background: linear-gradient(180deg, #e5c678, #c49841);
    color: #1c140a;
    font: inherit;
    font-size: 0.9rem;
    font-weight: 700;
    cursor: pointer;
    transition: transform 150ms ease, filter 150ms ease;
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
    padding: 0.4rem 0.82rem;
    border: 1px solid var(--line-strong);
    border-radius: 3px;
    background: rgb(255 248 232 / 0.04);
    color: var(--ink);
    font: inherit;
    font-size: 0.83rem;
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

  .voice-btn {
    padding: 0.22rem 0.65rem;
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

  .voice-btn.speaking {
    border-color: #e8c774;
    background: rgb(226 195 106 / 0.2);
    color: #fff3d2;
  }

  .voice-btn:hover,
  .voice-btn:focus-visible {
    border-color: #e8c774;
    background: rgb(226 195 106 / 0.18);
    outline: none;
  }

  .voice-btn.compact {
    padding: 0.16rem 0.58rem;
    font-size: 0.74rem;
  }

  .act-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
  }

  .scan-hint {
    color: var(--muted);
    font-size: 0.74rem;
    text-align: center;
  }

  /* === Act I: Unified Voiced Story (12-05 At Last → 12-06 / 12-07 Outcome) === */
  .story-stage {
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
    opacity: 0.22;
    filter: brightness(0.55) saturate(0.65);
    transition:
      opacity 360ms ease,
      transform 360ms ease,
      filter 360ms ease;
  }

  .cutout.left {
    left: 1vw;
    transform: translateX(-0.5rem);
  }

  .cutout.right {
    right: 1vw;
    transform: translateX(0.5rem);
  }

  .cutout.present {
    opacity: 0.4;
    filter: brightness(0.72) saturate(0.78);
  }

  .cutout.active {
    opacity: 0.96;
    filter: brightness(1) saturate(1);
    transform: translateX(0) scale(1.03);
  }

  .story-center {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.95rem;
    width: min(44rem, calc(100vw - 3rem));
    max-height: 100%;
  }

  .story-plate {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.16rem;
    padding: 0.65rem 2rem 0.74rem;
    border: 1px solid rgb(226 195 106 / 0.48);
    border-radius: 4px;
    background: linear-gradient(180deg, rgb(42 34 22 / 0.94), rgb(22 18 13 / 0.96));
    box-shadow: 0 1.4rem 3.5rem rgb(0 0 0 / 0.72);
    text-align: center;
    transition:
      border-color 360ms ease,
      background 360ms ease;
  }

  .story-plate.delivered {
    border-color: rgb(141 181 156 / 0.62);
    background: linear-gradient(180deg, rgb(22 46 36 / 0.94), rgb(14 24 20 / 0.96));
  }

  .story-plate.failed {
    border-color: rgb(207 91 62 / 0.56);
    background: linear-gradient(180deg, rgb(48 19 16 / 0.94), rgb(24 12 10 / 0.96));
  }

  .plate-kicker {
    color: var(--warn);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }

  .story-plate.delivered .plate-kicker {
    color: #9fe0be;
  }

  .story-plate.failed .plate-kicker {
    color: #f3a18d;
  }

  .story-plate h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(2.05rem, 3.6vw, 3rem);
    font-weight: 400;
    line-height: 1.04;
    color: #fff4d8;
  }

  .dialogue-panel {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    width: 100%;
    padding: 1.2rem 1.45rem;
    border: 1px solid rgb(226 195 106 / 0.3);
    border-radius: 5px;
    background: linear-gradient(165deg, rgb(27 23 18 / 0.96), rgb(16 14 11 / 0.97));
    box-shadow: 0 1.6rem 4rem rgb(0 0 0 / 0.74);
  }

  .speaker-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.2rem 0.65rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid rgb(231 220 198 / 0.14);
  }

  .speaker-head strong {
    color: var(--speaker-color, #e8c774);
    font-family: var(--font-display);
    font-size: 1.32rem;
    font-weight: 400;
  }

  .speaker-head span {
    color: var(--muted);
    font-size: 0.82rem;
  }

  .beat-dots {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    margin-left: auto;
  }

  .beat-dot {
    width: 0.56rem;
    height: 0.56rem;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: rgb(231 220 198 / 0.22);
    cursor: pointer;
    transition:
      background-color 180ms ease,
      transform 180ms ease;
  }

  .beat-dot.done {
    background: rgb(226 195 106 / 0.52);
  }

  .beat-dot.on {
    background: #e8c774;
    transform: scale(1.22);
  }

  .dialogue-text {
    margin: 0;
    min-height: 4.5rem;
    font-size: 1.12rem;
    line-height: 1.56;
    color: #f4ead6;
  }

  .dialogue-text.chronicler {
    font-family: var(--font-display);
    font-size: 1.34rem;
    line-height: 1.46;
  }

  .dialogue-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding-top: 0.3rem;
  }

  /* === Act III: Settled Ending Screen === */
  .ending {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    width: min(68rem, calc(100vw - 2.4rem));
    height: min(44rem, 100%);
    max-height: 100%;
    padding: 0.95rem 1.25rem 0.82rem;
    border: 1px solid rgb(226 195 106 / 0.32);
    border-radius: 5px;
    background: linear-gradient(165deg, rgb(28 24 19 / 0.96), rgb(16 14 11 / 0.97));
    box-shadow:
      0 2rem 5rem rgb(0 0 0 / 0.74),
      inset 0 1px 0 rgb(255 240 200 / 0.08);
    overflow: hidden;
  }

  .ending-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding-bottom: 0.6rem;
    border-bottom: 1px solid rgb(231 220 198 / 0.14);
    flex: none;
  }

  .ending-title {
    min-width: 0;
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
    font-size: 0.69rem;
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

  .ending-title h1 {
    margin: 0.12rem 0 0;
    font-family: var(--font-display);
    font-size: clamp(1.65rem, 2.5vw, 2.25rem);
    font-weight: 400;
    line-height: 1.05;
    color: #fff4d8;
  }

  .score-pill {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.85rem;
    padding: 0.42rem 0.85rem;
    border: 1px solid rgb(226 195 106 / 0.36);
    border-radius: 4px;
    background: rgb(14 11 8 / 0.78);
    color: inherit;
    font: inherit;
    text-align: right;
    cursor: pointer;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      transform 150ms ease;
  }

  .score-pill:hover,
  .score-pill:focus-visible {
    border-color: #e8c774;
    background: rgb(38 30 18 / 0.88);
    transform: translateY(-1px);
    outline: none;
  }

  .score-pill-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.12rem;
  }

  .score-kicker {
    color: var(--warn);
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.12em;
  }

  .score-link {
    color: var(--muted);
    font-size: 0.74rem;
  }

  .score-pill strong {
    font-family: var(--font-display);
    font-size: 2.25rem;
    font-weight: 400;
    line-height: 0.92;
    color: #fff3cf;
    font-variant-numeric: tabular-nums;
  }

  .epilogue-hero {
    display: flex;
    flex-direction: column;
    gap: 0.52rem;
    padding: 0.82rem 1.05rem;
    border: 1px solid rgb(231 220 198 / 0.14);
    border-left: 3px solid var(--danger);
    border-radius: 3px;
    background: rgb(15 13 10 / 0.68);
    flex: none;
  }

  .ending.triumphant .epilogue-hero {
    border-left-color: var(--good);
  }

  .epi-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .epi-kicker {
    color: var(--warn);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.13em;
    text-transform: uppercase;
  }

  .epi-quote {
    margin: 0;
    font-size: 0.98rem;
    line-height: 1.54;
    color: #f4ead6;
  }

  .congrats-line {
    margin: 0;
    color: var(--muted);
    font-size: 0.8rem;
  }

  .congrats-line b {
    color: #f0ddb2;
  }

  .keepsake {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    flex: 1 1 0;
    min-height: 0;
  }

  .tabs {
    display: flex;
    gap: 0.35rem;
    flex: none;
  }

  .tabs button {
    padding: 0.34rem 0.85rem;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: rgb(15 13 10 / 0.5);
    color: var(--muted);
    font: inherit;
    font-size: 0.83rem;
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
    gap: 0.6rem;
    flex: 1 1 0;
    min-height: 0;
    padding: 0.65rem 0.82rem;
    border: 1px solid rgb(231 220 198 / 0.14);
    border-radius: 3px;
    background: rgb(15 13 10 / 0.62);
    overflow: auto;
  }

  .year-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0.36rem;
  }

  .month-tile {
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
    padding: 0.36rem 0.52rem;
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

  .mt-badge {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--muted);
  }

  .month-tile.early .mt-badge {
    color: #9fe0be;
  }

  .month-tile.late .mt-badge {
    color: #f3d284;
  }

  .month-tile.lost .mt-badge {
    color: #f18d76;
  }

  .mt-meta {
    color: rgb(231 220 198 / 0.58);
    font-size: 0.69rem;
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(6.2rem, 1fr));
    gap: 0.36rem;
    margin-top: auto;
  }

  .stat {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0.38rem 0.3rem;
    border: 1px solid rgb(231 220 198 / 0.1);
    border-radius: 3px;
    background: rgb(11 9 7 / 0.58);
    text-align: center;
  }

  .stat b {
    font-family: var(--font-display);
    font-size: 1.18rem;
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

  .crew-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
    gap: 0.48rem;
  }

  .crew-card {
    display: grid;
    grid-template-columns: 3rem minmax(0, 1fr);
    align-items: center;
    gap: 0.7rem;
    padding: 0.48rem 0.65rem;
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
    font-size: 1.1rem;
    font-weight: 400;
    color: #f6ecd7;
  }

  .crew-job {
    color: var(--warn);
    font-size: 0.77rem;
  }

  .fallen-tag {
    margin-left: auto;
    padding: 0.05rem 0.42rem;
    border: 1px solid rgb(207 91 62 / 0.48);
    border-radius: 2px;
    background: rgb(125 38 26 / 0.35);
    color: #f5a08c;
    font-size: 0.67rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .crew-meta {
    margin: 0;
    color: var(--muted);
    font-size: 0.77rem;
  }

  .crew-traits {
    display: flex;
    flex-wrap: wrap;
    gap: 0.24rem;
    margin-top: 0.1rem;
  }

  .trait {
    padding: 0.05rem 0.38rem;
    border-radius: 2px;
    font-size: 0.71rem;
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
    grid-template-columns: repeat(auto-fit, minmax(10.8rem, 1fr));
    gap: 0.6rem;
  }

  .gallery-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 0.32rem;
    padding: 0.6rem 0.45rem;
    border: 1px solid rgb(231 220 198 / 0.14);
    border-radius: 4px;
    background: rgb(24 20 16 / 0.78);
    color: var(--ink);
    font: inherit;
    text-align: center;
    overflow: hidden;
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
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    max-width: 100%;
    pointer-events: none;
  }

  .thumb-wrap :global(.legacy-card.size-thumb.landscape) {
    --w: 9.2rem;
    --h: 6.45rem;
    --fs: 0.44rem;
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

  .ending-foot {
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

  /* Full-size Legacy card lightbox inside ending screen */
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

    .flanks {
      display: none;
    }

    .story-center {
      width: calc(100vw - 1rem);
      overflow-y: auto;
    }

    .story-plate {
      padding: 0.55rem 1.1rem 0.62rem;
    }

    .dialogue-panel {
      padding: 0.95rem 1rem;
    }

    .dialogue-text {
      min-height: 0;
      font-size: 1rem;
    }

    .ending {
      width: calc(100vw - 1rem);
      height: 100%;
      padding: 0.72rem 0.78rem;
      overflow-y: auto;
    }

    .ending-head {
      flex-direction: column;
      align-items: stretch;
      gap: 0.6rem;
    }

    .score-pill {
      justify-content: space-between;
    }

    .score-pill-meta {
      align-items: flex-start;
      text-align: left;
    }

    .keepsake,
    .tab-panel {
      flex: none;
      overflow: visible;
    }

    .year-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .mt-head {
      flex-direction: column;
      align-items: flex-start;
      gap: 0.04rem;
    }

    .mt-badge {
      white-space: nowrap;
    }

    .crew-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .ending-foot {
      flex-direction: column;
      align-items: stretch;
    }

    .foot-left,
    .foot-right {
      justify-content: flex-start;
    }
  }
</style>
