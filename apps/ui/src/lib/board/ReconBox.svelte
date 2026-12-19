<script lang="ts" module>
  const stop = (event: PointerEvent) => event.stopPropagation();
  // Svelte handles `onpointerdown` at the document, after the controls have already captured the pointer.
  const keepFromCamera = (node: HTMLElement) => {
    node.addEventListener("pointerdown", stop);
    return () => node.removeEventListener("pointerdown", stop);
  };
</script>

<script lang="ts">
  import { clampToViewport } from "#lib/cards/fit.ts";
  import { previewRegion } from "@stefan.inc/boardgame-engine/browser";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { T } from "@threlte/core";
  import { HTML } from "@threlte/extras";
  import { Tween } from "svelte/motion";
  import Beacon from "#lib/Beacon.svelte";
  import { inkOn } from "@stefan.inc/boardgame-engine";
  import { plain } from "#lib/hud/rich.ts";
  import RichText from "#lib/hud/RichText.svelte";
  import { CITY_COLOR } from "./CityMarker.svelte";
  import Glyph from "./Glyph.svelte";
  import { reconHint } from "./hints";
  import type { BoardPoint } from "./projection";
  import { LAND_HEIGHT } from "./projection";
  import { reconBoxRem } from "./reconLayout";
  import type { ReconBoxView } from "./types";

  type Props = {
    box: ReconBoxView;
    /** The route's city. */
    from: BoardPoint;
    /** Where the box is printed, out toward the region it reveals. */
    at: BoardPoint;
    /** False once the route is taken: the box fades with the fog it pointed into. */
    shown: boolean;
    /** Below 1 while the camera is zoomed out past the view the boxes were placed for. */
    scale: number;
    /** While the players aim at cities, the box lets a click through to a city it overlaps. */
    passive?: boolean;
    onrecon: () => void;
    /** Fires when the pointer or keyboard focus enters or leaves the box. */
    onhover?: (active: boolean) => void;
  };

  let { box, from, at, shown, scale, passive = false, onrecon, onhover }: Props = $props();

  /** The leader starts at the rim of the city's pieces. */
  const CLEAR_OF_CITY = 3.4;
  /** Just above the fog's lowest sheet, where the city names are printed. */
  const INK = LAND_HEIGHT + 0.2;

  let expanded = $state(false);
  let inspecting = $state(false);
  const preview = $derived(
    previewRegion(box.aimed ? null : "button", (node, touch) => {
      expanded = !!node;
      inspecting = touch;
    }),
  );
  const canRecon = $derived(box.state === "ready" && shown);

  $effect(() => {
    if (!expanded) return;
    onhover?.(true);
    return () => onhover?.(false);
  });

  const text = $derived(reconHint(box));
  const tint = $derived(CITY_COLOR[box.color]);
  const anchorY = $derived(-(reconBoxRem(box).height / 2));
  const ink = new Tween(0, { duration: 1400 });
  $effect(() => {
    ink.target = shown ? 1 : 0;
  });
  const leader = $derived.by(() => {
    const dx = at.x - from.x;
    const dz = at.z - from.z;
    const span = Math.hypot(dx, dz);
    if (span < 1e-3) return { x: from.x, z: from.z, length: 0, angle: 0 };
    const length = Math.max(0, span - CLEAR_OF_CITY);
    const mid = CLEAR_OF_CITY + length / 2;
    const ux = dx / span;
    const uz = dz / span;
    return { x: from.x + ux * mid, z: from.z + uz * mid, length, angle: Math.atan2(-uz, ux) };
  });
</script>

