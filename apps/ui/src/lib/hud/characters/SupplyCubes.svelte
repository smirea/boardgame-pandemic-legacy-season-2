<script lang="ts">
  type Props = {
    /** Supply cubes on the card. */
    supplies: number;
    /** Cubes flying in, whose places stand empty until they land. */
    coming?: number;
    /** Which side of the card the figure stands on: cubes march inward from that edge. */
    side?: "left" | "right";
  };

  let { supplies, coming = 0, side = "left" }: Props = $props();
</script>

{#if supplies + coming > 0}
  <span
    class="cubes"
    class:right={side === "right"}
    role={supplies > 0 ? "img" : undefined}
    aria-label={supplies > 0
      ? `${supplies} supply ${supplies === 1 ? "cube" : "cubes"} carried`
      : undefined}
    aria-hidden={supplies === 0 ? "true" : undefined}
  >
    {#each { length: supplies + coming } as _, index (index)}
      <i class:coming={index >= supplies} data-cube={index >= supplies ? "coming" : "solid"}></i>
    {/each}
  </span>
{/if}

<style>
  .cubes {
    display: inline-flex;
    flex-wrap: wrap-reverse;
    gap: var(--cube-gap, 2px);
    max-width: 100%;
    filter: drop-shadow(var(--cube-shadow, 0 1px 2px rgb(0 0 0 / 0.7)));
  }

  .cubes.right {
    flex-direction: row-reverse;
  }

  i {
    flex: none;
    width: var(--cube-size, 0.95rem);
    height: var(--cube-size, 0.95rem);
    border: 1px solid rgb(20 12 4 / 0.55);
    background: conic-gradient(
      from 30deg at 50% 35%,
      #b1a38a 0deg 120deg,
      #e0d5bb 120deg 240deg,
      #fff5dc 240deg
    );
    clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  }

  i.coming {
    visibility: hidden;
  }
</style>
