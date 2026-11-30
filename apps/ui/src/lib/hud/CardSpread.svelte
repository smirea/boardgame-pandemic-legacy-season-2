<script lang="ts">
  import { CardSpread as EngineCardSpread } from "@stefan.inc/boardgame-engine/svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type {
    InfectionCard as InfectionCardType,
    PlayerCard as PlayerCardType,
  } from "@repo/game";
  import InfectionCard from "#lib/cards/InfectionCard.svelte";
  import PlayerCard from "./PlayerCard.svelte";

  type Props = {
    label: string;
    cards: { player: PlayerCardType[] } | { infection: InfectionCardType[] };
    cols?: number;
    beside?: "left" | "right";
    size?: string;
    from?: number;
    onselect?: () => void;
    class?: string;
    testid?: string;
  };

  let {
    label,
    cards,
    cols,
    beside,
    size,
    from,
    onselect,
    class: className = "",
    testid,
  }: Props = $props();

  const count = $derived("player" in cards ? cards.player.length : cards.infection.length);
</script>

{#if "player" in cards}
  <EngineCardSpread
    {label}
    items={cards.player}
    keyOf={(card) => card.id}
    aspectFactor={1.5}
    {cols}
    {beside}
    {size}
    {from}
    class={className}
    {testid}
    {@attach feedback(undefined, () => ({ label, count }))}
  >
    {#snippet card(entry)}
      <PlayerCard card={entry} onclick={onselect} />
    {/snippet}
  </EngineCardSpread>
{:else}
  <EngineCardSpread
    {label}
    items={cards.infection}
    keyOf={(card) => card.id}
    aspectFactor={0.7}
    {cols}
    {beside}
    {size}
    {from}
    class={className}
    {testid}
    {@attach feedback(undefined, () => ({ label, count }))}
  >
    {#snippet card(entry)}
      <InfectionCard card={entry} onclick={onselect} />
    {/snippet}
  </EngineCardSpread>
{/if}
