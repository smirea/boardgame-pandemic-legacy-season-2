import { pack, type CityId } from "@repo/game";
import {
  cameraPose3D,
  createVideoTimeline,
  type CompiledVideoShot,
} from "@stefan.inc/boardgame-engine";
import { CAST } from "#lib/story/cast.ts";

const SEAT_HEX = { A: "#d9573f", B: "#4f93c4", C: "#e3b23c", D: "#9a7cc9" } as const;

export const TRAILER_FPS = 30;

export type ScenarioId =
  | "month1-atlantic"
  | "month4-expansion"
  | "month9-crisis"
  | "month11-cataclysm"
  | "month12-finale";

export type StageSurface =
  | "board"
  | "crew"
  | "unseal"
  | "scanner"
  | "wearing-off"
  | "utopia"
  | "montage-crew"
  | "montage-epidemics";

export type TrailerShotId =
  | "cold-open"
  | "part-the-fog"
  | "forge-your-crew"
  | "unseal-legacy"
  | "frequency-scanner"
  | "wearing-off"
  | "frankfurt-falls"
  | "utopia-betrayal"
  | "climax-vehicles"
  | "climax-crew"
  | "climax-epidemics"
  | "climax-eruption"
  | "title-slam";

export type TrailerShotMeta = {
  scenario: ScenarioId;
  surface: StageSurface;
  dread: number | readonly [number, number];
};

export type TrailerCuePayload = {
  city?: string;
  seed?: number;
  label?: string;
};

export type TrailerSpanPayload =
  | {
      kind: "vehicle";
      from: string;
      to: string;
      mode: "land" | "sea" | "air";
      color: string;
    }
  | {
      kind: "cube";
      from: string;
      to: string;
    };

export type TrailerShot = CompiledVideoShot<TrailerShotId, TrailerShotMeta>;

const CUE_COLOR: Record<string, string> = {
  crater: "#ef5b3a",
  braam: "#ef5b3a",
  plague: "#93b236",
  hollow: "#9a7cc9",
};

/**
 * Master 29.8-second blockbuster launch trailer timeline for Pandemic Legacy: Season 2.
 * Built declaratively on `@stefan.inc/boardgame-engine`'s multi-track `createVideoTimeline`.
 */
export const TRAILER_TIMELINE = createVideoTimeline<
  TrailerShotId,
  TrailerShotMeta,
  TrailerCuePayload,
  TrailerSpanPayload
