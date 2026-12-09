<script lang="ts">
  import type { CityId } from "@repo/game";
  import {
    registerTrailerCapture,
    waitAnimationFrame,
  } from "@stefan.inc/boardgame-engine/browser";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { onMount, setContext, tick } from "svelte";
  import Board from "#lib/board/Board.svelte";
  import type { BoardView, CinemaBoard, CinemaBoardHandle } from "#lib/board/types.ts";
  import { BIOHAZARD } from "#lib/cards/icons.ts";
  import InfectionCard from "#lib/cards/InfectionCard.svelte";
  import Crate from "#lib/hud/Crate.svelte";
  import DossierDoor from "#lib/hud/DossierDoor.svelte";
  import LabGemIcon from "#lib/hud/LabGemIcon.svelte";
  import PlayerCard from "#lib/hud/PlayerCard.svelte";
  import CharacterSheet from "#lib/hud/characters/CharacterSheet.svelte";
  import { shownTrack } from "#lib/hud/characters/Exposure.svelte";
  import { CAST } from "#lib/story/cast.ts";
  import { evaluateTrailerFrame } from "./director.ts";
  import {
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
    "/figures/survivor-2.webp",
    "/figures/survivor-5.webp",
    "/figures/immunologist.webp",
    "/companions/engineer.webp",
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

  const boardView: BoardView = $derived.by(() => {
    const base = getScenarioBoardView(frame.scenario);
    if (!frame.infectionView.active) return base;
    const istId = "istanbul" as CityId;
    const ist = base.cities[istId];
    if (!ist) return base;
    return {
      ...base,
      cities: {
        ...base.cities,
        [istId]: {
          ...ist,
          supplies: frame.infectionView.istanbulSupplies,
          plague: frame.infectionView.istanbulPlague,
          infested: frame.infectionView.istanbulPlague > 0,
          spot:
            frame.infectionView.emptyPulse > 0
              ? { tone: "danger", label: null }
              : null,
        },
      },
    };
  });

  const cinemaBoard: CinemaBoard = $derived({
    camera: frame.camera,
    clockSec: frame.clockSec,
    coverOverride: frame.fogCover,
    dread: frame.dread,
    explosions: frame.explosions,
    vehicles: frame.vehicles,
    cubeFlights: frame.cubeFlights,
    skull: frame.skull,
    onready: (h) => {
      boardHandle = h;
    },
  });

  $effect(() =>
    registerTrailerCapture({
      durationMs: TRAILER_DURATION_MS,
      fps: TRAILER_FPS,
      totalFrames: TRAILER_TOTAL_FRAMES,
      isReady: () => ready,
      getShot: (ms) => evaluateTrailerFrame(ms).shot.id,
      seek: async (ms) => {
        onseek?.(ms);
        await tick();
        boardHandle?.renderNow();
        await waitAnimationFrame(1);
        boardHandle?.renderNow();
      },
    }),
  );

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

  const parisScratch = $derived({
    box: 0,
    stage: frame.searchView.scratchStage,
    progress: frame.searchView.scratchProgress,
  });

  const COLD_TELEGRAPH = "HAVEN LOGBOOK · YEAR 71 · ATLANTIC GRID";
  const TITLE_FOOTER = "12 MONTHS · 2–4 PLAYERS · WEBRTC CO-OP · PLAY NOW";
  const INCIDENT_SKULL_PATH =
    "M12 2.5C7.3 2.5 4 5.7 4 10c0 2.4 1.1 4.4 2.8 5.6V18c0 .8.7 1.5 1.5 1.5h7.4c.8 0 1.5-.7 1.5-1.5v-2.4C18.9 14.4 20 12.4 20 10c0-4.3-3.3-7.5-8-7.5Zm-3.1 9.2a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4Zm6.2 0a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4Zm-4.6 6.3v-2h1.2v2h-1.2Zm2.3 0v-2H14v2h-1.2Z";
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
    class:search-dim={frame.surface === "search"}
    class:blurred={frame.surface !== "board" &&
      frame.surface !== "search" &&
      frame.surface !== "utopia"}
  >
    <Board view={boardView} preserveDrawingBuffer={captureMode} cinema={cinemaBoard} />
  </div>

  <!-- LAYER 1B: Shot 05 — Real Infection Step (TurnDesk) & Real Incident Track (Objectives) -->
  {#if frame.infectionView.active}
    {@const inf = frame.infectionView}
    <div class="stage-layer infection-hud">
      <!-- Real Objectives.svelte Incident Track surging at top-center -->
      <div
        class="incident-track-wrap"
        style:transform={`scale(${inf.trackScale})`}
      >
        <div class="incident-bar" class:surged={inf.trackScale > 1.08}>
          {#if inf.trackFlash > 0.01}
            <span class="incident-flash" style:opacity={inf.trackFlash * 0.85} aria-hidden="true"></span>
          {/if}
          {#each { length: inf.incidentLimit } as _, idx (idx)}
            {@const on = idx < inf.incidentFilled}
            {@const fresh = idx === inf.freshPipIndex && inf.trackFlash > 0.05}
            <i
              class="pip"
              class:on
              class:fresh
              class:last={idx === inf.incidentLimit - 1}
              style:transform={fresh
                ? `rotate(45deg) scale(${1.12 + inf.trackFlash * 0.55})`
                : undefined}
            >
              {#if idx === inf.incidentLimit - 1}
                <svg class="skull-pip" viewBox="0 0 24 24" aria-hidden="true">
                  <path d={INCIDENT_SKULL_PATH} />
                </svg>
              {/if}
            </i>
          {/each}
        </div>
        {#if inf.trackScale > 1.1}
          <span class="incident-caption" style:opacity={Math.min(1, (inf.trackScale - 1.1) * 3)}>
            INCIDENT · {inf.incidentLimit - inf.incidentFilled} LEFT BEFORE LOSS
          </span>
        {/if}
      </div>

      <!-- Real TurnDesk-styled Infection Deck & Stacked Flipped InfectionCards on right edge -->
      <div
        class="infect-desk"
        style:opacity={inf.deskSlide}
        style:transform={`translateX(${(1 - inf.deskSlide) * 120}px)`}
      >
        <div class="infect-stack">
          {#each inf.cards as entry, idx (entry.id)}
            {@const t = entry.flipProgress}
            {@const card = TRAILER_CARDS[entry.cardKey]}
            {@const dx = (1 - t) * 195}
            {@const dy = (1 - t) * 42}
            {@const sc = 0.34 + 0.66 * t}
            {@const rotY = (1 - t) * 180}
            <div class="infect-layer" style:--z={inf.cards.length - idx}>
              <div
                class="infect-card-shell"
                class:alarm-card={entry.cardKey === "infectIstanbul2" && t > 0.7}
                style:opacity={Math.min(1, t * 3)}
                style:transform={`translate(${dx}px, ${dy}px) scale(${sc}) rotateY(${rotY}deg)`}
              >
                <InfectionCard {card} />
              </div>
            </div>
          {/each}
        </div>

        <div class="infect-well">
          <div class="infect-pile">
            <svg class="bio-emblem" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="2.2" fill="currentColor" />
              <path d={BIOHAZARD} fill="currentColor" />
            </svg>
            <span class="pile-label">Infection</span>
            <strong class="pile-count">{inf.deckCount}</strong>
          </div>
          <span class="desk-who"><i></i>Maren</span>
          <span class="desk-badge" class:alarm={inf.alarm}>
            {inf.alarm ? "INCIDENT!" : inf.cards.length === 0 ? "Infect · 2 left" : "Flip · 1 left"}
          </span>
        </div>
      </div>
    </div>
  {/if}

  <!-- LAYER 2A: Shot 03 — Search Paris & Reveal Engineer Companion + Maren Greeting -->
  {#if frame.surface === "search"}
    {@const sv = frame.searchView}
    <div class="stage-layer search-stage">
      <div class="search-tableau">
        <div class="search-card-col">
          {#if sv.sparkGlow > 0.01}
            <div
              class="companion-glint"
              style:opacity={sv.sparkGlow * 0.9}
              style:transform={`scale(${0.75 + sv.sparkGlow * 0.45})`}
              aria-hidden="true"
            ></div>
          {/if}
          <div
            class="search-card-wrap"
            style:opacity={sv.cardRise}
            style:transform={`translateY(${(1 - sv.cardRise) * 110}px) scale(${0.62 + sv.cardRise * 0.38}) rotate(${(1 - sv.cardRise) * -6}deg)`}
          >
            <PlayerCard card={TRAILER_CARDS.searchParis} scratch={parisScratch} />
          </div>
          <span
            class="search-pill"
            class:found={sv.scratchStage === "open"}
            style:opacity={sv.cardRise}
          >
            {sv.scratchStage === "open"
              ? "COMPANION RECRUITED · ENGINEER"
              : "SEARCHING PARIS · SCRATCH-OFF"}
          </span>
        </div>

        <div
          class="maren-greet"
          style:opacity={sv.marenEnter}
          style:transform={`translateX(${(1 - sv.marenEnter) * 90}px)`}
        >
          <div class="maren-figure-frame">
            <img class="maren-figure" src="/figures/survivor-2.webp" alt="Maren Vance" />
            <span class="maren-cut-line" aria-hidden="true"></span>
          </div>
          {#if sv.quoteShown > 0.02}
            <div
              class="greet-bubble"
              style:opacity={sv.quoteShown}
              style:transform={`translateY(${(1 - sv.quoteShown) * 16}px)`}
            >
              <span class="greet-name">MAREN VANCE · NORTHWATCH</span>
              <p>“Ooh, hello! Think you can keep up?”</p>
            </div>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  <!-- LAYER 2B: Shot 04 & Climax 10A — Real Character Sheets + Live Exposure Scratch -->
  {#if frame.surface === "crew" || frame.surface === "montage-crew"}
    <div class="stage-layer overlay-veil crew-stage">
      <div
        class="crew-triad"
        class:montage={frame.surface === "montage-crew"}
        style:transform={`scale(${frame.crewView.focusZoom})`}
      >
        {#each TRAILER_CREW as member, idx (member.character.id)}
          {@const enter = frame.surface === "montage-crew" ? 1 : frame.crewView.stagger[idx]!}
          {@const isCenter = idx === 1}
          {#if frame.surface === "crew" || isCenter}
            <div
              class="crew-slot"
              class:hero={isCenter}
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

  <!-- LAYER 3: Shot 06 — Unseal the Legacy (Package 6 Crate, 3 Dossier Doors, Cards & Hollow Men Slam) -->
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

  <!-- LAYER 4: Shot 07 — September 09-03 Twist ("2 - It's Wearing Off" on 5 Real Epidemic Cards) -->
  {#if frame.surface === "wearing-off"}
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

  <!-- LAYER 5: Shot 09 — Silence Drop Noir Reveal (Captain Mara Vance, Spoiler-Free) -->
  {#if frame.surface === "utopia"}
    {@const mara = CAST.mara}
    <div class="stage-layer utopia-stage">
      <div class="utopia-noir" style:transform={`scale(${frame.utopiaView.slamScale})`}>
        <figure class="cast-portrait">
          <img src={mara.image!} alt={mara.name} />
        </figure>
        <div class="cast-copy" style:opacity={frame.utopiaView.quoteOpacity}>
          <span class="cast-kicker">MONTH 11 · ENCRYPTED DISPATCH</span>
          <h2>{mara.name}</h2>
          <p class="cast-role">{mara.title}</p>
          <blockquote>“This is hell on Earth.”</blockquote>
          <div class="cast-tag">
            <span class="pulse-dot" aria-hidden="true"></span>
            <span>WHAT LIES BEYOND THE WALLS?</span>
          </div>
        </div>
      </div>
    </div>
  {/if}

  <!-- LAYER 6: Climax Callback Surfaces (10B Hollow Gather, 10C Final Incident Skull Pip, 10E Maren Shadow) -->
  {#if frame.surface === "montage-hollow"}
    <div class="stage-layer overlay-veil climax-hollow-stage">
      <div class="climax-hollow-card">
        <InfectionCard card={TRAILER_CARDS.hollowGather} />
      </div>
    </div>
  {/if}

  {#if frame.surface === "montage-incident"}
    {@const inf = frame.infectionView}
    <div class="stage-layer overlay-veil climax-incident-stage">
      <div class="climax-incident-wrap" style:transform={`scale(${inf.trackScale})`}>
        <div class="incident-bar surged fatal">
          <span class="incident-flash" style:opacity={inf.trackFlash * 0.9} aria-hidden="true"></span>
          {#each { length: inf.incidentLimit } as _, idx (idx)}
            <i
              class="pip on"
              class:last={idx === inf.incidentLimit - 1}
              class:fatal-skull={idx === inf.incidentLimit - 1}
            >
              {#if idx === inf.incidentLimit - 1}
                <svg class="skull-pip" viewBox="0 0 24 24" aria-hidden="true">
                  <path d={INCIDENT_SKULL_PATH} />
                </svg>
              {/if}
            </i>
          {/each}
        </div>
        <span class="fatal-label">INCIDENT TRACK FULL · GRID LOST</span>
      </div>
    </div>
  {/if}

  {#if frame.surface === "montage-maren"}
    <div class="stage-layer climax-maren-stage">
      <img class="climax-maren-img" src="/figures/survivor-2.webp" alt="Maren Vance" />
      <div class="climax-maren-shadow" aria-hidden="true"></div>
    </div>
  {/if}

  <!-- LAYER 7: Cold Open Cartographic Sea-Mist Iris -->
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

  <!-- LAYER 9: Grand Finale Title Slam (Shot 11, after 180ms black suction breath) -->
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

  <!-- LAYER 10: 180ms Black Breath + Pyrotechnic Flash Impulse + Cinema Vignette + Fade-to-Black -->
  {#if frame.blackHold}
    <div class="suction-black" aria-hidden="true"></div>
  {/if}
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

  .board-layer.search-dim {
    filter: brightness(0.46) saturate(0.88) contrast(1.06);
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

  /* ---- SHOT 05: REAL INFECTION STEP & INCIDENT TRACK ---- */
  .infection-hud {
    z-index: 14;
    pointer-events: none;
  }

  .incident-track-wrap {
    position: absolute;
    top: 3.4cqh;
    left: 50%;
    translate: -50% 0;
    transform-origin: 50% 0;
    display: grid;
    justify-items: center;
    gap: 0.55cqh;
  }

  .incident-bar {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.42rem 0.85rem;
    border-radius: 3px;
    background: rgb(20 14 10 / 0.78);
    border: 1px solid rgb(231 220 198 / 0.22);
    box-shadow: 0 12px 30px rgb(0 0 0 / 0.58);
  }

  .incident-bar.surged {
    border-color: rgb(207 91 62 / 0.72);
    box-shadow:
      0 0 28px rgb(207 91 62 / 0.45),
      0 14px 36px rgb(0 0 0 / 0.75);
  }

  .incident-bar.fatal {
    border-color: #ef4f34;
    background: rgb(32 10 8 / 0.92);
    box-shadow:
      0 0 46px rgb(239 79 52 / 0.8),
      0 18px 44px rgb(0 0 0 / 0.88);
  }

  .incident-flash {
    position: absolute;
    inset: 0;
    border-radius: 3px;
    background: var(--danger);
    pointer-events: none;
  }

  .incident-bar .pip {
    position: relative;
    width: 1.05rem;
    height: 1.05rem;
    margin: 0 0.08rem;
    border: 2px solid rgb(42 32 23 / 0.78);
    background: rgb(239 230 210 / 0.58);
    box-shadow: 0 1px 3px rgb(20 14 10 / 0.45);
    transform: rotate(45deg);
    display: block;
  }

  .incident-bar .pip.on {
    border-color: #3b5210;
    background: #93b236;
    transform: rotate(45deg) scale(1.12);
    box-shadow: 0 0 10px rgb(147 178 54 / 0.7);
  }

  .incident-bar .pip.last {
    border-color: #3b5210;
    display: grid;
    place-items: center;
  }

  .incident-bar .pip.fatal-skull {
    border-color: #ff9c82;
    background: #ef4f34;
    transform: rotate(45deg) scale(1.36);
    box-shadow: 0 0 22px #ef4f34;
  }

  .skull-pip {
    width: 0.84rem;
    height: 0.84rem;
    transform: rotate(-45deg);
    fill: #241b13;
  }

  .incident-bar .pip.fatal-skull .skull-pip {
    fill: #fff3de;
  }

  .incident-caption {
    padding: 0.22rem 0.75rem;
    border-radius: 2px;
    background: rgb(168 38 28 / 0.92);
    color: #fff3e6;
    font-family: var(--font-ui);
    font-size: 0.76rem;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    box-shadow: 0 8px 20px rgb(0 0 0 / 0.6);
  }

  .infect-desk {
    position: absolute;
    right: 3.4cqw;
    bottom: 6.5cqh;
    display: flex;
    align-items: flex-end;
    gap: 1.1cqw;
    perspective: 60rem;
  }

  .infect-stack {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: flex-end;
    width: 14.2cqw;
    min-height: 22cqh;
    --card-size: 1.24cqw;
    perspective: 45rem;
  }

  .infect-layer {
    position: relative;
    z-index: var(--z);
    flex: none;
    width: 11em;
    height: 3.1em;
    font-size: var(--card-size);
  }

  .infect-card-shell {
    position: absolute;
    bottom: 0;
    right: 0;
    transform-style: preserve-3d;
    filter: drop-shadow(0 14px 26px rgb(0 0 0 / 0.78));
  }

  .infect-card-shell.alarm-card {
    filter:
      drop-shadow(0 0 22px rgb(147 178 54 / 0.85))
      drop-shadow(0 16px 32px rgb(0 0 0 / 0.85));
  }

  .infect-well {
    display: grid;
    justify-items: center;
    gap: 0.55cqh;
  }

  .infect-pile {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    width: 7.4cqw;
    height: 17.8cqh;
    padding: 1.4cqh 0.6cqw 1.1cqh;
    border: 2px solid rgb(147 178 54 / 0.78);
    border-radius: 0.6rem;
    background:
      radial-gradient(circle at 50% 38%, rgb(147 178 54 / 0.24), transparent 62%),
      repeating-linear-gradient(135deg, #2c2733 0 0.45rem, #262130 0.45rem 0.9rem);
    color: #cfe38a;
    box-shadow:
      0.22rem 0.22rem 0 #1d1922,
      0.44rem 0.44rem 0 #141118,
      0 0 0 0.18rem rgb(147 178 54 / 0.35),
      0 16px 34px rgb(0 0 0 / 0.7);
  }

  .bio-emblem {
    width: 3cqw;
    height: 3cqw;
  }

  .pile-label {
    font-family: var(--font-ui);
    font-size: 0.92cqw;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .pile-count {
    font-family: var(--font-display);
    font-size: 2.2cqw;
    font-weight: 400;
    line-height: 1;
  }

  .desk-who {
    display: inline-flex;
    align-items: center;
    gap: 0.4cqw;
    padding: 0.22cqh 0.75cqw;
    border-radius: 2px;
    background: #d9573f;
    color: #fff6ec;
    font-family: var(--font-ui);
    font-size: 0.95cqw;
    font-weight: 700;
  }

  .desk-who i {
    width: 0.45cqw;
    height: 0.45cqw;
    border: 2px solid currentColor;
    border-radius: 50%;
  }

  .desk-badge {
    padding: 0.32cqh 0.8cqw;
    border-radius: 2px;
    background: rgb(20 16 12 / 0.92);
    color: var(--paper);
    font-family: var(--font-ui);
    font-size: 0.95cqw;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    box-shadow: 0 8px 20px rgb(0 0 0 / 0.55);
  }

  .desk-badge.alarm {
    background: #b9281d;
    color: #fff4e8;
    box-shadow: 0 0 22px rgb(207 58 40 / 0.8);
  }

  /* ---- SHOT 03: SEARCH & COMPANION REVEAL ---- */
  .search-stage {
    z-index: 12;
    display: grid;
    place-items: center;
    background:
      radial-gradient(ellipse at 38% 48%, rgb(214 165 73 / 0.14), rgb(12 10 8 / 0.72) 74%);
  }

  .search-tableau {
    display: grid;
    grid-template-columns: 36cqw 46cqw;
    align-items: center;
    justify-content: center;
    gap: 3cqw;
    width: 88cqw;
    height: 82cqh;
    padding-bottom: 5cqh;
  }

  .search-card-col {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 2.2cqh;
  }

  .companion-glint {
    position: absolute;
    inset: -12%;
    border-radius: 50%;
    background: radial-gradient(circle, rgb(246 208 118 / 0.58), rgb(214 165 73 / 0.18) 48%, transparent 72%);
    pointer-events: none;
  }

  .search-card-wrap {
    position: relative;
    z-index: 2;
    --card-size: 2.65cqw;
    filter:
      drop-shadow(0 28px 54px rgb(0 0 0 / 0.85))
      drop-shadow(0 0 28px rgb(214 165 73 / 0.25));
  }

  .search-pill {
    position: relative;
    z-index: 2;
    padding: 0.5cqh 1.25cqw;
    border: 1px solid rgb(231 220 198 / 0.32);
    background: rgb(18 15 12 / 0.88);
    color: #e7dcc6;
    font-family: var(--font-ui);
    font-size: 1.05cqw;
    font-weight: 700;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    box-shadow: 0 10px 26px rgb(0 0 0 / 0.55);
  }

  .search-pill.found {
    border-color: #e6b852;
    background: rgb(32 24 12 / 0.94);
    color: #fbe29d;
    box-shadow:
      0 0 24px rgb(230 184 82 / 0.45),
      0 10px 26px rgb(0 0 0 / 0.65);
  }

  .maren-greet {
    position: relative;
    display: grid;
    justify-items: center;
    align-content: end;
    height: 76cqh;
  }

  .maren-figure-frame {
    position: relative;
    height: 62cqh;
    width: 100%;
    overflow: hidden;
    display: grid;
    place-items: end center;
  }

  /* Standing on the right of the tableau, mirrored so Maren looks IN toward the Paris card. */
  .maren-figure {
    height: 112%;
    width: auto;
    object-fit: contain;
    transform: translateY(10%) scaleX(-1);
    filter:
      drop-shadow(0 22px 44px rgb(0 0 0 / 0.88))
      drop-shadow(0 0 24px rgb(217 87 63 / 0.28));
  }

  .maren-cut-line {
    position: absolute;
    left: 4%;
    right: 4%;
    bottom: 0;
    height: 4px;
    background: linear-gradient(90deg, transparent, #d9573f 14%, #f08970 50%, #d9573f 86%, transparent);
    box-shadow: 0 0 18px rgb(217 87 63 / 0.85);
  }

  .greet-bubble {
    position: relative;
    z-index: 4;
    margin-top: 1.4cqh;
    padding: 1.5cqh 2cqw;
    background: rgb(16 13 10 / 0.92);
    border: 1px solid rgb(217 87 63 / 0.68);
    border-left: 4px solid #d9573f;
    box-shadow: 0 18px 40px rgb(0 0 0 / 0.78);
    min-width: 34cqw;
  }

  .greet-name {
    display: block;
    font-family: var(--font-ui);
    font-size: 0.95cqw;
    font-weight: 700;
    letter-spacing: 0.2em;
    color: #ee8972;
    margin-bottom: 0.45cqh;
  }

  .greet-bubble p {
    margin: 0;
    font-family: var(--font-display);
    font-style: italic;
    font-size: 2.35cqw;
    line-height: 1.15;
    color: #fff2dc;
  }

  /* ---- SHOT 04 & CLIMAX 10A: CREW TRIAD ---- */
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
    width: 35cqw;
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

  /* ---- SHOT 06: UNSEAL LEGACY ---- */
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

  /* ---- SHOT 07: "2 - IT'S WEARING OFF" ---- */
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

  /* ---- SHOT 09: SILENCE DROP NOIR (MARA VANCE, SPOILER-FREE) ---- */
  .utopia-stage {
    z-index: 12;
    display: grid;
    place-items: center;
    background:
      linear-gradient(90deg, rgb(8 7 6 / 0.94) 0%, rgb(12 9 8 / 0.88) 52%, rgb(8 7 6 / 0.96) 100%),
      radial-gradient(ellipse at 32% 72%, rgb(168 42 24 / 0.36), transparent 64%);
  }

  .utopia-noir {
    display: grid;
    grid-template-columns: 34cqw minmax(0, 1fr);
    align-items: center;
    gap: 3.5cqw;
    width: 84cqw;
  }

  .cast-portrait {
    margin: 0;
    position: relative;
    aspect-ratio: 3 / 4;
    overflow: visible;
    filter:
      drop-shadow(0 28px 50px rgb(0 0 0 / 0.95))
      drop-shadow(0 16px 38px rgb(207 72 48 / 0.34));
  }

  .cast-portrait img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    filter: contrast(1.18) brightness(0.92) saturate(0.88);
  }

  .cast-copy {
    display: grid;
    gap: 1.2cqh;
    padding: 2.6cqh 2.8cqw;
    background: rgb(12 10 9 / 0.78);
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
    font-size: 3.3cqw;
    line-height: 1.16;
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

  /* ---- CLIMAX CALLBACK SURFACES (10B, 10C, 10E) ---- */
  .climax-hollow-stage {
    background: radial-gradient(ellipse at 50% 50%, rgb(146 38 24 / 0.45), rgb(10 8 7 / 0.94) 74%);
  }

  .climax-hollow-card {
    --card-size: 2.75cqw;
    transform: rotate(-3deg) scale(1.06);
    filter:
      drop-shadow(0 0 56px rgb(207 72 48 / 0.82))
      drop-shadow(0 28px 54px rgb(0 0 0 / 0.92));
  }

  .climax-incident-stage {
    background: radial-gradient(ellipse at 50% 50%, rgb(168 32 22 / 0.52), rgb(10 7 6 / 0.96) 72%);
  }

  .climax-incident-wrap {
    display: grid;
    justify-items: center;
    gap: 0.9rem;
  }

  .fatal-label {
    font-family: var(--font-ui);
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.24em;
    color: #ffbeb0;
    text-transform: uppercase;
    text-shadow: 0 0 14px rgb(239 79 52 / 0.85);
  }

  .climax-maren-stage {
    z-index: 12;
    display: grid;
    place-items: center;
    background: radial-gradient(ellipse at 42% 38%, rgb(162 42 26 / 0.46), #080605 70%);
    overflow: hidden;
  }

  .climax-maren-img {
    height: 118cqh;
    width: auto;
    object-fit: contain;
    transform: translateY(10cqh) scale(1.06);
    filter: contrast(1.38) brightness(0.76) saturate(0.72)
      drop-shadow(0 0 42px rgb(207 58 40 / 0.55));
  }

  .climax-maren-shadow {
    position: absolute;
    inset: 0;
    background: linear-gradient(108deg, transparent 28%, rgb(6 5 4 / 0.88) 64%, #050404 92%);
    pointer-events: none;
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

  /* ---- LAYER 10: BLACK SUCTION, FLASH, VIGNETTE & FADE ---- */
  .suction-black {
    position: absolute;
    inset: 0;
    z-index: 35;
    background: #050404;
    pointer-events: none;
  }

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
