import type { ActionId } from "@repo/game";
import { activeAudio } from "./engine.ts";
import {
  ACTIONS,
  MOMENTS,
  PIECES,
  RECKONING,
  TRAVEL,
  type MomentId,
  type PieceId,
  type Play,
  type ReckoningSoundId,
  type TravelId,
} from "./foley.ts";
import { burst, type Burst, type ScoreBus } from "./voices.ts";

function jitter(base: number, pct = 0.04): number {
  return base * (1 + (Math.random() * 2 - 1) * pct);
}

/** Hz of the root the music is in. Every pitched effect is tuned to it, so none clashes with the month's key. */
let key = 73.42;

export function setSfxKey(hz: number) {
  key = hz;
}

let hushed = false;

/** Stops every interaction sound while the board shows something nobody is playing, such as a game played back. */
export function hushSfx(on: boolean) {
  hushed = on;
}

type Graph = NonNullable<ReturnType<typeof activeAudio>>;

/** The live engine as somewhere to play: everything into `out`, with the hull as its reverb. */
const busOf = (g: Graph, out: AudioNode): ScoreBus => ({
  ctx: g.ctx,
  out,
  cues: out,
  reverb: g.hullReverb,
  noise: g.noise,
});

/** A burst of noise straight into the effects, which `hushSfx` does not stop. */
const noise = (g: Graph, b: Burst) => burst(busOf(g, g.sfx), g.sfx, b);

/** The weight behind a blow: a sine falling `from` one Hz `to` another. `fall`, `rise` and `fade` are seconds after `at`. */
function thump(g: Graph, { at, from, to, fall, rise, fade, level, reverb = false }: Thump) {
  const osc = g.ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + fall);
  const env = g.ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(level, at + rise);
  env.gain.exponentialRampToValueAtTime(0.0001, at + fade);
  osc.connect(env);
  env.connect(g.sfx);
  if (reverb) env.connect(g.hullReverb);
  osc.start(at);
  osc.stop(at + fade + 0.05);
}

type Thump = {
  at: number;
  from: number;
  to: number;
  fall: number;
  rise: number;
  fade: number;
  level: number;
  reverb?: boolean;
};

/** `level` scales the whole sound, for one heard again and again. */
function live(level = 1): Play | null {
  const g = activeAudio();
  if (!g || hushed) return null;
  let out: AudioNode = g.sfx;
  if (level !== 1) {
    const gain = g.ctx.createGain();
    gain.gain.value = level;
    gain.connect(g.sfx);
    out = gain;
  }
  return {
    bus: busOf(g, out),
    at: g.ctx.currentTime + 0.005,
    key,
  };
}

/** `n` is the piece's place in a run of the same pieces, which a run of supply cubes climbs or falls by. */
export function sfxPiece(id: PieceId, n = 0) {
  const p = live();
  if (p) PIECES[id](p, n);
}

export function sfxTravel(id: TravelId, seconds: number, level = 1) {
  const p = live(level);
  if (p) TRAVEL[id](p, seconds);
}

export function sfxMoment(id: MomentId) {
  const p = live();
  if (p) MOMENTS[id](p);
}

export function sfxReckoning(id: ReckoningSoundId, n = 0) {
  const p = live();
  if (p) RECKONING[id](p, n);
}

/** The action's own sound. False when it has none, since its pieces or its vehicle make it. */
export function sfxAction(id: ActionId, level = 1): boolean {
  const sound = ACTIONS[id];
  const p = sound && live(level);
  if (!p) return false;
  sound(p);
  return true;
}

export function sfxCubeDrop(kind: "supply" | "plague" | "hollow", count = 1) {
  sfxPiece(
    kind === "supply" ? "supplyPlace" : kind === "plague" ? "plague" : "hollowArrive",
    count - 1,
  );
}

export const sfxScratchBox = () => void sfxAction("search");
export const sfxRadioDecode = () => void sfxAction("monitor");

