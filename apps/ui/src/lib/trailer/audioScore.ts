import { TRAILER_DURATION_MS, TRAILER_TIMELINE } from "./storyboard.ts";
import type { CompiledVoiceClip } from "./timeline.ts";

export const AUDIO_SAMPLE_RATE = 48_000;

export type DecodedPcm = {
  sampleRate: number;
  mono: Float32Array;
};

export type RenderedAudio = {
  sampleRate: number;
  length: number;
  left: Float32Array;
  right: Float32Array;
  /** Separated stereo stems so `/debug/trailer` can solo/mute Music, Voices, and SFX instantaneously! */
  stems: {
    musicL: Float32Array;
    musicR: Float32Array;
    sfxL: Float32Array;
    sfxR: Float32Array;
    voiceL: Float32Array;
    voiceR: Float32Array;
  };
};

export type StemToggles = {
  music: boolean;
  sfx: boolean;
  voice: boolean;
};

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Deterministic PRNG (Mulberry32) so ocean swells, thunder, shatters, and static sweeps are 100% reproducible. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class StemBus {
  readonly sr: number;
  readonly length: number;
  readonly dryL: Float32Array;
  readonly dryR: Float32Array;
  readonly revL: Float32Array;
  readonly revR: Float32Array;

  constructor(length: number, sr: number) {
    this.sr = sr;
    this.length = length;
    this.dryL = new Float32Array(length);
    this.dryR = new Float32Array(length);
    this.revL = new Float32Array(length);
    this.revR = new Float32Array(length);
  }

  add(idx: number, sample: number, pan = 0, revSend = 0.24) {
    if (idx < 0 || idx >= this.length) return;
    const p = (Math.max(-1, Math.min(1, pan)) + 1) * 0.25 * Math.PI;
    const gl = Math.cos(p);
    const gr = Math.sin(p);
    this.dryL[idx] = this.dryL[idx]! + sample * gl;
    this.dryR[idx] = this.dryR[idx]! + sample * gr;
    if (revSend > 0) {
      this.revL[idx] = this.revL[idx]! + sample * gl * revSend;
      this.revR[idx] = this.revR[idx]! + sample * gr * revSend;
    }
  }

  /** Renders stable, lush multi-tap maritime hall reverb (feedback sum < 0.72 + DC blocker) and returns stereo arrays. */
  renderReverb(wetGain = 0.32): { left: Float32Array; right: Float32Array } {
    const outL = new Float32Array(this.length);
    const outR = new Float32Array(this.length);
    const tapsL = [
      { d: Math.floor(0.031 * this.sr), g: 0.24 },
      { d: Math.floor(0.053 * this.sr), g: 0.2 },
      { d: Math.floor(0.089 * this.sr), g: 0.15 },
      { d: Math.floor(0.143 * this.sr), g: 0.11 },
    ];
    const tapsR = [
      { d: Math.floor(0.037 * this.sr), g: 0.24 },
      { d: Math.floor(0.061 * this.sr), g: 0.2 },
      { d: Math.floor(0.097 * this.sr), g: 0.15 },
      { d: Math.floor(0.151 * this.sr), g: 0.11 },
    ];
    const wetBufL = new Float32Array(this.length);
    const wetBufR = new Float32Array(this.length);
    let lpL = 0;
    let lpR = 0;
    let dcL = 0;
    let dcR = 0;
    for (let i = 0; i < this.length; i++) {
      let sL = this.revL[i]!;
      let sR = this.revR[i]!;
      for (const tap of tapsL) if (i >= tap.d) sL += wetBufL[i - tap.d]! * tap.g;
      for (const tap of tapsR) if (i >= tap.d) sR += wetBufR[i - tap.d]! * tap.g;
      // Dark maritime hull low-pass damping + gentle DC blocker
      lpL += 0.32 * (sL - lpL);
      lpR += 0.32 * (sR - lpR);
      dcL += 0.002 * (lpL - dcL);
      dcR += 0.002 * (lpR - dcR);
      const wL = lpL - dcL;
      const wR = lpR - dcR;
      wetBufL[i] = wL;
      wetBufR[i] = wR;
      outL[i] = this.dryL[i]! + wL * wetGain;
      outR[i] = this.dryR[i]! + wR * wetGain;
    }
    return { left: outL, right: outR };
  }
}

