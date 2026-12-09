<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { onMount, setContext, tick } from "svelte";
  import Board from "#lib/board/Board.svelte";
  import type { CinemaBoard, CinemaBoardHandle } from "#lib/board/types.ts";
  import InfectionCard from "#lib/cards/InfectionCard.svelte";
  import Crate from "#lib/hud/Crate.svelte";
  import DossierDoor from "#lib/hud/DossierDoor.svelte";
  import LabGemIcon from "#lib/hud/LabGemIcon.svelte";
  import PlayerCard from "#lib/hud/PlayerCard.svelte";
  import ScannerDialog from "#lib/hud/ScannerDialog.svelte";
  import CharacterSheet from "#lib/hud/characters/CharacterSheet.svelte";
  import { shownTrack } from "#lib/hud/characters/Exposure.svelte";
  import { CAST } from "#lib/story/cast.ts";
  import { evaluateTrailerFrame } from "./director.ts";
  import {
    buildScannerCampaign,
    getScenarioBoardView,
    getScenarioWorld,
    TRAILER_CARDS,
    TRAILER_CREW,
  } from "./scenarios.ts";
  import { TRAILER_DURATION_MS, TRAILER_FPS, TRAILER_TOTAL_FRAMES } from "./storyboard.ts";

  type Props = {
    timeMs: number;
    captureMode?: boolean;
    onseek?: (ms: number) => void;
    onreadychange?: (ready: boolean) => void;
  };
  let { timeMs, captureMode = false, onseek, onreadychange }: Props = $props();

  // Provide campaign context so real `CharacterSheet` & `PlayerCard` components render full details.
  const refCampaign = getScenarioWorld("month9-crisis").campaign;
  setContext("campaign", () => refCampaign);
  setContext("card-copies", () => ({ live: 2, discarded: 1 }));

  let boardHandle = $state<CinemaBoardHandle | null>(null);
  let imagesReady = $state(false);
  let boardReady = $state(false);

  const preloadUrls = [
    "/cast/mara.webp",
    "/cast/vey.webp",
    "/figures/survivor-1.webp",
    "/figures/survivor-5.webp",
    "/figures/immunologist.webp",
    "/companions/localResistance.webp",
    "/events/airlift.webp",
    "/events/biodomePrototype.webp",
  ];

  onMount(async () => {
    await Promise.all([
      document.fonts?.ready,
      ...preloadUrls.map(
        (url) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = url;
          }),
      ),
    ]);
    imagesReady = true;
  });

  // Poll `boardHandle.isReady()` briefly until the chart texture & 3D GLB models finish uploading.
  $effect(() => {
    const h = boardHandle;
    if (!h) {
      boardReady = false;
      return;
    }
    if (h.isReady()) {
      boardReady = true;
      return;
    }
    const timer = window.setInterval(() => {
      if (h.isReady()) {
        boardReady = true;
        window.clearInterval(timer);
      }
    }, 60);
    return () => window.clearInterval(timer);
  });

  const ready = $derived(imagesReady && boardReady);
  $effect(() => {
    onreadychange?.(ready);
  });

  const frame = $derived(evaluateTrailerFrame(timeMs));
  const boardView = $derived(getScenarioBoardView(frame.scenario));
  const scannerCampaign = $derived(buildScannerCampaign(frame.scannerView.scratchedCount));

  const cinemaBoard: CinemaBoard = $derived({
    camera: frame.camera,
    clockSec: frame.clockSec,
    coverOverride: frame.fogCover,
    dread: frame.dread,
    explosions: frame.explosions,
    vehicles: frame.vehicles,
    cubeFlights: frame.cubeFlights,
    onready: (h) => {
      boardHandle = h;
    },
  });

  // Expose deterministic frame-capture API on `window.__trailer` for `./scripts/export-trailer.ts`.
  $effect(() => {
    if (typeof window === "undefined") return;
    const api = {
      durationMs: TRAILER_DURATION_MS,
      fps: TRAILER_FPS,
      totalFrames: TRAILER_TOTAL_FRAMES,
      isReady: () => ready,
      getShot: (ms: number) => evaluateTrailerFrame(ms).shot.id,
      seek: async (ms: number) => {
        onseek?.(ms);
        await tick();
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        boardHandle?.renderNow();
      },
    };
    (window as unknown as Record<string, unknown>).__trailer = api;
    return () => {
      if ((window as unknown as Record<string, unknown>).__trailer === api) {
        delete (window as unknown as Record<string, unknown>).__trailer;
      }
    };
  });

  const kaelExposure = $derived.by(() => {
    const kael = TRAILER_CREW[1]!.character;
    const boxes = shownTrack(kael.exposureTrack, frame.crewView.exposureStage === "open" ? 3 : 2);
    if (frame.crewView.exposureStage === "open") boxes[2] = "scar";
    return {
      boxes,
      now: 2,
      stage: frame.crewView.exposureStage,
    };
  });

  const COLD_TELEGRAPH = "HAVEN LOGBOOK · YEAR 71 · ATLANTIC GRID";
  const TITLE_FOOTER = "12 MONTHS · 2–4 PLAYERS · WEBRTC CO-OP · PLAY NOW";
