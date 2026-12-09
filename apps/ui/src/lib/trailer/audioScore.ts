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

  /** Deep maritime foghorn / sub-bass brass pedal. */
  foghorn(startSec: number, midi: number, durSec: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(durSec * this.sr);
    const base = midiToHz(midi);
    const ratios = [0.5, 1.0, 1.0035, 0.9965, 1.5, 2.0, 3.0];
    const phases = ratios.map(() => 0);
    let lp = 0;
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const u = t / durSec;
      const atk = Math.min(1, t / 0.14);
      const rel = u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 1;
      const env = Math.pow(atk, 0.85) * rel;
      const sag = 1 - 0.015 * u;
      let s = 0;
      for (let k = 0; k < ratios.length; k++) {
        phases[k] = (phases[k]! + (base * ratios[k]! * sag) / this.sr) % 1;
        const saw = phases[k]! * 2 - 1;
        const sin = Math.sin(2 * Math.PI * phases[k]!);
        s += k === 0 ? sin * 1.15 : saw * (k <= 3 ? 0.42 : 0.18);
      }
      const cutoff = 180 + env * 720;
      const alpha = Math.min(0.75, (2 * Math.PI * cutoff) / this.sr);
      lp += alpha * (s * 0.3 - lp);
      this.music.add(start + i, Math.tanh(lp * 2.1) * env * gain, pan, 0.48);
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
      const atk = Math.min(1, t / 0.032);
      const rel = u > 0.72 ? Math.max(0, (1 - u) / 0.28) : 1;
      const env = atk * rel;
      const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t * 3);
      p1 = (p1 + (f0 * vib) / this.sr) % 1;
      p2 = (p2 + (f0 * 1.003 * vib) / this.sr) % 1;
      const saw = (p1 * 2 - 1) * 0.55 + (p2 * 2 - 1) * 0.45;
      const body = Math.sin(2 * Math.PI * p1) * 0.38;
      const cutoff = 380 + bowAggression * 1100 * Math.exp(-t * 2.8) + env * 520;
      const alpha = Math.min(0.85, (2 * Math.PI * cutoff) / this.sr);
      lp += alpha * ((saw + body) * 0.65 - lp);
      this.music.add(start + i, Math.tanh(lp * (1.2 + bowAggression * 0.5)) * env * gain, pan, 0.38);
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
      const env = Math.pow(Math.min(1, u / 0.2), 0.9) * (u > 0.9 ? (1 - u) / 0.1 : 1) * (0.3 + 0.7 * u * u);
      const bow = 0.72 + 0.28 * Math.sin(2 * Math.PI * (7.5 + u * 8) * t);
      const pitchMul = Math.pow(2, (riseSemitones * u * u) / 12);
      let sum = 0;
      for (const v of voices) {
        const f = midiToHz(v.m) * (1 + v.d) * pitchMul;
        v.p = (v.p + f / this.sr) % 1;
        sum += (v.p * 2 - 1) * 0.2;
      }
      const alpha = Math.min(0.85, (2 * Math.PI * (750 + u * 3100)) / this.sr);
      lp += alpha * (sum - lp);
      this.music.add(start + i, Math.tanh(lp * 1.5) * env * bow * gain, Math.sin(t * 2) * 0.25, 0.5);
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
      const rel = t > durSec - 0.24 ? Math.max(0, (durSec - t) / 0.24) : 1;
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

  /** Colossal maritime foghorn + cinema sub-bass BRAAM! */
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
        s += k === 0 ? sin * 1.25 : saw * 0.4;
      }
      const cutoff = 180 + Math.exp(-t * 1.45) * 1850;
      const alpha = Math.min(0.82, (2 * Math.PI * cutoff) / this.sr);
      lp += alpha * (s * 0.3 - lp);
      this.music.add(start + i, Math.tanh(lp * 2.5) * env * gain, 0, 0.48);
    }
  }

  /** Iron ship's bell / reckoning cathedral toll (Season 2 `reckoning` tone signature!). */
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

  /** Tight cinematic rim / frame-drum pulse for driving momentum. */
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

  /** Ocean wave wash & distant gale swell (signature Season 2 atmosphere). */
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

  /** Heartbeat thump-thump for the breathless Utopia silence drop. */
  heartbeat(startSec: number, gain: number) {
    const thump = (atSec: number, freq: number, g: number) => {
      const start = Math.floor(atSec * this.sr);
      const count = Math.floor(0.24 * this.sr);
      let phase = 0;
      for (let i = 0; i < count; i++) {
        const t = i / this.sr;
        const f = freq * (0.65 + 0.55 * Math.exp(-t / 0.04));
        phase += (2 * Math.PI * f) / this.sr;
        const env = (1 - Math.exp(-t / 0.01)) * Math.exp(-t / 0.08);
        this.music.add(start + i, Math.sin(phase) * env * g, 0, 0.22);
      }
    };
    thump(startSec, 56, gain);
    thump(startSec + 0.23, 48, gain * 0.72);
  }

  // ---- FRAME-LOCKED SFX / FOLEY ----

  /** Metallic exposure foil scratch-off scrape. */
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

  /** Frequency Scanner shortwave cipher ping + static burst. */
  scannerPing(startSec: number, freqHz: number, gain: number, pan = 0) {
    const start = Math.floor(startSec * this.sr);
    const count = Math.floor(0.24 * this.sr);
    const rng = makeRng(start ^ 0x90ab);
    for (let i = 0; i < count; i++) {
      const t = i / this.sr;
      const env = (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.09);
      const tone = Math.sin(2 * Math.PI * freqHz * t) * 0.72 + Math.sin(2 * Math.PI * freqHz * 1.5 * t) * 0.22;
      const staticBurst = t < 0.05 ? (rng() * 2 - 1) * (1 - t / 0.05) * 0.32 : 0;
      this.sfx.add(start + i, (tone + staticBurst) * env * gain, pan, 0.32);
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
 * Renders the complete 48 kHz stereo launch trailer audio (Procedural Maritime Score + Frame-Locked Foley +
 * Real Spliced Game Voice Lines with Automatic O(N) Music Sidechain Ducking).
 * Runs identically in both the browser (`/debug/trailer`) and Bun CLI (`./scripts/export-trailer.ts`).
 */
export function renderTrailerAudio(
  decodedClips: ReadonlyMap<string, DecodedAudioClip>,
  sampleRate = AUDIO_SAMPLE_RATE,
): RenderedVideoAudio {
  const durationSec = TRAILER_DURATION_MS / 1000;
  const synth = new TrailerSynthesizer(durationSec, sampleRate);
  const beatSec = 60 / 112; // 112 BPM (~0.5357s per quarter note)

  // =========================================================================
  // 1. PROCEDURAL MARITIME SURVIVAL SCORE (D Minor · 112 BPM)
  // =========================================================================

  // Act I (0.0s – 6.6s): Ocean swell, deep foghorn pedal, haunting cello motif, maritime pulse entering at Shot 02.
  synth.oceanWash(0.0, 4.4, 0.36, -0.2);
  synth.oceanWash(2.4, 4.8, 0.32, 0.22);
  synth.foghorn(0.02, 38, 3.2, 0.52, 0); // D2 deep maritime horn
  synth.glassNote(0.25, 62, 2.2, 0.2, -0.3); // D4
  synth.glassNote(1.32, 65, 2.0, 0.18, 0.28); // F4
  synth.glassNote(2.38, 69, 2.2, 0.2, -0.2); // A4
  synth.cello(0.85, 50, 1.8, 0.42, -0.18, 0.65); // D3
  synth.cello(2.2, 53, 1.3, 0.4, 0.16, 0.75); // F3

  // Shot 02 (3.3s – 6.6s): Fog parting — driving maritime cello + war-drum rhythm kicks in!
  synth.warDrum(3.3, 0.72, 78, 0);
  const act1Bass = [38, 38, 41, 45, 43, 41, 40, 45];
  for (let i = 0; i < 12; i++) {
    const t = 3.3 + i * (beatSec * 0.5);
    if (t >= 6.55) break;
    const note = act1Bass[i % act1Bass.length]!;
    synth.cello(t, note, beatSec * 0.58, i % 2 === 0 ? 0.5 : 0.34, i % 2 === 0 ? -0.2 : 0.2, 1.0);
    synth.pulsePerc(t, i % 4 === 0 ? 0.4 : 0.22, i % 4 === 0, i % 2 === 0 ? -0.25 : 0.25);
    if (i % 4 === 0 && i > 0) synth.warDrum(t, 0.48, 86, 0);
  }
  synth.glassNote(4.4, 74, 1.8, 0.22, 0.34); // D5 shimmer as Europe reveals

  // Act II (6.6s – 14.3s): Urgent cello ostinato, building tension across Crew, Legacy Box & Scanner.
  const act2Bass = [38, 38, 46, 45, 41, 41, 43, 45];
  for (let i = 0; i < 28; i++) {
    const t = 6.6 + i * (beatSec * 0.5);
    if (t >= 14.25) break;
    const note = act2Bass[i % act2Bass.length]!;
    const intensity = 0.44 + (i / 28) * 0.22;
    synth.cello(t, note, beatSec * 0.52, intensity, i % 2 === 0 ? -0.25 : 0.25, 1.15);
    synth.pulsePerc(t, i % 2 === 0 ? 0.36 : 0.2, i % 4 === 0, i % 2 === 0 ? -0.2 : 0.2);
    if (i % 4 === 0) synth.warDrum(t, 0.54, 82 + (i % 8) * 2, 0);
  }
  synth.brass(9.2, [38, 50, 57], 1.6, 0.05, 0.45, 0); // Shot 04 Unseal accent
  synth.stringRiser(11.8, [62, 65, 69], 2.4, 0.36, 2);

  // Act III (14.3s – 22.25s): September "Wearing Off" & Cataclysm — dark F# Phrygian / D Crisis!
  synth.warDrum(14.3, 0.82, 74, 0);
  synth.brass(14.3, [38, 49, 56, 62], 1.8, 0.03, 0.52, 0); // Dissonant stab on Wearing Off!
  const crisisBass = [38, 39, 38, 45, 38, 44, 43, 39];
  for (let i = 0; i < 28; i++) {
    const t = 14.3 + i * (beatSec * 0.5);
    if (t >= 22.15) break;
    const note = crisisBass[i % crisisBass.length]!;
    synth.cello(t, note, beatSec * 0.48, 0.56, i % 2 === 0 ? -0.3 : 0.3, 1.45);
    synth.pulsePerc(t, 0.42, i % 2 === 0, i % 2 === 0 ? -0.25 : 0.25);
    if (i % 2 === 0) synth.warDrum(t, i % 4 === 0 ? 0.68 : 0.45, 76, 0);
  }
  synth.stringRiser(15.6, [62, 68, 74], 2.55, 0.48, 4); // Rising into Frankfurt Falls!
  synth.oceanWash(18.1, 4.1, 0.44, 0); // Storm gale over Shot 07
  synth.brass(18.88, [38, 44, 50, 57], 2.4, 0.04, 0.56, 0); // Heavy dread brass under Frankfurt blast

  // Act IV (22.25s – 26.45s): SILENCE CUT + HEARTBEAT → RISER → 4-BEAT CLIMAX SURGE!
  const s8Start = TRAILER_TIMELINE.shotById("utopia-betrayal").startMs / 1000;
  synth.heartbeat(s8Start + 0.04, 0.78);
  synth.heartbeat(s8Start + 1.05, 0.82);
  synth.heartbeat(s8Start + 2.02, 0.88);
  synth.stringRiser(s8Start + 1.15, [62, 69, 73], 1.85, 0.52, 5);

  // 4-Beat Climax Montage (25.25s, 25.55s, 25.85s, 26.15s)
  const climaxChords: readonly [string, readonly number[]][] = [
    ["climax-vehicles", [38, 50, 57, 62]],
    ["climax-crew", [41, 53, 60, 65]],
    ["climax-epidemics", [43, 55, 62, 67]],
    ["climax-eruption", [45, 57, 64, 69]],
  ];
  for (const [shotId, chord] of climaxChords) {
    const t = TRAILER_TIMELINE.shotById(shotId as never).startMs / 1000;
    synth.warDrum(t, 0.92, 82, 0);
    synth.brass(t, chord, 0.28, 0.015, 0.68, 0);
    synth.pulsePerc(t, 0.52, true, 0);
  }

  // Act V (26.45s – 29.90s): COLOSSAL MARITIME FOGHORN BRAAM + IRON SHIP BELL TOLL!
  const finaleSec = TRAILER_TIMELINE.shotById("title-slam").startMs / 1000;
  synth.warDrum(finaleSec, 1.0, 64, 0);
  synth.braam(finaleSec, 38, 3.1, 0.9); // Huge D2 foghorn cinema braam
  synth.brass(finaleSec + 0.02, [38, 50, 57, 62, 65, 69], 2.8, 0.04, 0.68, 0);
  synth.shipBell(finaleSec + 0.04, 50, 3.2, 0.44, 0.14); // Resonant D3 iron ship bell
  synth.shipBell(finaleSec + 1.15, 57, 2.2, 0.24, -0.18); // Overtonal A3 bell tail
  synth.oceanWash(finaleSec + 0.5, 2.9, 0.34, 0);
  // Lingering Dm9 maritime glass resonance under "was in your hands."
  for (const [off, m, pan] of [
    [0.58, 62, -0.32],
    [0.72, 65, 0.28],
    [0.86, 69, -0.18],
    [1.04, 76, 0.3],
  ] as const) {
    synth.glassNote(finaleSec + off, m, 2.2, 0.2, pan);
  }

  // =========================================================================
  // 2. FRAME-LOCKED FOLEY GENERATED DIRECTLY FROM `TRAILER_TIMELINE.cues`
  // =========================================================================
  for (const fx of TRAILER_TIMELINE.cues) {
    const t = fx.startMs / 1000;
    const g = fx.audioGain;
    switch (fx.kind) {
      case "scratch":
        synth.foilScratch(t, fx.durationMs / 1000, 0.55 * g, fx.pan);
        break;
      case "crate-pop":
        synth.cratePop(t, 0.68 * g, fx.pan);
        break;
      case "door-tear":
        synth.doorTear(t, 0.58 * g, fx.pan);
        break;
      case "tape-slap":
        synth.tapeSlap(t, 0.72 * g, fx.pan);
        break;
      case "scanner-ping":
        synth.scannerPing(t, 1240 + (fx.startMs % 400), 0.48 * g, fx.pan);
        break;
      case "shatter":
        synth.cubeShatter(t, 0.74 * g, fx.pan);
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
        synth.warDrum(t, 0.78 * g, 78, fx.pan, true);
        break;
      default:
        break;
    }
  }

  return masterVideoMix({
    sampleRate,
    music: synth.music.renderReverb(0.32),
    sfx: synth.sfx.renderReverb(0.24),
    voice: mixSplicedVoices(TRAILER_TIMELINE.voices, decodedClips, synth.length, sampleRate),
    duckEnvelope: TRAILER_TIMELINE.computeDuckEnvelope(sampleRate),
    musicGain: 0.78,
    sfxGain: 0.86,
    voiceGain: 1.05,
    fadeOutSec: 0.45,
    targetPeak: 0.89,
  });
}
