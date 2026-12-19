<script lang="ts">
  import { previewRegion } from "@stefan.inc/boardgame-engine/browser";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { hollowInPlay, pack } from "@repo/game";
  import { fade } from "svelte/transition";
  import LegacyCard from "#lib/cards/LegacyCard.svelte";
  import type { CityId, Insights, PublicState } from "@repo/game";
  import type { CitySpot } from "#lib/board/types.ts";
  import { touchAvailable } from "#lib/input.ts";
  import type { MapTools } from "./mapTools.svelte.ts";
  import AtRisk from "./AtRisk.svelte";
  import AudioMenu from "#lib/audio/AudioMenu.svelte";
  import Calendar from "./Calendar.svelte";
  import CampaignStatus from "./CampaignStatus.svelte";
  import Decks from "./Decks.svelte";
  import FrequencyScanner from "./FrequencyScanner.svelte";
  import HollowSupply from "./HollowSupply.svelte";
  import LabBreakthroughs from "./LabBreakthroughs.svelte";
  import { MONTHS } from "./labels.svelte.ts";
  import StorageDeck from "./StorageDeck.svelte";

  type Props = {
    snap: PublicState;
    info: Insights | null;
    status: string;
    players: number;
    solo: boolean;
    room?: string | null;
    locked?: boolean;
    oncopyinvite?: () => void;
    /** True while the Legacy deck is lifted out onto the table during an interactive briefing. */
    legacyOut?: boolean;
    canMonitor?: boolean;
    monitorReason?: string | null;
    tools: MapTools | null;
    onfit: () => void;
    /** Shown while something covers the board: lifts it off to see the board, and puts it back. */
    peek?: { on: boolean; toggle: () => void } | null;
    onmenu: () => void;
    onbox: () => void;
    ondeck: () => void;
    onscanner?: () => void;
    /** Cities on the board a counter points at while the pointer rests on it. */
    onspot?: (spots: ReadonlyMap<CityId, CitySpot> | null) => void;
  };

  let {
    snap,
    info,
    status,
    players,
    solo,
    room = null,
    locked = false,
    oncopyinvite,
    legacyOut = false,
    canMonitor = false,
    monitorReason = null,
    tools,
    onfit,
    peek = null,
    onmenu,
    onbox,
    ondeck,
    onscanner,
    onspot,
  }: Props = $props();

  const campaign = $derived(snap.world.campaign);
  const game = $derived(snap.world.game);
  const dealt = $derived(!snap.phase.startsWith("setup"));
  const nextLegacy = $derived(pack.legacyDeck[campaign.legacyIndex]);
  const legacyLeft = $derived(pack.legacyDeck.length - campaign.legacyIndex);
  const hasLabs = $derived(
    campaign.rules.includes("labBreakthroughs") ||
      Boolean(campaign.locations["lake-baikal" as CityId]?.lab) ||
      campaign.rules.includes("carrier"),
  );
  const hasStorage = $derived(campaign.rules.includes("storage"));
  const hasScanner = $derived(campaign.actions.includes("monitor"));
  const hasHollow = $derived(game !== null && hollowInPlay(campaign));
  let legacyPeek = $state(false);
  const erasing = $derived(tools?.tool === "eraser");
</script>

<div
  class="frame"
  {@attach feedback(undefined, () => ({
    status,
    players,
    solo,
    room,
    locked,
    month: campaign.month,
    phase: snap.phase,
  }))}