class TrailerSynthesizer {
  readonly sr: number;
  readonly length: number;
  readonly music: StemBus;
  readonly sfx: StemBus;

  constructor(durationSec: number, sr: number) {
    this.sr = sr;
    this.length = Math.ceil(durationSec * sr);
    this.music = new StemBus(this.length, sr);
    this.sfx = new StemBus(this.length, sr);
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
 * Splices every voice clip on `TRAILER_TIMELINE.voices` into the stereo voice bus with sample-accurate
 * resampling, cosine edge fades, and optional maritime shortwave radio EQ.
 */
function mixVoiceClips(
  clips: readonly CompiledVoiceClip[],
  decoded: ReadonlyMap<string, DecodedPcm>,
  length: number,
  sr: number,
): { left: Float32Array; right: Float32Array } {
  const voiceBus = new StemBus(length, sr);

  for (const clip of clips) {
    const pcm = decoded.get(clip.src);
    if (!pcm || pcm.mono.length === 0) continue;

    const srcSr = pcm.sampleRate;
    const dstStart = Math.floor((clip.startMs / 1000) * sr);
    const clipDurSec = Math.max(0.02, clip.clipEndSec - clip.clipStartSec);
    const dstCount = Math.floor(clipDurSec * sr);
    const fadeInSamples = Math.max(1, Math.floor((clip.fadeInMs / 1000) * sr));
    const fadeOutSamples = Math.max(1, Math.floor((clip.fadeOutMs / 1000) * sr));
    const rng = makeRng(dstStart ^ clip.id.length * 7919);

    // Optional 1st-order shortwave radio bandpass state (HPF ~340 Hz + LPF ~3200 Hz).
    let hpY = 0;
    let hpXPrev = 0;
    let lpY = 0;
    const hpRc = 1 / (2 * Math.PI * 340);
    const hpAlpha = hpRc / (hpRc + 1 / sr);
    const lpAlpha = Math.min(0.85, (2 * Math.PI * 3200) / sr);

    for (let i = 0; i < dstCount; i++) {
      const dstIdx = dstStart + i;
      if (dstIdx < 0 || dstIdx >= length) continue;

      const srcSec = clip.clipStartSec + i / sr;
      const srcPos = srcSec * srcSr;
      const i0 = Math.floor(srcPos);
      if (i0 < 0 || i0 >= pcm.mono.length - 1) continue;
      const frac = srcPos - i0;
      let sample = pcm.mono[i0]! * (1 - frac) + pcm.mono[i0 + 1]! * frac;

      if (clip.radio) {
        hpY = hpAlpha * (hpY + sample - hpXPrev);
        hpXPrev = sample;
        lpY += lpAlpha * (hpY - lpY);
        const air = (rng() * 2 - 1) * 0.008;
        sample = Math.tanh((lpY * 1.45 + air) * 1.25) * 0.92;
      }

      // Smooth cosine fades on splice edges so cuts never click.
      let env = 1;
      if (i < fadeInSamples) env *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeInSamples);
      if (i > dstCount - fadeOutSamples) {
        const rem = Math.max(0, dstCount - i);
        env *= 0.5 - 0.5 * Math.cos((Math.PI * rem) / fadeOutSamples);
      }

      // Chronicler & Mara get lush cinema hall ambience; radio barks stay tighter & dry.
      const revSend = clip.speaker === "sfx" ? 0.34 : clip.radio ? 0.14 : 0.24;
      voiceBus.add(dstIdx, sample * env * clip.gain, clip.pan, revSend);
    }
  }

  return voiceBus.renderReverb(0.26);
}

/**
 * Renders the complete 48 kHz stereo launch trailer audio (Procedural Maritime Score + Frame-Locked Foley +
 * Real Spliced Game Voice Lines with Automatic Music Sidechain Ducking).
 * Runs identically in both the browser (`/debug/trailer`) and Bun CLI (`./scripts/export-trailer.ts`).
 */
export function renderTrailerAudio(
  decodedClips: ReadonlyMap<string, DecodedPcm>,
  sampleRate = AUDIO_SAMPLE_RATE,
): RenderedAudio {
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
  // 2. FRAME-LOCKED FOLEY GENERATED DIRECTLY FROM `TRAILER_TIMELINE.fx`
  // =========================================================================
  for (const fx of TRAILER_TIMELINE.fx) {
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

  // Render reverb tails for each stem
  const musicRaw = synth.music.renderReverb(0.32);
  const sfxStem = synth.sfx.renderReverb(0.24);
  const voiceStem = mixVoiceClips(TRAILER_TIMELINE.voices, decodedClips, synth.length, sampleRate);

  // Apply automatic sample-accurate sidechain ducking to the Music stem around every Voice clip!
  const musicL = new Float32Array(synth.length);
  const musicR = new Float32Array(synth.length);
  const left = new Float32Array(synth.length);
  const right = new Float32Array(synth.length);

  const fadeOutSamples = Math.floor(0.45 * sampleRate);
  for (let i = 0; i < synth.length; i++) {
    const tSec = i / sampleRate;
    const duck = TRAILER_TIMELINE.musicDuckAt(tSec);
    const tail = i > synth.length - fadeOutSamples ? (synth.length - i) / fadeOutSamples : 1;

    const mL = musicRaw.left[i]! * duck * 0.78 * tail;
    const mR = musicRaw.right[i]! * duck * 0.78 * tail;
    const sL = sfxStem.left[i]! * 0.86 * tail;
    const sR = sfxStem.right[i]! * 0.86 * tail;
    const vL = voiceStem.left[i]! * 1.05 * tail;
    const vR = voiceStem.right[i]! * 1.05 * tail;

    musicL[i] = mL;
    musicR[i] = mR;
    // Soft-clipping mastering limiter (warm analog saturation above 0.82)
    left[i] = Math.tanh((mL + sL + vL) * 0.94);
    right[i] = Math.tanh((mR + sR + vR) * 0.94);
  }

  // Peak normalize master cleanly to -1.0 dBFS (~0.89)
  let peak = 0;
  for (let i = 0; i < synth.length; i++) {
    const a = Math.abs(left[i]!);
    const b = Math.abs(right[i]!);
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  const norm = peak > 0.01 ? Math.min(1.15, 0.89 / peak) : 1;
  for (let i = 0; i < synth.length; i++) {
    left[i] = left[i]! * norm;
    right[i] = right[i]! * norm;
  }

  return {
    sampleRate,
    length: synth.length,
    left,
    right,
    stems: {
      musicL,
      musicR,
      sfxL: sfxStem.left,
      sfxR: sfxStem.right,
      voiceL: voiceStem.left,
      voiceR: voiceStem.right,
    },
  };
}

/** Encodes stereo Float32 arrays into a standard 16-bit PCM Stereo RIFF WAV binary (`Uint8Array`). */
export function encodeWav16(audio: Pick<RenderedAudio, "sampleRate" | "length" | "left" | "right">): Uint8Array {
  const numChannels = 2;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = audio.sampleRate * blockAlign;
  const dataSize = audio.length * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  let ptr = 44;
  for (let i = 0; i < audio.length; i++) {
    const l = Math.max(-1, Math.min(1, audio.left[i]!));
    const r = Math.max(-1, Math.min(1, audio.right[i]!));
    view.setInt16(ptr, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    ptr += 2;
    view.setInt16(ptr, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    ptr += 2;
  }
  return new Uint8Array(buf);
}

/**
 * Browser-side synchronized 3-stem audio player for `/debug/trailer`.
 * Fetches and decodes all referenced real game MP3 voice clips once, mixes them with the procedural
 * score & foley using the exact same `renderTrailerAudio` engine, and supports instant mute/solo per stem.
 */
export class TrailerAudioPlayer {
  #ctx: AudioContext | null = null;
  #buffers: { music: AudioBuffer; sfx: AudioBuffer; voice: AudioBuffer } | null = null;
  #sources: { music: AudioBufferSourceNode; sfx: AudioBufferSourceNode; voice: AudioBufferSourceNode } | null = null;
  #gains: { master: GainNode; music: GainNode; sfx: GainNode; voice: GainNode } | null = null;
  #muted = false;
  #stems: StemToggles = { music: true, sfx: true, voice: true };
  #rate = 1;
  #loading: Promise<void> | null = null;

  async #ensureReady(): Promise<void> {
    if (this.#buffers && this.#ctx) return;
    if (this.#loading) return this.#loading;

    this.#loading = (async () => {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx({ sampleRate: AUDIO_SAMPLE_RATE });
      this.#ctx = ctx;

      const uniqueSrcs = [...new Set(TRAILER_TIMELINE.voices.map((v) => v.src))];
      const decoded = new Map<string, DecodedPcm>();
      await Promise.all(
        uniqueSrcs.map(async (src) => {
          try {
            const res = await fetch(src);
            if (!res.ok) return;
            const arr = await res.arrayBuffer();
            const audioBuf = await ctx.decodeAudioData(arr);
            const ch0 = audioBuf.getChannelData(0);
            const mono = new Float32Array(audioBuf.length);
            if (audioBuf.numberOfChannels > 1) {
              const ch1 = audioBuf.getChannelData(1);
              for (let i = 0; i < audioBuf.length; i++) mono[i] = (ch0[i]! + ch1[i]!) * 0.5;
            } else {
              mono.set(ch0);
            }
            decoded.set(src, { sampleRate: audioBuf.sampleRate, mono });
          } catch {
            // Skip undecodable clip in degraded environments
          }
        }),
      );

      const rendered = renderTrailerAudio(decoded, ctx.sampleRate);

      const toBuf = (l: Float32Array, r: Float32Array) => {
        const b = ctx.createBuffer(2, rendered.length, rendered.sampleRate);
        b.getChannelData(0).set(l);
        b.getChannelData(1).set(r);
        return b;
      };
      this.#buffers = {
        music: toBuf(rendered.stems.musicL, rendered.stems.musicR),
        sfx: toBuf(rendered.stems.sfxL, rendered.stems.sfxR),
        voice: toBuf(rendered.stems.voiceL, rendered.stems.voiceR),
      };

      const master = ctx.createGain();
      const music = ctx.createGain();
      const sfx = ctx.createGain();
      const voice = ctx.createGain();
      music.connect(master);
      sfx.connect(master);
      voice.connect(master);
      master.connect(ctx.destination);
      this.#gains = { master, music, sfx, voice };
      this.#syncGains();
    })();

    return this.#loading;
  }

  #syncGains() {
    if (!this.#gains || !this.#ctx) return;
    const t = this.#ctx.currentTime;
    this.#gains.master.gain.setTargetAtTime(this.#muted ? 0 : 0.92, t, 0.015);
    this.#gains.music.gain.setTargetAtTime(this.#stems.music ? 1 : 0, t, 0.015);
    this.#gains.sfx.gain.setTargetAtTime(this.#stems.sfx ? 0.86 : 0, t, 0.015);
    this.#gains.voice.gain.setTargetAtTime(this.#stems.voice ? 1.05 : 0, t, 0.015);
  }

  setMuted(muted: boolean) {
    this.#muted = muted;
    this.#syncGains();
  }

  setStems(stems: StemToggles) {
    this.#stems = { ...stems };
    this.#syncGains();
  }

  setRate(rate: number) {
    this.#rate = rate;
    if (this.#sources) {
      this.#sources.music.playbackRate.value = rate;
      this.#sources.sfx.playbackRate.value = rate;
      this.#sources.voice.playbackRate.value = rate;
    }
  }

  async playFrom(ms: number) {
    await this.#ensureReady();
    if (!this.#ctx || !this.#buffers || !this.#gains) return;
    if (this.#ctx.state === "suspended") await this.#ctx.resume();
    this.stop();

    const offsetSec = Math.max(0, Math.min(TRAILER_DURATION_MS / 1000 - 0.05, ms / 1000));
    const mk = (buf: AudioBuffer, dest: GainNode) => {
      const src = this.#ctx!.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = this.#rate;
      src.connect(dest);
      return src;
    };
    const music = mk(this.#buffers.music, this.#gains.music);
    const sfx = mk(this.#buffers.sfx, this.#gains.sfx);
    const voice = mk(this.#buffers.voice, this.#gains.voice);
    this.#sources = { music, sfx, voice };

    const when = this.#ctx.currentTime + 0.015;
    music.start(when, offsetSec);
    sfx.start(when, offsetSec);
    voice.start(when, offsetSec);
  }

  stop() {
    if (!this.#sources) return;
    for (const s of Object.values(this.#sources)) {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // already stopped
      }
    }
    this.#sources = null;
  }

  dispose() {
    this.stop();
    if (this.#ctx) {
      void this.#ctx.close();
      this.#ctx = null;
    }
    this.#buffers = null;
    this.#gains = null;
    this.#loading = null;
  }
}
