import { pack, type CityId } from "@repo/game";
import type {
  BoardExplosionSpec,
  CinemaCubeFlightSpec,
  CinemaVehicleSpec,
} from "#lib/board/types.ts";
import { TRAILER_DURATION_MS, TRAILER_TIMELINE, type TrailerShotId } from "./storyboard.ts";
import {
  clamp01,
  EASINGS,
  smoothstep,
  type CompiledShot,
  type CompiledVoiceClip,
  type ScenarioId,
  type StageSurface,
  type SuperCardPose,
  type Vec3,
} from "./timeline.ts";

export type TrailerFrameState = {
  timeMs: number;
  clockSec: number;
  shot: CompiledShot<TrailerShotId>;
  scenario: ScenarioId;
  surface: StageSurface;
  /** 3D Board camera with deterministic shake applied. */
  camera: { position: Vec3; target: Vec3 };
  dread: number;
  /** Optional deterministic fog cover per city (Shot 02 live fog erosion). */
  fogCover: ((city: CityId) => number) | null;
  explosions: readonly BoardExplosionSpec[];
  vehicles: readonly CinemaVehicleSpec[];
  cubeFlights: readonly CinemaCubeFlightSpec[];
  /** Cold Open sea-mist cartographic iris (0 = closed, 1 = fully open onto 3D chart). */
  irisOpen: number;
  coldTypeChars: number;
  /** Shot 03: Three full-height CharacterSheets + live Exposure scratch-off. */
  crewView: {
    stagger: readonly [number, number, number];
    focusZoom: number;
    exposureStage: "covered" | "scratching" | "open";
    scarSlam: number;
  };
  /** Shot 04: Package 6 crate, 3 perforated Dossier Doors, City/Companion/Event cards + Hollow Men Gather slam. */
  unsealView: {
    crateOpen: boolean;
    doors: readonly { id: string; open: boolean; tearing: boolean }[];
    cardsFan: number;
    hollowSlam: number;
  };
  /** Shot 05: Live Frequency Scanner dial sweeping triangulated bands 9.2, 9.31, 11.88. */
  scannerView: {
    scratchedCount: number;
    sweepX: number;
    zoom: number;
  };
  /** Shot 06 & Shot 09C: 5 real Epidemic cards slapped with "2 - It's wearing off" stickers. */
  wearingOffView: {
    fanIn: number;
    tapedCount: number;
    freshIndex: number;
    slamPulse: number;
  };
  /** Shot 08: Cast noir reveal (Captain Mara Vance → Vey over Utopia). */
  utopiaView: {
    speaker: "mara" | "vey";
    localProgress: number;
    slamScale: number;
  };
  /** Kinetic supercard typography. */
  superCard: SuperCardPose | null;
  /** Active spliced voice clips at this millisecond (for live subtitle / NLE readout). */
  activeVoices: readonly CompiledVoiceClip[];
  /** Shot 10 grand finale lockup progress (0..1). */
  titleLockup: number;
  titleTypeChars: number;
  /** Pyrotechnic / impact flash overlay. */
  flashOpacity: number;
  flashTone: "warm" | "plague" | "crimson";
  /** Clean ending fade to black (0..1). */
  fadeToBlack: number;
};

const ERODE_REGIONS = new Set(["europe", "africa"]);
const OPEN_BEFORE_SHOT2 = new Set(["atlantic", "north-america", "south-america"]);

function makeShot2FogCover(erosionProgress: number): (city: CityId) => number {
  return (city: CityId) => {
    const def = pack.cities.find((c) => c.id === city);
    if (!def) return 1;
    if (OPEN_BEFORE_SHOT2.has(def.region)) return 0;
    if (!ERODE_REGIONS.has(def.region)) return 1;
    // West-to-east rolling fog erosion across Europe & Africa!
    const pos = pack.positions[city]!;
    const westNorm = clamp01((pos.x + 8) / 34);
    const threshold = westNorm * 0.62;
    return 1 - smoothstep(threshold, threshold + 0.34, erosionProgress);
  };
}

