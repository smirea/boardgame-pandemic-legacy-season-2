<script lang="ts">
  import { getContext, onDestroy } from "svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { CardId, PlayerCard as PlayerCardType } from "@repo/game";
  import PlayerCard from "./PlayerCard.svelte";

  const hoverCard = getContext<((cards: CardId | CardId[] | null) => void) | undefined>(
    "card-hover",
  );

  type Props = {
    label: string;
    cards: PlayerCardType[];
    /** The em the cards are drawn in. */
    size: string;
    testid?: string;
  };

  let { label, cards, size, testid }: Props = $props();

  // Fanned as a player holds their own hand: tighter the more cards there are.
  const angle = (index: number) =>
    (index - (cards.length - 1) / 2) * Math.min(4.5, 22 / cards.length);

  let hovered = false;
  $effect(() => {
    if (!cards.length && hovered) {
      hovered = false;
      hoverCard?.(null);
    }
  });
  onDestroy(() => {
    if (hovered) hoverCard?.(null);
  });
</script>

{#if cards.length}
  <div
    class="fan"
    style:--card-size={size}
    style:--overlap={`${Math.max(0.6, Math.min(4, (cards.length - 2) * 0.7))}em`}
    role="group"
    aria-label={label}
    data-testid={testid}
    onpointerenter={() => (hovered = true)}
    onpointerleave={() => (hovered = false)}
    {@attach feedback(undefined, () => ({ label, count: cards.length }))}
  >
    {#each cards as card, index (card.id)}
      <div class="slot">
        <div
          class="lift"
          data-ping={`card:${card.id}`}
          style:--angle={`${angle(index)}deg`}
          style:--drop={`${Math.abs(angle(index)) * 0.06}rem`}
        >
          <PlayerCard {card} />
        </div>
      </div>
    {/each}
  </div>
{/if}

<style>
  /* No tray: each card carries its own shadow onto the map. */
  .fan {
    display: flex;
    justify-content: center;
    padding-inline: calc(var(--overlap) / 2);
    font-size: var(--card-size);
    pointer-events: none;
  }

  .slot {
    position: relative;
    margin-inline: calc(var(--overlap) / -2);
    pointer-events: auto;
  }

  .slot:hover {
    z-index: 6;
  }

  .slot:has(:focus-visible),
  .slot:has(:global(.focus-only):focus) {
    z-index: 5;
  }

  .lift {
    position: relative;
    border-radius: 0.4rem;
    filter: drop-shadow(0 0.45rem 0.7rem rgb(0 0 0 / 0.5));
    transform: translateY(var(--drop)) rotate(var(--angle));
    transform-origin: 50% 140%;
    transition: transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  /* A card pointed at rises out of the fan, mostly straightened and large enough to read. */
  .slot:hover .lift,
  .slot:has(:focus-visible) .lift,
  .slot:has(:global(.focus-only):focus) .lift {
    transform: translateY(-0.65rem) rotate(calc(var(--angle) * 0.15)) scale(1.22);
  }
</style>
