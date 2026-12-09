import { pack, type CityId } from "@repo/game";
import type {
  BoardExplosionKind,
  BoardExplosionSpec,
  CinemaCubeFlightSpec,
  CinemaVehicleSpec,
  Travel,
} from "#lib/board/types.ts";
import type { SpeakerId } from "#lib/story/cast.ts";

export type EaseName = "linear" | "smoothstep" | "easeOutCubic" | "easeInCubic" | "easeInOutCubic";

export const EASINGS: Record<EaseName, (t: number) => number> = {
  linear: (t) => t,
  smoothstep: (t) => t * t * (3 - 2 * t),
  easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
  easeInCubic: (t) => t * t * t,
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => EASINGS.smoothstep(clamp01((x - e0) / (e1 - e0)));

export type Vec3 = readonly [number, number, number];

export type CameraKeyframe = {
  /** Normalized 0..1 progress inside the shot. */
  t: number;
  position: Vec3;
  target: Vec3;
  ease?: EaseName;
};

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

export type TimeRef = number | { shot: string; offsetMs?: number };

export type ShotInput<Id extends string = string> = {
  id: Id;
  code: string;
  title: string;
  durationMs: number;
  scenario: ScenarioId;
  surface: StageSurface;
  surfaceLabel: string;
  camera: readonly CameraKeyframe[];
  dread?: number | readonly [number, number];
  cameraNote: string;
  actionSummary: string;
  audioNote: string;
};

export type CompiledShot<Id extends string = string> = ShotInput<Id> & {
  index: number;
  startMs: number;
  endMs: number;
};

export type VoiceClipInput = {
  id: string;
  /** Public static path under `apps/ui/static`, e.g. `/voices/01_01_01.mp3` or `/sfx/scream-1.mp3`. */
  src: string;
  speaker: SpeakerId | "sfx";
  speakerLabel: string;
  quote: string;
  /** Source audio splice start in seconds. */
  clipStartSec: number;
  /** Source audio splice end in seconds. */
  clipEndSec: number;
  /** Placement on the trailer timeline. */
  at: TimeRef;
  gain?: number;
  pan?: number;
  /** Target music bus gain multiplier while this voice speaks (default 0.36; 1.0 = no ducking). */
  duckMusic?: number;
  /** Apply shortwave maritime radio bandpass + subtle warmth for radio transmissions. */
  radio?: boolean;
  fadeInMs?: number;
  fadeOutMs?: number;
  accentColor: string;
};

export type CompiledVoiceClip = Omit<VoiceClipInput, "at"> & {
  startMs: number;
  endMs: number;
  durationMs: number;
  gain: number;
  pan: number;
  duckMusic: number;
  radio: boolean;
  fadeInMs: number;
  fadeOutMs: number;
};

export type SuperAccent = "vellum" | "haven" | "amber" | "plague" | "danger" | "scanner";

export type SuperCardInput = {
  id: string;
  kicker: string;
  headline: string;
  accent: SuperAccent;
  align?: "bottom-left" | "bottom-right";
  at: TimeRef;
  durationMs: number;
};

export type CompiledSuperCard = Omit<SuperCardInput, "at"> & {
  startMs: number;
  endMs: number;
  align: "bottom-left" | "bottom-right";
};

export type SuperCardPose = {
  id: string;
  kicker: string;
  headline: string;
  accent: SuperAccent;
  align: "bottom-left" | "bottom-right";
  opacity: number;
  slidePx: number;
};

export type FxCueKind =
  | BoardExplosionKind
  | "flash"
  | "tape-slap"
  | "door-tear"
  | "crate-pop"
  | "scanner-ping"
  | "scratch"
  | "braam"
  | "drum-hit";

export type FxCueInput = {
  id: string;
  kind: FxCueKind;
  at: TimeRef;
  durationMs: number;
  city?: string;
  seed?: number;
  label?: string;
  shakeStrength?: number;
  flashPeak?: number;
  flashTone?: "warm" | "plague" | "crimson";
  /** Optional audio intensity multiplier (0..1.5, default 1). */
  audioGain?: number;
  pan?: number;
};

export type CompiledFxCue = Omit<FxCueInput, "at" | "city"> & {
  city?: CityId;
  startMs: number;
  endMs: number;
  audioGain: number;
  pan: number;
};

export type VehicleTrackInput = {
  id: string;
  from: string;
  to: string;
  kind: Travel;
  color: string;
  at: TimeRef;
  durationMs: number;
  ease?: EaseName;
};

export type CompiledVehicleTrack = Omit<VehicleTrackInput, "at" | "from" | "to"> & {
  from: CityId;
  to: CityId;
  startMs: number;
  endMs: number;
  ease: EaseName;
};

export type CubeFlightTrackInput = {
  id: string;
  from: string;
  to: string;
  at: TimeRef;
  durationMs: number;
  lost?: boolean;
  arc?: number;
};

export type CompiledCubeFlightTrack = Omit<CubeFlightTrackInput, "at" | "from" | "to"> & {
  from: CityId | "pile";
  to: CityId | "pile";
  startMs: number;
  endMs: number;
};

export type CompiledTimeline<ShotId extends string = string> = {
  readonly fps: number;
  readonly durationMs: number;
  readonly totalFrames: number;
  readonly shots: readonly CompiledShot<ShotId>[];
  readonly voices: readonly CompiledVoiceClip[];
  readonly supers: readonly CompiledSuperCard[];
  readonly fx: readonly CompiledFxCue[];
  readonly vehicles: readonly CompiledVehicleTrack[];
  readonly cubeFlights: readonly CompiledCubeFlightTrack[];
  shotAt(timeMs: number): CompiledShot<ShotId>;
  shotById(id: ShotId): CompiledShot<ShotId>;
  sampleCamera(timeMs: number): { position: Vec3; target: Vec3 };
  sampleDread(timeMs: number): number;
  activeVoices(timeMs: number): readonly CompiledVoiceClip[];
  activeSuper(timeMs: number): SuperCardPose | null;
  activeExplosions(timeMs: number): readonly BoardExplosionSpec[];
  activeVehicles(timeMs: number): readonly CinemaVehicleSpec[];
  activeCubeFlights(timeMs: number): readonly CinemaCubeFlightSpec[];
  cameraShakeAt(timeMs: number): Vec3;
  flashAt(timeMs: number): { opacity: number; tone: "warm" | "plague" | "crimson" };
  musicDuckAt(timeSec: number): number;
  validate(): void;
};

const BOARD_EXPLOSION_KINDS = new Set<string>(["crater", "plague", "shatter", "hollow"]);

/**
 * Declarative multi-track timeline builder: shots auto-chain sequentially while voiceover splices,
 * supercards, 3D explosions, vehicle trips, and foley hits anchor directly to named shots so visual
 * and audio edits stay 100% frame-locked from a single source of truth.
 */
export function createTimeline<ShotId extends string = string>(fps = 30) {
  const shotInputs: ShotInput<ShotId>[] = [];
  const voiceInputs: VoiceClipInput[] = [];
  const superInputs: SuperCardInput[] = [];
  const fxInputs: FxCueInput[] = [];
  const vehicleInputs: VehicleTrackInput[] = [];
  const cubeInputs: CubeFlightTrackInput[] = [];

  const builder = {
    shot(spec: ShotInput<ShotId>) {
      shotInputs.push(spec);
      return builder;
    },
    voice(spec: VoiceClipInput) {
      voiceInputs.push(spec);
      return builder;
    },
    superCard(spec: SuperCardInput) {
      superInputs.push(spec);
      return builder;
    },
    fx(spec: FxCueInput) {
      fxInputs.push(spec);
      return builder;
    },
    vehicle(spec: VehicleTrackInput) {
      vehicleInputs.push(spec);
      return builder;
    },
    cubeFlight(spec: CubeFlightTrackInput) {
      cubeInputs.push(spec);
      return builder;
    },
    build(): CompiledTimeline<ShotId> {
      let cursor = 0;
      const shots: CompiledShot<ShotId>[] = shotInputs.map((s, idx) => {
        const startMs = cursor;
        const endMs = cursor + s.durationMs;
        cursor = endMs;
        return { ...s, index: idx + 1, startMs, endMs };
      });
      const durationMs = cursor;
      const totalFrames = Math.round((durationMs / 1000) * fps);
      const byId = new Map<string, CompiledShot<ShotId>>(shots.map((s) => [s.id, s]));

      const resolveTime = (ref: TimeRef, context: string): number => {
        if (typeof ref === "number") return ref;
        const target = byId.get(ref.shot);
        if (!target) throw new Error(`Timeline "${context}" references unknown shot "${ref.shot}"`);
        return target.startMs + (ref.offsetMs ?? 0);
      };

      const voices: CompiledVoiceClip[] = voiceInputs
        .map((v) => {
          const startMs = resolveTime(v.at, `voice:${v.id}`);
          const durMs = Math.round((v.clipEndSec - v.clipStartSec) * 1000);
          return {
            id: v.id,
            src: v.src,
            speaker: v.speaker,
            speakerLabel: v.speakerLabel,
            quote: v.quote,
            clipStartSec: v.clipStartSec,
            clipEndSec: v.clipEndSec,
            startMs,
            endMs: startMs + durMs,
            durationMs: durMs,
            gain: v.gain ?? 1.0,
            pan: v.pan ?? 0,
            duckMusic: v.duckMusic ?? 0.34,
            radio: v.radio ?? false,
            fadeInMs: v.fadeInMs ?? 24,
            fadeOutMs: v.fadeOutMs ?? 60,
            accentColor: v.accentColor,
          };
        })
        .sort((a, b) => a.startMs - b.startMs);

      const supers: CompiledSuperCard[] = superInputs
        .map((s) => {
          const startMs = resolveTime(s.at, `super:${s.id}`);
          return {
            id: s.id,
            kicker: s.kicker,
            headline: s.headline,
            accent: s.accent,
            align: s.align ?? "bottom-left",
            durationMs: s.durationMs,
            startMs,
            endMs: startMs + s.durationMs,
          };
        })
        .sort((a, b) => a.startMs - b.startMs);

      const fx: CompiledFxCue[] = fxInputs
        .map((f) => {
          const startMs = resolveTime(f.at, `fx:${f.id}`);
          return {
            id: f.id,
            kind: f.kind,
            durationMs: f.durationMs,
            city: f.city ? (f.city as CityId) : undefined,
            seed: f.seed,
            label: f.label,
            shakeStrength: f.shakeStrength,
            flashPeak: f.flashPeak,
            flashTone: f.flashTone,
            audioGain: f.audioGain ?? 1,
            pan: f.pan ?? 0,
            startMs,
            endMs: startMs + f.durationMs,
          };
        })
        .sort((a, b) => a.startMs - b.startMs);

      const vehicles: CompiledVehicleTrack[] = vehicleInputs.map((v) => {
        const startMs = resolveTime(v.at, `vehicle:${v.id}`);
        return {
          id: v.id,
          from: v.from as CityId,
          to: v.to as CityId,
          kind: v.kind,
          color: v.color,
          durationMs: v.durationMs,
          ease: v.ease ?? "easeInOutCubic",
          startMs,
          endMs: startMs + v.durationMs,
        };
      });

      const cubeFlights: CompiledCubeFlightTrack[] = cubeInputs.map((c) => {
        const startMs = resolveTime(c.at, `cube:${c.id}`);
        return {
          id: c.id,
          from: c.from === "pile" ? "pile" : (c.from as CityId),
          to: c.to === "pile" ? "pile" : (c.to as CityId),
          durationMs: c.durationMs,
          lost: c.lost,
          arc: c.arc,
          startMs,
          endMs: startMs + c.durationMs,
        };
      });

      const shotAt = (timeMs: number): CompiledShot<ShotId> => {
        const t = Math.max(0, Math.min(durationMs - 1, timeMs));
        return shots.find((s) => t >= s.startMs && t < s.endMs) ?? shots[shots.length - 1]!;
      };

      const shotById = (id: ShotId): CompiledShot<ShotId> => {
        const found = byId.get(id);
        if (!found) throw new Error(`Unknown trailer shot: ${id}`);
        return found;
      };

      const sampleCamera = (timeMs: number): { position: Vec3; target: Vec3 } => {
        const s = shotAt(timeMs);
        const u = clamp01((timeMs - s.startMs) / Math.max(1, s.durationMs));
        const keys = s.camera;
        if (keys.length === 1) {
          return { position: keys[0]!.position, target: keys[0]!.target };
        }
        let a = keys[0]!;
        let b = keys[keys.length - 1]!;
        for (let i = 0; i < keys.length - 1; i++) {
          if (u >= keys[i]!.t && u <= keys[i + 1]!.t) {
            a = keys[i]!;
            b = keys[i + 1]!;
            break;
          }
        }
        const span = Math.max(0.0001, b.t - a.t);
        const local = clamp01((u - a.t) / span);
        const eased = EASINGS[b.ease ?? "smoothstep"](local);
        return {
          position: [
            lerp(a.position[0], b.position[0], eased),
            lerp(a.position[1], b.position[1], eased),
            lerp(a.position[2], b.position[2], eased),
          ],
          target: [
            lerp(a.target[0], b.target[0], eased),
            lerp(a.target[1], b.target[1], eased),
            lerp(a.target[2], b.target[2], eased),
          ],
        };
      };

      const sampleDread = (timeMs: number): number => {
        const s = shotAt(timeMs);
        if (s.dread === undefined) return 0;
        if (typeof s.dread === "number") return s.dread;
        const u = clamp01((timeMs - s.startMs) / Math.max(1, s.durationMs));
        return lerp(s.dread[0], s.dread[1], EASINGS.smoothstep(u));
      };

      const activeVoices = (timeMs: number) =>
        voices.filter((v) => timeMs >= v.startMs && timeMs <= v.endMs);

      const activeSuper = (timeMs: number): SuperCardPose | null => {
        const found = supers.find((s) => timeMs >= s.startMs && timeMs < s.endMs);
        if (!found) return null;
        const inP = EASINGS.easeOutCubic(clamp01((timeMs - found.startMs) / 260));
        const outP = smoothstep(found.endMs - 220, found.endMs, timeMs);
        return {
          id: found.id,
          kicker: found.kicker,
          headline: found.headline,
          accent: found.accent,
          align: found.align,
          opacity: inP * (1 - outP),
          slidePx: (1 - inP) * 20,
        };
      };

      const activeExplosions = (timeMs: number): readonly BoardExplosionSpec[] => {
        const out: BoardExplosionSpec[] = [];
        for (const f of fx) {
          if (!f.city || !BOARD_EXPLOSION_KINDS.has(f.kind)) continue;
          if (timeMs < f.startMs || timeMs > f.endMs) continue;
          const progress = clamp01((timeMs - f.startMs) / Math.max(1, f.durationMs));
          out.push({
            id: f.id,
            city: f.city,
            kind: f.kind as BoardExplosionKind,
            progress,
            seed: f.seed,
            label: f.label,
          });
        }
        return out;
      };

      const activeVehicles = (timeMs: number): readonly CinemaVehicleSpec[] => {
        const out: CinemaVehicleSpec[] = [];
        for (const v of vehicles) {
          if (timeMs < v.startMs || timeMs > v.endMs) continue;
          const raw = clamp01((timeMs - v.startMs) / Math.max(1, v.durationMs));
          out.push({
            id: v.id,
            from: v.from,
            to: v.to,
            kind: v.kind,
            color: v.color,
            progress: EASINGS[v.ease](raw),
          });
        }
        return out;
      };

      const activeCubeFlights = (timeMs: number): readonly CinemaCubeFlightSpec[] => {
        const out: CinemaCubeFlightSpec[] = [];
        for (const c of cubeFlights) {
          if (timeMs < c.startMs || timeMs > c.endMs) continue;
          const raw = clamp01((timeMs - c.startMs) / Math.max(1, c.durationMs));
          out.push({
            id: c.id,
            from: c.from,
            to: c.to,
            progress: EASINGS.easeInOutCubic(raw),
            lost: c.lost,
            arc: c.arc,
          });
        }
        return out;
      };

      const cameraShakeAt = (timeMs: number): Vec3 => {
        let amp = 0;
        for (const f of fx) {
          if (!f.shakeStrength) continue;
          const dt = timeMs - f.startMs;
          if (dt < 0 || dt > 680) continue;
          amp += Math.exp(-dt / 160) * f.shakeStrength;
        }
        if (amp <= 0.01) return [0, 0, 0];
        return [
          Math.sin(timeMs * 0.073) * amp,
          Math.cos(timeMs * 0.097) * amp * 0.65,
          Math.sin(timeMs * 0.061 + 1.2) * amp * 0.8,
        ];
      };

      const flashAt = (timeMs: number): { opacity: number; tone: "warm" | "plague" | "crimson" } => {
        let opacity = 0;
        let tone: "warm" | "plague" | "crimson" = "warm";
        for (const f of fx) {
          if (!f.flashPeak) continue;
          const dt = timeMs - f.startMs;
          const span = Math.min(460, Math.max(200, f.durationMs));
          if (dt < 0 || dt >= span) continue;
          const v = Math.pow(1 - dt / span, 2.2) * f.flashPeak;
          if (v > opacity) {
            opacity = v;
            tone = f.flashTone ?? "warm";
          }
        }
        return { opacity, tone };
      };

      /** Smooth attack/release sidechain ducking factor (0.28..1.0) driven directly by the voice track. */
      const musicDuckAt = (timeSec: number): number => {
        const ATTACK = 0.09;
        const RELEASE = 0.28;
        let duck = 1;
        for (const v of voices) {
          if (v.duckMusic >= 0.99) continue;
          const a = v.startMs / 1000;
          const b = v.endMs / 1000;
          if (timeSec < a - ATTACK || timeSec > b + RELEASE) continue;
          let depth = 1;
          if (timeSec < a) depth = smoothstep(a - ATTACK, a, timeSec);
          else if (timeSec > b) depth = 1 - smoothstep(b, b + RELEASE, timeSec);
          const gain = lerp(1, v.duckMusic, depth);
          if (gain < duck) duck = gain;
        }
        return duck;
      };

      const validate = () => {
        if (shots.length === 0) throw new Error("Timeline must define at least one shot");
        const checkCity = (city: CityId, ctx: string) => {
          if (!pack.positions[city]) throw new Error(`Timeline "${ctx}" references unknown city "${city}"`);
        };
        for (const f of fx) if (f.city) checkCity(f.city, `fx:${f.id}`);
        for (const v of vehicles) {
          checkCity(v.from, `vehicle:${v.id}.from`);
          checkCity(v.to, `vehicle:${v.id}.to`);
        }
        for (const c of cubeFlights) {
          if (c.from !== "pile") checkCity(c.from, `cube:${c.id}.from`);
          if (c.to !== "pile") checkCity(c.to, `cube:${c.id}.to`);
        }
        for (const s of shots) {
          if (s.durationMs <= 0) throw new Error(`Shot "${s.id}" must have positive duration`);
          if (s.camera.length === 0) throw new Error(`Shot "${s.id}" must have at least one camera keyframe`);
        }
        const spoken = voices.filter((v) => v.speaker !== "sfx");
        for (let i = 0; i < spoken.length; i++) {
          const v = spoken[i]!;
          if (v.clipEndSec <= v.clipStartSec) {
            throw new Error(`Voice clip "${v.id}" has invalid splice range ${v.clipStartSec}..${v.clipEndSec}`);
          }
          if (v.startMs < 0 || v.endMs > durationMs + 400) {
            throw new Error(`Voice clip "${v.id}" (${v.startMs}..${v.endMs}ms) exceeds trailer length ${durationMs}ms`);
          }
          const next = spoken[i + 1];
          if (next && v.endMs - 80 > next.startMs) {
            throw new Error(
              `Voice clips "${v.id}" (ends ${v.endMs}ms) and "${next.id}" (starts ${next.startMs}ms) collide`,
            );
          }
        }
      };

      return {
        fps,
        durationMs,
        totalFrames,
        shots,
        voices,
        supers,
        fx,
        vehicles,
        cubeFlights,
        shotAt,
        shotById,
        sampleCamera,
        sampleDread,
        activeVoices,
        activeSuper,
        activeExplosions,
        activeVehicles,
        activeCubeFlights,
        cameraShakeAt,
        flashAt,
        musicDuckAt,
        validate,
      };
    },
  };

  return builder;
}