>
  <header class="bar">
    <div class="month">
      {#if !MONTHS[campaign.month]}<strong>Campaign over</strong>{/if}
      <Calendar {campaign} />
    </div>
    <CampaignStatus world={snap.world} onopen={onbox} />
    {#if hasLabs}
      <LabBreakthroughs world={snap.world} {onspot} />
    {/if}
    {#if hasStorage}
      <StorageDeck {campaign} onopen={onbox} />
    {/if}
    {#if hasScanner}
      <FrequencyScanner {campaign} {canMonitor} {monitorReason} onopen={onscanner} />
    {/if}
    {#if hasHollow}
      <HollowSupply world={snap.world} {onspot} />
    {/if}
    {#if game && info && dealt}
      <AtRisk infection={info.infection} {onspot} />
    {/if}
    <div class="stats">
      <div class="deck-strip">
        {#if game && info}
          <Decks {info} world={snap.world} {dealt} />
        {/if}

        <div class="legacy-wrap" {@attach previewRegion(".legacy", (node) => (legacyPeek = !!node))}>
          <button
            class="legacy"
            class:out={legacyOut}
            onclick={() => {
              legacyPeek = false;
              ondeck();
            }}
            aria-label={`Legacy deck, ${legacyLeft} cards left`}
            aria-expanded={legacyPeek}
            data-testid="open-legacy-deck"
            data-dest="legacyDeck"
            data-ping="deck:legacy"
          >
            {#if nextLegacy}<LegacyCard card={nextLegacy} side="a" size="mini" />{/if}
            <span>{legacyLeft}</span>
          </button>
          {#if legacyPeek && nextLegacy && !legacyOut}
            <div
              class="legacy-tip"
              role="tooltip"
              data-hover-menu
              data-testid="legacy-deck-tip"
              transition:fade={{ duration: 140 }}
            >
              <LegacyCard card={nextLegacy} side="a" size="full" {campaign} />
              <span class="legacy-tip-note">{legacyLeft} cards left · open deck</span>
            </div>
          {/if}
        </div>
      </div>
    </div>
    <div class="right">
      {#if tools?.hasDrawings || touchAvailable.current}
        <div
          class="draw-tools"
          transition:fade={{ duration: 140 }}
          {@attach feedback("Map tools", () => ({ erasing, tool: tools?.tool, pinging: tools?.pinging }))}
        >
          {#if touchAvailable.current}
            <button type="button" class="tool-btn" aria-label="Fit map" onclick={onfit}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4" />
                <circle cx="8" cy="8" r="2" />
              </svg>
            </button>
            {#if tools}
              <button type="button" class="tool-btn" aria-label="Draw on map"
                aria-pressed={tools.penHeld} class:active={tools.penHeld}
                onclick={() => tools?.penHeld ? tools.releasePen() : tools?.holdPen()}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m2 14 1-4 8.5-8.5 3 3L6 13zM10 3l3 3" />
                </svg>
              </button>
              {#if !solo}
                <button type="button" class="tool-btn" aria-label="Ping the next place you tap"
                  data-ping-tool aria-pressed={tools.pinging} class:active={tools.pinging}
                  onclick={() => tools?.togglePing()}>
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <circle cx="8" cy="8" r="5" />
                    <path d="M8 1v4m0 6v4M1 8h4m6 0h4" />
                  </svg>
                </button>
              {/if}
            {/if}
          {/if}
          {#if tools?.hasDrawings}
            <button
              type="button"
              class="tool-btn"
              aria-label="Eraser"
              class:active={erasing}
              onclick={() => tools?.toggleEraser()}
              aria-pressed={erasing}
              data-testid="draw-eraser"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M9.6 2.4 14 6.8l-6.2 6.2H3.6L1.8 11.2a1.4 1.4 0 0 1 0-2Z" />
                <path d="M6.4 5.6 10.8 10" />
                <path d="M7.8 13H14.5" />
              </svg>
              <span>Eraser</span>
            </button>
            {#if tools.hasOwnDrawings}
              <button
                type="button"
                class="tool-btn clear"
                aria-label="Erase mine"
                onclick={tools.clear}
                data-testid="draw-clear"
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M2.5 4h11M5.5 4V2.5h5V4M4 4l.8 9.5h6.4L12 4" />
                </svg>
                <span>Erase mine</span>
              </button>
            {/if}
          {/if}
        </div>
      {/if}
      {#if !solo}
        {#if room && oncopyinvite}
          <button
            type="button"
            class="room-pill"
            onclick={oncopyinvite}
            aria-label={`Copy invite link for room ${room}`}
            data-testid="topbar-room-code"
          >
            {room}{#if locked} · locked{/if}
          </button>
        {/if}
        <span class="link" class:down={status !== "connected"}
          >{status === "connected" ? `${Math.max(1, players)} online` : status}</span
        >
      {/if}
      {#if peek}
        <button
          class="peek"
          class:on={peek.on}
          aria-pressed={peek.on}
          onclick={peek.toggle}
          data-testid="show-board"
          transition:fade={{ duration: 160 }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"
            ><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8Z" /><circle
              cx="8"
              cy="8"
              r="2"
            /></svg
          >
          {peek.on ? "Back" : "Show board"}
        </button>
      {/if}
      <AudioMenu />
      <button onclick={onbox} data-testid="open-box" data-dest="box">Box</button>
      <button onclick={onmenu}>Menu</button>
    </div>
  </header>
</div>

<style>
  .deck-strip {
    display: inline-flex;
    align-items: center;
    gap: 0.9rem;
  }

  .legacy-wrap {
    position: relative;
    display: inline-flex;
  }

  .legacy {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.15rem 0.25rem;
    border: 0;
    background: transparent;
  }

  .legacy:hover {
    border-color: transparent;
  }

  .legacy-tip {
    position: absolute;
    top: calc(100% + 0.55rem);
    right: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    padding: 0.55rem;
    border-radius: 6px;
    background: rgb(20 18 14 / 0.94);
    box-shadow: 0 1.2rem 3rem rgb(0 0 0 / 0.6);
    pointer-events: none;
    white-space: normal;
  }

  .legacy-tip-note {
    color: var(--muted);
    font-size: 0.72rem;
    letter-spacing: 0.03em;
  }

  .legacy.out {
    visibility: hidden;
    pointer-events: none;
  }

  .legacy :global(.legacy-card) {
    box-shadow:
      1px 1px 0 rgb(0 0 0 / 0.5),
      2px 2px 0 rgb(231 220 198 / 0.25);
  }

  .legacy span {
    font-variant-numeric: tabular-nums;
  }

  /* Above the seats and panels on the board, so the bar's slips hang over them. While one is open, the bar rises over
	   the covers too, which never reach the bar itself, and it stays up until a slip has faded out. */
  .frame {
    position: relative;
    z-index: var(--z-bar);
    transition: z-index 0s 200ms;
    container: topbar / inline-size;
  }

  .frame:has(:global([data-hover-menu])) {
    z-index: var(--z-tooltip);
    transition-delay: 0s;
  }

  .bar {
    position: relative;
    display: flex;
    align-items: center;
    gap: 1.1rem;
    height: 3rem;
    padding: 0 0.9rem;
    font-size: 0.8rem;
    white-space: nowrap;
  }

  @container topbar (width < 1050px) {
    .bar {
      gap: 0.5rem;
      padding: 0 0.65rem;
    }

    .deck-strip {
      gap: 0.55rem;
    }
  }

  /* Takes the room the rest of the bar leaves, so the bar's other parts keep their places. */
  .month {
    display: flex;
    flex: 1 1 0;
    align-items: center;
    gap: 0.7rem;
    min-width: 0;
  }

  .month strong {
    font-family: var(--font-display);
    font-size: 1.45rem;
    font-weight: 400;
    line-height: 1;
  }

  .stats {
    display: flex;
    align-items: center;
    gap: 1.4rem;
    flex: none;
    line-height: 1;
  }

  .right {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex: none;
    margin-left: auto;
  }

  .link {
    color: var(--good);
  }

  .room-pill {
    padding: 0.16rem 0.5rem;
    border-color: var(--line);
    color: var(--paper);
    font-family: ui-monospace, Menlo, monospace;
    font-size: 0.74rem;
    letter-spacing: 0.05em;
  }

  .peek {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .peek.on {
    border-color: var(--warn);
    background: var(--warn);
    color: #1c140a;
  }

  .peek svg {
    width: 0.95rem;
    height: 0.95rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
  }

  .link.down {
    color: var(--warn);
  }

  button {
    padding: 0.25rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 2px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
    transition: border-color 150ms ease;
  }

  button:hover {
    border-color: var(--line-strong);
  }

  .draw-tools {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding-right: 0.45rem;
    border-right: 1px solid var(--line);
  }

  .tool-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    padding: 0.25rem 0.6rem;
  }

  .tool-btn svg {
    width: 0.85rem;
    height: 0.85rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .tool-btn.active {
    border-color: var(--paper);
    background: var(--paper);
    color: var(--paper-ink);
    font-weight: 600;
  }

  .tool-btn.clear:hover {
    border-color: var(--danger);
    color: var(--danger);
  }

  /* Keep every unlocked counter. Let the right-hand group wrap as a unit if they no longer fit. */
  @container topbar (width < 1200px) {
    .bar {
      height: auto;
      min-height: 3rem;
      flex-wrap: wrap;
      gap: 0.2rem;
      padding: 0.24rem 0.35rem;
    }

    .month {
      flex-basis: max-content;
      min-width: max-content;
    }

    .right {
      flex-wrap: wrap;
      gap: 0.2rem;
    }

    .right button:not(.tool-btn) {
      padding-inline: 0.4rem;
    }

    .draw-tools {
      gap: 0.18rem;
      padding-right: 0.15rem;
      margin-right: auto;
    }

    .tool-btn span {
      display: none;
    }

    /* Long piles and the cards of the selected section scroll independently. */
    .bar :global(.decks),
    .bar :global(.storage-wrap) {
      position: static;
    }

    .bar :global([data-hover-menu][role="group"]) {
      top: 100%;
      right: 0.6rem;
      left: auto;
      max-width: 46vw;
      max-height: calc(100dvh - 7rem);
      overflow: auto;
      overscroll-behavior: contain;
    }

    .bar :global([data-hover-menu] .bge-spread.beside) {
      position: fixed;
      inset: 6rem auto auto 0.6rem;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      max-width: 50vw;
      max-height: calc(100dvh - 7rem);
      overflow: auto;
    }

    .bar :global([data-section]) {
      min-height: 2.3rem;
    }
  }

  @media (any-pointer: coarse) {
    .tool-btn {
      justify-content: center;
      padding: 0.3rem;
    }

    .tool-btn svg {
      width: 1.1rem;
      height: 1.1rem;
    }
  }
</style>
