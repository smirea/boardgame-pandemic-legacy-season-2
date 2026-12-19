<script lang="ts">
  import Beacon from "#lib/Beacon.svelte";

  export type CubeControl = {
    /** Highlighted while the Transfer action is aimed. */
    lit: boolean;
    label: string;
    hint?: string;
    onclick: () => void;
  };

  type Props = {
    /** Supply cubes on the card. */
    supplies: number;
    /** Cubes flying in, whose places stand empty until they land. */
    coming?: number;
    /** Which side of the card the figure stands on: cubes march inward from that edge. */
    side?: "left" | "right";
    /** When set, clicking the cubes directly transfers a cube between players. */
    action?: CubeControl | null;
  };

  let { supplies, coming = 0, side = "left", action = null }: Props = $props();

  const clickable = $derived(Boolean(action && supplies > 0));
</script>

{#if supplies + coming > 0}
  {#if clickable && action}
    <button
      type="button"
      class="cubes clickable"
      class:right={side === "right"}
      class:lit={action.lit}
      aria-label={action.label}
      data-testid="transfer-cubes"
      onclick={(event) => {
        event.stopPropagation();
        action.onclick();
      }}
    >
      {#if action.lit}<Beacon gap="0.18rem" width="0.13rem" glow="0.65rem" />{/if}
      {#each { length: supplies + coming } as _, index (index)}
        <i class:coming={index >= supplies} data-cube={index >= supplies ? "coming" : "solid"}></i>
      {/each}
    </button>
  {:else}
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
{/if}

<style>
  .cubes {
    position: relative;
    display: inline-flex;
    flex-wrap: wrap-reverse;
    gap: var(--cube-gap, 2px);
    max-width: 100%;
    filter: drop-shadow(var(--cube-shadow, 0 1px 2px rgb(0 0 0 / 0.7)));
  }

  .cubes.right {
    flex-direction: row-reverse;
  }

  .cubes.clickable {
    margin: -0.24em -0.32em;
    padding: 0.24em 0.32em;
    border: 1px solid rgb(255 210 112 / 0.35);
    border-radius: 0.35em;
    background: rgb(22 16 8 / 0.35);
    cursor: pointer;
    pointer-events: auto;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      transform 140ms ease;
  }

  .cubes.clickable:hover,
  .cubes.clickable:focus-visible {
    border-color: #ffd36a;
    background: rgb(48 33 12 / 0.68);
    outline: none;
    transform: translateY(-2px) scale(1.06);
  }

  .cubes.clickable.lit {
    border-color: #ffc93a;
    background: rgb(52 36 10 / 0.72);
  }

  .cubes.clickable:active {
    transform: translateY(0) scale(0.97);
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
    transition: transform 140ms ease;
  }

  .clickable:hover i:not(.coming) {
    transform: scale(1.08);
  }

  i.coming {
    visibility: hidden;
  }

  @media (any-pointer: coarse) {
    .cubes.clickable::after {
      content: "";
      position: absolute;
      inset: -8px;
    }
  }
</style>