{#if ink.current > 0.01}
  <T.Mesh
    position={[leader.x, INK, leader.z]}
    rotation={[-Math.PI / 2, 0, leader.angle]}
    scale.y={expanded ? 1.3 : 1}
    renderOrder={4}
  >
    <T.PlaneGeometry args={[leader.length, 0.22]} />
    <T.MeshBasicMaterial
      color={tint}
      transparent
      opacity={(expanded ? 0.98 : 0.8) * ink.current}
      depthWrite={false}
    />
  </T.Mesh>
{/if}

<!--
	The board prints each recon route beside its city as a compact box reaching into the unexplored region it opens,
	expanding downward on hover or focus to show the full cost and target city while highlighting that city on the
	board. The box keeps one size on screen down to the fitted view's zoom and shrinks with the map past it, while its
	leader is inked on the chart. The camera controls listen on the element the box is drawn into and capture the
	pointer, which would turn a click into a drag.
-->
<HTML
  position={[at.x, INK, at.z]}
  pointerEvents={shown ? "auto" : "none"}
  zIndexRange={[10, 5]}
  wrapperClass={expanded ? "recon-portal-open" : undefined}
>
  <!-- Threlte reads `pointerEvents` once, so passing clicks through while aiming is set here. -->
  <div class="zoom" style:scale={inspecting ? 1 : scale} style:pointer-events={passive ? "none" : null}>
    <div
      class="recon {box.state}"
      class:gone={!shown}
      class:expanded
      style:--tint={tint}
      style:--tint-ink={inkOn(tint)}
      style:--anchor-y="{anchorY}rem"
      role="presentation"
      {@attach shown && !passive ? preview : undefined}
      {@attach inspecting ? clampToViewport : undefined}
      {@attach feedback(`Recon box: ${box.name}`, () => ({ ...box }))}
    >
      <!-- Never HTML `disabled` so hovering and keyboard focus always expand the box and highlight its city. -->
      <button
        type="button"
        data-recon={box.route}
        data-state={box.state}
        aria-disabled={!canRecon || undefined}
        tabindex={shown ? 0 : -1}
        aria-label="Recon {text.title}. {plain(text.description)}.{text.status
          ? ` ${text.status}.`
          : ''}"
        onclick={() => canRecon && onrecon()}
        {@attach keepFromCamera}
      >
        <span class="head">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="5.5" fill="none" stroke-width="1.6" />
            <path d="M8 3.5 9.6 8 8 12.5 6.4 8Z" />
          </svg>
          <strong>{text.title}</strong>
        </span>
        <span class="cost" aria-hidden="true">
          <span class="cards">
            {#each { length: box.count } as _, index (index)}
              <i>{box.unique ? String.fromCharCode(65 + index) : "★"}</i>
            {/each}
          </span>
          {#if box.needsCenter}
            <span class="center-req"><Glyph glyph="center" /></span>
          {/if}
        </span>
        {#if expanded}
          <span class="details" aria-hidden="true">
            <span class="desc"><RichText text={text.description} /></span>
            {#if text.status}
              <span class="status"><RichText text={text.status} /></span>
            {/if}
          </span>
        {/if}
        {#if box.aimed && box.state === "ready" && shown}<Beacon />{/if}
      </button>
    </div>
  </div>
</HTML>

<style>
  /* Threlte sets inline z-index on its <HTML> portal root only on camera moves, so lift the hovered box above sibling boxes here. */
  :global(.recon-portal-open) {
    z-index: calc(var(--z-hud) - 1) !important;
  }

  :global(.recon-portal-open):has(:global([data-touch-preview])) {
    z-index: var(--z-hover) !important;
  }

  .zoom {
    position: relative;
    width: 0;
    height: 0;
    transform-origin: 0 0;
  }

  .recon {
    position: absolute;
    left: 0;
    top: 0;
    translate: -50% var(--anchor-y);
    transform-origin: 50% calc(-1 * var(--anchor-y));
    transition:
      opacity 1.4s ease,
      scale 1.4s ease,
      filter 1.4s ease;
  }

  .recon.gone {
    opacity: 0;
    scale: 0.85;
    filter: blur(4px);
  }

  button {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 11rem;
    padding: 0;
    border: 2px solid color-mix(in srgb, var(--tint) 80%, #2a2017);
    border-radius: 3px;
    background: color-mix(in srgb, var(--tint) 10%, #f1e8d3);
    box-shadow: var(--slip-shadow);
    color: var(--slip-ink);
    font-family: var(--font-ui);
    font-size: 0.74rem;
    line-height: 1.25;
    text-align: left;
    cursor: pointer;
    transition:
      translate 160ms ease,
      box-shadow 160ms ease,
      border-color 180ms ease,
      background-color 180ms ease;
  }

  /* Takeable now: a halo in the route's colour, and it lifts under the pointer. */
  .ready button {
    box-shadow:
      0 0 0 3px color-mix(in srgb, var(--tint) 45%, transparent),
      var(--slip-shadow);
  }

  .ready.expanded button,
  .ready button:focus-visible {
    translate: 0 -2px;
    outline: none;
    box-shadow:
      0 0 0 4px color-mix(in srgb, var(--tint) 60%, transparent),
      var(--slip-shadow);
  }

  .blocked button,
  .idle button {
    cursor: default;
  }

  /* Mute only the box chrome when blocked so the card pips keep their true colour at full contrast. */
  .blocked:not(.expanded) button {
    border-color: #66625b;
    background: rgb(226 223 217 / 0.88);
  }

  .blocked:not(.expanded) .head {
    background: #66625b;
    color: #ece8e0;
  }

  .blocked:not(.expanded) .center-req {
    color: #78746d;
  }

  /* Restore box chrome colour on hover/focus so the expanded card and city/haven glyphs read clearly. */
  .blocked.expanded button,
  .idle.expanded button {
    box-shadow:
      0 0 0 2px color-mix(in srgb, var(--tint) 35%, transparent),
      var(--slip-shadow);
  }

  .blocked button:focus-visible,
  .idle button:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--tint) 75%, #2a2017);
    outline-offset: 2px;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.18rem 0.55rem;
    border-radius: 1px 1px 0 0;
    background: color-mix(in srgb, var(--tint) 80%, #2a2017);
    color: #f6efdf;
    transition:
      background-color 180ms ease,
      color 180ms ease;
  }

  .head svg {
    flex: none;
    width: 0.85rem;
    height: 0.85rem;
    fill: currentColor;
    stroke: currentColor;
  }

  .head strong {
    font-family: var(--font-display);
    font-size: 0.95rem;
    font-weight: 400;
    line-height: 1.15;
  }

  .cost {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.36rem 0.55rem 0.4rem;
  }

  /* One small card per card the route asks for: a star for any city of the colour, a letter for a different city each. */
  .cards {
    display: flex;
    flex: none;
    gap: 3px;
  }

  .cards i {
    display: grid;
    place-items: center;
    width: 0.82rem;
    height: 1.08rem;
    border: 1px solid color-mix(in srgb, var(--tint) 55%, #140c06);
    border-radius: 2px;
    background: var(--tint);
    color: var(--tint-ink);
    font-size: 0.62rem;
    font-style: normal;
    font-weight: 700;
    line-height: 1;
  }

  .center-req {
    display: inline-flex;
    align-items: center;
    margin-left: auto;
    color: var(--slip-muted);
    font-size: 0.88rem;
    transition: color 180ms ease;
  }

  .details {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    padding: 0.35rem 0.55rem 0.42rem;
    border-top: 1px solid var(--slip-line);
    animation: unfold 140ms ease-out both;
  }

  @keyframes unfold {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
  }

  .desc {
    color: var(--slip-ink);
    font-weight: 500;
    line-height: 1.4;
  }

  .status {
    padding-top: 0.22rem;
    border-top: 1px solid var(--slip-line);
    font-weight: 600;
  }

  .ready .status {
    color: #2f6e5c;
  }

  .blocked .status {
    color: #7d2414;
  }
</style>