const SCREAMS = 4;
const screams = new Map<number, Promise<AudioBuffer | null>>();

/** A recorded cry of pain. `who` picks the take, so a character keeps one voice. A dying one is lower and slower. */
function scream(who: number, dying: boolean) {
  const g = activeAudio();
  if (!g) return;
  const take = (((who % SCREAMS) + SCREAMS) % SCREAMS) + 1;
  let loading = screams.get(take);
  if (!loading) {
    loading = fetch(`/sfx/scream-${take}.mp3`)
      .then((response) =>
        response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status))),
      )
      .then((bytes) => g.ctx.decodeAudioData(bytes))
      .catch(() => null);
    screams.set(take, loading);
  }
  void loading.then((buffer) => {
    const now = activeAudio();
    if (!buffer || !now) return;
    const src = now.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = dying ? 0.82 : 1;
    const level = now.ctx.createGain();
    level.gain.value = 0.6;
    src.connect(level);
    level.connect(now.sfx);
    const wet = now.ctx.createGain();
    wet.gain.value = dying ? 0.9 : 0.5;
    level.connect(wet);
    wet.connect(now.hullReverb);
    src.start();
  });
}

/** What a scratched exposure box did to a character. `who` is any number that stays the same for that character. */
export function sfxExposure(outcome: "safe" | "scar" | "death", who = 0) {
  if (outcome === "safe") return sfxMoment("exposureSafe");
  sfxMoment(outcome);
  scream(who, outcome === "death");
}

/** Escalating dark metallic toll when an incident hits the track (1..8). */
export function sfxIncident(incidentCount = 1) {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  const urgency = Math.min(1, Math.max(0, (incidentCount - 1) / 7));
  const base = key * 1.5 * Math.pow(1.06, incidentCount - 1);

  for (const [ratio, vol, dur] of [
    [1, 0.22, 1.3],
    [1.414, 0.11 + urgency * 0.08, 1.05],
    [2.76, 0.06 + urgency * 0.06, 0.75],
  ] as const) {
    const osc = g.ctx.createOscillator();
    osc.type = ratio === 1 ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(base * ratio, t);
    const lp = g.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(900 + urgency * 1200, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + dur);
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp);
    lp.connect(env);
    env.connect(g.sfx);
    env.connect(g.hullReverb);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
}

