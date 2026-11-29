<script lang="ts">
  import { BIOHAZARD } from "#lib/cards/icons.ts";
  import type { Glyph } from "./hints";

  // Buildings and the anchor take the ink of whatever they sit on; cubes and Hollow Men keep their piece colours.
  // A card or location takes the colour it is known by: its city's region, haven green, or its kind.
  let { glyph, color }: { glyph: Glyph; color?: string } = $props();
</script>

{#if glyph === "port"}
  <b class="glyph port" aria-hidden="true">
    <svg class="shape-svg" viewBox="0 0 16 16">
      <circle cx="8" cy="3.2" r="1.4" fill="none" stroke="currentColor" stroke-width="1.35" />
      <path
        d="M8 4.6V13.8M4.8 6.8H11.2M2.6 9.8Q3.8 14.2 8 14.2Q12.2 14.2 13.4 9.8"
        fill="none"
        stroke="currentColor"
        stroke-width="1.35"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </b>
{:else if glyph === "city"}
  <b class="glyph city" style:--band={color} aria-hidden="true">
    <svg class="shape-svg" viewBox="0 0 16 16">
      <circle class="disc" cx="8" cy="8" r="6.7" />
      <circle class="rim" cx="8" cy="8" r="4.8" fill="none" />
    </svg>
  </b>
{:else if glyph === "haven"}
  <b class="glyph haven" style:--band={color} aria-hidden="true">
    <svg class="shape-svg" viewBox="0 0 16 16">
      <path class="disc" d="M8 1.1 13.98 4.55v6.9L8 14.9 2.02 11.45v-6.9Z" />
      <path class="rim" d="M8 3 12.33 5.5v5L8 13 3.67 10.5v-5Z" fill="none" />
    </svg>
  </b>
{:else if glyph === "epidemic"}
  <b class="glyph epidemic" aria-hidden="true">
    <svg class="bio-svg" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      <path d={BIOHAZARD} fill="currentColor" />
    </svg>
  </b>
{:else if glyph === "event"}
  <b class="glyph event" aria-hidden="true">
    <svg class="event-svg" viewBox="0 0 16 16">
      <path d="M8 2 9.7 6.3 14 8 9.7 9.7 8 14 6.3 9.7 2 8 6.3 6.3Z" fill="currentColor" />
    </svg>
  </b>
{:else if glyph === "objective"}
  <b class="glyph objective" aria-hidden="true">
    <svg class="shape-svg" viewBox="0 0 16 16">
      <path
        d="M8 1.9 9.9 6 14.4 6.5 11.1 9.6 12 14.1 8 11.9 4 14.1 4.9 9.6 1.6 6.5 6.1 6Z"
        fill="currentColor"
      />
    </svg>
  </b>
{:else if glyph === "scar"}
  <b class="glyph scar" aria-hidden="true">
    <svg class="shape-svg" viewBox="0 0 16 16">
      <path d="M9.6 1.2 3.4 9h4.1L6.4 14.8 12.6 7H8.5Z" fill="currentColor" />
    </svg>
  </b>
{:else if glyph === "package"}
  <b class="glyph package" aria-hidden="true">
    <svg class="shape-svg" viewBox="0 0 16 16">
      <rect x="2" y="2" width="12" height="12" rx="1.6" fill="currentColor" />
      <path
        d="M2.5 5.5h11M5.5 8.5h5"
        stroke="rgb(32 20 8 / 0.72)"
        stroke-width="1.3"
        stroke-linecap="round"
      />
    </svg>
  </b>
{:else if glyph === "door"}
  <b class="glyph door" aria-hidden="true">
    <svg class="shape-svg" viewBox="0 0 16 16">
      <rect x="2.5" y="2" width="11" height="12" rx="1.4" fill="currentColor" />
      <path
        d="M4.6 5.4h6.8M4.6 8h6.8M4.6 10.6h6.8"
        stroke="rgb(32 20 8 / 0.65)"
        stroke-width="1.2"
        stroke-linecap="round"
      />
    </svg>
  </b>
{:else if glyph === "lab"}
  <b class="glyph lab" aria-hidden="true">
    <svg class="shape-svg" viewBox="0 0 16 16">
      <path d="M8 1.8 14.3 6.4 11.9 14H4.1L1.7 6.4Z" fill="currentColor" />
    </svg>
  </b>
{:else}
  <b class="glyph {glyph}" style:--band={color} aria-hidden="true"></b>
{/if}

<style>
  .glyph {
    display: inline-block;
    flex: none;
    font-weight: 400;
    line-height: 1;
    vertical-align: middle;
  }

  .supplies,
  .plague {
    width: 0.72em;
    height: 0.72em;
    border: 1px solid #2a2017;
    background: #efe6d2;
  }

  .plague {
    border-color: #3b5210;
    background: #93b236;
  }

  .hollow {
    width: 0.74em;
    height: 0.9em;
    background: #93b236;
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
  }

  .card,
  .infection {
    --band-dark: color-mix(in srgb, var(--band, #8d8476) 55%, #000);
    border: 1px solid var(--band-dark);
    border-radius: 2px;
    box-shadow: inset 0 0 0 1.5px rgb(255 248 228 / 0.18);
  }

  .card {
    width: 0.68em;
    height: 0.94em;
    background: linear-gradient(
      172deg,
      var(--band, #8d8476),
      color-mix(in srgb, var(--band, #8d8476) 80%, #140c06)
    );
  }

  /* Infection cards lie on their side, dark backed, with their city's colour as a band. */
  .infection {
    width: 0.94em;
    height: 0.68em;
    background: linear-gradient(90deg, var(--band, #8d8476) 0 32%, #2b3a2a 32%);
  }

  .center {
    width: 0.92em;
    height: 0.92em;
    background: currentColor;
    clip-path: polygon(50% 0, 100% 45%, 85% 45%, 85% 100%, 15% 100%, 15% 45%, 0 45%);
  }

  .tower {
    width: 0.76em;
    height: 1em;
    background:
      radial-gradient(circle at 50% 18%, currentColor 0 0.17em, transparent 0.18em),
      linear-gradient(currentColor, currentColor) center 0.22em / 2px 100% no-repeat;
  }

  .shelter {
    width: 0.96em;
    height: 0.56em;
    border-radius: 0.56em 0.56em 0 0;
    background: currentColor;
  }

  .epidemic {
    display: inline-grid;
    place-items: center;
    width: 0.84em;
    height: 1.02em;
    border-radius: 2px;
    background: #a8261c;
    color: #f6ead4;
  }

  .bio-svg {
    display: block;
    width: 0.72em;
    height: 0.72em;
  }

  .event {
    display: inline-grid;
    place-items: center;
    width: 0.82em;
    height: 1em;
    border-radius: 2px;
    background: #b08628;
    box-shadow: inset 0 0 0 1px rgb(28 20 8 / 0.45);
    color: #fff6e0;
  }

  .event-svg {
    display: block;
    width: 0.66em;
    height: 0.66em;
  }

  .port,
  .city,
  .haven,
  .package,
  .door,
  .lab,
  .objective,
  .scar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .port {
    width: 0.96em;
    height: 0.96em;
  }

  .city {
    width: 0.88em;
    height: 0.88em;
  }

  .haven {
    width: 0.96em;
    height: 0.96em;
  }

  .package {
    width: 0.9em;
    height: 0.9em;
    color: #b48248;
  }

  .door {
    width: 0.88em;
    height: 0.88em;
    color: #c89d4c;
  }

  .lab {
    width: 0.92em;
    height: 0.92em;
    color: #d9a72e;
  }

  .objective {
    width: 0.92em;
    height: 0.92em;
    color: #d9a72e;
  }

  .scar {
    width: 0.9em;
    height: 0.92em;
    color: #c84232;
  }

  .shape-svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .city .disc {
    fill: var(--band, #8d8476);
    stroke: color-mix(in srgb, var(--band, #8d8476) 45%, #140c06);
    stroke-width: 1.2;
  }

  .haven .disc {
    fill: var(--band, #2f8f74);
    stroke: color-mix(in srgb, var(--band, #2f8f74) 45%, #0c2218);
    stroke-width: 1.2;
    stroke-linejoin: round;
  }

  .city .rim,
  .haven .rim {
    stroke: #efe6d2;
    stroke-width: 1.15;
    stroke-opacity: 0.92;
    stroke-linejoin: round;
  }

  .lab .shape-svg path {
    stroke: rgb(62 42 8 / 0.55);
    stroke-width: 1.1;
    paint-order: stroke;
  }

  .package .shape-svg rect,
  .door .shape-svg rect {
    stroke: rgb(32 20 8 / 0.65);
    stroke-width: 1.1;
    paint-order: stroke;
  }
</style>
