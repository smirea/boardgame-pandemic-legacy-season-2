import { CAST } from "#lib/story/cast.ts";
import { createTimeline, type CompiledShot } from "./timeline.ts";

const SEAT_HEX = { A: "#d9573f", B: "#4f93c4", C: "#e3b23c", D: "#9a7cc9" } as const;

export const TRAILER_FPS = 30;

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

/**
 * Master 29.8-second blockbuster launch trailer timeline for Pandemic Legacy: Season 2.
 * Built declaratively on the multi-track timeline engine so camera moves, 3D board FX,
 * spliced game voice lines, screams, foley hits, and music ducking remain 100% frame-locked.
 */
export const TRAILER_TIMELINE = createTimeline<TrailerShotId>(TRAILER_FPS)
  // =========================================================================
  // ACT I — THE HAVENS & THE UNCHARTED WORLD (0.0s – 6.8s)
  // =========================================================================
  .shot({
    id: "cold-open",
    code: "SHOT 01",
    title: "Cold Open — 71 Years After the Fall",
    durationMs: 3300,
    scenario: "month1-atlantic",
    surface: "board",
    surfaceLabel: "Sea-Mist Iris → 3D Atlantic Havens",
    dread: [0.18, 0.0],
    camera: [
      { t: 0, position: [-28, 52, 60], target: [-22, 0, -4] },
      { t: 1, position: [-18, 92, 68], target: [-16, 0, -8], ease: "smoothstep" },
    ],
    cameraNote: "Low sweeping crane rising over the South Atlantic supply stockpile across the three floating havens.",
    actionSummary: "Cartographic sea-mist iris tears open onto the fog-shrouded 3D chart as golden supply cubes arc into New York, London & Lagos.",
    audioNote: "Chronicler splice ('71 years after the Fall'), distant ocean swell, brass foghorn pedal, rhythmic cello pulse enters.",
  })
  .shot({
    id: "part-the-fog",
    code: "SHOT 02",
    title: "Part the Fog — Chart the Unknown",
    durationMs: 3300,
    scenario: "month4-expansion",
    surface: "board",
    surfaceLabel: "3D Board · Live Fog Erosion + 3D Vehicles",
    dread: [0.0, 0.14],
    camera: [
      { t: 0, position: [-16, 74, 44], target: [-8, 0, -18] },
      { t: 1, position: [10, 62, 34], target: [6, 0, -18], ease: "smoothstep" },
    ],
    cameraNote: "Tracking dolly east across the Atlantic into Europe & North Africa as volumetric domain-warped fog peels away.",
    actionSummary: "Europe and Africa fog erodes frame-by-frame while a 3D Ship sails from Northwatch, a Truck crosses London→Paris→Istanbul, and an Aircraft banks over Cairo.",
    audioNote: "Dr. Tomas Renn radio bark ('Another city on the grid... They can hear us again.'), driving maritime drums, sea & prop flybys.",
  })

  // =========================================================================
  // ACT II — SURVIVORS, LEGACY BOX & FREQUENCY SCANNER (6.8s – 14.7s)
  // =========================================================================
  .shot({
    id: "forge-your-crew",
    code: "SHOT 03",
    title: "Forge Your Crew — Permanent Scars",
    durationMs: 2600,
    scenario: "month9-crisis",
    surface: "crew",
    surfaceLabel: "CharacterSheet × 3 · Live Exposure Scratch",
    dread: 0.25,
    camera: [{ t: 0, position: [-6, 86, 52], target: [0, 0, -12] }],
    cameraNote: "Hero triad framing on three full-height survivor sheets zooming onto Kael's exposure track.",
    actionSummary: "Three real waist-up survivors slam in with abilities, home havens & supply cubes; exposure foil scratches off to reveal a crimson SCAR.",
    audioNote: "Tight percussive cello ostinato, metallic scratch-off foil scrape, real game scream on SCAR impact.",
  })
  .shot({
    id: "unseal-legacy",
    code: "SHOT 04",
    title: "8 Packages · 69 Doors · Hollow Men",
    durationMs: 3100,
    scenario: "month9-crisis",
    surface: "unseal",
    surfaceLabel: "Crate + DossierDoors + City/Companion/Event Cards",
    dread: 0.42,
    camera: [{ t: 0, position: [6, 86, 52], target: [6, 0, -14] }],
    cameraNote: "Overhead tabletop choreography: Package 6 lifts its lid, Doors 18/22/55 tear off, cards fan out before Hollow Men Gather slams down.",
    actionSummary: "Real Package 6 crate & perforated Dossier Doors open onto map-cropped City cards, Local Resistance Companion, Airlift Event, and Hollow Men Gather slam.",
    audioNote: "Kai radio bark ('Movement on the scopes. Hollow Men—and they're not passing through.'), tape rip, paper tear, heavy card slam.",
  })
  .shot({
    id: "frequency-scanner",
    code: "SHOT 05",
    title: "Sweep the Bands — Frequency Scanner",
    durationMs: 2000,
    scenario: "month9-crisis",
    surface: "scanner",
    surfaceLabel: "ScannerDialog · Triangulated Bands 9.2 / 9.31 / 11.88",
    dread: 0.52,
    camera: [{ t: 0, position: [12, 82, 48], target: [12, 0, -14] }],
    cameraNote: "Crisp push-in onto the live Frequency Scanner dial as triangulated gold beacons scratch open secret doors.",
    actionSummary: "Frequencies 9.2, 9.31, and 11.88 scratch open sequentially revealing Doors 43, 52 & 35 as radar sweeps across the bands.",
    audioNote: "Kai splice ('The Frequency Scanner is live.'), shortwave radio static sweep, crisp sonar cipher pings.",
  })

  // =========================================================================
  // ACT III — SEPTEMBER TWIST & CATACLYSM (14.7s – 22.3s)
  // =========================================================================
  .shot({
    id: "wearing-off",
    code: "SHOT 06",
    title: "September Twist — '2 - It's Wearing Off'",
    durationMs: 3800,
    scenario: "month9-crisis",
    surface: "wearing-off",
    surfaceLabel: "5 × Epidemic Cards · Door 55 Tape-Slap Overwrite",
    dread: 0.72,
    camera: [{ t: 0, position: [4, 82, 46], target: [4, 0, -16] }],
    cameraNote: "Five real Epidemic cards fan across the lamp-lit table as crooked masking-tape stickers slam onto Step 2.",
    actionSummary: "The legendary 09-03 twist: all 5 Epidemic cards get violently overwritten with '2 - It's wearing off' stickers while crimson alert pulses build.",
    audioNote: "Dr. Tomas Renn splice ('Step two is no longer safe! They are coming back into play!'), 5 rhythmic masking-tape slaps + rising tension strings.",
  })
  .shot({
    id: "frankfurt-falls",
    code: "SHOT 07",
    title: "Outbreak & Cataclysm — Frankfurt Falls",
    durationMs: 4150,
    scenario: "month11-cataclysm",
    surface: "board",
    surfaceLabel: "3D Board Crisis · Shatters, Crater & Plague Explosions",
    dread: [0.55, 1.0],
    camera: [
      { t: 0, position: [0, 82, 48], target: [4, 0, -16] },
      { t: 1, position: [6, 54, 24], target: [4, 0, -21], ease: "easeOutCubic" },
    ],
    cameraNote: "Storm-lit dread push-in over Europe & Africa with physical 3D camera shake on blast impacts.",
    actionSummary: "Supply cubes shatter off London & Cairo; Frankfurt detonates in a fiery crater blast as olive-green plague outbreaks erupt across Istanbul & Lagos amid 3D Hollow Men.",
    audioNote: "Chronicler splice ('Frankfurt is gone—burned off the chart.'), shattering cubes, 3 concussive 3D explosions + storm thunder.",
  })

  // =========================================================================
  // ACT IV — UTOPIA BETRAYAL & 4-BEAT CLIMAX SURGE (22.3s – 26.2s)
  // =========================================================================
  .shot({
    id: "utopia-betrayal",
    code: "SHOT 08",
    title: "The Betrayal — Hell on Earth",
    durationMs: 3000,
    scenario: "month11-cataclysm",
    surface: "utopia",
    surfaceLabel: "Cast Noir Reveal · Captain Mara Vance & Vey",
    dread: 1.0,
    camera: [{ t: 0, position: [42, 76, 36], target: [48, 0, -20] }],
    cameraNote: "Music cuts to stark heartbeat silence: Mara Vance emerges from dark storm shadow, slashing to Vey & Utopia's walls.",
    actionSummary: "Breathless dramatic drop revealing Captain Mara Vance and defected Hollow Man Vey confronting the truth behind Utopia and PEARL.",
    audioNote: "Silence cut + deep double heartbeat, Captain Mara Vance tightened splice ('This is no utopia. This is hell on Earth.'), rising brass swell.",
  })
  .shot({
    id: "climax-vehicles",
    code: "SHOT 09A",
    title: "Climax Beat 1 — Crisis Airlift",
    durationMs: 300,
    scenario: "month11-cataclysm",
    surface: "board",
    surfaceLabel: "Climax Cut 1 · 3D Airliner & Ship Sprint",
    dread: 0.9,
    camera: [
      { t: 0, position: [-14, 42, 22], target: [-2, 0, -24] },
      { t: 1, position: [-4, 38, 18], target: [6, 0, -24], ease: "linear" },
    ],
    cameraNote: "300ms staccato action cut tracking a 3D airliner skimming over crisis Europe.",
    actionSummary: "Beat-locked flash cut #1: 3D aircraft banking hard over storm-lit Europe.",
    audioNote: "Booming war-drum + brass staccato hit #1.",
  })
  .shot({
    id: "climax-crew",
    code: "SHOT 09B",
    title: "Climax Beat 2 — Carrier Exposed",
    durationMs: 300,
    scenario: "month11-cataclysm",
    surface: "montage-crew",
    surfaceLabel: "Climax Cut 2 · Exposed Carrier Card",
    dread: 1.0,
    camera: [{ t: 0, position: [12, 68, 36], target: [12, 0, -18] }],
    cameraNote: "300ms tight smash-cut onto Dr. Sora Lin's scarred character card.",
    actionSummary: "Beat-locked flash cut #2: Immunologist carrier card locked in crimson alarm.",
    audioNote: "Booming war-drum + brass staccato hit #2.",
  })
  .shot({
    id: "climax-epidemics",
    code: "SHOT 09C",
    title: "Climax Beat 3 — Wearing Off Surge",
    durationMs: 300,
    scenario: "month11-cataclysm",
    surface: "montage-epidemics",
    surfaceLabel: "Climax Cut 3 · 5 Vandalized Epidemics",
    dread: 1.0,
    camera: [{ t: 0, position: [34, 82, 42], target: [38, 0, -18] }],
    cameraNote: "300ms tight smash-cut onto all 5 taped Epidemic cards pulsing crimson.",
    actionSummary: "Beat-locked flash cut #3: all 5 vandalized Epidemic cards flashing red.",
    audioNote: "Booming war-drum + brass staccato hit #3.",
  })
  .shot({
    id: "climax-eruption",
    code: "SHOT 09D",
    title: "Climax Beat 4 — Triple Global Eruption",
    durationMs: 300,
    scenario: "month12-finale",
    surface: "board",
    surfaceLabel: "Climax Cut 4 · Eurasia Triple Detonation",
    dread: 1.0,
    camera: [
      { t: 0, position: [38, 92, 46], target: [42, 0, -18] },
      { t: 1, position: [44, 78, 36], target: [46, 0, -20], ease: "linear" },
    ],
    cameraNote: "300ms smash-cut as three simultaneous 3D explosions detonate across Utopia, Shanghai & Lake Baikal.",
    actionSummary: "Beat-locked flash cut #4: Eurasia erupts into triple shockwaves accelerating straight into the title braam.",
    audioNote: "Booming war-drum + brass staccato hit #4 + detonation surge.",
  })

  // =========================================================================
  // ACT V — GRAND FINALE TITLE SLAM (26.2s – 29.8s)
  // =========================================================================
  .shot({
    id: "title-slam",
    code: "SHOT 10",
    title: "Grand Finale — Pandemic Legacy: Season 2",
    durationMs: 3550,
    scenario: "month12-finale",
    surface: "board",
    surfaceLabel: "Full 52-City 3D Globe Pull-Back + Gilded Title Lockup",
    dread: [0.6, 0.2],
    camera: [
      { t: 0, position: [12, 134, 92], target: [8, 0, -6] },
      { t: 1, position: [4, 184, 124], target: [4, 0, -4], ease: "easeOutCubic" },
    ],
    cameraNote: "Regal pull-back revealing the entire charted 52-location world from San Francisco to Tokyo & PEARL.",
    actionSummary: "PANDEMIC LEGACY: SEASON 2 slams in with OPAL, JADE, TOPAZ & PEARL lab emblems, co-op tagline, and clean fade to black.",
    audioNote: "Colossal maritime foghorn braam + iron ship bell toll, Chronicler finale splice ('The fate of humanity... was in your hands.'), lingering minor-9th ocean tail.",
  })

  // =========================================================================
  // TRACK 2 — SPLICED REAL GAME VOICE LINES & SCREAM (ZERO OVERLAP)
  // =========================================================================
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

  // =========================================================================
  // TRACK 3 — UNIFIED 3D FX, EXPLOSIONS, CAMERA SHAKE & FOLEY HITS
  // =========================================================================
  .fx({
    id: "fx-scratch-scar",
    kind: "scratch",
    at: { shot: "forge-your-crew", offsetMs: 1520 },
    durationMs: 420,
    flashPeak: 0.34,
    flashTone: "crimson",
  })
  .fx({
    id: "fx-crate-pop",
    kind: "crate-pop",
    at: { shot: "unseal-legacy", offsetMs: 260 },
    durationMs: 360,
    pan: -0.35,
  })
  .fx({
    id: "fx-door-tear-1",
    kind: "door-tear",
    at: { shot: "unseal-legacy", offsetMs: 740 },
    durationMs: 340,
    pan: -0.15,
  })
  .fx({
    id: "fx-door-tear-2",
    kind: "door-tear",
    at: { shot: "unseal-legacy", offsetMs: 1120 },
    durationMs: 340,
    pan: 0.25,
  })
  .fx({
    id: "fx-hollow-card-slam",
    kind: "drum-hit",
    at: { shot: "unseal-legacy", offsetMs: 2140 },
    durationMs: 320,
    flashPeak: 0.28,
    flashTone: "crimson",
    audioGain: 0.9,
  })
  .fx({
    id: "fx-scan-1",
    kind: "scanner-ping",
    at: { shot: "frequency-scanner", offsetMs: 420 },
    durationMs: 220,
    pan: -0.3,
  })
  .fx({
    id: "fx-scan-2",
    kind: "scanner-ping",
    at: { shot: "frequency-scanner", offsetMs: 960 },
    durationMs: 220,
    pan: 0,
  })
  .fx({
    id: "fx-scan-3",
    kind: "scanner-ping",
    at: { shot: "frequency-scanner", offsetMs: 1520 },
    durationMs: 240,
    pan: 0.3,
    flashPeak: 0.22,
    flashTone: "warm",
  })
  // Five rhythmic masking-tape slaps on Shot 06 ("2 - It's wearing off")!
  .fx({ id: "fx-tape-1", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 480 }, durationMs: 260, pan: -0.45, flashPeak: 0.14, flashTone: "crimson" })
  .fx({ id: "fx-tape-2", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 960 }, durationMs: 260, pan: -0.22, flashPeak: 0.16, flashTone: "crimson" })
  .fx({ id: "fx-tape-3", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 1440 }, durationMs: 260, pan: 0, flashPeak: 0.18, flashTone: "crimson" })
  .fx({ id: "fx-tape-4", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 1920 }, durationMs: 260, pan: 0.22, flashPeak: 0.2, flashTone: "crimson" })
  .fx({ id: "fx-tape-5", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 2400 }, durationMs: 320, pan: 0.45, flashPeak: 0.3, flashTone: "crimson" })
  // Shot 07 — Frame-locked 3D Shatters, Frankfurt Crater Explosion, and Plague Outbreaks!
  .fx({
    id: "fx-shatter-london",
    kind: "shatter",
    city: "london",
    at: { shot: "frankfurt-falls", offsetMs: 260 },
    durationMs: 1150,
    seed: 13,
    label: "−2",
    shakeStrength: 0.45,
    pan: -0.32,
  })
  .fx({
    id: "fx-crater-frankfurt",
    kind: "crater",
    city: "frankfurt",
    at: { shot: "frankfurt-falls", offsetMs: 780 },
    durationMs: 2150,
    seed: 29,
    label: "FRANKFURT DESTROYED",
    shakeStrength: 1.45,
    flashPeak: 0.56,
    flashTone: "warm",
    audioGain: 1.15,
    pan: -0.05,
  })
  .fx({
    id: "fx-plague-istanbul",
    kind: "plague",
    city: "istanbul",
    at: { shot: "frankfurt-falls", offsetMs: 1780 },
    durationMs: 1800,
    seed: 43,
    label: "OUTBREAK",
    shakeStrength: 1.1,
    flashPeak: 0.36,
    flashTone: "plague",
    audioGain: 1.0,
    pan: 0.22,
  })
  .fx({
    id: "fx-plague-lagos",
    kind: "plague",
    city: "lagos",
    at: { shot: "frankfurt-falls", offsetMs: 2460 },
    durationMs: 1550,
    seed: 61,
    shakeStrength: 0.85,
    flashPeak: 0.28,
    flashTone: "plague",
    audioGain: 0.92,
    pan: -0.2,
  })
  // Shot 09 — 4-Beat Climax Surge hits & Triple Eurasia Detonation
  .fx({ id: "fx-climax-1", kind: "drum-hit", at: { shot: "climax-vehicles", offsetMs: 0 }, durationMs: 280, flashPeak: 0.24, flashTone: "warm" })
  .fx({ id: "fx-climax-2", kind: "drum-hit", at: { shot: "climax-crew", offsetMs: 0 }, durationMs: 280, flashPeak: 0.3, flashTone: "crimson" })
  .fx({ id: "fx-climax-3", kind: "drum-hit", at: { shot: "climax-epidemics", offsetMs: 0 }, durationMs: 280, flashPeak: 0.32, flashTone: "crimson" })
  .fx({
    id: "fx-climax-utopia",
    kind: "crater",
    city: "utopia",
    at: { shot: "climax-eruption", offsetMs: 0 },
    durationMs: 1500,
    seed: 73,
    shakeStrength: 1.65,
    flashPeak: 0.52,
    flashTone: "crimson",
    audioGain: 1.1,
  })
  .fx({
    id: "fx-climax-shanghai",
    kind: "plague",
    city: "shanghai",
    at: { shot: "climax-eruption", offsetMs: 30 },
    durationMs: 1400,
    seed: 83,
    audioGain: 0.5,
    pan: 0.35,
  })
  .fx({
    id: "fx-climax-baikal",
    kind: "hollow",
    city: "lake-baikal",
    at: { shot: "climax-eruption", offsetMs: 60 },
    durationMs: 1350,
    seed: 97,
    audioGain: 0.5,
    pan: -0.25,
  })
  // Shot 10 — Colossal Title Slam Braam!
  .fx({
    id: "fx-title-braam",
    kind: "braam",
    at: { shot: "title-slam", offsetMs: 0 },
    durationMs: 2800,
    flashPeak: 0.62,
    flashTone: "warm",
    audioGain: 1.2,
  })

  // =========================================================================
  // TRACK 4 — 3D VEHICLES & GOLDEN SUPPLY CUBE FLIGHTS
  // =========================================================================
  // Shot 01: Golden Supply Cubes flying from the South Atlantic Stockpile to Atlantic cities!
  .cubeFlight({ id: "deal-1", from: "pile", to: "sao-paulo", at: { shot: "cold-open", offsetMs: 920 }, durationMs: 1150 })
  .cubeFlight({ id: "deal-2", from: "pile", to: "lagos", at: { shot: "cold-open", offsetMs: 1180 }, durationMs: 1250 })
  .cubeFlight({ id: "deal-3", from: "pile", to: "new-york", at: { shot: "cold-open", offsetMs: 1450 }, durationMs: 1450 })
  .cubeFlight({ id: "deal-4", from: "pile", to: "london", at: { shot: "cold-open", offsetMs: 1720 }, durationMs: 1500 })
  .cubeFlight({ id: "deal-5", from: "pile", to: "cairo", at: { shot: "cold-open", offsetMs: 1960 }, durationMs: 1380 })
  // Shot 02: Simultaneous 3D Ship, Supply Truck & Aircraft!
  .vehicle({
    id: "veh-ship-atlantic",
    from: "haven-north-atlantic",
    to: "london",
    kind: "sea",
    color: SEAT_HEX.A,
    at: { shot: "part-the-fog", offsetMs: 120 },
    durationMs: 2450,
  })
  .vehicle({
    id: "veh-truck-europe",
    from: "paris",
    to: "istanbul",
    kind: "land",
    color: SEAT_HEX.B,
    at: { shot: "part-the-fog", offsetMs: 560 },
    durationMs: 2550,
  })
  .vehicle({
    id: "veh-plane-med",
    from: "haven-mediterranean",
    to: "cairo",
    kind: "air",
    color: SEAT_HEX.C,
    at: { shot: "part-the-fog", offsetMs: 1050 },
    durationMs: 2150,
  })
  // Shot 09A: Airliner banking over storm-lit Europe!
  .vehicle({
    id: "veh-climax-plane",
    from: "london",
    to: "istanbul",
    kind: "air",
    color: SEAT_HEX.A,
    at: { shot: "climax-vehicles", offsetMs: -260 },
    durationMs: 900,
    ease: "linear",
  })

  // =========================================================================
  // TRACK 5 — KINETIC EDITORIAL SUPERCARD TYPOGRAPHY
  // =========================================================================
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

TRAILER_TIMELINE.validate();

export const TRAILER_DURATION_MS = TRAILER_TIMELINE.durationMs;
export const TRAILER_TOTAL_FRAMES = TRAILER_TIMELINE.totalFrames;
export const TRAILER_SHOTS: readonly CompiledShot<TrailerShotId>[] = TRAILER_TIMELINE.shots;
export const POSTER_TIME_MS = TRAILER_TIMELINE.shotById("title-slam").startMs + 1450;
