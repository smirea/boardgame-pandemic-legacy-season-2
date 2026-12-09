import {
  createAudioRng as makeRng,
  encodeWav16,
  masterVideoMix,
  midiToHz,
  mixSplicedVoices,
  StereoBus,
  VIDEO_AUDIO_SAMPLE_RATE,
  type DecodedAudioClip,
  type RenderedVideoAudio,
} from "@stefan.inc/boardgame-engine";
import { TRAILER_DURATION_MS, TRAILER_TIMELINE } from "./storyboard.ts";

export { encodeWav16 };
export const AUDIO_SAMPLE_RATE = VIDEO_AUDIO_SAMPLE_RATE;

/** Cleanly zeros a rendered stereo buffer inside `[startSec, endSec]` with short anti-click ramps. */
function gateSilence(
  stereo: { left: Float32Array; right: Float32Array },
  startSec: number,
  endSec: number,
  sr: number,
  fadeSec = 0.018,
) {
  const s0 = Math.max(0, Math.floor(startSec * sr));
  const s1 = Math.min(stereo.left.length, Math.floor(endSec * sr));
  const fade = Math.max(1, Math.floor(fadeSec * sr));
  for (let i = Math.max(0, s0 - fade); i < s0; i++) {
    const g = (s0 - i) / fade;
    stereo.left[i] = stereo.left[i]! * g;
    stereo.right[i] = stereo.right[i]! * g;
  }
  for (let i = s0; i < s1; i++) {
    stereo.left[i] = 0;
    stereo.right[i] = 0;
  }
  for (let i = s1; i < Math.min(stereo.left.length, s1 + fade); i++) {
    const g = (i - s1) / fade;
    stereo.left[i] = stereo.left[i]! * g;
    stereo.right[i] = stereo.right[i]! * g;
  }
}

class TrailerSynthesizer {
  readonly sr: number;
  readonly length: number;
  readonly music: StereoBus;
  readonly sfx: StereoBus;

  constructor(durationSec: number, sr: number) {
    this.sr = sr;
    this.length = Math.ceil(durationSec * sr);
    this.music = new StereoBus(this.length, sr);
    this.sfx = new StereoBus(this.length, sr);
  }

