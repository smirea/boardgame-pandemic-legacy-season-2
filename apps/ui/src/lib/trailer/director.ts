import { pack, type CityId } from "@repo/game";
import {
  clamp01,
  lerp,
  smoothstep,
  VIDEO_EASINGS,
  type CompiledVideoVoice,
  type Vec3Tuple,
  type VideoSuperPose,
} from "@stefan.inc/boardgame-engine";
import type {
  BoardExplosionSpec,
  CinemaCubeFlightSpec,
  CinemaVehicleSpec,
} from "#lib/board/types.ts";
import {
  TRAILER_DURATION_MS,
  TRAILER_TIMELINE,
  type ScenarioId,
  type StageSurface,
  type TrailerShot,
} from "./storyboard.ts";

export type TrailerInfectionCardState = {
  id: string;
  cardKey: "infectIstanbul1" | "infectIstanbul2";
  flipProgress: number;
};

export type TrailerFrameState = {
  timeMs: number;
  clockSec: number;
  shot: TrailerShot;
  scenario: ScenarioId;
  surface: StageSurface;
  /** 3D Board camera with deterministic shake applied. */
  camera: { position: Vec3Tuple; target: Vec3Tuple };
  dread: number;
  /** Optional deterministic fog cover per city (Shot 02 live fog erosion). */
  fogCover: ((city: CityId) => number) | null;
  explosions: readonly BoardExplosionSpec[];
  vehicles: readonly CinemaVehicleSpec[];
  cubeFlights: readonly CinemaCubeFlightSpec[];
  /** Deterministic 3D incident skull on the board (`Skull.svelte`). */
  skull: { city: CityId; at: number; progress: number } | null;
  irisOpen: number;
  coldTypeChars: number;
  searchView: {
    cardRise: number;
    scratchStage: "sealed" | "scratching" | "open";
    scratchProgress: number;
    sparkGlow: number;
    marenEnter: number;
    quoteShown: number;
  };
  crewView: {
    stagger: readonly [number, number, number];
    focusZoom: number;
    exposureStage: "covered" | "scratching" | "open";
    scarSlam: number;
  };
  infectionView: {
    active: boolean;
    deskSlide: number;
    deckCount: number;
    istanbulSupplies: number;
    istanbulPlague: number;
    emptyPulse: number;
    cards: readonly TrailerInfectionCardState[];
    alarm: boolean;
    incidentFilled: number;
    incidentLimit: number;
    trackScale: number;
    trackFlash: number;
    freshPipIndex: number;
  };
  unsealView: {
    crateOpen: boolean;
    doors: readonly { id: string; open: boolean; tearing: boolean }[];
    cardsFan: number;
    hollowSlam: number;
  };
  wearingOffView: {
    fanIn: number;
    tapedCount: number;
    freshIndex: number;
    slamPulse: number;
  };
  utopiaView: {
    localProgress: number;
    slamScale: number;
    quoteOpacity: number;
  };
  superCard: VideoSuperPose | null;
  activeVoices: readonly CompiledVideoVoice[];
  /** 180ms suction-black hold at the very start of `title-slam` before the colossal braam hits. */
  blackHold: boolean;
  titleLockup: number;
  titleTypeChars: number;
  flashOpacity: number;
  flashTone: "warm" | "plague" | "crimson";
  fadeToBlack: number;
};

const ERODE_REGIONS = new Set(["europe", "africa"]);
const OPEN_BEFORE_SHOT2 = new Set(["atlantic", "north-america", "south-america"]);
const EXPLOSION_KINDS = new Set(["shatter", "crater", "plague", "hollow"]);

function makeShot2FogCover(erosionProgress: number): (city: CityId) => number {
  return (city: CityId) => {
    const def = pack.cities.find((c) => c.id === city);
    if (!def) return 1;
    if (OPEN_BEFORE_SHOT2.has(def.region)) return 0;
    if (!ERODE_REGIONS.has(def.region)) return 1;
    const pos = pack.positions[city]!;
    const westNorm = clamp01((pos.x + 8) / 34);
    const threshold = westNorm * 0.62;
    return 1 - smoothstep(threshold, threshold + 0.34, erosionProgress);
  };
}

