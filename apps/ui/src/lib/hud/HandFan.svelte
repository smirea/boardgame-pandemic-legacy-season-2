<script lang="ts">
  import { HandFan as EngineHandFan } from "@stefan.inc/boardgame-engine/svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { getContext, onDestroy } from "svelte";
  import type { CardId, PlayerCard as PlayerCardType } from "@repo/game";
  import PlayerCard from "./PlayerCard.svelte";

  const hoverCard = getContext<((cards: CardId | CardId[] | null) => void) | undefined>(
    "card-hover",
  );

  type Props = {
    label: string;
    cards: PlayerCardType[];
    size: string;
    testid?: string;
  };

  let { label, cards, size, testid }: Props = $props();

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

<EngineHandFan
  {label}
  items={cards}
  keyOf={(card) => card.id}
  pingOf={(card) => `card:${card.id}`}
  {size}
  {testid}
  onhoverchange={(next) => (hovered = next)}
  {@attach feedback(undefined, () => ({ label, count: cards.length }))}
>
  {#snippet card(entry)}
    <PlayerCard card={entry} />
  {/snippet}
</EngineHandFan>