/** Pure deterministic frame evaluator for ANY timestamp `timeMs` in `[0, TRAILER_DURATION_MS]`. */
export function evaluateTrailerFrame(rawTimeMs: number): TrailerFrameState {
  const timeMs = Math.max(0, Math.min(TRAILER_DURATION_MS, rawTimeMs));
  const clockSec = timeMs / 1000;
  const shot = TRAILER_TIMELINE.shotAt(timeMs);

  const baseCam = TRAILER_TIMELINE.sampleCamera(timeMs);
  const shake = TRAILER_TIMELINE.cameraShakeAt(timeMs);
  const camera = {
    position: [
      baseCam.position[0] + shake[0],
      baseCam.position[1] + shake[1],
      baseCam.position[2] + shake[2],
    ] as Vec3,
    target: [
      baseCam.target[0] + shake[0] * 0.5,
      baseCam.target[1] + shake[1] * 0.35,
      baseCam.target[2] + shake[2] * 0.5,
    ] as Vec3,
  };

  // Shot 01 Cold Open Iris (0..820ms closed cartographic card, 820..1420ms sea-mist parting onto 3D board).
  const irisOpen = timeMs < 820 ? 0 : smoothstep(820, 1420, timeMs);
  const coldTypeChars = Math.floor(clamp01((timeMs - 80) / 700) * 34);

  // Shot 02 Live Fog-of-War Erosion across Europe & North Africa.
  const shot2 = TRAILER_TIMELINE.shotById("part-the-fog");
  let fogCover: ((city: CityId) => number) | null = null;
  if (shot.id === "part-the-fog") {
    const erosion = clamp01((timeMs - shot2.startMs - 140) / (shot2.durationMs - 420));
    fogCover = makeShot2FogCover(erosion);
  }

  // Shot 03 Forge Your Crew (CharacterSheet × 3 + live exposure scratch to SCAR).
  const shot3 = TRAILER_TIMELINE.shotById("forge-your-crew");
  const s3Local = Math.max(0, timeMs - shot3.startMs);
  const crewStagger: readonly [number, number, number] = [
    EASINGS.easeOutCubic(clamp01(s3Local / 380)),
    EASINGS.easeOutCubic(clamp01((s3Local - 160) / 380)),
    EASINGS.easeOutCubic(clamp01((s3Local - 320) / 380)),
  ];
  const crewExposureStage: "covered" | "scratching" | "open" =
    s3Local < 1320 ? "covered" : s3Local < 1700 ? "scratching" : "open";
  const crewView = {
    stagger: crewStagger,
    focusZoom: 1 + smoothstep(800, 1750, s3Local) * 0.1,
    exposureStage: crewExposureStage,
    scarSlam: s3Local >= 1700 ? EASINGS.easeOutCubic(clamp01((s3Local - 1700) / 220)) : 0,
  };

  // Shot 04 Unseal the Legacy (Crate + 3 Dossier Doors + City/Companion/Event Cards + Hollow Men Gather).
  const shot4 = TRAILER_TIMELINE.shotById("unseal-legacy");
  const s4Local = Math.max(0, timeMs - shot4.startMs);
  const unsealView = {
    crateOpen: s4Local >= 260,
    doors: [
      { id: "18", open: s4Local >= 740, tearing: s4Local >= 740 && s4Local < 1340 },
      { id: "22", open: s4Local >= 1120, tearing: s4Local >= 1120 && s4Local < 1720 },
      { id: "55", open: s4Local >= 1480, tearing: s4Local >= 1480 && s4Local < 2080 },
    ],
    cardsFan: EASINGS.easeOutCubic(clamp01((s4Local - 520) / 750)),
    hollowSlam: s4Local >= 2140 ? EASINGS.easeOutCubic(clamp01((s4Local - 2140) / 240)) : 0,
  };

  // Shot 05 Frequency Scanner (live triangulated bands 9.2, 9.31, 11.88 scratching open).
  const shot5 = TRAILER_TIMELINE.shotById("frequency-scanner");
  const s5Local = Math.max(0, timeMs - shot5.startMs);
  const scannerView = {
    scratchedCount: s5Local < 420 ? 0 : s5Local < 960 ? 1 : s5Local < 1520 ? 2 : 3,
    sweepX: clamp01(s5Local / shot5.durationMs),
    zoom: 1.0 + clamp01(s5Local / shot5.durationMs) * 0.055,
  };

  // Shot 06 & Shot 09C: September Twist "2 - It's wearing off" (5 Epidemic cards slapped one by one).
  const shot6 = TRAILER_TIMELINE.shotById("wearing-off");
  const isMontageEp = shot.id === "climax-epidemics";
  const s6Local = isMontageEp ? 3200 : Math.max(0, timeMs - shot6.startMs);
  const tapeTimes = [480, 960, 1440, 1920, 2400];
  let tapedCount = 0;
  let freshIndex = -1;
  let slamPulse = 0;
  for (let i = 0; i < tapeTimes.length; i++) {
    const dt = s6Local - tapeTimes[i]!;
    if (dt >= 0) {
      tapedCount = i + 1;
      if (dt < 260) {
        freshIndex = i;
        slamPulse = 1 - dt / 260;
      }
    }
  }
  const wearingOffView = {
    fanIn: isMontageEp ? 1 : EASINGS.easeOutCubic(clamp01(s6Local / 420)),
    tapedCount: isMontageEp ? 5 : tapedCount,
    freshIndex: isMontageEp ? 2 : freshIndex,
    slamPulse: isMontageEp ? 0.55 : slamPulse,
  };

  // Shot 08: Utopia Betrayal Cast Noir Reveal (Mara -> Vey).
  const shot8 = TRAILER_TIMELINE.shotById("utopia-betrayal");
  const s8Local = Math.max(0, timeMs - shot8.startMs);
  const splitMs = 1480;
  const utopiaSpeaker: "mara" | "vey" = s8Local < splitMs ? "mara" : "vey";
  const utopiaLocal =
    utopiaSpeaker === "mara"
      ? clamp01(s8Local / splitMs)
      : clamp01((s8Local - splitMs) / Math.max(1, shot8.durationMs - splitMs));
  const utopiaView = {
    speaker: utopiaSpeaker,
    localProgress: utopiaLocal,
    slamScale: 1.07 - EASINGS.easeOutCubic(clamp01(utopiaLocal * 3.1)) * 0.07 + utopiaLocal * 0.03,
  };

  // Shot 10: Grand Finale Title Slam Lockup & Clean Fade-to-Black.
  const shot10 = TRAILER_TIMELINE.shotById("title-slam");
  const s10Local = timeMs - shot10.startMs;
  const titleLockup = s10Local >= 0 ? EASINGS.easeOutCubic(clamp01(s10Local / 440)) : 0;
  const titleTypeChars = s10Local >= 340 ? Math.floor(clamp01((s10Local - 340) / 960) * 56) : 0;
  const fadeToBlack = smoothstep(TRAILER_DURATION_MS - 620, TRAILER_DURATION_MS - 20, timeMs);

  const flash = TRAILER_TIMELINE.flashAt(timeMs);

  return {
    timeMs,
    clockSec,
    shot,
    scenario: shot.scenario,
    surface: shot.surface,
    camera,
    dread: TRAILER_TIMELINE.sampleDread(timeMs),
    fogCover,
    explosions: TRAILER_TIMELINE.activeExplosions(timeMs),
    vehicles: TRAILER_TIMELINE.activeVehicles(timeMs),
    cubeFlights: TRAILER_TIMELINE.activeCubeFlights(timeMs),
    irisOpen,
    coldTypeChars,
    crewView,
    unsealView,
    scannerView,
    wearingOffView,
    utopiaView,
    superCard: titleLockup > 0.01 ? null : TRAILER_TIMELINE.activeSuper(timeMs),
    activeVoices: TRAILER_TIMELINE.activeVoices(timeMs),
    titleLockup,
    titleTypeChars,
    flashOpacity: flash.opacity,
    flashTone: flash.tone,
    fadeToBlack,
  };
}