  /** Deep maritime foghorn / sub-bass brass pedal (used as the 3-act leitmotif). */
  foghorn(startSec: number, midi: number, durSec: number, gain: number, pan = 0, bright = 1.0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const base = midiToHz(midi);
    const ratios = [0.5, 1.0, 1.0035, 0.9965, 1.5, 2.0, 3.0];
    const phases = ratios.map(() => 0);
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / durSec;
      const atk = Math.min(1, t / 0.16);
      const rel = u > 0.68 ? Math.max(0, (1 - u) / 0.32) : 1;
      const env = Math.pow(atk, 0.85) * rel;
      const sag = 1 - 0.015 * u;
      let s = 0;
      for (let k = 0; k < ratios.length; k++) {
        phases[k] = (phases[k]! + (base * ratios[k]! * sag) / this.sr) % 1;
        const saw = phases[k]! * 2 - 1;
        const sin = Math.sin(2 * Math.PI * phases[k]!);
        s += k === 0 ? sin * 1.15 : saw * (k <= 3 ? 0.42 : 0.18);
      }
      const cutoff = (160 + env * 660) * bright;
      const alpha = Math.min(0.75, (2 * Math.PI * cutoff) / this.sr);
      lp += alpha * (s * 0.3 - lp);
      this.music.add(start + i, Math.tanh(lp * 2.1) * env * gain, pan, 0.48);
    }
  }

  /** Taut low sub-drone for the breathless empty-city hold before the incident strikes. */
  subDrone(startSec: number, durSec: number, gain: number) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const f1 = midiToHz(26); // D1
    const f2 = midiToHz(38) * 1.003; // slightly detuned D2
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / durSec;
      const env = Math.min(1, t / 0.08) * (u > 0.86 ? (1 - u) / 0.14 : 1);
      p1 = (p1 + f1 / this.sr) % 1;
      p2 = (p2 + f2 / this.sr) % 1;
      const sig = Math.sin(2 * Math.PI * p1) * 0.78 + Math.sin(2 * Math.PI * p2) * 0.34;
      this.music.add(start + i, sig * env * gain, 0, 0.25);
    }
  }

  /** Expressive bowed cello / low string ostinato voice. */
  cello(startSec: number, midi: number, durSec: number, gain: number, pan = -0.15, bowAggression = 1.0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const f0 = midiToHz(midi);
    let p1 = 0;
    let p2 = 0;
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / durSec;
      const atk = Math.min(1, t / 0.036);
      const rel = u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 1;
      const env = atk * rel;
      const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t * 3);
      p1 = (p1 + (f0 * vib) / this.sr) % 1;
      p2 = (p2 + (f0 * 1.003 * vib) / this.sr) % 1;
      const saw = (p1 * 2 - 1) * 0.55 + (p2 * 2 - 1) * 0.45;
      const body = Math.sin(2 * Math.PI * p1) * 0.38;
      const cutoff = 340 + bowAggression * 1060 * Math.exp(-t * 2.8) + env * 500;
      const alpha = Math.min(0.85, (2 * Math.PI * cutoff) / this.sr);
      lp += alpha * ((saw + body) * 0.65 - lp);
      this.music.add(start + i, Math.tanh(lp * (1.15 + bowAggression * 0.5)) * env * gain, pan, 0.38);
    }
  }

  /** Haunting maritime glass-harp / plucked piano harmonic arpeggio. */
  glassNote(startSec: number, midi: number, durSec: number, gain: number, pan = 0.25) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const f0 = midiToHz(midi);
    const w0 = (2 * Math.PI * f0) / this.sr;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const env = (1 - Math.exp(-t / 0.005)) * Math.exp(-t / (durSec * 0.5));
      const sig =
        Math.sin(w0 * i) * 0.75 +
        Math.sin(w0 * 2.0 * i) * 0.22 * Math.exp(-t * 3.5) +
        Math.sin(w0 * 3.01 * i) * 0.1 * Math.exp(-t * 6.0);
      this.music.add(start + i, sig * env * gain, pan, 0.55);
    }
  }

  /** Rising dissonant tremolo strings / crisis orchestral riser. */
  stringRiser(startSec: number, midis: readonly number[], durSec: number, gain: number, riseSemitones = 3) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const voices = midis.flatMap((m, idx) => [
      { m, d: -0.004, p: 0, pan: idx % 2 === 0 ? -0.45 : 0.45 },
      { m, d: 0.004, p: 0, pan: idx % 2 === 0 ? 0.45 : -0.45 },
    ]);
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / durSec;
      const env = Math.pow(Math.min(1, u / 0.2), 0.9) * (u > 0.9 ? (1 - u) / 0.1 : 1) * (0.28 + 0.72 * u * u);
      const bow = 0.72 + 0.28 * Math.sin(2 * Math.PI * (7.5 + u * 8) * t);
      const pitchMul = Math.pow(2, (riseSemitones * u * u) / 12);
      let sum = 0;
      for (const v of voices) {
        const f = midiToHz(v.m) * (1 + v.d) * pitchMul;
        v.p = (v.p + f / this.sr) % 1;
        sum += (v.p * 2 - 1) * 0.2;
      }
      const alpha = Math.min(0.85, (2 * Math.PI * (720 + u * 3200)) / this.sr);
      lp += alpha * (sum - lp);
      this.music.add(start + i, Math.tanh(lp * 1.55) * env * bow * gain, Math.sin(t * 2) * 0.25, 0.48);
    }
  }

  /** Blockbuster low brass stab / chord. */
  brass(startSec: number, midis: readonly number[], durSec: number, atkSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const detunes = [-0.005, -0.0015, 0.0018, 0.0052];
    const oscs = midis.flatMap((m) => detunes.map((d) => ({ f: midiToHz(m) * (1 + d), p: 0 })));
    const norm = 1 / Math.sqrt(oscs.length);
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const atk = Math.min(1, t / Math.max(0.014, atkSec));
      const rel = t > durSec - 0.22 ? Math.max(0, (durSec - t) / 0.22) : 1;
      const env = Math.pow(atk, 0.75) * rel;
      let sum = 0;
      for (const o of oscs) {
        o.p = (o.p + o.f / this.sr) % 1;
        sum += o.p * 2 - 1;
      }
      const cutoff = 280 + env * 2100 + Math.exp(-t * 4) * 850;
      const alpha = Math.min(0.85, (2 * Math.PI * cutoff) / this.sr);
      lp += alpha * (sum * norm - lp);
      this.music.add(start + i, Math.tanh(lp * 1.9) * env * gain, pan, 0.4);
    }
  }

  /** Colossal maritime foghorn + cinema sub-bass BRAAM (Foghorn Motif #3!). */
  braam(startSec: number, midi: number, durSec: number, gain: number) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const base = midiToHz(midi);
    const ratios = [0.5, 1.0, 1.0045, 0.9955, 1.5, 2.0, 2.006, 3.0];
    const p = ratios.map(() => 0);
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const env = (1 - Math.exp(-t / 0.024)) * Math.exp(-t / (durSec * 0.56));
      const drop = 1 + 0.065 * Math.exp(-t / 0.09);
      let s = 0;
      for (let k = 0; k < ratios.length; k++) {
        p[k] = (p[k]! + (base * ratios[k]! * drop) / this.sr) % 1;
        const saw = p[k]! * 2 - 1;
        const sin = Math.sin(2 * Math.PI * p[k]!);
        s += k === 0 ? sin * 1.28 : saw * 0.4;
      }
      const cutoff = 180 + Math.exp(-t * 1.4) * 1900;
      const alpha = Math.min(0.82, (2 * Math.PI * cutoff) / this.sr);
      lp += alpha * (s * 0.3 - lp);
      this.music.add(start + i, Math.tanh(lp * 2.55) * env * gain, 0, 0.48);
    }
  }

  /** Iron ship's bell / reckoning cathedral toll. */
  shipBell(startSec: number, midi: number, durSec: number, gain: number, pan = 0.12) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const f0 = midiToHz(midi);
    const partials: [number, number, number][] = [
      [1.0, 0.55, 1.15],
      [2.0, 0.32, 0.72],
      [2.41, 0.24, 0.55],
      [3.0, 0.16, 0.42],
      [4.18, 0.12, 0.28],
    ];
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const strike = 1 - Math.exp(-t / 0.003);
      let s = 0;
      for (const [ratio, amp, decay] of partials) {
        s += Math.sin(2 * Math.PI * f0 * ratio * t) * amp * Math.exp(-t / (durSec * decay));
      }
      this.music.add(start + i, s * strike * gain, pan, 0.62);
    }
  }

  /** Deep maritime war-drum / taiko hit. */
  warDrum(startSec: number, gain: number, pitchHz = 84, pan = 0, toSfx = false) {
    const bus = toSfx ? this.sfx : this.music;
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.62 * this.sr);
    const rng = makeRng(start ^ 0x33b1);
    let phase = 0;
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const f = pitchHz * (0.42 + 1.05 * Math.exp(-t / 0.055));
      phase += (2 * Math.PI * f) / this.sr;
      const body = Math.sin(phase) * Math.exp(-t / 0.22);
      const n = rng() * 2 - 1;
      lp += 0.17 * (n - lp);
      const slap = lp * Math.exp(-t / 0.04) * 1.15;
      bus.add(start + i, Math.tanh((body + slap) * 1.5) * gain, pan, 0.36);
    }
  }

  /** Tight cinematic rim / frame-drum pulse for building momentum. */
  pulsePerc(startSec: number, gain: number, accent = false, pan = -0.15) {
    const start = Math.floor(startSec * this.sr);
    const dur = accent ? 0.16 : 0.085;
    const count = Math.floor(dur * this.sr);
    const rng = makeRng(start ^ 0x71c9);
    let hp = 0;
    let prev = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const n = rng() * 2 - 1;
      hp = 0.85 * (hp + n - prev);
      prev = n;
      const env = Math.exp(-t / (accent ? 0.048 : 0.024));
      const snap = accent ? Math.sin(2 * Math.PI * 195 * t) * Math.exp(-t / 0.022) * 0.65 : 0;
      this.music.add(start + i, (hp * 0.68 + snap) * env * gain, pan, accent ? 0.28 : 0.14);
    }
  }

  /** Ocean wave wash & distant gale swell. */
  oceanWash(startSec: number, durSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const rng = makeRng(start ^ 0x19a3);
    let lp1 = 0;
    let lp2 = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / durSec;
      const env = Math.sin(Math.PI * u) * Math.sin(Math.PI * u);
      const n = rng() * 2 - 1;
      const alpha = 0.015 + env * 0.085;
      lp1 += alpha * (n - lp1);
      lp2 += alpha * (lp1 - lp2);
      this.music.add(start + i, lp2 * env * gain * 2.2, pan + Math.sin(u * Math.PI * 2) * 0.25, 0.35);
    }
  }

  /** Single visceral low heartbeat after Mara's dry line in Shot 09. */
  singleHeartbeat(startSec: number, gain: number) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.32 * this.sr);
    let phase = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const f = 54 * (0.62 + 0.58 * Math.exp(-t / 0.042));
      phase += (2 * Math.PI * f) / this.sr;
      const env = (1 - Math.exp(-t / 0.01)) * Math.exp(-t / 0.11);
      this.music.add(start + i, Math.sin(phase) * env * gain, 0, 0.14);
    }
  }

  // ---- FRAME-LOCKED SFX / FOLEY ----

  /** Warm shimmering chord chime when a Companion portrait wipes into view. */
  companionChime(startSec: number, gain: number, pan = 0.1) {
    const notes = [69, 74, 78, 81]; // A4, D5, F#5, A5 warm Major glint
    for (let idx = 0; idx < notes.length; idx++) {
      const start = Math.floor((startSec + idx * 0.055) * this.sr);
      const dur = 0.95;
      const count = Math.floor(dur * this.sr);
      const f0 = midiToHz(notes[idx]!);
      const w0 = (2 * Math.PI * f0) / this.sr;
      for (let i = 0; i < count; i++) {
        const t = i / this.sr;
        const env = (1 - Math.exp(-t / 0.008)) * Math.exp(-t / 0.36);
        const sig = Math.sin(w0 * i) * 0.72 + Math.sin(w0 * 2.0 * i) * 0.24 * Math.exp(-t * 4);
        this.sfx.add(start + i, sig * env * gain * 0.38, pan + (idx - 1.5) * 0.14, 0.52);
      }
    }
  }

  /** Crisp tabletop Infection card snap & air flip off the deck. */
  cardFlip(startSec: number, gain: number, pan = 0.38) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.18 * this.sr);
    const rng = makeRng(start ^ 0x51a7);
    let hp = 0;
    let prev = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const n = rng() * 2 - 1;
      hp = 0.78 * (hp + n - prev);
      prev = n;
      const flick = Math.sin(2 * Math.PI * (310 - t * 680) * t) * Math.exp(-t / 0.018) * 0.65;
      const air = hp * Math.sin(Math.min(1, t / 0.14) * Math.PI) * 0.52;
      this.sfx.add(start + i, Math.tanh((flick + air) * 1.45) * gain, pan, 0.16);
    }
  }

  /** Sickening bio-metallic skull swell culminating in a bone-cracking crunch at 1050ms. */
  skullSwell(startSec: number, durSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const rng = makeRng(start ^ 0xc731);
    let p1 = 0;
    let p2 = 0;
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / durSec;
      const env = Math.pow(Math.min(1, u / 0.28), 0.9) * (u > 0.9 ? (1 - u) / 0.1 : 1);
      // Rising eerie metallic undertone (145 Hz -> 220 Hz) paired with dissonant tritone shimmer
      const f1 = 142 + u * u * 78;
      const f2 = f1 * 1.414;
      p1 = (p1 + f1 / this.sr) % 1;
      p2 = (p2 + f2 / this.sr) % 1;
      const buzz = ((p1 * 2 - 1) * 0.42 + Math.sin(2 * Math.PI * p2) * 0.35) * (0.4 + 0.6 * u);
      const n = rng() * 2 - 1;
      lp += 0.12 * (n - lp);
      // Sharp bone-crack transient at u ~ 0.92 right as skull folds into plague cube
      const crackT = t - durSec * 0.92;
      const crack =
        crackT >= 0 && crackT < 0.08
          ? (Math.sin(2 * Math.PI * 620 * crackT) * 0.55 + n * 0.85) * Math.exp(-crackT / 0.014)
          : 0;
      this.sfx.add(start + i, Math.tanh((buzz * env * 0.72 + lp * env * 0.4 + crack * 1.35) * 1.4) * gain, pan, 0.34);
    }
  }

  /** Heavy anvil-iron Incident Track slam + crimson pip impact. */
  incidentSlam(startSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.75 * this.sr);
    const rng = makeRng(start ^ 0xde42);
    let phase = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const f = 92 * (0.42 + 1.15 * Math.exp(-t / 0.05));
      phase += (2 * Math.PI * f) / this.sr;
      const punch = Math.sin(phase) * Math.exp(-t / 0.24) * 0.95;
      const metallic =
        (Math.sin(2 * Math.PI * 370 * t) * 0.42 +
          Math.sin(2 * Math.PI * 585 * t) * 0.3 +
          Math.sin(2 * Math.PI * 890 * t) * 0.18) *
        Math.exp(-t / 0.18);
      const crunch = (rng() * 2 - 1) * Math.exp(-t / 0.028) * 0.75;
      this.sfx.add(start + i, Math.tanh((punch + metallic + crunch) * 1.6) * gain, pan, 0.36);
    }
  }

  /** Metallic exposure / search foil scratch-off scrape. */
  foilScratch(startSec: number, durSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const rng = makeRng(start ^ 0x62f1);
    let bp = 0;
    let prev = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / durSec;
      const env = Math.sin(Math.PI * u) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 26 * t));
      const n = rng() * 2 - 1;
      bp = 0.72 * (bp + n - prev);
      prev = n;
      const scrape = bp * 0.7 + Math.sin(2 * Math.PI * (2400 + u * 1400) * t) * 0.14 * n;
      this.sfx.add(start + i, scrape * env * gain, pan, 0.18);
    }
  }

  /** Cardboard package lid pop + tape peel. */
  cratePop(startSec: number, gain: number, pan = -0.3) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.32 * this.sr);
    const rng = makeRng(start ^ 0x44a2);
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const n = rng() * 2 - 1;
      lp += 0.22 * (n - lp);
      const pop = Math.sin(2 * Math.PI * (145 - t * 240) * t) * Math.exp(-t / 0.035) * 0.85;
      const tape = (n - lp) * Math.sin(Math.min(1, t / 0.24) * Math.PI) * 0.45;
      this.sfx.add(start + i, (pop + tape) * gain, pan, 0.16);
    }
  }

  /** Perforated dossier door paper tear. */
  doorTear(startSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.28 * this.sr);
    const rng = makeRng(start ^ 0x81d5);
    let hp = 0;
    let prev = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / 0.28;
      const n = rng() * 2 - 1;
      hp = 0.8 * (hp + n - prev);
      prev = n;
      const zipper = 0.55 + 0.45 * Math.sin(2 * Math.PI * (42 + u * 35) * t);
      const env = Math.sin(Math.PI * u);
      this.sfx.add(start + i, hp * zipper * env * gain, pan, 0.16);
    }
  }

  /** Crisp masking-tape slap onto an Epidemic card ("2 - It's wearing off"). */
  tapeSlap(startSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.22 * this.sr);
    const rng = makeRng(start ^ 0x15e7);
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const n = rng() * 2 - 1;
      lp += 0.28 * (n - lp);
      const slap = lp * Math.exp(-t / 0.025) * 1.25;
      const thump = Math.sin(2 * Math.PI * (185 * Math.exp(-t * 14)) * t) * Math.exp(-t / 0.045) * 0.9;
      this.sfx.add(start + i, Math.tanh((slap + thump) * 1.6) * gain, pan, 0.22);
    }
  }

  /** Supply cubes shattering into flying wooden shards. */
  cubeShatter(startSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.42 * this.sr);
    const rng = makeRng(start ^ 0x24cd);
    const clacks = [0.0, 0.032, 0.071, 0.118, 0.165, 0.22];
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      let s = 0;
      for (let c = 0; c < clacks.length; c++) {
        const dt = t - clacks[c]!;
        if (dt >= 0 && dt < 0.06) {
          const f = 920 + c * 210;
          s += (Math.sin(2 * Math.PI * f * dt) * 0.55 + (rng() * 2 - 1) * 0.45) * Math.exp(-dt / 0.014);
        }
      }
      const impact = Math.sin(2 * Math.PI * 130 * t) * Math.exp(-t / 0.05) * 0.75;
      this.sfx.add(start + i, Math.tanh((s * 0.55 + impact) * 1.4) * gain, pan, 0.26);
    }
  }

  /** Concussive 3D Crater / Plague / Hollow Explosion with sub-bass drop & debris crackle. */
  explosion(startSec: number, gain: number, kind: "crater" | "plague" | "hollow", pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const dur = kind === "crater" ? 1.65 : 1.3;
    const count = Math.floor(dur * this.sr);
    const rng = makeRng(start ^ (kind === "crater" ? 0xaa11 : 0xbb22));
    let phase = 0;
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const subF = (kind === "crater" ? 72 : 86) * (0.36 + 1.2 * Math.exp(-t / 0.07));
      phase += (2 * Math.PI * subF) / this.sr;
      const sub = Math.sin(phase) * Math.exp(-t / (kind === "crater" ? 0.42 : 0.3));
      const n = rng() * 2 - 1;
      const cutoff = 160 + 2400 * Math.exp(-t * 3.2);
      const alpha = Math.min(0.85, (2 * Math.PI * cutoff) / this.sr);
      lp += alpha * (n - lp);
      const rumble = lp * Math.exp(-t / (dur * 0.36)) * 1.6;
      const bio =
        kind === "plague"
          ? Math.sin(2 * Math.PI * (310 + 180 * Math.sin(t * 16)) * t) * Math.exp(-t / 0.45) * 0.32
          : 0;
      const crackle = t > 0.06 && rng() > 0.992 ? (rng() * 2 - 1) * Math.exp(-t / 0.7) * 0.85 : 0;
      this.sfx.add(start + i, Math.tanh((sub * 0.95 + rumble + bio + crackle) * 1.6) * gain, pan, 0.42);
    }
  }
}

