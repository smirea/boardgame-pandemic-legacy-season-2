<script lang="ts">
  import { touchPreview } from "@stefan.inc/boardgame-engine/browser";
  import { BIOHAZARD } from "#lib/cards/icons.ts";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import Beacon from "#lib/Beacon.svelte";
  import { cubicIn, cubicOut } from "svelte/easing";
  import { fly } from "svelte/transition";
  import InfectionCard from "#lib/cards/InfectionCard.svelte";
  import { inkOn } from "@stefan.inc/boardgame-engine";
  import type { DrawnInfection } from "./infectionShow.svelte.ts";
  import type { DeskTask } from "./turnAdmin.svelte.ts";

  type Props = {
    /** The side column it stands in, so the deck keeps to the screen's edge and cards are shown inward of it. */
    side: "left" | "right";
    /** The deck that is out: the Player deck while cards are drawn, then the Infection deck. */
    deck: "player" | "infection";
    count: number;
    /** How many more cards this step takes. */
    left: number;
    /** What the turn asks for next, or null while nothing can be done here. */
    task: DeskTask | null;
    /** The click that does it, when this browser's player is the one to make it. */
    action: { busy: boolean; onclick: () => void } | null;
    /** Whose turn it is, shown to everyone, or null while the whole table flips the cards that open a game. */
    name: string | null;
    color: string;
    /** An Epidemic lies beside the deck and nothing else is drawn until it is started. */
    epidemic: boolean;
    /** The Infection cards flipped in this step, newest first. */
    stack: DrawnInfection[];
    /** Where the cards flipped go when they leave: an Epidemic's reshuffle puts them back on the deck. */
    exit: "discard" | "deck";
    /** A Gather card lies flipped: the next flip names the city that gets a Hollow Man. */
    gathering: boolean;
    /** An Epidemic's reshuffle to play: the discard pile is riffled back onto the Infection deck. */
    shuffle: { key: number; cards: number } | null;
  };

  let {
    side,
    deck,
    count,
    left,
    task,
    action,
    name,
    color,
    epidemic,
    stack,
    exit,
    gathering,
    shuffle,
  }: Props = $props();

  /** As many card backs as read as a pile being shuffled, however many cards it held. */
  const RIFFLED = 8;

  // A card comes off the deck with a click on the deck. A step that turns no card over has a button under it.
  const fromPile = $derived(task === "draw" || task === "flip" || task === "bottom");
  const ready = $derived(fromPile && action !== null && !action.busy);
  const go = $derived(
    action && task === "intensify" ? "Intensify" : action && task === "done" ? "Done" : null,
  );
  // An Epidemic beside the deck says what it is itself, so the desk adds nothing while it waits.
  const badge = $derived(
    epidemic
      ? null
      : task === "bottom"
        ? action
          ? "Draw the bottom card"
          : "Bottom card to draw"
        : task === "intensify"
          ? "Intensify to come"
          : task === "draw"
            ? action
              ? `Draw · ${left} left`
              : `${left} to draw`
            : task === "flip" && gathering
              ? action
                ? "Flip for the Hollow Men"
                : "Hollow Men gather"
              : task === "flip"
                ? action
                  ? `Flip · ${left} left`
                  : `${left} to flip`
                : task === "done"
                  ? "Turn ending"
                  : deck === "player"
                    ? "Cards drawn"
                    : "Cities infected",
  );
  const away = $derived(side === "left" ? -1 : 1);

  /** A flipped Infection card leaves the deck small and face down, and turns up as it lands in its place. */
  function fromDeck(node: HTMLElement) {
    const pile = node.closest(".desk")?.querySelector("[data-turn-deck]")?.getBoundingClientRect();
    const card = node.getBoundingClientRect();
    const dx = pile ? pile.left + pile.width / 2 - (card.left + card.width / 2) : 0;
    const dy = pile ? pile.top + pile.height / 2 - (card.top + card.height / 2) : 0;
    return {
      duration: 520,
      easing: cubicOut,
      css: (t: number) =>
        `transform: translate(${dx * (1 - t)}px, ${dy * (1 - t)}px) scale(${0.3 + 0.7 * t}) rotateY(${(1 - t) * 180}deg); opacity: ${Math.min(1, t * 3)}`,
    };
  }

  /** Cards done with go to the discard pile. After an Epidemic's reshuffle they go back onto the deck, one by one. */
  function leave(node: HTMLElement) {
    if (exit !== "deck")
      return {
        duration: 280,
        easing: cubicIn,
        css: (t: number) =>
          `transform: translateY(${(1 - t) * -18}px) scale(${0.9 + t * 0.1}); opacity: ${t}`,
      };
    const pile = node.closest(".desk")?.querySelector("[data-turn-deck]")?.getBoundingClientRect();
    const card = node.getBoundingClientRect();
    const dx = pile ? pile.left + pile.width / 2 - (card.left + card.width / 2) : 0;
    const dy = pile ? pile.top + pile.height / 2 - (card.top + card.height / 2) : 0;
    return {
      delay: Number(node.dataset["order"] ?? 0) * 60,
      duration: 420,
      easing: cubicIn,
      css: (t: number) =>
        `transform: translate(${dx * (1 - t)}px, ${dy * (1 - t)}px) scale(${0.35 + 0.65 * t}) rotateY(${(1 - t) * 180}deg); opacity: ${Math.min(1, t * 2.5)}`,
    };
  }