function sampleDread(shot: TrailerShot, timeMs: number): number {
  const { dread } = shot.meta;
  if (typeof dread === "number") return dread;
  const u = clamp01((timeMs - shot.startMs) / Math.max(1, shot.durationMs));
  return lerp(dread[0], dread[1], VIDEO_EASINGS.smoothstep(u));
}

/** Pure deterministic frame evaluator for ANY timestamp `timeMs` in `[0, TRAILER_DURATION_MS]`. */
export function evaluateTrailerFrame(rawTimeMs: number): TrailerFrameState {
  const timeMs = Math.max(0, Math.min(TRAILER_DURATION_MS, rawTimeMs));
  const clockSec = timeMs / 1000;
  const shot = TRAILER_TIMELINE.shotAt(timeMs);
  const camera = TRAILER_TIMELINE.sampleCamera3D(timeMs);

  // Slow, atmospheric opening iris (0..1.45s compass/telegraph, 1.45..2.50s slow blades glide open)
  const irisOpen = timeMs < 1450 ? 0 : smoothstep(1450, 2500, timeMs);
  const coldTypeChars = Math.floor(clamp01((timeMs - 140) / 1080) * 39);

  // Shot 02: Live fog erosion across Europe & Africa
  const shot2 = TRAILER_TIMELINE.shotById("part-the-fog");
  let fogCover: ((city: CityId) => number) | null = null;
  if (shot.id === "part-the-fog") {
    const erosion = clamp01((timeMs - shot2.startMs - 120) / (shot2.durationMs - 520));
    fogCover = makeShot2FogCover(erosion);
  }

  // Shot 03: Search Paris & Reveal Engineer Companion + Maren ("Ooh, hello! Think you can keep up?")
  const shot3 = TRAILER_TIMELINE.shotById("search-companion");
  const s3Local = Math.max(0, timeMs - shot3.startMs);
  const scratchProgress = clamp01((s3Local - 560) / 860);
  const scratchStage: "sealed" | "scratching" | "open" =
    s3Local < 560 ? "sealed" : s3Local < 1420 ? "scratching" : "open";
  const searchView = {
    cardRise: VIDEO_EASINGS.easeOutCubic(clamp01(s3Local / 480)),
    scratchStage,
    scratchProgress,
    sparkGlow:
      s3Local < 1220
        ? 0
        : Math.sin(clamp01((s3Local - 1220) / 560) * Math.PI),
    marenEnter: VIDEO_EASINGS.easeOutCubic(clamp01((s3Local - 940) / 360)),
    quoteShown: VIDEO_EASINGS.easeOutCubic(clamp01((s3Local - 1100) / 260)),
  };

  // Shot 04 (+ Climax 10A): Crew Triad & Kael Exposure SCAR
  const shot4 = TRAILER_TIMELINE.shotById("forge-your-crew");
  const isMontageCrew = shot.id === "climax-scar";
  const s4Local = isMontageCrew ? 2400 : Math.max(0, timeMs - shot4.startMs);
  const crewView = {
    stagger: [
      VIDEO_EASINGS.easeOutCubic(clamp01(s4Local / 340)),
      VIDEO_EASINGS.easeOutCubic(clamp01((s4Local - 140) / 340)),
      VIDEO_EASINGS.easeOutCubic(clamp01((s4Local - 280) / 340)),
    ] as const,
    focusZoom: isMontageCrew ? 1.18 : 1 + smoothstep(720, 1750, s4Local) * 0.1,
    exposureStage: (s4Local < 1260 ? "covered" : s4Local < 1650 ? "scratching" : "open") as
      | "covered"
      | "scratching"
      | "open",
    scarSlam: s4Local >= 1650 ? VIDEO_EASINGS.easeOutCubic(clamp01((s4Local - 1650) / 220)) : 0,
  };

  // Shot 05 (+ Climax 10C): Infection Step -> 2-Card Istanbul Incident -> Skull.svelte -> Incident Track Surge
  const shot5 = TRAILER_TIMELINE.shotById("infection-incident");
  const isInfectShot = shot.id === "infection-incident";
  const isMontageIncident = shot.id === "climax-incident";
  const s5Local = isInfectShot ? Math.max(0, timeMs - shot5.startMs) : 0;

  const cards: TrailerInfectionCardState[] = [];
  if (isInfectShot) {
    if (s5Local >= 420) {
      cards.push({
        id: "inf-1",
        cardKey: "infectIstanbul1",
        flipProgress: VIDEO_EASINGS.easeOutCubic(clamp01((s5Local - 420) / 420)),
      });
    }
    if (s5Local >= 1620) {
      cards.unshift({
        id: "inf-2",
        cardKey: "infectIstanbul2",
        flipProgress: VIDEO_EASINGS.easeOutCubic(clamp01((s5Local - 1620) / 400)),
      });
    }
  }

  // Exact real 1050ms Skull.svelte progression (1850ms -> 2900ms)
  const skullActive = isInfectShot && s5Local >= 1850 && s5Local <= 2930;
  const skull = skullActive
    ? {
        city: "istanbul" as CityId,
        at: 0,
        progress: clamp01((s5Local - 1850) / 1050),
      }
    : null;

  // Incident Track surge: grows from 1.0 -> 1.88 at 2920ms, holds through 4450ms, eases slightly back
  let trackScale = 1.0;
  let trackFlash = 0;
  let incidentFilled = 5;
  let freshPipIndex = -1;
  if (isInfectShot) {
    if (s5Local >= 2920) {
      incidentFilled = 6;
      freshPipIndex = 5;
      const up = VIDEO_EASINGS.easeOutCubic(clamp01((s5Local - 2920) / 320));
      const down = s5Local > 4450 ? VIDEO_EASINGS.smoothstep(clamp01((s5Local - 4450) / 520)) : 0;
      trackScale = 1.0 + (up * (1 - down * 0.45)) * 0.88;
      trackFlash = Math.max(0, 1 - (s5Local - 2920) / 760);
    }
  } else if (isMontageIncident) {
    const u = clamp01((timeMs - shot.startMs) / Math.max(1, shot.durationMs));
    incidentFilled = 8;
    freshPipIndex = 7;
    trackScale = 2.6 + VIDEO_EASINGS.easeOutCubic(u) * 0.28;
    trackFlash = Math.max(0.25, 1 - u * 0.7);
  }

  // Empty-disc breathing pulse during the 700ms silence hold (920ms -> 1650ms)
  const emptyPulse =
    isInfectShot && s5Local >= 780 && s5Local < 1850
      ? 0.55 + 0.45 * Math.sin(((s5Local - 780) / 1070) * Math.PI * 3)
      : 0;

  const infectionView = {
    active: isInfectShot,
    deskSlide: isInfectShot ? VIDEO_EASINGS.easeOutCubic(clamp01(s5Local / 360)) : 0,
    deckCount: s5Local < 420 ? 9 : s5Local < 1620 ? 8 : 7,
    istanbulSupplies: isInfectShot && s5Local < 560 ? 1 : 0,
    istanbulPlague: isInfectShot && s5Local >= 2860 ? 1 : 0,
    emptyPulse,
    cards,
    alarm: isInfectShot && s5Local >= 1660,
    incidentFilled,
    incidentLimit: 8,
    trackScale,
    trackFlash,
    freshPipIndex,
  };

  // Shot 06: Unseal Legacy (Crate + 3 Dossier Doors + Cards + Hollow Men Slam)
  const shot6 = TRAILER_TIMELINE.shotById("unseal-legacy");
  const s6Local = Math.max(0, timeMs - shot6.startMs);
  const unsealView = {
    crateOpen: s6Local >= 220,
    doors: [
      { id: "18", open: s6Local >= 720, tearing: s6Local >= 720 && s6Local < 1320 },
      { id: "22", open: s6Local >= 1120, tearing: s6Local >= 1120 && s6Local < 1720 },
      { id: "55", open: s6Local >= 1480, tearing: s6Local >= 1480 && s6Local < 2080 },
    ],
    cardsFan: VIDEO_EASINGS.easeOutCubic(clamp01((s6Local - 500) / 720)),
    hollowSlam: s6Local >= 2100 ? VIDEO_EASINGS.easeOutCubic(clamp01((s6Local - 2100) / 240)) : 0,
  };

  // Shot 07: September "2 - It's Wearing Off" (5 rapid masking-tape overwrites)
  const shot7 = TRAILER_TIMELINE.shotById("wearing-off");
  const s7Local = Math.max(0, timeMs - shot7.startMs);
  const tapeTimes = [340, 680, 1020, 1360, 1700];
  let tapedCount = 0;
  let freshIndex = -1;
  let slamPulse = 0;
  for (let i = 0; i < tapeTimes.length; i++) {
    const dt = s7Local - tapeTimes[i]!;
    if (dt >= 0) {
      tapedCount = i + 1;
      if (dt < 240) {
        freshIndex = i;
        slamPulse = 1 - dt / 240;
      }
    }
  }
  const wearingOffView = {
    fanIn: VIDEO_EASINGS.easeOutCubic(clamp01(s7Local / 320)),
    tapedCount,
    freshIndex,
    slamPulse,
  };

  // Shot 09: Silence Drop — Mara Vance Noir Reveal (Spoiler-Free)
  const shot9 = TRAILER_TIMELINE.shotById("silence-betrayal");
  const s9Local = Math.max(0, timeMs - shot9.startMs);
  const utopiaLocal = clamp01(s9Local / Math.max(1, shot9.durationMs));
  const utopiaView = {
    localProgress: utopiaLocal,
    slamScale: 1.06 - VIDEO_EASINGS.easeOutCubic(clamp01(utopiaLocal * 2.4)) * 0.06 + utopiaLocal * 0.035,
    quoteOpacity: VIDEO_EASINGS.easeOutCubic(clamp01((s9Local - 320) / 280)),
  };

  // Shot 11: 180ms Black Breath -> Grand Finale Title Slam
  const shot11 = TRAILER_TIMELINE.shotById("title-slam");
  const s11Local = timeMs - shot11.startMs;
  const blackHold = shot.id === "title-slam" && s11Local < 180;
  const titleLockup =
    s11Local >= 180 ? VIDEO_EASINGS.easeOutCubic(clamp01((s11Local - 180) / 460)) : 0;
  const titleTypeChars =
    s11Local >= 560 ? Math.floor(clamp01((s11Local - 560) / 1150) * 56) : 0;
  const fadeToBlack = smoothstep(TRAILER_DURATION_MS - 720, TRAILER_DURATION_MS - 20, timeMs);

  const explosions: BoardExplosionSpec[] = [];
  for (const cue of TRAILER_TIMELINE.activeCues(timeMs)) {
    if (!EXPLOSION_KINDS.has(cue.kind) || !cue.payload?.city) continue;
    explosions.push({
      id: cue.id,
      city: cue.payload.city as CityId,
      kind: cue.kind as BoardExplosionSpec["kind"],
      progress: cue.progress,
      seed: cue.payload.seed ?? 17,
      label: cue.payload.label,
    });
  }

  const vehicles: CinemaVehicleSpec[] = [];
  for (const span of TRAILER_TIMELINE.activeSpans(timeMs, "vehicle")) {
    if (span.payload.kind !== "vehicle") continue;
    vehicles.push({
      id: span.id,
      from: span.payload.from as CityId,
      to: span.payload.to as CityId,
      kind: span.payload.mode,
      color: span.payload.color,
      progress: span.progress,
    });
  }

  const cubeFlights: CinemaCubeFlightSpec[] = [];
  for (const span of TRAILER_TIMELINE.activeSpans(timeMs, "cube")) {
    if (span.payload.kind !== "cube") continue;
    cubeFlights.push({
      id: span.id,
      from: span.payload.from === "pile" ? "pile" : (span.payload.from as CityId),
      to: span.payload.to as CityId,
      progress: span.progress,
    });
  }

  const flash = TRAILER_TIMELINE.flashAt(timeMs);

  return {
    timeMs,
    clockSec,
    shot,
    scenario: shot.meta.scenario,
    surface: shot.meta.surface,
    camera,
    dread: sampleDread(shot, timeMs),
    fogCover,
    explosions,
    vehicles,
    cubeFlights,
    skull,
    irisOpen,
    coldTypeChars,
    searchView,
    crewView,
    infectionView,
    unsealView,
    wearingOffView,
    utopiaView,
    superCard: titleLockup > 0.01 || blackHold ? null : TRAILER_TIMELINE.activeSuper(timeMs),
    activeVoices: TRAILER_TIMELINE.activeVoices(timeMs),
    blackHold,
    titleLockup,
    titleTypeChars,
    flashOpacity: blackHold ? 0 : flash.opacity,
    flashTone: flash.tone === "plague" || flash.tone === "crimson" ? flash.tone : "warm",
    fadeToBlack,
  };
}
