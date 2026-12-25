<!--
  Markup the Frequency Scanner card and its dialog share. Each sizes it in its own unit, so the styles
  stay with them.
-->
<script lang="ts" module>
  import type { ScannerSlot } from "#lib/cards/playerPrint.ts";
  import RichText from "#lib/hud/RichText.svelte";

  export { reveal, bottom };
</script>

{#snippet reveal(reward: ScannerSlot["reveal"], badge: string)}
  {#if reward.kind === "door"}
    <span class={badge}>{reward.door}</span>
  {:else if reward.count === 2}
    <svg class="cards-ico" viewBox="0 0 24 22" aria-label="2 cards">
      <rect x="2" y="4" width="12" height="15" rx="1.5" />
      <rect x="9" y="1.5" width="12" height="15" rx="1.5" />
    </svg>
  {:else}
    <svg class="cards-ico" viewBox="0 0 24 22" aria-label="1 card">
      <rect x="6" y="3" width="12" height="16" rx="1.5" />
    </svg>
  {/if}
{/snippet}

{#snippet bottom()}
  <div class="scanner-bottom">
    <div class="scanner-legend">
      <strong>IF YOU REVEAL:</strong>
      <ul>
        <li><span class="door-badge sm">#</span>: Open the dossier door.</li>
        <li>
          <span class="ico-inline" aria-hidden="true">
            <svg class="cards-ico inline" viewBox="0 0 24 22"
              ><rect x="6" y="3" width="12" height="16" rx="1.5" /></svg
            >
            or
            <svg class="cards-ico inline" viewBox="0 0 24 22"
              ><rect x="2" y="4" width="12" height="15" rx="1.5" /><rect
                x="9"
                y="1.5"
                width="12"
                height="15"
                rx="1.5"
              /></svg
            >
          </span>: <RichText
            text="Take 1 or 2 cards from the top of the Player discard pile and add them to your hand. (You may not take Epidemic cards.)"
          />
        </li>
      </ul>
    </div>
    <div class="scanner-knobs" aria-hidden="true">
      <span class="knob big"></span>
      <span class="jack"></span>
      <span class="knob"></span>
    </div>
  </div>
{/snippet}
