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
  | "month8-infection"
  | "month9-crisis"
  | "month11-cataclysm"
  | "month12-finale";

export type StageSurface =
  | "board"
  | "search"
  | "crew"
  | "unseal"
  | "wearing-off"
  | "utopia"
  | "montage-crew"
  | "montage-hollow"
  | "montage-incident"
  | "montage-maren";

export type TrailerShotId =
  | "cold-open"
  | "part-the-fog"
  | "search-companion"
  | "forge-your-crew"
  | "infection-incident"
  | "unseal-legacy"
  | "wearing-off"
  | "frankfurt-falls"
  | "silence-betrayal"
  | "climax-scar"
  | "climax-hollow"
  | "climax-incident"
  | "climax-crater"
  | "climax-maren"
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
 * Master 40.3-second slow-burn escalating launch trailer timeline for Pandemic Legacy: Season 2.
 * Alternates 3D board shots and tactile tabletop overlays (never >2 overlays in a row) so the
 * infection-to-incident sequence lands as the midpoint turning point and escalates into a 5-beat callback climax.
 */
export const TRAILER_TIMELINE = createVideoTimeline<
  TrailerShotId,
  TrailerShotMeta,
  TrailerCuePayload,
  TrailerSpanPayload
>(TRAILER_FPS)
  // ACT I — QUIET ATMOSPHERIC OPEN (0.00s – 9.40s)
  .shot({
    id: "cold-open",
    code: "SHOT 01",
    title: "Cold Open — 71 Years After the Fall",
    durationMs: 5400,
    surfaceLabel: "Sea-Mist Iris → 3D Atlantic Havens (Drumless)",
    camera: [
      { t: 0, pose: cameraPose3D([-30, 50, 62], [-22, 0, -4]) },
      { t: 1, pose: cameraPose3D([-20, 90, 66], [-16, 0, -8]), ease: "smoothstep" },
    ],
    cameraNote: "Unrushed low rising crane over the floating Atlantic Havens as golden supply cubes arc slowly to coastal cities.",
    actionSummary: "Sea-mist iris glides open onto the fog-shrouded 3D chart while four supply cubes gently resupply New York, London, Lagos & São Paulo.",
    audioNote: "Zero percussion. Ocean swell, lone distant D2 foghorn motif #1, spaced glass harp, mournful solo cello at 3.0s, Chronicler opening line.",
    meta: { scenario: "month1-atlantic", surface: "board", dread: [0.16, 0.0] },
  })
  .shot({
    id: "part-the-fog",
    code: "SHOT 02",
    title: "Part the Fog — Push Into Europe",
    durationMs: 4000,
    surfaceLabel: "3D Board · Live Fog Erosion → Match-Cut Onto Paris",
    camera: [
      { t: 0, pose: cameraPose3D([-18, 76, 44], [-10, 0, -18]) },
      { t: 1, pose: cameraPose3D([-4, 48, 8], [-5.2, 0, -25.8]), ease: "smoothstep" },
    ],
    cameraNote: "Eastward tracking dolly peeling fog off Europe & Africa, landing tightly framed on Paris as Maren's truck pulls in.",
    actionSummary: "Voiceless musical awakening: volumetric fog erodes across Europe & Africa as a 3D Ship sails from Northwatch, a Truck rolls London→Paris, and an Aircraft arcs to Cairo.",
    audioNote: "First gentle cello pulse & muted maritime frame-drum awaken (no heavy war drums yet), bright glass shimmer as Europe clears.",
    meta: { scenario: "month4-expansion", surface: "board", dread: [0.0, 0.06] },
  })

  // ACT II — DISCOVERY, ALLIES & THE FIRST COST (9.40s – 15.90s)
  .shot({
    id: "search-companion",
    code: "SHOT 03",
    title: "Search the Ruins — Find a Companion",
    durationMs: 3700,
    surfaceLabel: "Paris Match-Cut → Real PlayerCard Scratch + Engineer Companion",
    camera: [
      { t: 0, pose: cameraPose3D([-4, 48, 8], [-5.2, 0, -25.8]) },
      { t: 1, pose: cameraPose3D([-5, 42, 4], [-5.2, 0, -25.8]), ease: "smoothstep" },
    ],
    cameraNote: "Matches Paris's 3D frame: the real Paris PlayerCard lifts out of the city disc into spotlight while Maren slides in beside it.",
    actionSummary: "Metallic coin-scrape wipes left-to-right across Paris's 'Search the land' foil to reveal the painted Engineer companion as Maren greets her.",
    audioNote: "Coin-scrape foil foley, bright crystalline discovery chime, Maren (survivor-2): 'Ooh, hello! Think you can keep up?'",
    meta: { scenario: "month4-expansion", surface: "search", dread: 0.08 },
  })
  .shot({
    id: "forge-your-crew",
    code: "SHOT 04",
    title: "Forge Your Crew — Permanent Scars",
    durationMs: 2800,
    surfaceLabel: "CharacterSheet × 3 · Exposure Scratch & First War Drums",
    camera: [{ t: 0, pose: cameraPose3D([-6, 86, 52], [0, 0, -12]) }],
    cameraNote: "Hero triad carrying Maren (survivor-2) from Shot 03 onto the left slot while zooming onto Kael's exposure track.",
    actionSummary: "Three real waist-up survivors slam in; Kael's exposure foil scratches off to reveal a permanent crimson SCAR as the score turns dark.",
    audioNote: "Metallic foil scrape, real exposure scream (scream-1.mp3), FIRST heavy war-drum hits ignite on the SCAR slam.",
    meta: { scenario: "month9-crisis", surface: "crew", dread: 0.28 },
  })

  // ACT III — MIDPOINT TURN: INFECTION STEP -> INCIDENT ANIMATION -> COLLAPSE (15.90s – 31.00s)
  .shot({
    id: "infection-incident",
    code: "SHOT 05",
    title: "Infection Step → Incident Animation",
    durationMs: 5200,
    surfaceLabel: "3D Board · TurnDesk 2-Card Flip → Skull.svelte → Incident Track Surge",
    camera: [
      { t: 0, pose: cameraPose3D([18, 56, 12], [14, 0, -21]) },
      { t: 1, pose: cameraPose3D([14.5, 41, -1], [12.2, 0, -22.8]), ease: "smoothstep" },
    ],
    cameraNote: "Steady tightening push-in on Istanbul (left-of-center) leaving right edge open for TurnDesk and top clear for Incident Track.",
    actionSummary: "Card 1 (ISTANBUL) flips and shatters Istanbul's last supply cube (1→0). A breathless 700ms hold on the empty city breaks as Card 2 (ISTANBUL) stacks atop it—triggering the real 1050ms 3D Skull-to-plague-cube animation and Incident Track surge (pip 6/8).",
    audioNote: "Card flips, cube shatter, 700ms low-drone tension hold, bone-crack skull swell, Foghorn motif #2, Incident slam igniting double-time drums, Kai radio L-cut ('One city down. Don't let it be two.').",
    meta: { scenario: "month8-infection", surface: "board", dread: [0.34, 0.68] },
  })
  .shot({
    id: "unseal-legacy",
    code: "SHOT 06",
    title: "8 Packages · 69 Doors · Hollow Men",
    durationMs: 3200,
    surfaceLabel: "Crate + DossierDoors + Cards + Hollow Men Gather Slam",
    camera: [{ t: 0, pose: cameraPose3D([6, 86, 52], [6, 0, -14]) }],
    cameraNote: "Overhead tabletop choreography: Package 6 lid pops, Doors 18/22/55 tear off, cards fan before Hollow Men Gather slams down.",
    actionSummary: "Voiceless tactile escalation: real Package 6 crate & perforated Dossier Doors tear open onto City, Event & Companion cards before Hollow Men Gather slams in.",
    audioNote: "J-cut crate creak, lid pop, sequential paper tears, heavy war-drum slam on Hollow Gather under pounding crisis cello & brass.",
    meta: { scenario: "month9-crisis", surface: "unseal", dread: 0.62 },
  })
  .shot({
    id: "wearing-off",
    code: "SHOT 07",
    title: "September Twist — '2 - It's Wearing Off'",
    durationMs: 2600,
    surfaceLabel: "5 × Epidemic Cards · Door 55 Tape-Slap Overwrite",
    camera: [{ t: 0, pose: cameraPose3D([4, 82, 46], [4, 0, -16]) }],
    cameraNote: "Five real Epidemic cards fan across the dark table as crooked masking-tape stickers violently rewrite Step 2.",
    actionSummary: "Voiceless rapid-fire rewrite: all 5 Epidemic cards get slapped with '2 - It's wearing off' tape as crimson danger lights climb.",
    audioNote: "J-cut tape rip, dissonant Phrygian brass stab, 5 furious rhythmic tape slaps, rising strings + pre-lapped Frankfurt low-end rumble.",
    meta: { scenario: "month9-crisis", surface: "wearing-off", dread: 0.82 },
  })
  .shot({
    id: "frankfurt-falls",
    code: "SHOT 08",
    title: "Cataclysm — Frankfurt Falls",
    durationMs: 4100,
    surfaceLabel: "3D Board Crisis · Shatters, Crater Blast & Plague Outbreaks",
    camera: [
      { t: 0, pose: cameraPose3D([0, 82, 48], [4, 0, -16]) },
      { t: 1, pose: cameraPose3D([4, 52, 18], [1.5, 0, -26]), ease: "easeOutCubic" },
    ],
    cameraNote: "Storm-lit dread push-in over Europe & Africa with physical 3D camera shake on blast impacts (no supercard—pure panic).",
    actionSummary: "Payoff to 'Don't let it be two': London supplies shatter, Frankfurt detonates in a fiery crater blast, and olive-green plague outbreaks erupt in Istanbul & Lagos amid 3D Hollow Men.",
    audioNote: "Voiceless full orchestral fury, storm gale, shattering cubes, 3 concussive 3D detonations & heavy dread brass.",
    meta: { scenario: "month11-cataclysm", surface: "board", dread: [0.76, 1.0] },
  })

  // ACT IV — TRUE SILENCE DROP & 5 ACCELERATING CALLBACK CUTS (31.00s – 35.10s)
  .shot({
    id: "silence-betrayal",
    code: "SHOT 09",
    title: "The Silence Drop — Hell on Earth",
    durationMs: 2800,
    surfaceLabel: "Noir Cast Reveal · Captain Mara Vance (Spoiler-Free)",
    camera: [{ t: 0, pose: cameraPose3D([4, 52, 18], [1.5, 0, -26]) }],
    cameraNote: "320ms of true digital silence as Mara Vance emerges from dark storm shadow lit from below; no identity or Utopia spoilers.",
    actionSummary: "Stark stillness after the storm: Captain Mara Vance delivers a single dry verdict before a lone heartbeat and screaming riser launch the climax.",
    audioNote: "320ms true digital zero -> completely dry Mara splice ('This is hell on Earth.') -> single deep heartbeat -> pre-lapped screaming string riser.",
    meta: { scenario: "month11-cataclysm", surface: "utopia", dread: 1.0 },
  })
  .shot({
    id: "climax-scar",
    code: "SHOT 10A",
    title: "Climax Callback 1 — Kael's Scar",
    durationMs: 330,
    surfaceLabel: "Callback 1 · Crimson SCAR Stamp",
    camera: [{ t: 0, pose: cameraPose3D([12, 68, 36], [12, 0, -18]) }],
    cameraNote: "330ms smash-cut tight on Kael's scarred survivor sheet.",
    actionSummary: "Accelerating callback #1: Kael's SCAR stamp burning crimson.",
    audioNote: "War drum + ascending brass stab #1.",
    meta: { scenario: "month11-cataclysm", surface: "montage-crew", dread: 1.0 },
  })
  .shot({
    id: "climax-hollow",
    code: "SHOT 10B",
    title: "Climax Callback 2 — Hollow Men Gather",
    durationMs: 290,
    surfaceLabel: "Callback 2 · Hollow Men Gather Alarm",
    camera: [{ t: 0, pose: cameraPose3D([24, 72, 34], [24, 0, -18]) }],
    cameraNote: "290ms smash-cut onto the Hollow Men Gather card pulsing in crimson alarm.",
    actionSummary: "Accelerating callback #2: Hollow Men Gather slams full-screen.",
    audioNote: "War drum + ascending brass stab #2.",
    meta: { scenario: "month11-cataclysm", surface: "montage-hollow", dread: 1.0 },
  })
  .shot({
    id: "climax-incident",
    code: "SHOT 10C",
    title: "Climax Callback 3 — Final Incident Skull Pip",
    durationMs: 250,
    surfaceLabel: "Callback 3 · Incident Track 8/8 Final Skull Lit",
    camera: [{ t: 0, pose: cameraPose3D([14, 48, 6], [12, 0, -22]) }],
    cameraNote: "250ms smash-cut onto the Incident Track slamming its final 8/8 SKULL pip lit in crimson.",
    actionSummary: "Accelerating callback #3: Shot 05's Incident Track pays off as the fatal final skull pip ignites.",
    audioNote: "War drum + ascending brass stab #3 + alarm bell.",
    meta: { scenario: "month11-cataclysm", surface: "montage-incident", dread: 1.0 },
  })
  .shot({
    id: "climax-crater",
    code: "SHOT 10D",
    title: "Climax Callback 4 — Global Eruption",
    durationMs: 230,
    surfaceLabel: "Callback 4 · Triple 3D Board Detonation",
    camera: [
      { t: 0, pose: cameraPose3D([36, 90, 44], [40, 0, -18]) },
      { t: 1, pose: cameraPose3D([42, 78, 36], [44, 0, -20]), ease: "linear" },
    ],
    cameraNote: "230ms smash-cut across three simultaneous 3D shockwaves detonating across Eurasia.",
    actionSummary: "Accelerating callback #4: Eurasia erupts into triple shockwaves.",
    audioNote: "War drum + ascending brass stab #4 + detonation roar.",
    meta: { scenario: "month12-finale", surface: "board", dread: 1.0 },
  })
  .shot({
    id: "climax-maren",
    code: "SHOT 10E",
    title: "Climax Callback 5 — Maren in Storm Shadow",
    durationMs: 200,
    surfaceLabel: "Callback 5 · Maren Half-Lit in Crimson Shadow",
    camera: [{ t: 0, pose: cameraPose3D([3, 70, 26], [1, 0, -26]) }],
    cameraNote: "200ms razor cut to Maren (survivor-2) half-lit in storm shadow—haunting callback to 'Think you can keep up?'",
    actionSummary: "Accelerating callback #5: Maren stares back out of crimson shadow right before the slam to black.",
    audioNote: "Final sharp war-drum + brass climax stab #5 cutting to 180ms black suction.",
    meta: { scenario: "month12-finale", surface: "montage-maren", dread: 1.0 },
  })

  // ACT V — 180MS BLACK BREATH -> GRAND FINALE TITLE SLAM (35.10s – 40.30s)
  .shot({
    id: "title-slam",
    code: "SHOT 11",
    title: "Grand Finale — Pandemic Legacy: Season 2",
    durationMs: 5200,
    surfaceLabel: "180ms Black Breath → Frankfurt Crater Pull-Back to 52-City Globe",
    camera: [
      { t: 0, pose: cameraPose3D([3, 70, 26], [1, 0, -26]) },
      { t: 1, pose: cameraPose3D([4, 184, 124], [4, 0, -4]), ease: "easeOutCubic" },
    ],
    cameraNote: "180ms suction black, then sweeps majestically upward from Frankfurt's permanent crater scar to unveil the full 52-city globe.",
    actionSummary: "PANDEMIC LEGACY: SEASON 2 slams in with OPAL, JADE, TOPAZ & PEARL lab emblems, co-op tagline, and clean fade to black.",
    audioNote: "180ms silence gate -> Foghorn Motif #3 COLOSSAL BRAAM + iron ship bell toll + Chronicler finale splice + Dm9 ocean tail.",
    meta: { scenario: "month12-finale", surface: "board", dread: [0.64, 0.2] },
  })

  // TRACK 2 — CURATED SPLICED REAL GAME VOICE LINES (5 DISTINCT VOICES + SCREAM, ZERO REPEATS)
  .voice({
    id: "vo-71-years",
    src: "/voices/01_01_01.mp3",
    speaker: "chronicler",
    speakerLabel: "The Chronicler",
    quote: "Seventy-one years after the Fall.",
    clipStartSec: 1.76,
    clipEndSec: 5.28,
    at: { shot: "cold-open", offsetMs: 360 },
    gain: 1.08,
    pan: 0,
    duckMusic: 0.44,
    accentColor: CAST.chronicler.accent,
  })
  .voice({
    id: "vo-hi-companion",
    src: "/voices/characters/survivor-2_companion.mp3",
    speaker: "maren",
    speakerLabel: "Maren (Survivor)",
    quote: "Ooh, hello! Think you can keep up?",
    clipStartSec: 0.0,
    clipEndSec: 2.52,
    at: { shot: "search-companion", offsetMs: 1100 },
    gain: 1.12,
    pan: 0.08,
    duckMusic: 0.36,
    accentColor: SEAT_HEX.A,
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
    at: { shot: "forge-your-crew", offsetMs: 1650 },
    gain: 0.72,
    pan: 0.05,
    duckMusic: 0.48,
    fadeInMs: 12,
    fadeOutMs: 140,
    accentColor: "#cf5b3e",
  })
  .voice({
    id: "vo-one-city-down",
    src: "/voices/bark_firstIncident_3.mp3",
    speaker: "kai",
    speakerLabel: 'Kai "Sparks" Osei',
    quote: "One city down. Don't let it be two.",
    clipStartSec: 1.1,
    clipEndSec: 2.66,
    at: { shot: "infection-incident", offsetMs: 3420 },
    gain: 1.1,
    pan: -0.06,
    duckMusic: 0.36,
    radio: true,
    accentColor: CAST.kai.accent,
  })
  .voice({
    id: "vo-hell-on-earth",
    src: "/voices/pkg8_02.mp3",
    speaker: "mara",
    speakerLabel: "Captain Mara Vance",
    quote: "This is hell on Earth.",
    clipStartSec: 5.1,
    clipEndSec: 6.82,
    at: { shot: "silence-betrayal", offsetMs: 340 },
    gain: 1.16,
    pan: 0,
    duckMusic: 0.2,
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
    at: { shot: "title-slam", offsetMs: 420 },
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
    at: { shot: "title-slam", offsetMs: 2620 },
    gain: 1.12,
    pan: 0,
    duckMusic: 0.42,
    accentColor: CAST.chronicler.accent,
  })

  // TRACK 3 — UNIFIED 3D FX, EXPLOSIONS, CAMERA SHAKE & FOLEY HITS
  .cue({
    id: "fx-search-scratch",
    kind: "scratch",
    at: { shot: "search-companion", offsetMs: 560 },
    durationMs: 820,
    pan: -0.15,
    audioGain: 0.92,
  })
  .cue({
    id: "fx-companion-chime",
    kind: "companion-chime",
    at: { shot: "search-companion", offsetMs: 1260 },
    durationMs: 520,
    flash: 0.16,
    flashTone: "warm",
    pan: 0.12,
    audioGain: 0.95,
  })
  .cue({
    id: "fx-scratch-scar",
    kind: "scratch",
    at: { shot: "forge-your-crew", offsetMs: 1280 },
    durationMs: 420,
    flash: 0.34,
    flashTone: "crimson",
  })
  .cue({
    id: "fx-scar-drum",
    kind: "drum-hit",
    at: { shot: "forge-your-crew", offsetMs: 1650 },
    durationMs: 360,
    audioGain: 0.95,
  })
  // Shot 05: Infection Step -> Incident Animation
  .cue({
    id: "fx-infect-flip-1",
    kind: "card-flip",
    at: { shot: "infection-incident", offsetMs: 420 },
    durationMs: 220,
    pan: 0.42,
    audioGain: 0.95,
  })
  .cue({
    id: "fx-infect-shatter-istanbul",
    kind: "shatter",
    at: { shot: "infection-incident", offsetMs: 560 },
    durationMs: 820,
    shake: 0.35,
    pan: -0.12,
    audioGain: 0.92,
    payload: { city: "istanbul", seed: 19, label: "−1" },
  })
  .cue({
    id: "fx-infect-flip-2",
    kind: "card-flip",
    at: { shot: "infection-incident", offsetMs: 1620 },
    durationMs: 240,
    pan: 0.42,
    flash: 0.18,
    flashTone: "crimson",
    audioGain: 1.08,
  })
  .cue({
    id: "fx-incident-skull",
    kind: "skull-swell",
    at: { shot: "infection-incident", offsetMs: 1850 },
    durationMs: 1050,
    pan: -0.1,
    audioGain: 1.05,
  })
  .cue({
    id: "fx-incident-plague-istanbul",
    kind: "plague",
    color: CUE_COLOR.plague,
    at: { shot: "infection-incident", offsetMs: 2880 },
    durationMs: 1450,
    shake: 0.95,
    flash: 0.34,
    flashTone: "plague",
    pan: -0.08,
    audioGain: 0.9,
    payload: { city: "istanbul", seed: 31, label: "INCIDENT" },
  })
  .cue({
    id: "fx-incident-track-slam",
    kind: "incident-slam",
    at: { shot: "infection-incident", offsetMs: 2920 },
    durationMs: 450,
    audioGain: 1.05,
  })
  // Shot 06: Unseal Legacy (J-cut crate pop slightly pre-lapped)
  .cue({
    id: "fx-crate-pop",
    kind: "crate-pop",
    at: { shot: "unseal-legacy", offsetMs: 220 },
    durationMs: 360,
    pan: -0.35,
  })
  .cue({
    id: "fx-door-tear-1",
    kind: "door-tear",
    at: { shot: "unseal-legacy", offsetMs: 720 },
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
    at: { shot: "unseal-legacy", offsetMs: 2100 },
    durationMs: 320,
    flash: 0.28,
    flashTone: "crimson",
    audioGain: 0.95,
  })
  // Shot 07: Wearing Off (5 furious tape slaps)
  .cue({ id: "fx-tape-1", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 340 }, durationMs: 240, pan: -0.45, flash: 0.14, flashTone: "crimson" })
  .cue({ id: "fx-tape-2", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 680 }, durationMs: 240, pan: -0.22, flash: 0.16, flashTone: "crimson" })
  .cue({ id: "fx-tape-3", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 1020 }, durationMs: 240, pan: 0, flash: 0.18, flashTone: "crimson" })
  .cue({ id: "fx-tape-4", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 1360 }, durationMs: 240, pan: 0.22, flash: 0.22, flashTone: "crimson" })
  .cue({ id: "fx-tape-5", kind: "tape-slap", at: { shot: "wearing-off", offsetMs: 1700 }, durationMs: 300, pan: 0.45, flash: 0.32, flashTone: "crimson" })
  // Shot 08: Frankfurt Falls ("Don't let it be two.")
  .cue({
    id: "fx-shatter-london",
    kind: "shatter",
    at: { shot: "frankfurt-falls", offsetMs: 240 },
    durationMs: 1120,
    shake: 0.45,
    pan: -0.32,
    payload: { city: "london", seed: 13, label: "−2" },
  })
  .cue({
    id: "fx-crater-frankfurt",
    kind: "crater",
    color: CUE_COLOR.crater,
    at: { shot: "frankfurt-falls", offsetMs: 760 },
    durationMs: 2150,
    shake: 1.48,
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
    at: { shot: "frankfurt-falls", offsetMs: 1760 },
    durationMs: 1780,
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
    at: { shot: "frankfurt-falls", offsetMs: 2440 },
    durationMs: 1500,
    shake: 0.85,
    flash: 0.28,
    flashTone: "plague",
    audioGain: 0.92,
    pan: -0.2,
    payload: { city: "lagos", seed: 61 },
  })
  // Shot 10A-E: 5 Accelerating Callback Climax Cuts
  .cue({ id: "fx-climax-1", kind: "drum-hit", at: { shot: "climax-scar", offsetMs: 0 }, durationMs: 280, flash: 0.28, flashTone: "crimson" })
  .cue({ id: "fx-climax-2", kind: "drum-hit", at: { shot: "climax-hollow", offsetMs: 0 }, durationMs: 260, flash: 0.3, flashTone: "crimson" })
  .cue({ id: "fx-climax-3", kind: "incident-slam", at: { shot: "climax-incident", offsetMs: 0 }, durationMs: 240, flash: 0.42, flashTone: "crimson", audioGain: 1.15 })
  .cue({
    id: "fx-climax-utopia",
    kind: "crater",
    color: CUE_COLOR.crater,
    at: { shot: "climax-crater", offsetMs: 0 },
    durationMs: 1200,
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
    at: { shot: "climax-crater", offsetMs: 20 },
    durationMs: 1100,
    audioGain: 0.5,
    pan: 0.35,
    payload: { city: "shanghai", seed: 83 },
  })
  .cue({
    id: "fx-climax-baikal",
    kind: "hollow",
    color: CUE_COLOR.hollow,
    at: { shot: "climax-crater", offsetMs: 40 },
    durationMs: 1050,
    audioGain: 0.5,
    pan: -0.25,
    payload: { city: "lake-baikal", seed: 97 },
  })
  .cue({ id: "fx-climax-5", kind: "drum-hit", at: { shot: "climax-maren", offsetMs: 0 }, durationMs: 190, flash: 0.36, flashTone: "warm", audioGain: 1.05 })
  // Shot 11: Grand Finale Title Slam (after 180ms black suction breath)
  .cue({
    id: "fx-title-braam",
    kind: "braam",
    color: CUE_COLOR.braam,
    at: { shot: "title-slam", offsetMs: 180 },
    durationMs: 3200,
    flash: 0.62,
    flashTone: "warm",
    audioGain: 1.2,
  })

  // TRACK 4 — 3D VEHICLES & GOLDEN SUPPLY CUBE FLIGHTS
  .span({ id: "deal-1", track: "cube", at: { shot: "cold-open", offsetMs: 1800 }, durationMs: 1550, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "sao-paulo" } })
  .span({ id: "deal-2", track: "cube", at: { shot: "cold-open", offsetMs: 2250 }, durationMs: 1650, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "lagos" } })
  .span({ id: "deal-3", track: "cube", at: { shot: "cold-open", offsetMs: 2700 }, durationMs: 1750, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "new-york" } })
  .span({ id: "deal-4", track: "cube", at: { shot: "cold-open", offsetMs: 3150 }, durationMs: 1800, ease: "easeInOutCubic", payload: { kind: "cube", from: "pile", to: "london" } })
  .span({
    id: "veh-ship-atlantic",
    track: "vehicle",
    at: { shot: "part-the-fog", offsetMs: 140 },
    durationMs: 2650,
    ease: "easeInOutCubic",
    payload: { kind: "vehicle", from: "haven-north-atlantic", to: "london", mode: "sea", color: SEAT_HEX.B },
  })
  .span({
    id: "veh-truck-paris",
    track: "vehicle",
    at: { shot: "part-the-fog", offsetMs: 880 },
    durationMs: 2850,
    ease: "easeInOutCubic",
    payload: { kind: "vehicle", from: "london", to: "paris", mode: "land", color: SEAT_HEX.A },
  })
  .span({
    id: "veh-plane-med",
    track: "vehicle",
    at: { shot: "part-the-fog", offsetMs: 1200 },
    durationMs: 2450,
    ease: "easeInOutCubic",
    payload: { kind: "vehicle", from: "haven-mediterranean", to: "cairo", mode: "air", color: SEAT_HEX.C },
  })

  // TRACK 5 — KINETIC EDITORIAL SUPERCARD TYPOGRAPHY (TAPERS OFF AS PANIC PEAKS)
  .superCard({
    id: "sup-cold",
    kicker: "YEAR 71 · POST-FALL",
    headline: "THE HAVENS ARE ALL THAT REMAIN.",
    accent: "vellum",
    at: { shot: "cold-open", offsetMs: 2550 },
    durationMs: 2650,
  })
  .superCard({
    id: "sup-fog",
    kicker: "RECON · SEA LANES · SUPPLY LINES",
    headline: "PART THE FOG.",
    accent: "haven",
    at: { shot: "part-the-fog", offsetMs: 420 },
    durationMs: 3100,
  })
  .superCard({
    id: "sup-search",
    kicker: "SEARCH THE MAINLAND · RECRUIT ALLIES",
    headline: "FIND SURVIVORS.",
    accent: "amber",
    at: { shot: "search-companion", offsetMs: 420 },
    durationMs: 2950,
  })
  .superCard({
    id: "sup-crew",
    kicker: "EXPOSURE · ABILITIES · SCARS",
    headline: "RISK EVERYTHING.",
    accent: "danger",
    align: "bottom-right",
    at: { shot: "forge-your-crew", offsetMs: 260 },
    durationMs: 2300,
  })
  .superCard({
    id: "sup-incident",
    kicker: "INFECTION STEP · INCIDENT TRACK",
    headline: "RUN OUT. WATCH IT SPREAD.",
    accent: "plague",
    at: { shot: "infection-incident", offsetMs: 260 },
    durationMs: 2520,
  })
  .superCard({
    id: "sup-legacy",
    kicker: "8 PACKAGES · 69 DOSSIER DOORS",
    headline: "UNSEAL THE TRUTH.",
    accent: "vellum",
    at: { shot: "unseal-legacy", offsetMs: 260 },
    durationMs: 2600,
  })
  .superCard({
    id: "sup-wearing-off",
    kicker: "SEPTEMBER · DOOR 55",
    headline: "THE RULES WILL CHANGE.",
    accent: "danger",
    at: { shot: "wearing-off", offsetMs: 260 },
    durationMs: 2100,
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
export const POSTER_TIME_MS = TRAILER_TIMELINE.shotById("title-slam").startMs + 1720;