/**
 * Renders the 40.3s 48 kHz stereo launch trailer audio with a true slow-burn escalation curve:
 * drumless atmospheric open -> gentle maritime pulse -> warm companion discovery -> first war drums on SCAR ->
 * 700ms empty-city tension drop into Foghorn #2 & double-time drums -> true digital silence drop ->
 * 5 accelerating climax hits -> 180ms suction black -> colossal Foghorn #3 BRAAM.
 */
export function renderTrailerAudio(
  decodedClips: ReadonlyMap<string, DecodedAudioClip>,
  sampleRate = AUDIO_SAMPLE_RATE,
): RenderedVideoAudio {
  const durationSec = TRAILER_DURATION_MS / 1000;
  const synth = new TrailerSynthesizer(durationSec, sampleRate);
  const beatSec = 60 / 112; // 112 BPM (~0.5357s per quarter note)
  const atSec = (id: Parameters<typeof TRAILER_TIMELINE.shotById>[0]) =>
    TRAILER_TIMELINE.shotById(id).startMs / 1000;

  const s2 = atSec("part-the-fog"); // 5.40s
  const s3 = atSec("search-companion"); // 9.40s
  const s4 = atSec("forge-your-crew"); // 13.10s
  const s5 = atSec("infection-incident"); // 15.90s
  const s6 = atSec("unseal-legacy"); // 21.10s
  const s7 = atSec("wearing-off"); // 24.30s
  const s8 = atSec("frankfurt-falls"); // 26.90s
  const s9 = atSec("silence-betrayal"); // 31.00s
  const s11 = atSec("title-slam"); // 35.10s

  // =========================================================================
  // ACT I (0.00s – 9.40s): SLOW ATMOSPHERIC OPEN -> FIRST GENTLE PULSE
  // =========================================================================
  // Shot 01 (0.00 – 5.40s): ZERO PERCUSSION! Distant ocean, Foghorn Motif #1, sparse glass harp, lone cello.
  synth.oceanWash(0.0, 5.6, 0.36, -0.2);
  synth.oceanWash(2.8, 5.4, 0.3, 0.22);
  synth.foghorn(0.05, 38, 4.4, 0.44, 0, 0.72); // Foghorn Motif #1 — distant, muted D2
  synth.glassNote(0.45, 62, 2.8, 0.17, -0.32); // D4
  synth.glassNote(1.9, 65, 2.5, 0.15, 0.28); // F4
  synth.glassNote(3.35, 69, 2.5, 0.17, -0.18); // A4
  synth.cello(2.95, 50, 2.3, 0.34, -0.16, 0.5); // Single mournful solo cello enters late

  // Shot 02 (5.40 – 9.40s): First subtle pulse awakens (NO heavy war drums yet!).
  const wakeBass = [38, 38, 41, 45, 43, 41, 40, 45];
  for (let i = 0; i < 14; i++) {
    const t = s2 + i * (beatSec * 0.5);
    if (t >= s3 - 0.05) break;
    const ramp = 0.55 + (i / 14) * 0.45;
    const note = wakeBass[i % wakeBass.length]!;
    synth.cello(t, note, beatSec * 0.62, (i % 2 === 0 ? 0.38 : 0.24) * ramp, i % 2 === 0 ? -0.2 : 0.2, 0.78);
    synth.pulsePerc(t, (i % 4 === 0 ? 0.24 : 0.13) * ramp, i % 4 === 0, i % 2 === 0 ? -0.22 : 0.22);
  }
  synth.glassNote(s2 + 0.9, 74, 2.2, 0.22, 0.32); // D5 shimmer as Europe clears
  synth.glassNote(s2 + 2.3, 77, 1.9, 0.18, -0.26); // F5 warm glint nearing Paris

  // =========================================================================
  // ACT II (9.40s – 15.90s): WARM DISCOVERY -> COST & FIRST WAR DRUMS
  // =========================================================================
  // Shot 03 (9.40 – 13.10s): Warm hopeful stride under Search & Companion greeting.
  const warmBass = [38, 41, 45, 45, 43, 45, 48, 45];
  for (let i = 0; i < 14; i++) {
    const t = s3 + i * (beatSec * 0.5);
    if (t >= s4 - 0.05) break;
    const note = warmBass[i % warmBass.length]!;
    synth.cello(t, note, beatSec * 0.56, i % 2 === 0 ? 0.42 : 0.28, i % 2 === 0 ? -0.22 : 0.22, 0.88);
    synth.pulsePerc(t, i % 4 === 0 ? 0.28 : 0.16, i % 4 === 0, i % 2 === 0 ? -0.2 : 0.2);
  }

  // Shot 04 (13.10 – 15.90s): Tone darkens -> FIRST TRUE WAR DRUMS ignite on SCAR slam (14.75s)!
  const crewBass = [38, 39, 38, 45, 38, 39, 43, 41];
  for (let i = 0; i < 10; i++) {
    const t = s4 + i * (beatSec * 0.5);
    if (t >= s5 - 0.05) break;
    const afterScar = t >= s4 + 1.6;
    synth.cello(
      t,
      crewBass[i % crewBass.length]!,
      beatSec * 0.5,
      afterScar ? 0.56 : 0.44,
      i % 2 === 0 ? -0.25 : 0.25,
      afterScar ? 1.35 : 1.05,
    );
    synth.pulsePerc(t, afterScar ? 0.4 : 0.26, i % 2 === 0, i % 2 === 0 ? -0.24 : 0.24);
    if (afterScar && i % 2 === 0) synth.warDrum(t, 0.62, 82, 0);
  }

  // =========================================================================
  // ACT III (15.90s – 31.00s): INFECTION -> INCIDENT -> COLLAPSE
  // =========================================================================
  // Shot 05 (15.90 – 21.10s):
  //   - 15.90–16.82s: taut entry + Card 1 strike
  //   - 16.82–17.52s: BREATHLESS 700MS EMPTY-DISC HOLD (percussion cuts to taut low sub-drone!)
  //   - 17.52–18.80s: Card 2 + 1050ms Skull swell
  //   - 18.80s: Foghorn Motif #2 (muffled dark D2) + Incident Track slam -> DOUBLE-TIME WAR DRUMS!
  synth.cello(s5, 38, 0.85, 0.48, -0.2, 1.2);
  synth.pulsePerc(s5, 0.34, true, 0);
  synth.subDrone(s5 + 0.86, 1.98, 0.56); // Spans empty-disc hold through Skull swell
  synth.stringRiser(s5 + 1.65, [62, 68, 74], 1.25, 0.42, 3); // Rises through Skull swell into slam!
  synth.foghorn(s5 + 2.86, 38, 2.1, 0.64, 0, 0.88); // Foghorn Motif #2 under the Incident Slam!
  synth.brass(s5 + 2.9, [38, 44, 50, 56], 1.5, 0.03, 0.52, 0);

  // Double-time crisis drive launches right on the Incident Track Slam (s5 + 2.92s -> s8 end)!
  const crisisBass = [38, 39, 38, 45, 38, 44, 43, 39];
  const driveStart = s5 + 2.92;
  for (let i = 0; i < 46; i++) {
    const t = driveStart + i * (beatSec * 0.5);
    if (t >= s9 - 0.08) break;
    const progress = (t - driveStart) / Math.max(1, s9 - driveStart);
    const intensity = 0.48 + progress * 0.16;
    const note = crisisBass[i % crisisBass.length]!;
    synth.cello(t, note, beatSec * 0.46, intensity, i % 2 === 0 ? -0.3 : 0.3, 1.35 + progress * 0.3);
    synth.pulsePerc(t, 0.38 + progress * 0.1, i % 2 === 0, i % 2 === 0 ? -0.25 : 0.25);
    if (i % 2 === 0) synth.warDrum(t, (i % 4 === 0 ? 0.7 : 0.46) + progress * 0.12, 76, 0);
  }

  // Shot 06 & 07 J-cut pre-laps + brass accents
  synth.cratePop(s6 - 0.08, 0.24, -0.35); // Subtle J-cut crate creak 80ms before cut
  synth.brass(s6 + 0.04, [38, 50, 57], 1.5, 0.05, 0.46, 0);
  synth.doorTear(s7 - 0.08, 0.34, -0.3); // J-cut tape rip 80ms before Wearing Off
  synth.brass(s7, [38, 49, 56, 62], 1.65, 0.03, 0.56, 0); // Dissonant stab on Wearing Off
  synth.stringRiser(s7 + 0.35, [62, 68, 74], 2.25, 0.5, 4); // Screams into Frankfurt Falls!
  synth.subDrone(s8 - 0.42, 0.85, 0.46); // Pre-lapped Frankfurt low-end rumble under end of Wearing Off

  // Shot 08 (26.90 – 31.00s): Full storm gale & dread brass over Frankfurt Falls!
  synth.oceanWash(s8, 4.0, 0.46, 0);
  synth.brass(s8 + 0.76, [38, 44, 50, 57], 2.4, 0.04, 0.62, 0);

  // =========================================================================
  // ACT IV (31.00s – 35.10s): TRUE DIGITAL SILENCE -> SINGLE HEARTBEAT -> 5 CALLBACK HITS
  // =========================================================================
  // 31.00 – 31.32s: True digital zero (enforced by `gateSilence` below!), dry Mara speaks 31.34 – 33.06s.
  synth.singleHeartbeat(s9 + 2.08, 0.88);
  synth.stringRiser(s9 + 1.42, [62, 69, 73, 76], 1.38, 0.58, 6); // Pre-lapped riser launches the climax!

  const climaxChords: readonly [Parameters<typeof TRAILER_TIMELINE.shotById>[0], readonly number[]][] = [
    ["climax-scar", [38, 50, 57, 62]],
    ["climax-hollow", [41, 53, 60, 65]],
    ["climax-incident", [43, 55, 62, 67]],
    ["climax-crater", [45, 57, 64, 69]],
    ["climax-maren", [48, 60, 67, 72]],
  ];
  for (let idx = 0; idx < climaxChords.length; idx++) {
    const [shotId, chord] = climaxChords[idx]!;
    const t = atSec(shotId);
    const dur = Math.max(0.18, TRAILER_TIMELINE.shotById(shotId).durationMs / 1000 - 0.01);
    synth.warDrum(t, 0.94, 80 + idx * 3, 0);
    synth.brass(t, chord, dur, 0.014, 0.72, 0);
    synth.pulsePerc(t, 0.54, true, 0);
  }

  // =========================================================================
  // ACT V (35.10s – 40.30s): 180MS BLACK SUCTION -> FOGHORN MOTIF #3 COLOSSAL BRAAM!
  // =========================================================================
  const braamSec = s11 + 0.18;
  synth.warDrum(braamSec, 1.0, 62, 0);
  synth.braam(braamSec, 38, 3.6, 0.94); // Foghorn Motif #3 — COLOSSAL D2 cinema BRAAM!
  synth.brass(braamSec + 0.02, [38, 50, 57, 62, 65, 69], 3.4, 0.04, 0.7, 0);
  synth.shipBell(braamSec + 0.05, 50, 3.8, 0.46, 0.14); // Resonant D3 iron ship bell
  synth.shipBell(braamSec + 1.35, 57, 2.6, 0.25, -0.18); // Overtonal A3 bell tail
  synth.oceanWash(braamSec + 0.65, 4.1, 0.36, 0);
  // Lingering Dm9 maritime glass resonance under "was in your hands."
  for (const [off, m, pan] of [
    [0.72, 62, -0.32],
    [0.92, 65, 0.28],
    [1.12, 69, -0.18],
    [1.36, 76, 0.3],
  ] as const) {
    synth.glassNote(braamSec + off, m, 2.8, 0.2, pan);
  }

  // =========================================================================
  // FRAME-LOCKED FOLEY GENERATED DIRECTLY FROM `TRAILER_TIMELINE.cues`
  // =========================================================================
  for (const fx of TRAILER_TIMELINE.cues) {
    const t = fx.startMs / 1000;
    const g = fx.audioGain;
    switch (fx.kind) {
      case "scratch":
        synth.foilScratch(t, fx.durationMs / 1000, 0.56 * g, fx.pan);
        break;
      case "companion-chime":
        synth.companionChime(t, 0.85 * g, fx.pan);
        break;
      case "card-flip":
        synth.cardFlip(t, 0.72 * g, fx.pan);
        break;
      case "skull-swell":
        synth.skullSwell(t, fx.durationMs / 1000, 0.78 * g, fx.pan);
        break;
      case "incident-slam":
        synth.incidentSlam(t, 0.88 * g, fx.pan);
        break;
      case "crate-pop":
        synth.cratePop(t, 0.68 * g, fx.pan);
        break;
      case "door-tear":
        synth.doorTear(t, 0.58 * g, fx.pan);
        break;
      case "tape-slap":
        synth.tapeSlap(t, 0.74 * g, fx.pan);
        break;
      case "shatter":
        synth.cubeShatter(t, 0.76 * g, fx.pan);
        break;
      case "crater":
        synth.explosion(t, 0.92 * g, "crater", fx.pan);
        break;
      case "plague":
        synth.explosion(t, 0.78 * g, "plague", fx.pan);
        break;
      case "hollow":
        synth.explosion(t, 0.74 * g, "hollow", fx.pan);
        break;
      case "drum-hit":
        synth.warDrum(t, 0.8 * g, 78, fx.pan, true);
        break;
      default:
        break;
    }
  }

  const musicRendered = synth.music.renderReverb(0.32);
  const sfxRendered = synth.sfx.renderReverb(0.24);

  // Enforce true digital zero in the Silence Drop (31.00–31.32s) and 180ms black suction (35.10–35.27s)
  // AFTER reverb rendering so no storm or blast reverb tail bleeds across the silence cuts.
  gateSilence(musicRendered, s9, s9 + 0.32, sampleRate, 0.016);
  gateSilence(sfxRendered, s9, s9 + 0.32, sampleRate, 0.016);
  gateSilence(musicRendered, s11, s11 + 0.17, sampleRate, 0.014);
  gateSilence(sfxRendered, s11, s11 + 0.17, sampleRate, 0.014);

  return masterVideoMix({
    sampleRate,
    music: musicRendered,
    sfx: sfxRendered,
    voice: mixSplicedVoices(TRAILER_TIMELINE.voices, decodedClips, synth.length, sampleRate),
    duckEnvelope: TRAILER_TIMELINE.computeDuckEnvelope(sampleRate),
    musicGain: 0.78,
    sfxGain: 0.86,
    voiceGain: 1.06,
    fadeOutSec: 0.58,
    targetPeak: 0.89,
  });
}