>(TRAILER_FPS)
  // ACT I — THE HAVENS & THE UNCHARTED WORLD
  .shot({
    id: "cold-open",
    code: "SHOT 01",
    title: "Cold Open — 71 Years After the Fall",
    durationMs: 3300,
    surfaceLabel: "Sea-Mist Iris → 3D Atlantic Havens",
    camera: [
      { t: 0, pose: cameraPose3D([-28, 52, 60], [-22, 0, -4]) },
      { t: 1, pose: cameraPose3D([-18, 92, 68], [-16, 0, -8]), ease: "smoothstep" },
    ],
    cameraNote: "Low sweeping crane rising over the South Atlantic supply stockpile across the three floating havens.",
    actionSummary: "Cartographic sea-mist iris tears open onto the fog-shrouded 3D chart as golden supply cubes arc into New York, London & Lagos.",
    audioNote: "Chronicler splice ('71 years after the Fall'), distant ocean swell, brass foghorn pedal, rhythmic cello pulse enters.",
    meta: { scenario: "month1-atlantic", surface: "board", dread: [0.18, 0.0] },
  })
  .shot({
    id: "part-the-fog",
    code: "SHOT 02",
    title: "Part the Fog — Chart the Unknown",
    durationMs: 3300,
    surfaceLabel: "3D Board · Live Fog Erosion + 3D Vehicles",
    camera: [
      { t: 0, pose: cameraPose3D([-16, 74, 44], [-8, 0, -18]) },
      { t: 1, pose: cameraPose3D([10, 62, 34], [6, 0, -18]), ease: "smoothstep" },
    ],
    cameraNote: "Tracking dolly east across the Atlantic into Europe & North Africa as volumetric domain-warped fog peels away.",
    actionSummary: "Europe and Africa fog erodes frame-by-frame while a 3D Ship sails from Northwatch, a Truck crosses London→Paris→Istanbul, and an Aircraft banks over Cairo.",
    audioNote: "Dr. Tomas Renn radio bark ('Another city on the grid... They can hear us again.'), driving maritime drums, sea & prop flybys.",
    meta: { scenario: "month4-expansion", surface: "board", dread: [0.0, 0.14] },
  })

  // ACT II — SURVIVORS, LEGACY BOX & FREQUENCY SCANNER
  .shot({
    id: "forge-your-crew",
    code: "SHOT 03",
    title: "Forge Your Crew — Permanent Scars",
    durationMs: 2600,
    surfaceLabel: "CharacterSheet × 3 · Live Exposure Scratch",
    camera: [{ t: 0, pose: cameraPose3D([-6, 86, 52], [0, 0, -12]) }],
    cameraNote: "Hero triad framing on three full-height survivor sheets zooming onto Kael's exposure track.",
    actionSummary: "Three real waist-up survivors slam in with abilities, home havens & supply cubes; exposure foil scratches off to reveal a crimson SCAR.",
    audioNote: "Tight percussive cello ostinato, metallic scratch-off foil scrape, real game scream on SCAR impact.",
    meta: { scenario: "month9-crisis", surface: "crew", dread: 0.25 },
  })
  .shot({
    id: "unseal-legacy",
    code: "SHOT 04",
    title: "8 Packages · 69 Doors · Hollow Men",
    durationMs: 3100,
    surfaceLabel: "Crate + DossierDoors + City/Companion/Event Cards",
    camera: [{ t: 0, pose: cameraPose3D([6, 86, 52], [6, 0, -14]) }],
    cameraNote: "Overhead tabletop choreography: Package 6 lifts its lid, Doors 18/22/55 tear off, cards fan out before Hollow Men Gather slams down.",
    actionSummary: "Real Package 6 crate & perforated Dossier Doors open onto map-cropped City cards, Local Resistance Companion, Airlift Event, and Hollow Men Gather slam.",
    audioNote: "Kai radio bark ('Movement on the scopes. Hollow Men—and they're not passing through.'), tape rip, paper tear, heavy card slam.",
    meta: { scenario: "month9-crisis", surface: "unseal", dread: 0.42 },
  })
  .shot({
    id: "frequency-scanner",
    code: "SHOT 05",
    title: "Sweep the Bands — Frequency Scanner",
    durationMs: 2000,
    surfaceLabel: "ScannerDialog · Triangulated Bands 9.2 / 9.31 / 11.88",
    camera: [{ t: 0, pose: cameraPose3D([12, 82, 48], [12, 0, -14]) }],
    cameraNote: "Crisp push-in onto the live Frequency Scanner dial as triangulated gold beacons scratch open secret doors.",
    actionSummary: "Frequencies 9.2, 9.31, and 11.88 scratch open sequentially revealing Doors 43, 52 & 35 as radar sweeps across the bands.",
    audioNote: "Kai splice ('The Frequency Scanner is live.'), shortwave radio static sweep, crisp sonar cipher pings.",
    meta: { scenario: "month9-crisis", surface: "scanner", dread: 0.52 },
  })

  // ACT III — SEPTEMBER TWIST & CATACLYSM
  .shot({
    id: "wearing-off",
    code: "SHOT 06",
    title: "September Twist — '2 - It's Wearing Off'",
    durationMs: 3800,
    surfaceLabel: "5 × Epidemic Cards · Door 55 Tape-Slap Overwrite",
    camera: [{ t: 0, pose: cameraPose3D([4, 82, 46], [4, 0, -16]) }],
    cameraNote: "Five real Epidemic cards fan across the lamp-lit table as crooked masking-tape stickers slam onto Step 2.",
    actionSummary: "The legendary 09-03 twist: all 5 Epidemic cards get violently overwritten with '2 - It's wearing off' stickers while crimson alert pulses build.",
    audioNote: "Dr. Tomas Renn splice ('Step two is no longer safe! They are coming back into play!'), 5 rhythmic masking-tape slaps + rising tension strings.",
    meta: { scenario: "month9-crisis", surface: "wearing-off", dread: 0.72 },
  })
  .shot({
    id: "frankfurt-falls",
    code: "SHOT 07",
    title: "Outbreak & Cataclysm — Frankfurt Falls",
    durationMs: 4150,
    surfaceLabel: "3D Board Crisis · Shatters, Crater & Plague Explosions",
    camera: [
      { t: 0, pose: cameraPose3D([0, 82, 48], [4, 0, -16]) },
      { t: 1, pose: cameraPose3D([6, 54, 24], [4, 0, -21]), ease: "easeOutCubic" },
    ],
    cameraNote: "Storm-lit dread push-in over Europe & Africa with physical 3D camera shake on blast impacts.",
    actionSummary: "Supply cubes shatter off London & Cairo; Frankfurt detonates in a fiery crater blast as olive-green plague outbreaks erupt across Istanbul & Lagos amid 3D Hollow Men.",
    audioNote: "Chronicler splice ('Frankfurt is gone—burned off the chart.'), shattering cubes, 3 concussive 3D explosions + storm thunder.",
    meta: { scenario: "month11-cataclysm", surface: "board", dread: [0.55, 1.0] },
  })

  // ACT IV — UTOPIA BETRAYAL & 4-BEAT CLIMAX SURGE
  .shot({
    id: "utopia-betrayal",
    code: "SHOT 08",
    title: "The Betrayal — Hell on Earth",
    durationMs: 3000,
    surfaceLabel: "Cast Noir Reveal · Captain Mara Vance & Vey",
    camera: [{ t: 0, pose: cameraPose3D([42, 76, 36], [48, 0, -20]) }],
    cameraNote: "Music cuts to stark heartbeat silence: Mara Vance emerges from dark storm shadow, slashing to Vey & Utopia's walls.",
    actionSummary: "Breathless dramatic drop revealing Captain Mara Vance and defected Hollow Man Vey confronting the truth behind Utopia and PEARL.",
    audioNote: "Silence cut + deep double heartbeat, Captain Mara Vance tightened splice ('This is no utopia. This is hell on Earth.'), rising brass swell.",
    meta: { scenario: "month11-cataclysm", surface: "utopia", dread: 1.0 },
  })
  .shot({
    id: "climax-vehicles",
    code: "SHOT 09A",
    title: "Climax Beat 1 — Crisis Airlift",
    durationMs: 300,
    surfaceLabel: "Climax Cut 1 · 3D Airliner & Ship Sprint",
    camera: [
      { t: 0, pose: cameraPose3D([-14, 42, 22], [-2, 0, -24]) },
      { t: 1, pose: cameraPose3D([-4, 38, 18], [6, 0, -24]), ease: "linear" },
    ],
    cameraNote: "300ms staccato action cut tracking a 3D airliner skimming over crisis Europe.",
    actionSummary: "Beat-locked flash cut #1: 3D aircraft banking hard over storm-lit Europe.",
    audioNote: "Booming war-drum + brass staccato hit #1.",
    meta: { scenario: "month11-cataclysm", surface: "board", dread: 0.9 },
  })
  .shot({
    id: "climax-crew",
    code: "SHOT 09B",
    title: "Climax Beat 2 — Carrier Exposed",
    durationMs: 300,
    surfaceLabel: "Climax Cut 2 · Exposed Carrier Card",
    camera: [{ t: 0, pose: cameraPose3D([12, 68, 36], [12, 0, -18]) }],
    cameraNote: "300ms tight smash-cut onto Dr. Sora Lin's scarred character card.",
    actionSummary: "Beat-locked flash cut #2: Immunologist carrier card locked in crimson alarm.",
    audioNote: "Booming war-drum + brass staccato hit #2.",
    meta: { scenario: "month11-cataclysm", surface: "montage-crew", dread: 1.0 },
  })
  .shot({
    id: "climax-epidemics",
    code: "SHOT 09C",
    title: "Climax Beat 3 — Wearing Off Surge",
    durationMs: 300,
    surfaceLabel: "Climax Cut 3 · 5 Vandalized Epidemics",
    camera: [{ t: 0, pose: cameraPose3D([34, 82, 42], [38, 0, -18]) }],
    cameraNote: "300ms tight smash-cut onto all 5 taped Epidemic cards pulsing crimson.",
    actionSummary: "Beat-locked flash cut #3: all 5 vandalized Epidemic cards flashing red.",
    audioNote: "Booming war-drum + brass staccato hit #3.",
    meta: { scenario: "month11-cataclysm", surface: "montage-epidemics", dread: 1.0 },
  })
  .shot({
    id: "climax-eruption",
    code: "SHOT 09D",
    title: "Climax Beat 4 — Triple Global Eruption",
    durationMs: 300,
    surfaceLabel: "Climax Cut 4 · Eurasia Triple Detonation",
    camera: [
      { t: 0, pose: cameraPose3D([38, 92, 46], [42, 0, -18]) },
      { t: 1, pose: cameraPose3D([44, 78, 36], [46, 0, -20]), ease: "linear" },
    ],
    cameraNote: "300ms smash-cut as three simultaneous 3D explosions detonate across Utopia, Shanghai & Lake Baikal.",
    actionSummary: "Beat-locked flash cut #4: Eurasia erupts into triple shockwaves accelerating straight into the title braam.",
    audioNote: "Booming war-drum + brass staccato hit #4 + detonation surge.",
    meta: { scenario: "month12-finale", surface: "board", dread: 1.0 },
  })

  // ACT V — GRAND FINALE TITLE SLAM
  .shot({
    id: "title-slam",
    code: "SHOT 10",
    title: "Grand Finale — Pandemic Legacy: Season 2",
    durationMs: 3550,
    surfaceLabel: "Full 52-City 3D Globe Pull-Back + Gilded Title Lockup",
    camera: [
      { t: 0, pose: cameraPose3D([12, 134, 92], [8, 0, -6]) },
      { t: 1, pose: cameraPose3D([4, 184, 124], [4, 0, -4]), ease: "easeOutCubic" },
    ],
    cameraNote: "Regal pull-back revealing the entire charted 52-location world from San Francisco to Tokyo & PEARL.",
    actionSummary: "PANDEMIC LEGACY: SEASON 2 slams in with OPAL, JADE, TOPAZ & PEARL lab emblems, co-op tagline, and clean fade to black.",
    audioNote: "Colossal maritime foghorn braam + iron ship bell toll, Chronicler finale splice ('The fate of humanity... was in your hands.'), lingering minor-9th ocean tail.",
    meta: { scenario: "month12-finale", surface: "board", dread: [0.6, 0.2] },
  })

  // TRACK 2 — SPLICED REAL GAME VOICE LINES & SCREAM
  .voice({
    id: "vo-71-years",
    src: "/voices/01_01_01.mp3",
    speaker: "chronicler",
    speakerLabel: "The Chronicler",
    quote: "Seventy-one years after the Fall.",
    clipStartSec: 1.76,
    clipEndSec: 5.28,
    at: { shot: "cold-open", offsetMs: 40 },
    gain: 1.08,
    pan: 0,
    duckMusic: 0.38,
    accentColor: CAST.chronicler.accent,
  })
  .voice({
    id: "vo-city-connected",
    src: "/voices/bark_connected_1.mp3",
    speaker: "tomas",
    speakerLabel: "Dr. Tomas Renn",
    quote: "Another city on the grid… They can hear us again.",
    clipStartSec: 0.24,
    clipEndSec: 3.7,
    at: { shot: "part-the-fog", offsetMs: 320 },
    gain: 1.06,
    pan: -0.08,
    duckMusic: 0.36,
    radio: true,
    accentColor: CAST.tomas.accent,
  })
  .voice({
    id: "sfx-exposure-scream",
    src: "/sfx/scream-1.mp3",
    speaker: "sfx",
    speakerLabel: "Exposure Scream",
    label: "SCREAM",
    isSfx: true,
    quote: "[SCAR REVEALED — SCREAM]",
    clipStartSec: 0.0,
    clipEndSec: 1.12,
    at: { shot: "forge-your-crew", offsetMs: 1700 },
    gain: 0.72,
    pan: 0.05,
    duckMusic: 0.45,
    fadeInMs: 12,
    fadeOutMs: 140,
    accentColor: "#cf5b3e",
  })
  .voice({
    id: "vo-hollow-scopes",
    src: "/voices/bark_hollow_1.mp3",
    speaker: "kai",
    speakerLabel: 'Kai "Sparks" Osei',
    quote: "Movement on the scopes. Hollow Men—and they're not passing through.",
    clipStartSec: 0.24,
    clipEndSec: 3.32,
    at: { shot: "unseal-legacy", offsetMs: 140 },
    gain: 1.04,
    pan: 0.1,
    duckMusic: 0.34,
    radio: true,
    accentColor: CAST.kai.accent,
  })
  .voice({
    id: "vo-scanner-live",
    src: "/voices/08_04_01.mp3",
    speaker: "kai",
    speakerLabel: 'Kai "Sparks" Osei',
    quote: "The Frequency Scanner is live.",
    clipStartSec: 1.84,
    clipEndSec: 3.16,
    at: { shot: "frequency-scanner", offsetMs: 280 },
    gain: 1.08,
    pan: 0.04,
    duckMusic: 0.34,
    radio: true,
    accentColor: CAST.kai.accent,
  })
  .voice({
    id: "vo-step2-unsafe",
    src: "/voices/09_03_02.mp3",
    speaker: "tomas",
    speakerLabel: "Dr. Tomas Renn",
    quote: "Step two is no longer safe!",
    clipStartSec: 7.38,
    clipEndSec: 9.24,
    at: { shot: "wearing-off", offsetMs: 20 },
    gain: 1.12,
    pan: -0.05,
    duckMusic: 0.32,
    accentColor: CAST.tomas.accent,
  })
  .voice({
    id: "vo-coming-back",
    src: "/voices/09_03_02.mp3",
    speaker: "tomas",
    speakerLabel: "Dr. Tomas Renn",
    quote: "They are coming back into play!",
    clipStartSec: 9.7,
    clipEndSec: 11.58,
    at: { shot: "wearing-off", offsetMs: 1960 },
    gain: 1.12,
    pan: -0.05,
    duckMusic: 0.32,
    accentColor: CAST.tomas.accent,
  })
  .voice({
    id: "vo-frankfurt-gone",
    src: "/voices/door21_01.mp3",
    speaker: "chronicler",
    speakerLabel: "The Chronicler",
    quote: "Frankfurt is gone—burned off the chart.",
    clipStartSec: 4.94,
    clipEndSec: 9.04,
    at: { shot: "frankfurt-falls", offsetMs: 100 },
    gain: 1.12,
    pan: 0,
    duckMusic: 0.36,
    accentColor: CAST.chronicler.accent,
  })
  .voice({
    id: "vo-no-utopia",
    src: "/voices/pkg8_02.mp3",
    speaker: "mara",
    speakerLabel: "Captain Mara Vance",
    quote: "This is no utopia.",
    clipStartSec: 3.24,
    clipEndSec: 4.6,
    at: { shot: "utopia-betrayal", offsetMs: 130 },
    gain: 1.14,
    pan: -0.06,
    duckMusic: 0.24,
    accentColor: CAST.mara.accent,
  })
  .voice({
    id: "vo-hell-on-earth",
    src: "/voices/pkg8_02.mp3",
    speaker: "mara",
    speakerLabel: "Captain Mara Vance",
    quote: "This is hell on Earth.",
    clipStartSec: 5.1,
    clipEndSec: 6.82,
    at: { shot: "utopia-betrayal", offsetMs: 1450 },
    gain: 1.16,
    pan: -0.04,
    duckMusic: 0.24,
    accentColor: CAST.mara.accent,
  })
  .voice({
    id: "vo-fate-part1",
    src: "/voices/12_05_01.mp3",
    speaker: "chronicler",
    speakerLabel: "The Chronicler",
    quote: "The fate of humanity…",
    clipStartSec: 12.9,
    clipEndSec: 14.82,
    at: { shot: "title-slam", offsetMs: -340 },
    gain: 1.1,
    pan: 0,
    duckMusic: 0.42,
    accentColor: CAST.chronicler.accent,
  })
  .voice({
    id: "vo-fate-part2",
    src: "/voices/12_05_01.mp3",
    speaker: "chronicler",
    speakerLabel: "The Chronicler",
    quote: "…was in your hands.",
    clipStartSec: 15.46,
    clipEndSec: 17.04,
    at: { shot: "title-slam", offsetMs: 1660 },
    gain: 1.12,
    pan: 0,
    duckMusic: 0.42,
    accentColor: CAST.chronicler.accent,
  })

  // TRACK 3 — UNIFIED 3D FX, EXPLOSIONS, CAMERA SHAKE & FOLEY HITS
  .cue({
    id: "fx-scratch-scar",
    kind: "scratch",
    at: { shot: "forge-your-crew", offsetMs: 1520 },
    durationMs: 420,
    flash: 0.34,
    flashTone: "crimson",
  })
  .cue({
    id: "fx-crate-pop",
    kind: "crate-pop",
    at: { shot: "unseal-legacy", offsetMs: 260 },
    durationMs: 360,
    pan: -0.35,
  })
  .cue({
    id: "fx-door-tear-1",
    kind: "door-tear",
    at: { shot: "unseal-legacy", offsetMs: 740 },
    durationMs: 340,
    pan: -0.15,
  })
  .cue({
    id: "fx-door-tear-2",
    kind: "door-tear",
    at: { shot: "unseal-legacy", offsetMs: 1120 },
    durationMs: 340,
    pan: 0.25,
  })
  .cue({
    id: "fx-hollow-card-slam",
    kind: "drum-hit",
    at: { shot: "unseal-legacy", offsetMs: 2140 },
    durationMs: 320,
    flash: 0.28,
    flashTone: "crimson",
    audioGain: 0.9,
  })
  .cue({
    id: "fx-scan-1",
    kind: "scanner-ping",
    at: { shot: "frequency-scanner", offsetMs: 420 },
    durationMs: 220,
    pan: -0.3,
  })
  .cue({
    id: "fx-scan-2",
    kind: "scanner-ping",
    at: { shot: "frequency-scanner", offsetMs: 960 },
    durationMs: 220,
    pan: 0,
  })
  .cue({
    id: "fx-scan-3",
    kind: "scanner-ping",
    at: { shot: "frequency-scanner", offsetMs: 1520 },
    durationMs: 240,
    pan: 0.3,
    flash: 0.22,
    flashTone: "warm",
  })
  .cue({ id: "fx-tape-1", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 480 }, durationMs: 260, pan: -0.45, flash: 0.14, flashTone: "crimson" })
  .cue({ id: "fx-tape-2", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 960 }, durationMs: 260, pan: -0.22, flash: 0.16, flashTone: "crimson" })
  .cue({ id: "fx-tape-3", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 1440 }, durationMs: 260, pan: 0, flash: 0.18, flashTone: "crimson" })
  .cue({ id: "fx-tape-4", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 1920 }, durationMs: 260, pan: 0.22, flash: 0.2, flashTone: "crimson" })
  .cue({ id: "fx-tape-5", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 2400 }, durationMs: 320, pan: 0.45, flash: 0.3, flashTone: "crimson" })
  .cue({
    id: "fx-shatter-london",
    kind: "shatter",
    at: { shot: "frankfurt-falls", offsetMs: 260 },
    durationMs: 1150,
    shake: 0.45,
    pan: -0.32,
    payload: { city: "london", seed: 13, label: "−2" },
  })
  .cue({
    id: "fx-crater-frankfurt",
    kind: "crater",
    color: CUE_COLOR.crater,
    at: { shot: "frankfurt-falls", offsetMs: 780 },
    durationMs: 2150,
    shake: 1.45,
    flash: 0.56,
    flashTone: "warm",
    audioGain: 1.15,
    pan: -0.05,
    payload: { city: "frankfurt", seed: 29, label: "FRANKFURT DESTROYED" },
  })
  .cue({
    id: "fx-plague-istanbul",
    kind: "plague",
    color: CUE_COLOR.plague,
    at: { shot: "frankfurt-falls", offsetMs: 1780 },
    durationMs: 1800,
    shake: 1.1,
    flash: 0.36,
    flashTone: "plague",
    audioGain: 1.0,
    pan: 0.22,
    payload: { city: "istanbul", seed: 43, label: "OUTBREAK" },
  })
  .cue({
    id: "fx-plague-lagos",
    kind: "plague",
    color: CUE_COLOR.plague,
    at: { shot: "frankfurt-falls", offsetMs: 2460 },
    durationMs: 1550,
    shake: 0.85,
    flash: 0.28,
    flashTone: "plague",
    audioGain: 0.92,
    pan: -0.2,
    payload: { city: "lagos", seed: 61 },
  })
  .cue({ id: "fx-climax-1", kind: "drum-hit", at: { shot: "climax-vehicles", offsetMs: 0 }, durationMs: 280, flash: 0.24, flashTone: "warm" })
  .cue({ id: "fx-climax-2", kind: "drum-hit", at: { shot: "climax-crew", offsetMs: 0 }, durationMs: 280, flash: 0.3, flashTone: "crimson" })
  .cue({ id: "fx-climax-3", kind: "drum-hit", at: { shot: "climax-epidemics", offsetMs: 0 }, durationMs: 280, flash: 0.32, flashTone: "crimson" })
  .cue({
    id: "fx-climax-utopia",
    kind: "crater",
    color: CUE_COLOR.crater,
    at: { shot: "climax-eruption", offsetMs: 0 },
    durationMs: 1500,
    shake: 1.65,
    flash: 0.52,
    flashTone: "crimson",
    audioGain: 1.1,
    payload: { city: "utopia", seed: 73 },
  })
  .cue({
    id: "fx-climax-shanghai",
    kind: "plague",
    color: CUE_COLOR.plague,
    at: { shot: "climax-eruption", offsetMs: 30 },
    durationMs: 1400,
    audioGain: 0.5,
    pan: 0.35,
    payload: { city: "shanghai", seed: 83 },
  })
  .cue({
    id: "fx-climax-baikal",
    kind: "hollow",
    color: CUE_COLOR.hollow,
    at: { shot: "climax-eruption", offsetMs: 60 },
    durationMs: 1350,
    audioGain: 0.5,
    pan: -0.25,
    payload: { city: "lake-baikal", seed: 97 },
  })
  .cue({
    id: "fx-title-braam",
    kind: "braam",
    color: CUE_COLOR.braam,
    at: { shot: "title-slam", offsetMs: 0 },
    durationMs: 2800,
    flash: 0.62,
    flashTone: "warm",
    audioGain: 1.2,
  })

  // TRACK 4 — 3D VEHICLES & GOLDEN SUPPLY CUBE FLIGHTS
  .span({ id: "deal-1", track: "cube", at: { shot: "cold-open", offsetMs: 920 }, durationMs: 1150, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "sao-paulo" } })
  .span({ id: "deal-2", track: "cube", at: { shot: "cold-open", offsetMs: 1180 }, durationMs: 1250, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "lagos" } })
  .span({ id: "deal-3", track: "cube", at: { shot: "cold-open", offsetMs: 1450 }, durationMs: 1450, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "new-york" } })
  .span({ id: "deal-4", track: "cube", at: { shot: "cold-open", offsetMs: 1720 }, durationMs: 1500, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "london" } })
  .span({ id: "deal-5", track: "cube", at: { shot: "cold-open", offsetMs: 1960 }, durationMs: 1380, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "cairo" } })
  .span({
    id: "veh-ship-atlantic",
    track: "vehicle",
    at: { shot: "part-the-fog", offsetMs: 120 },
    durationMs: 2450,
    ease: "easeInOutCubic",
    payload: { kind: "vehicle", from: "haven-north-atlantic", to: "london", mode: "sea", color: SEAT_HEX.A },
  })
  .span({
    id: "veh-truck-europe",
    track: "vehicle",
    at: { shot: "part-the-fog", offsetMs: 560 },
    durationMs: 2550,
    ease: "easeInOutCubic",
    payload: { kind: "vehicle", from: "paris", to: "istanbul", mode: "land", color: SEAT_HEX.B },
  })
  .span({
    id: "veh-plane-med",
    track: "vehicle",
    at: { shot: "part-the-fog", offsetMs: 1050 },
    durationMs: 2150,
    ease: "easeInOutCubic",
    payload: { kind: "vehicle", from: "haven-mediterranean", to: "cairo", mode: "air", color: SEAT_HEX.C },
  })
  .span({
    id: "veh-climax-plane",
    track: "vehicle",
    at: { shot: "climax-vehicles", offsetMs: -260 },
    durationMs: 900,
    ease: "linear",
    payload: { kind: "vehicle", from: "london", to: "istanbul", mode: "air", color: SEAT_HEX.A },
  })

  // TRACK 5 — KINETIC EDITORIAL SUPERCARD TYPOGRAPHY
  .superCard({
    id: "sup-cold",
    kicker: "YEAR 71 · POST-FALL",
    headline: "THE HAVENS ARE ALL THAT REMAIN.",
    accent: "vellum",
    at: { shot: "cold-open", offsetMs: 1250 },
    durationMs: 2050,
  })
  .superCard({
    id: "sup-fog",
    kicker: "RECON · SEA LANES · SUPPLY LINES",
    headline: "PART THE FOG. RECONNECT THE WORLD.",
    accent: "haven",
    at: { shot: "part-the-fog", offsetMs: 360 },
    durationMs: 2880,
  })
  .superCard({
    id: "sup-crew",
    kicker: "EXPOSURE · ABILITIES · SCARS",
    headline: "FORGE YOUR CREW. RISK EVERYTHING.",
    accent: "amber",
    align: "bottom-right",
    at: { shot: "forge-your-crew", offsetMs: 260 },
    durationMs: 2320,
  })
  .superCard({
    id: "sup-legacy",
    kicker: "8 PACKAGES · 69 DOSSIER DOORS",
    headline: "UNSEAL A 12-MONTH MYSTERY.",
    accent: "vellum",
    at: { shot: "unseal-legacy", offsetMs: 280 },
    durationMs: 2680,
  })
  .superCard({
    id: "sup-scanner",
    kicker: "SATELLITE TOWERS · RADIO CIPHERS",
    headline: "CRACK THEIR FREQUENCIES.",
    accent: "scanner",
    align: "bottom-right",
    at: { shot: "frequency-scanner", offsetMs: 240 },
    durationMs: 1760,
  })
  .superCard({
    id: "sup-wearing-off",
    kicker: "SEPTEMBER · DOOR 55",
    headline: "THE CURE IS WEARING OFF.",
    accent: "danger",
    at: { shot: "wearing-off", offsetMs: 360 },
    durationMs: 3180,
  })
  .superCard({
    id: "sup-cataclysm",
    kicker: "INCIDENTS · HOLLOW MEN · PLAGUE",
    headline: "CITIES WILL FALL FOREVER.",
    accent: "plague",
    at: { shot: "frankfurt-falls", offsetMs: 420 },
    durationMs: 3320,
  })
  .superCard({
    id: "sup-utopia",
    kicker: "UTOPIA · PEARL LAB · THE TRUTH",
    headline: "12 MONTHS. PERMANENT CONSEQUENCES.",
    accent: "danger",
    align: "bottom-right",
    at: { shot: "utopia-betrayal", offsetMs: 260 },
    durationMs: 2340,
  })
  .build();

TRAILER_TIMELINE.validate({
  validateCue(cue) {
    if (cue.payload?.city && !pack.positions[cue.payload.city as CityId]) {
      throw new Error(`FX cue "${cue.id}" references unknown city "${cue.payload.city}"`);
    }
  },
  validateSpan(span) {
    const p = span.payload;
    if (p.from !== "pile" && !pack.positions[p.from as CityId]) {
      throw new Error(`Span "${span.id}" references unknown origin "${p.from}"`);
    }
    if (!pack.positions[p.to as CityId]) {
      throw new Error(`Span "${span.id}" references unknown destination "${p.to}"`);
    }
  },
});

export const TRAILER_DURATION_MS = TRAILER_TIMELINE.durationMs;
export const TRAILER_TOTAL_FRAMES = TRAILER_TIMELINE.totalFrames;
export const TRAILER_SHOTS: readonly TrailerShot[] = TRAILER_TIMELINE.shots;
export const POSTER_TIME_MS = TRAILER_TIMELINE.shotById("title-slam").startMs + 1450;