/** Chain outbreak alarm resonance. */
export function sfxOutbreak() {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  for (let i = 0; i < 3; i++) {
    const at = t + i * 0.14;
    const osc = g.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(key * 3 * Math.pow(1.18, i), at);
    osc.frequency.exponentialRampToValueAtTime(key * 2.25 * Math.pow(1.12, i), at + 0.35);
    const lp = g.ctx.createBiquadFilter();
    lp.type = "bandpass";
    lp.frequency.value = 650 + i * 240;
    lp.Q.value = 2.4;
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(0.22, at + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
    osc.connect(lp);
    lp.connect(env);
    env.connect(g.sfx);
    env.connect(g.hullReverb);
    osc.start(at);
    osc.stop(at + 0.45);
  }
}

/** High-impact Epidemic audio across its stages. */
export function sfxEpidemic(stage: "draw" | "increase" | "infect" | "intensify" = "draw") {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;

  if (stage === "draw") {
    // Card snap + massive sub-drop + rusted maritime klaxon cluster
    noise(g, {
      color: "white",
      at: t,
      length: 0.06,
      level: 0.24,
      attack: 0.003,
      filter: ["bandpass", 2600, 1.5],
      sweepTo: 900,
    });

    thump(g, { at: t + 0.04, from: 112, to: 30, fall: 1.31, rise: 0.04, fade: 1.46, level: 0.42 });

    // Struck metal + distant foghorn fifth/tritone
    for (const [freq, detune, vol, delay] of [
      [key, -6, 0.19, 0.14],
      [key * Math.SQRT2, 8, 0.14, 0.16],
      [key * 2, -12, 0.1, 0.18],
      [key * 2 * Math.SQRT2, 14, 0.07, 0.2],
    ] as const) {
      const osc = g.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t + delay);
      osc.detune.setValueAtTime(detune, t + delay);
      osc.detune.linearRampToValueAtTime(detune - 28, t + delay + 1.7);
      const lp = g.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(1400, t + delay);
      lp.frequency.exponentialRampToValueAtTime(240, t + delay + 1.8);
      const env = g.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t + delay);
      env.gain.linearRampToValueAtTime(vol, t + delay + 0.18);
      env.gain.exponentialRampToValueAtTime(0.0001, t + delay + 1.9);
      osc.connect(lp);
      lp.connect(env);
      env.connect(g.sfx);
      env.connect(g.hullReverb);
      osc.start(t + delay);
      osc.stop(t + delay + 1.95);
    }
    return;
  }

  if (stage === "increase") {
    // Heavy iron notch advancing the rate track
    const osc = g.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(285, t + 0.09);
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.2, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(env);
    env.connect(g.sfx);
    osc.start(t);
    osc.stop(t + 0.18);
    noise(g, {
      color: "white",
      at: t,
      length: 0.045,
      level: 0.13,
      filter: ["bandpass", 1400, 3],
    });
    return;
  }

  if (stage === "infect") {
    sfxCardFlip();
    thump(g, { at: t + 0.05, from: 84, to: 38, fall: 0.45, rise: 0.02, fade: 0.5, level: 0.28 });
    return;
  }

  // Intensify: rapid tactile riffle shuffle of the infection discard back onto deck
  for (let i = 0; i < 9; i++) {
    noise(g, {
      color: "pink",
      at: t + i * 0.042 + Math.random() * 0.01,
      length: 0.04,
      level: 0.13 - i * 0.006,
      attack: 0.003,
      filter: ["bandpass", jitter(1750 + i * 95, 0.08), 1.8],
    });
  }
}

/** Crisp cardstock slide & flick when drawing a card. */
export function sfxCardDraw() {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  noise(g, {
    color: "pink",
    at: t,
    length: 0.11,
    level: 0.16,
    attack: 0.012,
    filter: ["bandpass", jitter(1550, 0.1), 1.3],
    sweepTo: 2800,
  });
}

/** Sharp cardstock flip snap. */
export function sfxCardFlip() {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  noise(g, {
    color: "white",
    at: t,
    length: 0.075,
    level: 0.15,
    attack: 0.005,
    filter: ["bandpass", jitter(2200, 0.1), 1.6],
    sweepTo: 950,
  });
  const hz = jitter(165, 0.08);
  thump(g, { at: t + 0.015, from: hz, to: 75, fall: 0.055, rise: 0.005, fade: 0.06, level: 0.09 });
}

/** Perforated cardstock dossier door tearing open. */
export function sfxDoorTear() {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  for (let i = 0; i < 6; i++) {
    noise(g, {
      color: "pink",
      at: t + i * 0.048,
      length: 0.055,
      level: 0.16 + i * 0.015,
      attack: 0.004,
      filter: ["bandpass", 950 + i * 240, 2.1],
      sweepTo: 520,
      echo: 0.15,
    });
  }
  // Final crisp flap pop
  noise(g, {
    color: "white",
    at: t + 0.31,
    length: 0.04,
    level: 0.22,
    attack: 0.002,
    filter: ["highpass", 1400],
  });
}

/** Cardboard crate tape peeling + lid opening + reveal swell. */
export function sfxCrateOpen() {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  // Tape peel
  noise(g, {
    color: "white",
    at: t,
    length: 0.22,
    level: 0.15,
    attack: 0.02,
    filter: ["bandpass", 2400, 2.8],
    sweepTo: 4200,
  });
  // Lid lift thump
  const lid = { at: t + 0.22, from: 125, to: 52, fall: 0.26, rise: 0.02, fade: 0.3, level: 0.24 };
  thump(g, { ...lid, reverb: true });
}