</script>

<!--
	Where the turn is wound up, in the place the Actions panel stood: the deck the next card comes from, and beside it
	the card just turned. Everyone at the table sees it; only the player whose turn it is can click the deck.
-->
<section
  class="desk {side}"
  style:--seat={color}
  style:--on={inkOn(color)}
  aria-label={name === null
    ? "Opening infection: flip Infection cards"
    : `${name}'s turn: ${deck === "player" ? "draw Player cards" : "flip Infection cards"}`}
  data-testid="turn-desk"
  data-deck={deck}
  data-task={task}
  {@attach feedback("Turn desk", () => ({
    deck,
    task,
    left,
    count,
    epidemic,
    mine: action !== null,
    flipped: stack.length,
    gathering,
  }))}
>
  <div class="well" data-turn-well>
    {#key deck}
      <button
        class="deck {deck}"
        class:ready
        disabled={!ready}
        onclick={() => ready && action!.onclick()}
        data-turn-deck
        data-ping="desk:deck"
        data-testid={deck === "player" ? "player-draw-deck" : "infection-draw-deck"}
        aria-label={deck === "player"
          ? `Draw from the Player deck (${left} left)`
          : task === "bottom"
            ? "Draw the bottom Infection card"
            : gathering
              ? "Flip an Infection card for the Hollow Men to gather in"
              : `Flip an Infection card (${left} left)`}
        in:fly={{ x: away * 160, duration: 380, delay: 220 }}
        out:fly={{ x: away * 160, duration: 240 }}
      >
        <span class="pile">
          {#if deck === "player"}
            <span class="emblem" aria-hidden="true">✦</span>
          {:else}
            <svg class="emblem" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="2.2" fill="currentColor" />
              <path d={BIOHAZARD} fill="currentColor" />
            </svg>
          {/if}
          <span class="label">{deck === "player" ? "Player" : "Infection"}</span>
          <strong class="count">{count}</strong>
          {#if ready}<Beacon turns={5} gap="0.3rem" />{/if}
        </span>
      </button>
    {/key}
    {#if shuffle && deck === "infection"}
      {#key shuffle.key}
        <!-- The discard pile comes in as two halves, is riffled together and drops onto the deck. -->
        <span
          class="riffle"
          aria-hidden="true"
          data-testid="intensify-riffle"
          data-cards={shuffle.cards}
        >
          {#each { length: Math.min(RIFFLED, Math.max(2, shuffle.cards)) } as _, index (index)}
            <i class={index % 2 ? "odd" : "even"} style:--i={index}></i>
          {/each}
        </span>
      {/key}
    {/if}
    <span class="who"><i></i>{name ?? "Everyone"}</span>
    {#if go}
      <button
        class="go"
        disabled={action!.busy}
        onclick={() => !action!.busy && action!.onclick()}
        data-testid="turn-desk-go"
        >{go}{#if !action!.busy}<Beacon turns={5} />{/if}</button
      >
    {:else if badge}
      <span
        class="badge"
        class:alarm={task === "bottom" || (task === "flip" && gathering)}
        data-testid="turn-desk-badge">{badge}</span
      >
    {/if}
  </div>
  <!-- A drawn Player card is laid over this by `CardFlights`, which finds it by its mark. -->
  <div class="slot" {@attach touchPreview(".layer")} data-turn-slot data-testid="infection-draw">
    {#each stack as entry, index (entry.key)}
      <div class="layer" style:--z={stack.length - index} data-order={index} in:fromDeck out:leave>
        <div class="whole" data-ping={`infection:${entry.card.id}`}>
          <InfectionCard card={entry.card} />
        </div>
      </div>
    {/each}
  </div>
</section>

<style>
  .desk {
    display: flex;
    align-items: flex-end;
    gap: 0.7rem;
    width: max-content;
    pointer-events: none;
  }

  .desk.right {
    flex-direction: row-reverse;
  }

  /* Both decks stand in the one place: as the Player deck leaves, the Infection deck comes in over it. */
  .well {
    display: grid;
    justify-items: center;
    gap: 0.3rem;
    pointer-events: auto;
  }

  .deck {
    grid-area: 1 / 1;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    cursor: default;
  }

  .pile {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    width: 5.6rem;
    height: 7.6rem;
    padding: 0.7rem 0.4rem 0.55rem;
    border: 2px solid rgb(244 232 205 / 0.55);
    border-radius: 0.5rem;
    background:
      radial-gradient(circle at 50% 38%, rgb(255 244 214 / 0.14), transparent 62%),
      repeating-linear-gradient(135deg, #5d5446 0 0.4rem, #544b3e 0.4rem 0.8rem);
    color: #f4e8cd;
    /* The cards under the top one, as a pile shows its edge. */
    box-shadow:
      0.18rem 0.18rem 0 #3f382e,
      0.36rem 0.36rem 0 #2f2a23,
      0 0.9rem 1.8rem rgb(0 0 0 / 0.5);
    transition:
      transform 180ms ease,
      box-shadow 180ms ease;
  }

  .infection .pile {
    border-color: rgb(147 178 54 / 0.7);
    background:
      radial-gradient(circle at 50% 38%, rgb(147 178 54 / 0.2), transparent 62%),
      repeating-linear-gradient(135deg, #2c2733 0 0.4rem, #262130 0.4rem 0.8rem);
    color: #cfe38a;
    box-shadow:
      0.18rem 0.18rem 0 #1d1922,
      0.36rem 0.36rem 0 #141118,
      0 0.9rem 1.8rem rgb(0 0 0 / 0.5);
  }

  /* Over the deck, in its cell of the well. Every card back plays once and ends unseen on the pile. */
  .riffle {
    position: relative;
    grid-area: 1 / 1;
    z-index: 3;
    width: 5.6rem;
    height: 7.6rem;
    pointer-events: none;
  }

  .riffle i {
    position: absolute;
    inset: 0;
    border: 2px solid rgb(147 178 54 / 0.7);
    border-radius: 0.5rem;
    background: repeating-linear-gradient(135deg, #2c2733 0 0.4rem, #262130 0.4rem 0.8rem);
    box-shadow: 0 0.3rem 0.7rem rgb(0 0 0 / 0.5);
    opacity: 0;
    animation: riffle-even 1500ms cubic-bezier(0.4, 0, 0.3, 1) calc(var(--i) * 55ms) 1 both;
  }

  .riffle i.odd {
    animation-name: riffle-odd;
  }

  /* Each half arrives from its side, hangs a moment, then its cards fall onto the pile one after another. */
  @keyframes riffle-even {
    0% {
      opacity: 0;
      transform: translate(-7rem, -3rem) rotate(-24deg);
    }
    22%,
    52% {
      opacity: 1;
      transform: translate(-2.4rem, calc(-1.4rem - var(--i) * 0.14rem)) rotate(-11deg);
    }
    80% {
      opacity: 1;
      transform: translate(0, -0.5rem) rotate(0deg);
    }
    92% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
      transform: none;
    }
  }

  @keyframes riffle-odd {
    0% {
      opacity: 0;
      transform: translate(7rem, -3rem) rotate(24deg);
    }
    22%,
    52% {
      opacity: 1;
      transform: translate(2.4rem, calc(-1.4rem - var(--i) * 0.14rem)) rotate(11deg);
    }
    80% {
      opacity: 1;
      transform: translate(0, -0.5rem) rotate(0deg);
    }
    92% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
      transform: none;
    }
  }

  .emblem {
    width: 2.2rem;
    height: 2.2rem;
    font-size: 2rem;
    line-height: 2.2rem;
    text-align: center;
  }

  .label {
    font-size: 0.66rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .count {
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 400;
    line-height: 1;
  }

  .deck.ready {
    cursor: pointer;
  }

  /* A few beats and then still: a pulse that never ends keeps the whole page drawing (see AGENTS.md). */
  .deck.ready .pile {
    animation: beckon 1.5s ease-in-out 6;
    box-shadow:
      0.18rem 0.18rem 0 #3f382e,
      0.36rem 0.36rem 0 #2f2a23,
      0 0 0 0.16rem rgb(227 178 60 / 0.75),
      0 0.9rem 1.8rem rgb(0 0 0 / 0.5);
  }

  .deck.infection.ready .pile {
    box-shadow:
      0.18rem 0.18rem 0 #1d1922,
      0.36rem 0.36rem 0 #141118,
      0 0 0 0.16rem rgb(147 178 54 / 0.8),
      0 0.9rem 1.8rem rgb(0 0 0 / 0.5);
  }

  .deck.ready:hover .pile,
  .deck.ready:focus-visible .pile {
    transform: translateY(-0.25rem) scale(1.04);
  }

  @keyframes beckon {
    0%,
    100% {
      transform: none;
    }
    50% {
      transform: translateY(-0.2rem) scale(1.05);
    }
  }

  .who {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.1rem 0.5rem;
    border-radius: 2px;
    background: var(--seat);
    color: var(--on);
    font-size: 0.78rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .who i {
    flex: none;
    width: 0.4rem;
    height: 0.4rem;
    border: 2px solid currentColor;
    border-radius: 50%;
  }

  .badge {
    padding: 0.18rem 0.55rem;
    border-radius: 2px;
    background: rgb(20 16 12 / 0.9);
    color: var(--paper);
    font-size: 0.78rem;
    font-weight: 600;
    white-space: nowrap;
    box-shadow: 0 0.4rem 1rem rgb(0 0 0 / 0.45);
  }

  .badge.alarm {
    background: #a8261c;
    color: #fff3e6;
  }

  .go {
    position: relative;
    padding: 0.34rem 1.1rem;
    border: 0;
    border-radius: 3px;
    background: #e3b23c;
    color: #1c140a;
    font: inherit;
    font-size: 0.92rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 0.4rem 1rem rgb(0 0 0 / 0.45);
    /* A few beats and then still, like the deck. */
    animation: beckon 1.5s ease-in-out 6;
  }

  .go:disabled {
    opacity: 0.55;
    cursor: default;
    animation: none;
  }

  .go:not(:disabled):hover,
  .go:not(:disabled):focus-visible {
    background: #f0c455;
  }

  /*
	 * Every card flipped stays whole. The first lies at the foot, level with the deck, and each one after it is laid
	 * on top a little higher, so the name at the foot of every card under it still shows.
	 */
  .slot {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    width: 9.6rem;
    min-height: 9.4rem;
    --card-size: 0.86rem;
    perspective: 40rem;
  }

  .desk.right .slot {
    align-items: flex-end;
  }

  /* A layer is as tall as the strip a card keeps in view. Its card stands on the layer's foot and reaches up past it. */
  .layer {
    position: relative;
    z-index: var(--z);
    flex: none;
    width: 11em;
    height: 2.75em;
    font-size: var(--card-size);
    pointer-events: none;
  }

  .whole {
    position: absolute;
    bottom: 0;
    left: 0;
    pointer-events: auto;
    transition: translate 180ms ease;
  }

  /* A card under the others comes to the front while the pointer rests on its name. */
  .layer:global([data-touch-preview]) {
    z-index: 40;
  }

  .layer:global([data-touch-preview]) .whole {
    translate: 0 -0.3em;
  }

  @media (hover: hover) {
    .layer:hover {
      z-index: 40;
    }

    .layer:hover .whole {
      translate: 0 -0.3em;
    }
  }
</style>
