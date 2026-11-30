<script lang="ts">
  import { TurnInterlude as EngineTurnInterlude } from "@stefan.inc/boardgame-engine/svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { Character, SeatId } from "@repo/game";
  import { characterVoice } from "#lib/characters/voice.svelte.ts";
  import CharacterSheet from "./characters/CharacterSheet.svelte";

  type Props = {
    name: string;
    color: string;
    seat: SeatId;
    character: Character | null;
    danger?: boolean;
    mine: boolean;
    ondone: () => void;
  };

  let { name, color, seat, character, danger = false, mine, ondone }: Props = $props();

  const side = $derived(
    document.querySelector(`.place[data-seat="${seat}"]`)?.matches(".tr, .br") ? "right" : "left",
  );

  function onstart() {
    if (character) {
      characterVoice.playFor(character, danger ? "danger" : "punchline", {
        priority: "game",
        interrupt: true,
      });
    }
  }
</script>

{#snippet sheet()}
  <CharacterSheet
    character={character!}
    tone="mine"
    {color}
    {side}
    showJournal={false}
    label="Next turn card"
  />
{/snippet}

<EngineTurnInterlude
  {name}
  {color}
  {mine}
  originSelector={`.place[data-seat="${seat}"] .slip`}
  {onstart}
  {ondone}
  children={character ? sheet : undefined}
  {@attach feedback("Next turn", () => ({ name, seat, mine }))}
/>