/** Masking-tape peel + heavy slap onto an Epidemic card ("2-It's wearing off"). */
export function sfxTapeSlap(pitchOffset = 0) {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  const mult = Math.pow(1.03, pitchOffset);

  // Tape peel rip
  noise(g, {
    color: "white",
    at: t,
    length: 0.11,
    level: 0.16,
    attack: 0.006,
    filter: ["bandpass", 3100 * mult, 3.2],
    sweepTo: 1800 * mult,
  });

  // Heavy palm slap onto card
  const slapAt = t + 0.115;
  thump(g, {
    at: slapAt,
    from: 155 * mult,
    to: 46,
    fall: 0.16,
    rise: 0.004,
    fade: 0.2,
    level: 0.36,
  });

  noise(g, {
    color: "pink",
    at: slapAt,
    length: 0.07,
    level: 0.26,
    attack: 0.002,
    filter: ["lowpass", 1400],
    echo: 0.2,
  });
}

/** Package 6 sterile pure-fifth motif — intentionally echoed and broken in September. */
export function sfxInoculationMotif(broken = false) {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  const notes = broken ? [key * 4, key * 6, key * 3.775] : [key * 4, key * 6, key * 8];
  notes.forEach((freq, idx) => {
    const at = t + idx * 0.22;
    const osc = g.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, at);
    if (broken) {
      osc.frequency.exponentialRampToValueAtTime(freq * 0.89, at + 1.1);
    }
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(0.13, at + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, at + (broken ? 1.2 : 1.5));
    osc.connect(env);
    env.connect(g.sfx);
    env.connect(g.hullReverb);
    osc.start(at);
    osc.stop(at + 1.55);
  });
}

/** Glass vaccine vial clink for PEARL Lab / Door 22. */
export function sfxVialClink(index = 0) {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  const base = 1860 + index * 140;
  for (const [ratio, vol] of [
    [1, 0.1],
    [2.32, 0.05],
  ] as const) {
    const osc = g.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(base * ratio, t);
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    osc.connect(env);
    env.connect(g.sfx);
    env.connect(g.hullReverb);
    osc.start(t);
    osc.stop(t + 0.45);
  }
}

/** Heavy detonation + rubble collapse for Door 21 (Frankfurt destroyed). */
export function sfxCityDestroyed() {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  thump(g, { at: t, from: 95, to: 24, fall: 1.4, rise: 0.02, fade: 1.6, level: 0.45 });

  noise(g, {
    color: "brown",
    at: t,
    length: 1.5,
    level: 0.35,
    attack: 0.015,
    filter: ["lowpass", 920],
    sweepTo: 110,
    echo: 0.45,
  });
}

/** Package 8: deceptively radiant Utopia chime that curdles into dark dread. */
export function sfxUtopiaCorrupt() {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  const chord = [261.63, 329.63, 392.0, 523.25];
  chord.forEach((freq, i) => {
    const osc = g.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    // Holds hopeful for 0.9s, then bends sourly downward into dissonant cluster
    osc.frequency.setValueAtTime(freq, t + 0.9);
    osc.frequency.exponentialRampToValueAtTime(freq * (i % 2 === 0 ? 0.87 : 0.78), t + 2.4);
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.095, t + 0.15);
    env.gain.setValueAtTime(0.095, t + 1.1);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 2.7);
    osc.connect(env);
    env.connect(g.sfx);
    env.connect(g.hullReverb);
    osc.start(t);
    osc.stop(t + 2.75);
  });
}

/** Subtle wooden/brass UI interaction click. */
export function sfxUiClick() {
  const g = activeAudio();
  if (!g) return;
  const t = g.ctx.currentTime;
  noise(g, {
    color: "white",
    at: t,
    length: 0.018,
    level: 0.06,
    attack: 0.002,
    filter: ["bandpass", 2200, 2.5],
  });
}
