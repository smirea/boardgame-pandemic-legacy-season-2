<script lang="ts">
  import type { LabGem } from "./campaignEnd.ts";

  type Props = { gem: LabGem; size?: string };
  let { gem, size = "1.05rem" }: Props = $props();
</script>

<svg
  class="lab-gem {gem}"
  viewBox="0 0 20 20"
  style:width={size}
  style:height={size}
  aria-hidden="true"
>
  {#if gem === "opal"}
    <path
      class="body"
      d="M10 1.8 C12.6 5.5 16.4 8.7 16.4 12.6 A6.4 6.4 0 1 1 3.6 12.6 C3.6 8.7 7.4 5.5 10 1.8 Z"
    />
    <path class="facet" d="M10 5.4 L12.9 11.7 L10 15.8 L7.1 11.7 Z" />
  {:else if gem === "jade"}
    <path
      class="body"
      fill-rule="evenodd"
      d="M6.7 2.2 H13.3 L17.8 6.7 V13.3 L13.3 17.8 H6.7 L2.2 13.3 V6.7 Z M10 7.3 A2.7 2.7 0 1 0 10 12.7 A2.7 2.7 0 1 0 10 7.3 Z"
    />
    <circle class="ring" cx="10" cy="10" r="2.7" />
  {:else if gem === "topaz"}
    <path
      class="body"
      d="M10 1.4 L12.9 7.1 L18.6 10 L12.9 12.9 L10 18.6 L7.1 12.9 L1.4 10 L7.1 7.1 Z"
    />
    <path class="facet" d="M10 5.4 L12.4 10 L10 14.6 L7.6 10 Z" />
  {:else}
    <circle class="body" cx="10" cy="10" r="7.4" />
    <circle class="facet" cx="7.8" cy="7.5" r="2.4" />
    <circle class="ring" cx="10" cy="10" r="4.6" />
  {/if}
</svg>

<style>
  .lab-gem {
    flex: none;
    overflow: visible;
  }

  .body {
    stroke-width: 1.25;
    stroke-linejoin: round;
  }

  .opal .body {
    fill: #5ecfd4;
    stroke: #c4faf6;
  }

  .jade .body {
    fill: #37b371;
    stroke: #b5f8ce;
  }

  .topaz .body {
    fill: #efb034;
    stroke: #ffe799;
  }

  .pearl .body {
    fill: #d8e7f2;
    stroke: #ffffff;
  }

  .facet {
    fill: rgb(255 255 255 / 0.36);
  }

  .ring {
    fill: none;
    stroke: rgb(255 255 255 / 0.45);
    stroke-width: 0.9;
  }
</style>
