<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { InfectionCard as InfectionCardData, PlayerCard as PlayerCardData } from "@repo/game";
  import { onMount } from "svelte";
  import { fade } from "svelte/transition";
  import { sfxCardDraw } from "#lib/audio/sfx.ts";
  import { cityColor } from "#lib/board/CityMarker.svelte";
  import Glyph from "#lib/board/Glyph.svelte";
  import InfectionCard from "#lib/cards/InfectionCard.svelte";
  import { fitZoom } from "#lib/cards/fit.ts";
  import { isOnButton as onButton, isTyping as typing } from "@stefan.inc/boardgame-engine/browser";
  import type { ConnectedBatch } from "./connectedCards.ts";
  import { cityName, cityRef } from "./labels.svelte.ts";
  import PlayerCard from "./PlayerCard.svelte";
  import type { Rich } from "./rich.ts";
  import RichText from "./RichText.svelte";

  type Props = {
    batch: ConnectedBatch;
    /** Number of additional connected-city reveals queued behind this one. */
    remaining?: number;
    onclose: () => void;
  };

  type Pile =
    | {
        id: "playerDiscard";
        kind: "player";
        tone: "discard";
        label: string;
        note: string;
        cards: PlayerCardData[];
        offset: number;
      }
    | {
        id: "gameEnd" | "infectionDiscard";
        kind: "infection";
        tone: "gameEnd" | "urgent";
        label: string;
        note: string;
        cards: InfectionCardData[];
        offset: number;
      };

  let { batch, remaining = 0, onclose }: Props = $props();

  let root = $state<HTMLElement | null>(null);
  // Brief guard so the click or key press that completed the route cannot dismiss the reveal immediately.
  let armed = false;

  onMount(() => {
    sfxCardDraw();
    const timer = setTimeout(() => {
      armed = true;
    }, 220);
    return () => clearTimeout(timer);
  });

  const headingRich = $derived.by((): Rich => {
    const parts: Rich = [];
    batch.cities.forEach((city, index) => {
      if (index > 0) parts.push(index === batch.cities.length - 1 ? " & " : ", ");
      parts.push(cityRef(city));
    });
    return parts;
  });

  const headingPlain = $derived.by(() => {
    const names = batch.cities.map(cityName);
    if (names.length <= 1) return names[0] ?? "Connected city";
    return `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
  });

  const piles = $derived.by((): Pile[] => {
    const list: Pile[] = [];
    let offset = 0;
    if (batch.playerDiscard.length) {
      list.push({
        id: "playerDiscard",
        kind: "player",
        tone: "discard",
        label: "Added to Player discard",
        note: "Enters this game's Player discard pile",
        cards: batch.playerDiscard,
        offset,
      });
      offset += batch.playerDiscard.length;
    }
    if (batch.gameEnd.length) {
      list.push({
        id: "gameEnd",
        kind: "infection",
        tone: "gameEnd",
        label: "Added to Game End",
        note: "Set aside — joins the Infection deck next game",
        cards: batch.gameEnd,
        offset,
      });
      offset += batch.gameEnd.length;
    }
    if (batch.infectionDiscard.length) {
      list.push({
        id: "infectionDiscard",
        kind: "infection",
        tone: "urgent",
        label: "Added to Infection discard",
        note: "Live now — shuffled onto the Infection deck on the next Epidemic",
        cards: batch.infectionDiscard,
        offset,
      });
    }
    return list;
  });

  function colsFor(pile: Pile, pileCount: number): number {
    const count = pile.cards.length;
    if (pile.kind === "player") {
      if (count <= 3) return count;
      if (count === 4) return pileCount > 1 ? 2 : 4;
      return count <= 6 ? 3 : 4;
    }
    if (count <= 2) return count;
    if (count <= 4) return 2;
    if (count <= 6) return 3;
    return 4;
  }

  function pileColor(pile: Pile): string | undefined {
    const colors = new Set(
      pile.cards.flatMap((card) => (card.kind === "city" ? [cityColor(card.city)] : [])),
    );
    return colors.size === 1 ? [...colors][0] : undefined;
  }

  function isTopDialog(): boolean {
    if (!root || root.closest(".peeking")) return false;
    const dialog = root.closest('[role="dialog"][aria-modal="true"]');
    const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
    return dialog !== null && dialogs[dialogs.length - 1] === dialog;
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (
      (event.key !== " " && event.key !== "Enter") ||
      !armed ||
      event.repeat ||
      typing(event) ||
      onButton(event) ||
      !isTopDialog()
    )
      return;
    event.preventDefault();
    onclose();
  }}
/>

<section
  class="connected-show"
  aria-label={`${headingPlain} connected to the grid`}
  data-testid="connected-show"
  bind:this={root}
  {@attach feedback("Connected city cards", () => ({
    cities: batch.cities,
    playerDiscard: batch.playerDiscard.length,
    gameEnd: batch.gameEnd.length,
    infectionDiscard: batch.infectionDiscard.length,
  }))}
>
  <header class="head" in:fade={{ duration: 220 }}>
    <span class="kicker">Connected to the grid</span>
    <h2><RichText text={headingRich} /></h2>
  </header>

  <div class="room" {@attach fitZoom({ min: 0.45 })}>
    <div class="piles">
      {#each piles as pile (pile.id)}
        <div
          class="pile {pile.tone}"
          role="group"
          aria-label={pile.label}
          data-testid={`connected-pile-${pile.id}`}
          {@attach feedback("Connected card pile", () => ({
            pile: pile.id,
            count: pile.cards.length,
          }))}
        >
          <div class="pile-head">
            <div class="pile-title">
              <Glyph glyph={pile.kind === "player" ? "card" : "infection"} color={pileColor(pile)} />
              <h3>{pile.label}</h3>
              <span class="count">{pile.cards.length}</span>
            </div>
            <p class="pile-note">{pile.note}</p>
          </div>

          <div
            class="cards"
            class:infection={pile.kind === "infection"}
            style:--cols={colsFor(pile, piles.length)}
          >
            {#if pile.kind === "player"}
              {#each pile.cards as card, index (card.id)}
                <div
                  class="card-slot"
                  style:--i={pile.offset + index}
                  data-card={card.id}
                  data-ping={`card:${card.id}`}
                >
                  <PlayerCard {card} />
                </div>
              {/each}
            {:else}
              {#each pile.cards as card, index (card.id)}
                <div
                  class="card-slot"
                  style:--i={pile.offset + index}
                  data-card={card.id}
                  data-ping={`card:${card.id}`}
                >
                  <InfectionCard {card} />
                </div>
              {/each}
            {/if}
          </div>
        </div>
      {/each}
    </div>
  </div>

  <footer class="foot" in:fade={{ duration: 220, delay: 100 }}>
    <!-- svelte-ignore a11y_autofocus -->
    <button
      type="button"
      class="continue"
      data-testid="connected-continue"
      autofocus
      onclick={onclose}
    >
      {remaining > 0 ? `Next (${remaining} more)` : "Continue"}
    </button>
    <span class="key">Space</span>
    <span class="key">Esc</span>
  </footer>
</section>

<style>
  /* Clicks on empty space pass through to Scrim's clickaway handler; header, card piles and footer capture input. */
  .connected-show {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    padding: 1.4rem 1.8rem 1.25rem;
    background: radial-gradient(ellipse at 50% 44%, rgb(18 14 10 / 0.8), rgb(8 6 4 / 0.93));
    pointer-events: none;
  }

  .head,
  .pile,
  .foot {
    pointer-events: auto;
  }

  .head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    flex: none;
    text-align: center;
  }

  .kicker {
    padding: 0.14rem 0.75rem;
    border: 1px solid color-mix(in srgb, var(--good) 58%, transparent);
    border-radius: 2px;
    background: color-mix(in srgb, var(--good) 20%, rgb(20 17 13 / 0.92));
    color: #d7ecdf;
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }

  h2 {
    margin: 0;
    color: var(--paper);
    font-family: var(--font-display);
    font-size: 2rem;
    font-weight: 400;
    line-height: 1.15;
    text-shadow: 0 2px 16px rgb(0 0 0 / 0.85);
  }

  .room {
    flex: 1 1 0;
    min-height: 0;
    width: 100%;
    display: flex;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.25rem;
  }

  .piles {
    margin: auto;
    display: flex;
    align-items: stretch;
    justify-content: center;
    gap: 1.6rem;
    width: max-content;
  }

  .pile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.9rem;
    padding: 1rem 1.35rem 1.25rem;
    border: 1px solid var(--line-strong);
    border-radius: 0.55rem;
    background: rgb(22 19 15 / 0.86);
    box-shadow:
      0 0 0 1px rgb(0 0 0 / 0.35),
      0 1.1rem 2.6rem rgb(0 0 0 / 0.55);
  }

  .pile.discard {
    border-color: color-mix(in srgb, var(--paper) 34%, var(--line));
  }

  .pile.gameEnd {
    border-color: color-mix(in srgb, var(--good) 42%, var(--line));
  }

  .pile.urgent {
    border-color: color-mix(in srgb, var(--danger) 62%, var(--line));
    background: color-mix(in srgb, var(--danger) 10%, rgb(22 17 14 / 0.9));
  }

  .pile-head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2rem;
    text-align: center;
  }

  .pile-title {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .pile-title h3 {
    margin: 0;
    color: var(--ink);
    font-size: 0.95rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .pile.urgent .pile-title h3 {
    color: #f3c4b7;
  }

  .count {
    display: inline-grid;
    place-items: center;
    min-width: 1.4rem;
    height: 1.3rem;
    padding: 0 0.35rem;
    border-radius: 999px;
    background: rgb(231 220 198 / 0.14);
    color: var(--paper);
    font-size: 0.78rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .pile.urgent .count {
    background: color-mix(in srgb, var(--danger) 42%, transparent);
    color: #fff2ed;
  }

  .pile-note {
    margin: 0;
    color: var(--muted);
    font-size: 0.8rem;
  }

  .pile.urgent .pile-note {
    color: #e4b4a7;
  }

  .cards {
    --card-size: 1.38rem;
    margin: auto 0;
    display: grid;
    grid-template-columns: repeat(var(--cols), max-content);
    gap: 0.95rem;
    justify-content: center;
    align-items: center;
  }

  .cards.infection {
    --card-size: 1.18rem;
    gap: 0.85rem;
  }

  .card-slot {
    filter: drop-shadow(0 0.75rem 1.5rem rgb(0 0 0 / 0.6));
    animation: card-arrive 340ms calc(var(--i) * 55ms) both cubic-bezier(0.22, 1, 0.36, 1);
  }

  @keyframes card-arrive {
    from {
      opacity: 0;
      transform: translateY(18px) scale(0.95);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  .foot {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex: none;
    min-height: 2.4rem;
  }

  .continue {
    padding: 0.52rem 1.55rem;
    border: 1px solid color-mix(in srgb, var(--paper) 75%, #000);
    border-radius: 0.35rem;
    background: var(--paper);
    color: var(--paper-ink);
    font: inherit;
    font-size: 0.96rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 0.5rem 1.4rem rgb(0 0 0 / 0.5);
    transition: transform 140ms ease;
  }

  .continue:hover {
    transform: translateY(-1px);
  }

  .continue:active {
    transform: translateY(0);
  }

  .key {
    padding: 0.08rem 0.42rem;
    border: 1px solid var(--line);
    border-radius: 0.2rem;
    background: rgb(16 13 10 / 0.75);
    color: var(--muted);
    font-size: 0.72rem;
  }
</style>