</script>

<div
  class="cinema-frame"
  class:capture={captureMode}
  {@attach feedback("TrailerStage", () => ({
    shot: frame.shot.id,
    surface: frame.surface,
    timeMs: Math.round(frame.timeMs),
    ready,
  }))}
>
  <!-- LAYER 1: Real 3D World Chart (kept hot underneath every cut so WebGL never flashes) -->
  <div
    class="stage-layer board-layer"
    class:dimmed={frame.titleLockup > 0.01}
    class:blurred={frame.surface !== "board" && frame.surface !== "utopia"}
  >
    <Board view={boardView} preserveDrawingBuffer={captureMode} cinema={cinemaBoard} />
  </div>

  <!-- LAYER 2: Shot 03 & 09B — Real Character Sheets + Live Exposure Scratch -->
  {#if frame.surface === "crew" || frame.surface === "montage-crew"}
    <div class="stage-layer overlay-veil crew-stage">
      <div
        class="crew-triad"
        class:montage={frame.surface === "montage-crew"}
        style:transform={`scale(${frame.surface === "montage-crew" ? 1.18 : frame.crewView.focusZoom})`}
      >
        {#each TRAILER_CREW as member, idx (member.character.id)}
          {@const enter = frame.surface === "montage-crew" ? 1 : frame.crewView.stagger[idx]!}
          {@const isCenter = idx === 1}
          {@const isMontageHero = frame.surface === "montage-crew" && idx === 2}
          {#if frame.surface === "crew" || isMontageHero}
            <div
              class="crew-slot"
              class:hero={isCenter || isMontageHero}
              class:scarred={isCenter && frame.crewView.scarSlam > 0.05}
              style:opacity={enter}
              style:transform={`translateY(${(1 - enter) * 44}px) scale(${isCenter ? 1.06 + frame.crewView.scarSlam * 0.04 : 0.94})`}
            >
              <CharacterSheet
                character={member.character}
                campaign={refCampaign}
                tone="mine"
                color={member.color}
                supplies={member.supplies}
                exposure={isCenter ? kaelExposure : undefined}
                showJournal={false}
              />
              {#if isCenter && frame.crewView.scarSlam > 0.05}
                <div
                  class="scar-stamp"
                  style:opacity={frame.crewView.scarSlam}
                  style:transform={`scale(${1.65 - frame.crewView.scarSlam * 0.65}) rotate(-9deg)`}
                >
                  SCAR TAKEN · EXPOSURE
                </div>
              {/if}
            </div>
          {/if}
        {/each}
      </div>
    </div>
  {/if}

  <!-- LAYER 3: Shot 04 — Unseal the Legacy (Package 6 Crate, 3 Dossier Doors, City/Companion/Event Cards & Hollow Men Slam) -->
  {#if frame.surface === "unseal"}
    <div class="stage-layer overlay-veil unseal-stage">
      <div class="unseal-layout">
        <div class="seals-column">
          <div class="crate-wrap" class:opened={frame.unsealView.crateOpen}>
            <span class="seal-tag">PACKAGE 06</span>
            <Crate id={6} open={frame.unsealView.crateOpen} />
          </div>
          <div class="doors-row">
            {#each frame.unsealView.doors as d (d.id)}
              <div class="door-slot">
                <DossierDoor id={d.id} open={d.open} tearing={d.tearing} />
              </div>
            {/each}
          </div>
        </div>

        <div class="cards-spread">
          <div
            class="spread-card c1"
            style:opacity={frame.unsealView.cardsFan}
            style:transform={`translate(${-118 - (1 - frame.unsealView.cardsFan) * 35}%, 8%) rotate(-12deg) scale(1.36)`}
          >
            <PlayerCard card={TRAILER_CARDS.citySanFrancisco} />
          </div>
          <div
            class="spread-card c2"
            style:opacity={frame.unsealView.cardsFan}
            style:transform={`translate(${-42 - (1 - frame.unsealView.cardsFan) * 18}%, -4%) rotate(-4deg) scale(1.36)`}
          >
            <PlayerCard card={TRAILER_CARDS.eventAirlift} />
          </div>
          <div
            class="spread-card c3"
            style:opacity={frame.unsealView.cardsFan}
            style:transform={`translate(${38 + (1 - frame.unsealView.cardsFan) * 18}%, -6%) rotate(3deg) scale(1.4)`}
          >
            <PlayerCard card={TRAILER_CARDS.companionOsaka} />
          </div>
          <div
            class="spread-card c4"
            style:opacity={frame.unsealView.cardsFan}
            style:transform={`translate(${118 + (1 - frame.unsealView.cardsFan) * 35}%, 6%) rotate(11deg) scale(1.36)`}
          >
            <PlayerCard card={TRAILER_CARDS.cityCairo} />
          </div>

          {#if frame.unsealView.hollowSlam > 0.01}
            <div
              class="hollow-slam"
              style:opacity={frame.unsealView.hollowSlam}
              style:transform={`translateY(14%) scale(${1.62 - frame.unsealView.hollowSlam * 0.62}) rotate(${-6 + frame.unsealView.hollowSlam * 4}deg)`}
            >
              <InfectionCard card={TRAILER_CARDS.hollowGather} />
            </div>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  <!-- LAYER 4: Shot 05 — Real Frequency Scanner Dialog with Live Dial Sweep -->
  {#if frame.surface === "scanner"}
    <div class="stage-layer overlay-veil scanner-stage">
      <div class="scanner-zoom" style:transform={`scale(${frame.scannerView.zoom})`}>
        <ScannerDialog campaign={scannerCampaign} onclose={() => {}} />
        <div
          class="scanner-beam"
          aria-hidden="true"
          style:left={`${frame.scannerView.sweepX * 100}%`}
        ></div>
      </div>
    </div>
  {/if}

  <!-- LAYER 5: Shot 06 & 09C — September 09-03 Twist ("2 - It's Wearing Off" on 5 Real Epidemic Cards) -->
  {#if frame.surface === "wearing-off" || frame.surface === "montage-epidemics"}
    <div class="stage-layer overlay-veil wearing-stage">
      <div class="wearing-alert">
        <span class="alert-dot" aria-hidden="true"></span>
        <strong>INOCULATION FAILING · DOOR 55 OVERWRITE</strong>
        <span class="alert-count">
          “2 – IT’S WEARING OFF” ({frame.wearingOffView.tapedCount} / 5)
        </span>
      </div>
      <div class="epidemic-fan">
        {#each TRAILER_CARDS.epidemics as card, i (card.id)}
          {@const stamped = i < frame.wearingOffView.tapedCount}
          {@const fresh = i === frame.wearingOffView.freshIndex}
          {@const spread = (i - 2) * 8.2}
          {@const arc = Math.abs(i - 2) * 18}
          <div
            class="ep-slot"
            class:stamped
            class:fresh
            style:opacity={frame.wearingOffView.fanIn}
            style:transform={`translateY(${(1 - frame.wearingOffView.fanIn) * -70 + arc}px) rotate(${spread}deg) scale(${fresh ? 1 + frame.wearingOffView.slamPulse * 0.14 : 1})`}
          >
            <PlayerCard {card} wearingOff={stamped} />
            {#if fresh && frame.wearingOffView.slamPulse > 0.1}
              <div class="tape-hit-glow" style:opacity={frame.wearingOffView.slamPulse}></div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <!-- LAYER 6: Shot 08 — Utopia Betrayal Cast Noir Reveal (Mara Vance → Vey) -->
  {#if frame.surface === "utopia"}
    {@const isMara = frame.utopiaView.speaker === "mara"}
    {@const castDef = isMara ? CAST.mara : CAST.vey}
    <div class="stage-layer utopia-stage" data-speaker={frame.utopiaView.speaker}>
      <div class="utopia-noir" style:transform={`scale(${frame.utopiaView.slamScale})`}>
        <figure class="cast-portrait">
          <img src={castDef.image!} alt={castDef.name} />
        </figure>
        <div class="cast-copy">
          <span class="cast-kicker">
            {isMara ? "PACKAGE 8 · BEHIND THE WALLS OF UTOPIA" : "DOOR 17 · DEFECTED HOLLOW MAN"}
          </span>
          <h2>{castDef.name}</h2>
          <p class="cast-role">{castDef.title}</p>
          <blockquote>
            {isMara ? "“This is no utopia.”" : "“This is hell on Earth.”"}
          </blockquote>
          <div class="cast-tag">
            <span class="pulse-dot" aria-hidden="true"></span>
            <span>{isMara ? "UTOPIA PROTOCOL EXPOSED" : "PEARL LABORATORY · LAKE BAIKAL"}</span>
          </div>
        </div>
      </div>
    </div>
  {/if}

  <!-- LAYER 7: Cold Open Cartographic Sea-Mist Iris (0..1.42s) -->
  {#if frame.irisOpen < 0.995}
    <div class="sea-iris" style:opacity={1 - Math.max(0, (frame.irisOpen - 0.6) / 0.4)}>
      <div class="iris-blade top" style:transform={`translateY(${-frame.irisOpen * 106}%)`}></div>
      <div class="iris-blade bottom" style:transform={`translateY(${frame.irisOpen * 106}%)`}></div>
      <div
        class="iris-emblem"
        style:transform={`scale(${1 + frame.irisOpen * 0.42})`}
        style:opacity={Math.max(0, 1 - frame.irisOpen * 1.85)}
      >
        <div class="compass-ring" aria-hidden="true"></div>
        <span class="iris-year">YEAR 71</span>
        <span class="iris-sub">AFTER THE FALL</span>
        {#if frame.coldTypeChars > 0}
          <span class="iris-telegraph">{COLD_TELEGRAPH.slice(0, frame.coldTypeChars)}</span>
        {/if}
      </div>
    </div>
  {/if}

  <!-- LAYER 8: Kinetic Editorial Supercards -->
  {#if frame.superCard}
    <div
      class="super-card"
      data-accent={frame.superCard.accent}
      data-align={frame.superCard.align}
      style:opacity={frame.superCard.opacity}
      style:transform={`translateY(${frame.superCard.slidePx}px)`}
    >
      <span class="super-rule" aria-hidden="true"></span>
      <div class="super-lines">
        <span class="super-kicker">{frame.superCard.kicker}</span>
        <strong class="super-headline">{frame.superCard.headline}</strong>
      </div>
    </div>
  {/if}

  <!-- LAYER 9: Grand Finale Title Slam (Shot 10: 26.45s – 29.90s) -->
  {#if frame.titleLockup > 0.01}
    <div class="finale-lockup" style:opacity={frame.titleLockup}>
      <div
        class="finale-center"
        style:transform={`scale(${1.24 - frame.titleLockup * 0.24})`}
      >
        <span class="finale-eyebrow">SEVENTY-ONE YEARS ON THE SEA · RECOVERED SURVEY CHART</span>
        <h1 class="finale-title">
          <span class="title-top">PANDEMIC LEGACY</span>
          <span class="title-sub">SEASON <span class="title-two">2</span></span>
        </h1>
        <div class="finale-labs" aria-label="Four laboratories: Opal, Jade, Topaz, Pearl">
          <span class="lab-chip"><LabGemIcon gem="opal" size="1.8rem" /><em>OPAL</em></span>
          <span class="lab-chip"><LabGemIcon gem="jade" size="1.8rem" /><em>JADE</em></span>
          <span class="lab-chip"><LabGemIcon gem="topaz" size="1.8rem" /><em>TOPAZ</em></span>
          <span class="lab-chip"><LabGemIcon gem="pearl" size="1.8rem" /><em>PEARL</em></span>
        </div>
        <p class="finale-footer">
          {TITLE_FOOTER.slice(0, frame.titleTypeChars)}<span class="cursor">_</span>
        </p>
      </div>
    </div>
  {/if}

  <!-- LAYER 10: Pyrotechnic Flash Impulse + Cinema Vignette + Fade-to-Black -->
  {#if frame.flashOpacity > 0.005}
    <div class="blast-flash" data-tone={frame.flashTone} style:opacity={frame.flashOpacity}></div>
  {/if}
  <div class="cinema-vignette" aria-hidden="true"></div>
  {#if frame.fadeToBlack > 0.005}
    <div class="fade-curtain" style:opacity={frame.fadeToBlack}></div>
  {/if}
</div>

<style>
  .cinema-frame {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: var(--table);
    container-type: size;
    user-select: none;
  }

  .cinema-frame.capture {
    width: 100vw;
    height: 100vh;
    aspect-ratio: auto;
  }

  .stage-layer {
    position: absolute;
    inset: 0;
  }

  .board-layer {
    z-index: 0;
    transition: filter 120ms linear;
  }

  .board-layer.dimmed {
    filter: brightness(0.42) contrast(1.14) saturate(0.95);
  }

  .board-layer.blurred {
    filter: brightness(0.26) saturate(0.72) contrast(1.08);
  }

  .overlay-veil {
    z-index: 10;
    display: grid;
    place-items: center;
    background:
      radial-gradient(ellipse at 50% 42%, rgb(46 36 24 / 0.56), rgb(14 11 8 / 0.92) 78%);
    overflow: hidden;
  }

  /* ---- SHOT 03: CREW TRIAD ---- */
  .crew-stage {
    padding: 3.5cqh 2.4cqw 9cqh;
  }

  .crew-triad {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 1.6cqw;
    width: 100%;
    height: 100%;
    transform-origin: center center;
  }

  .crew-slot {
    position: relative;
    width: 30.2cqw;
    height: 76cqh;
    display: grid;
    filter: drop-shadow(0 22px 44px rgb(0 0 0 / 0.72));
  }

  .crew-triad.montage .crew-slot {
    width: 34cqw;
    height: 82cqh;
  }

  .crew-slot.scarred {
    filter: drop-shadow(0 0 36px rgb(207 91 62 / 0.65)) drop-shadow(0 22px 44px rgb(0 0 0 / 0.8));
  }

  .scar-stamp {
    position: absolute;
    top: 26%;
    left: 50%;
    translate: -50% -50%;
    z-index: 20;
    padding: 0.45rem 1.25rem;
    border: 3px solid #cf5b3e;
    background: rgb(22 10 8 / 0.92);
    color: #ffd7cc;
    font-family: var(--font-ui);
    font-size: 1.5cqw;
    font-weight: 800;
    letter-spacing: 0.14em;
    white-space: nowrap;
    box-shadow: 0 0 30px rgb(207 91 62 / 0.75);
  }

  /* ---- SHOT 04: UNSEAL LEGACY ---- */
  .unseal-layout {
    display: grid;
    grid-template-columns: 27cqw minmax(0, 1fr);
    align-items: center;
    gap: 2.4cqw;
    width: 94cqw;
    height: 80cqh;
    padding-bottom: 6cqh;
  }

  .seals-column {
    display: grid;
    gap: 3.6cqh;
    justify-items: center;
  }

  .crate-wrap {
    width: 16cqw;
    display: grid;
    gap: 0.45rem;
    justify-items: center;
    filter: drop-shadow(0 18px 34px rgb(0 0 0 / 0.65));
  }

  .seal-tag {
    font-family: var(--font-ui);
    font-size: 1.1cqw;
    font-weight: 700;
    letter-spacing: 0.2em;
    color: var(--paper);
    opacity: 0.88;
  }

  .doors-row {
    display: flex;
    gap: 1.1cqw;
  }

  .door-slot {
    width: 6.8cqw;
    font-size: 1.55cqw;
    filter: drop-shadow(0 10px 22px rgb(0 0 0 / 0.6));
  }

  .cards-spread {
    position: relative;
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
  }

  .spread-card {
    position: absolute;
    font-size: 1.15cqw;
    filter: drop-shadow(0 18px 34px rgb(0 0 0 / 0.78));
  }

  .hollow-slam {
    position: absolute;
    z-index: 15;
    --card-size: 1.92cqw;
    filter:
      drop-shadow(0 0 36px rgb(164 62 42 / 0.7))
      drop-shadow(0 24px 48px rgb(0 0 0 / 0.9));
  }

  /* ---- SHOT 05: FREQUENCY SCANNER ---- */
  .scanner-stage {
    padding: 3cqh 5cqw 7cqh;
  }

  .scanner-zoom {
    position: relative;
    width: min(74cqw, 920px);
    filter: drop-shadow(0 24px 60px rgb(0 0 0 / 0.82));
    overflow: hidden;
    border-radius: 6px;
  }

  .scanner-beam {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 3px;
    background: linear-gradient(180deg, transparent, #f3d27a 25%, #fff5d4 50%, #f3d27a 75%, transparent);
    box-shadow: 0 0 24px 6px rgb(243 210 122 / 0.55);
    pointer-events: none;
    z-index: 25;
  }

  /* ---- SHOT 06: "2 - IT'S WEARING OFF" ---- */
  .wearing-stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3.6cqh;
    padding-bottom: 9cqh;
    background:
      radial-gradient(ellipse at 50% 45%, rgb(132 34 22 / 0.34), rgb(14 10 9 / 0.94) 76%);
  }

  .wearing-alert {
    display: inline-flex;
    align-items: center;
    gap: 0.9cqw;
    padding: 0.55rem 1.4rem;
    border: 1px solid rgb(207 91 62 / 0.75);
    background: rgb(28 13 11 / 0.9);
    color: #f6e7d4;
    font-family: var(--font-ui);
    font-size: 1.15cqw;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    box-shadow: 0 10px 28px rgb(0 0 0 / 0.55);
  }

  .alert-dot {
    width: 0.72cqw;
    height: 0.72cqw;
    border-radius: 999px;
    background: #ef4f34;
    box-shadow: 0 0 12px #ef4f34;
  }

  .alert-count {
    color: #f2be6b;
    font-weight: 700;
  }

  .epidemic-fan {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.6cqw;
    transform: scale(1.26);
    margin-top: 2cqh;
  }

  .ep-slot {
    position: relative;
    margin: 0 -0.95cqw;
    font-size: 1.35cqw;
    filter: drop-shadow(0 18px 34px rgb(0 0 0 / 0.78));
  }

  .ep-slot.stamped {
    filter:
      drop-shadow(0 0 22px rgb(207 91 62 / 0.52))
      drop-shadow(0 18px 34px rgb(0 0 0 / 0.8));
  }

  .tape-hit-glow {
    position: absolute;
    inset: -8px;
    border: 2px solid #f47855;
    border-radius: 10px;
    box-shadow: inset 0 0 24px rgb(244 120 85 / 0.5), 0 0 32px rgb(244 120 85 / 0.75);
    pointer-events: none;
  }

  /* ---- SHOT 08: UTOPIA CAST NOIR ---- */
  .utopia-stage {
    z-index: 12;
    display: grid;
    place-items: center;
    background:
      linear-gradient(90deg, rgb(10 8 7 / 0.92) 0%, rgb(14 10 8 / 0.86) 52%, rgb(10 8 7 / 0.94) 100%),
      radial-gradient(ellipse at 32% 48%, rgb(148 36 22 / 0.34), transparent 72%);
  }

  .utopia-noir {
    display: grid;
    grid-template-columns: 34cqw minmax(0, 1fr);
    align-items: center;
    gap: 3.5cqw;
    width: 84cqw;
    padding-bottom: 5cqh;
  }

  .cast-portrait {
    margin: 0;
    position: relative;
    aspect-ratio: 3 / 4;
    overflow: visible;
    filter:
      drop-shadow(0 24px 46px rgb(0 0 0 / 0.92))
      drop-shadow(0 0 36px rgb(207 91 62 / 0.28));
  }

  .cast-portrait img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    filter: contrast(1.12) saturate(0.95);
  }

  .cast-copy {
    display: grid;
    gap: 1.2cqh;
    padding: 2.6cqh 2.8cqw;
    background: rgb(14 11 9 / 0.74);
    border-left: 2px solid rgb(231 220 198 / 0.18);
    box-shadow: 0 20px 54px rgb(0 0 0 / 0.65);
    color: var(--ink);
  }

  .cast-kicker {
    font-family: var(--font-ui);
    font-size: 1.15cqw;
    font-weight: 700;
    letter-spacing: 0.22em;
    color: #df7456;
    text-transform: uppercase;
  }

  .cast-copy h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 4.2cqw;
    font-weight: 400;
    line-height: 1.04;
    color: #f4ebd8;
  }

  .cast-role {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 1.3cqw;
    letter-spacing: 0.08em;
    color: var(--muted);
    text-transform: uppercase;
  }

  .cast-copy blockquote {
    margin: 1cqh 0;
    padding-left: 1.6cqw;
    border-left: 4px solid #cf5b3e;
    font-family: var(--font-display);
    font-style: italic;
    font-size: 3.1cqw;
    line-height: 1.18;
    color: #fff3de;
  }

  .cast-tag {
    display: inline-flex;
    align-items: center;
    gap: 0.7cqw;
    margin-top: 0.8cqh;
    font-family: var(--font-ui);
    font-size: 1.05cqw;
    font-weight: 700;
    letter-spacing: 0.18em;
    color: #d6a549;
  }

  .pulse-dot {
    width: 0.65cqw;
    height: 0.65cqw;
    border-radius: 999px;
    background: #cf5b3e;
    box-shadow: 0 0 12px #cf5b3e;
  }

  /* ---- LAYER 7: COLD OPEN SEA-MIST IRIS ---- */
  .sea-iris {
    position: absolute;
    inset: 0;
    z-index: 25;
    pointer-events: none;
    display: grid;
    place-items: center;
  }

  .iris-blade {
    position: absolute;
    left: 0;
    right: 0;
    height: 52%;
    background:
      radial-gradient(ellipse at 50% 50%, #241f18, #0e0c0a 78%);
    border-color: rgb(220 207 178 / 0.35);
  }

  .iris-blade.top {
    top: 0;
    border-bottom: 2px solid rgb(220 207 178 / 0.4);
  }

  .iris-blade.bottom {
    bottom: 0;
    border-top: 2px solid rgb(220 207 178 / 0.4);
  }

  .iris-emblem {
    position: relative;
    z-index: 2;
    display: grid;
    place-items: center;
    gap: 0.6cqh;
    text-align: center;
  }

  .compass-ring {
    position: absolute;
    width: 28cqw;
    height: 28cqw;
    border-radius: 999px;
    border: 1.5px solid rgb(220 207 178 / 0.24);
    box-shadow: inset 0 0 40px rgb(214 165 73 / 0.1);
  }

  .iris-year {
    font-family: var(--font-display);
    font-size: 8.2cqw;
    line-height: 0.92;
    letter-spacing: 0.08em;
    color: #efe3c8;
    text-shadow: 0 8px 34px rgb(0 0 0 / 0.8);
  }

  .iris-sub {
    font-family: var(--font-ui);
    font-size: 1.55cqw;
    font-weight: 700;
    letter-spacing: 0.38em;
    color: #d6a549;
  }

  .iris-telegraph {
    margin-top: 1.6cqh;
    font-family: var(--font-mono);
    font-size: 1.05cqw;
    letter-spacing: 0.22em;
    color: rgb(231 220 198 / 0.74);
  }

  /* ---- LAYER 8: KINETIC SUPERCARD TYPOGRAPHY ---- */
  .super-card {
    position: absolute;
    bottom: 5.5cqh;
    left: 4.5cqw;
    z-index: 30;
    display: flex;
    align-items: stretch;
    gap: 1.15cqw;
    padding: 1.35cqh 1.8cqw 1.35cqh 1.4cqw;
    background: rgb(16 14 11 / 0.86);
    border: 1px solid rgb(231 220 198 / 0.2);
    box-shadow: 0 14px 38px rgb(0 0 0 / 0.65);
    max-width: 68cqw;
    pointer-events: none;
  }

  .super-card[data-align="bottom-right"] {
    left: auto;
    right: 4.5cqw;
    flex-direction: row-reverse;
    text-align: right;
    padding: 1.35cqh 1.4cqw 1.35cqh 1.8cqw;
  }

  .super-rule {
    width: 4px;
    flex: none;
    background: var(--paper);
  }

  .super-card[data-accent="haven"] .super-rule { background: #46b595; }
  .super-card[data-accent="amber"] .super-rule { background: #e2b04b; }
  .super-card[data-accent="plague"] .super-rule { background: #93b236; }
  .super-card[data-accent="danger"] .super-rule { background: #cf5b3e; }
  .super-card[data-accent="scanner"] .super-rule { background: #7ec9c2; }

  .super-lines {
    display: grid;
    gap: 0.28cqh;
  }

  .super-kicker {
    font-family: var(--font-ui);
    font-size: 1.05cqw;
    font-weight: 700;
    letter-spacing: 0.22em;
    color: #d6a549;
    text-transform: uppercase;
  }

  .super-card[data-accent="danger"] .super-kicker { color: #ee7c5c; }
  .super-card[data-accent="plague"] .super-kicker { color: #b7d855; }
  .super-card[data-accent="haven"] .super-kicker { color: #78cfb4; }
  .super-card[data-accent="scanner"] .super-kicker { color: #8adbd3; }

  .super-headline {
    font-family: var(--font-display);
    font-size: 2.85cqw;
    font-weight: 400;
    line-height: 1.06;
    color: #f6ecd7;
    letter-spacing: 0.02em;
  }

  /* ---- LAYER 9: GRAND FINALE TITLE LOCKUP ---- */
  .finale-lockup {
    position: absolute;
    inset: 0;
    z-index: 32;
    display: grid;
    place-items: center;
    background:
      radial-gradient(ellipse at 50% 48%, rgb(20 17 13 / 0.35), rgb(10 9 7 / 0.78) 80%);
    pointer-events: none;
  }

  .finale-center {
    display: grid;
    justify-items: center;
    gap: 1.8cqh;
    text-align: center;
    padding: 0 5cqw;
  }

  .finale-eyebrow {
    font-family: var(--font-ui);
    font-size: 1.15cqw;
    font-weight: 700;
    letter-spacing: 0.32em;
    color: #d6a549;
    text-transform: uppercase;
  }

  .finale-title {
    margin: 0;
    display: grid;
    gap: 0.3cqh;
    font-family: var(--font-display);
    font-weight: 400;
    color: #f7eed9;
    text-shadow:
      0 6px 34px rgb(0 0 0 / 0.92),
      0 0 60px rgb(214 165 73 / 0.25);
  }

  .title-top {
    font-size: 5.8cqw;
    letter-spacing: 0.09em;
    line-height: 0.96;
  }

  .title-sub {
    font-size: 3.4cqw;
    letter-spacing: 0.26em;
    color: #dccfb2;
  }

  .title-two {
    color: #e6a83c;
    font-size: 1.24em;
  }

  .finale-labs {
    display: flex;
    align-items: center;
    gap: 2.2cqw;
    margin-top: 0.6cqh;
    padding: 0.85cqh 2cqw;
    border-top: 1px solid rgb(231 220 198 / 0.28);
    border-bottom: 1px solid rgb(231 220 198 / 0.28);
    background: rgb(16 14 11 / 0.62);
  }

  .lab-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.55cqw;
  }

  .lab-chip em {
    font-style: normal;
    font-family: var(--font-ui);
    font-size: 1.05cqw;
    font-weight: 700;
    letter-spacing: 0.2em;
    color: #e7dcc6;
  }

  .finale-footer {
    margin: 0.6cqh 0 0;
    font-family: var(--font-mono);
    font-size: 1.1cqw;
    letter-spacing: 0.2em;
    color: rgb(231 220 198 / 0.84);
    min-height: 1.5em;
  }

  .cursor {
    color: #d6a549;
  }

  /* ---- LAYER 10: FLASH, VIGNETTE & FADE ---- */
  .blast-flash {
    position: absolute;
    inset: 0;
    z-index: 36;
    pointer-events: none;
    mix-blend-mode: screen;
    background: radial-gradient(circle at 50% 48%, #fff6d9, #e68232 52%, transparent 88%);
  }

  .blast-flash[data-tone="plague"] {
    background: radial-gradient(circle at 50% 48%, #e4f8a4, #7fa326 52%, transparent 88%);
  }

  .blast-flash[data-tone="crimson"] {
    background: radial-gradient(circle at 50% 48%, #ffd0c4, #cf462b 52%, transparent 88%);
  }

  .cinema-vignette {
    position: absolute;
    inset: 0;
    z-index: 38;
    pointer-events: none;
    background: radial-gradient(ellipse at 50% 50%, transparent 56%, rgb(8 7 5 / 0.72) 100%);
  }

  .fade-curtain {
    position: absolute;
    inset: 0;
    z-index: 40;
    background: #070605;
    pointer-events: none;
  }
</style>
