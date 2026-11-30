import { characterAt } from "@repo/game";
import type { Character, CityId, ExposureBox, JobId, LogEntry, SeatId, World } from "@repo/game";
import { characterFigureKey } from "#lib/characters/personas.ts";
import type { FigureKey } from "#lib/characters/personas.ts";
import { LogWatch } from "@stefan.inc/boardgame-engine";

type Who = {
  name: string;
  portrait: number;
  job: JobId | null;
  worker: boolean;
  seat: SeatId;
  voice: number;
  /** The character as it stood at that moment, drawn as its card. */
  character: Character;
};

/** A scratched exposure box, from the box still covered to what was under it. */
export type Scratch = {
  t: "scratch";
  key: number;
  cause: "exposure" | "selfInject";
  who: Who;
  /** The whole track, with only the boxes scratched before this one known. */
  track: (ExposureBox | "hidden")[];
  box: number;
  result: ExposureBox;
  stage: "covered" | "scratching" | "open";
  /** The character card once this scratch lands, when it changes the card (Carrier scar). */
  afterCharacter?: Character;
};

/** A character's death, held in front of the whole table. */
export type Memorial = {
  t: "memorial";
  key: number;
  who: Who;
  at: CityId;
  month: number;
  /** Games played, this one included. */
  games: number;
  scars: string[];
  abilities: string[];
};

export type FateScene = Scratch | Memorial;
export type FateCue =
  | { t: "scratch" }
  | { t: "result"; result: ExposureBox; voice: number; figure: FigureKey }
  | { t: "memorial"; key: number; figure: FigureKey };

/** More than this at once is a jump, such as a reload or a replay seeking, and nothing anyone watched. */
const MOST_SCENES = 4;
const SCRATCH_MS = { covered: 650, scratching: 950, empty: 1100, scar: 2100, skull: 2600 } as const;
/** Long enough for the Chronicler to say most of a line over it. */
const MEMORIAL_MS = 8000;

const voiceOf = (id: string) => [...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);

/**
 * What happens to a character, as the table watches it: an exposure box is scratched open before anyone knows what
 * is under it, and a death is held up for a moment. It is driven by the log, so every browser and a replay see the
 * same thing. The state is never held back: the scar is already owed and the dead character already replaced, and
 * the screen only waits (`playing`) before it shows what comes next.
 */
export class FateShow {
  scene = $state.raw<FateScene | null>(null);
  playing = $state(false);

  private log = new LogWatch<LogEntry>();
  private queue: FateScene[] = [];
  private run = 0;
  private prevCharacters: Record<string, Character> = {};

  constructor(
    private names: {
      scar: (character: Character) => string[];
      ability: (character: Character) => string[];
    },
    private cue: (cue: FateCue) => void,
  ) {}

  observe(world: World, live: boolean) {
    const before = this.prevCharacters;
    this.prevCharacters = world.campaign.characters;
    const fresh = this.log.take(world.game?.log, live);
    if (!fresh) return this.stop();
    const scenes = this.scenes(world, fresh, before);
    if (new Set(scenes.map((scene) => scene.key)).size > MOST_SCENES) return this.stop();
    if (!scenes.length) return;
    this.queue.push(...scenes);
    if (!this.playing) void this.play(this.run);
  }

  stop() {
    this.run++;
    this.queue = [];
    this.scene = null;
    this.playing = false;
  }

  private scenes(
    world: World,
    fresh: LogEntry[],
    prevCharacters: Record<string, Character>,
  ): FateScene[] {
    const who = (seat: SeatId, seq: number): { character: Character; who: Who } | null => {
      const character = characterAt(world, seat, seq);
      return character
        ? {
            character,
            who: {
              name: character.name,
              portrait: character.portrait,
              job: character.jobScar ? null : character.job,
              worker: character.worker,
              seat,
              voice: voiceOf(character.id),
              character,
            },
          }
        : null;
    };
    const selfInjectKey = new Map<number, number>();
    for (let i = 0; i < fresh.length; i++) {
      const entry = fresh[i]!;
      if (entry.t !== "action" || entry.action !== "selfInject") continue;
      for (let j = i - 1; j >= 0; j--) {
        const prev = fresh[j]!;
        if (prev.t === "exposure" && prev.seat === entry.seat) {
          selfInjectKey.set(prev.seq, entry.seq);
        } else if (prev.t === "note" || (prev.t === "death" && prev.seat === entry.seat)) {
          continue;
        } else {
          break;
        }
      }
    }
    // A character exposed twice at once scratched two boxes, the last of them the one its card now stops at.
    const later = new Map<string, number>();
    for (const entry of fresh)
      if (entry.t === "exposure" && entry.result !== "worker") {
        const id = who(entry.seat, entry.seq)?.character.id;
        if (id) later.set(id, (later.get(id) ?? 0) + 1);
      }
    const scenes: FateScene[] = [];
    for (const entry of fresh) {
      if (entry.t === "exposure" && entry.result !== "worker") {
        const found = who(entry.seat, entry.seq);
        if (!found) continue;
        const { character } = found;
        const left = later.get(character.id)! - 1;
        later.set(character.id, left);
        const box = character.exposure - 1 - left;
        if (box < 0) continue;
        const groupKey = selfInjectKey.get(entry.seq);
        const cause = groupKey !== undefined ? "selfInject" : "exposure";
        const preCarrier =
          cause === "selfInject"
            ? prevCharacters[character.id] && !prevCharacters[character.id]!.carrier
              ? prevCharacters[character.id]!
              : {
                  ...character,
                  carrier: false,
                  slots: character.slots.map((slot) => (slot?.id === "carrier" ? null : slot)),
                }
            : character;
        scenes.push({
          t: "scratch",
          key: groupKey ?? entry.seq,
          cause,
          who: preCarrier === character ? found.who : { ...found.who, character: preCarrier },
          track: character.exposureTrack.map((kind, index) => (index < box ? kind : "hidden")),
          box,
          result: entry.result,
          stage: "covered",
          ...(cause === "selfInject" && entry.result === "scar"
            ? { afterCharacter: character }
            : {}),
        });
      } else if (entry.t === "death") {
        const character = world.campaign.characters[entry.character];
        if (!character) continue;
        scenes.push({
          t: "memorial",
          key: entry.seq,
          who: {
            name: character.name,
            portrait: character.portrait,
            job: character.job,
            worker: character.worker,
            seat: entry.seat,
            voice: voiceOf(character.id),
            character,
          },
          at: entry.at,
          month: world.campaign.month,
          games:
            world.campaign.results.filter((result) => result.characters.includes(character.id))
              .length + 1,
          scars: this.names.scar(character),
          abilities: this.names.ability(character),
        });
      }
    }
    return scenes;
  }

  private async play(run: number) {
    this.playing = true;
    const wait = (ms: number) =>
      new Promise<boolean>((done) => setTimeout(() => done(this.run === run), ms));
    for (;;) {
      const scene = this.queue.shift();
      if (!scene) break;
      this.scene = scene;
      if (scene.t === "memorial") {
        this.cue({
          t: "memorial",
          key: scene.key,
          figure: characterFigureKey(scene.who.character),
        });
        if (!(await wait(MEMORIAL_MS))) return;
      } else {
        if (!(await wait(SCRATCH_MS.covered))) return;
        this.scene = { ...scene, stage: "scratching" };
        this.cue({ t: "scratch" });
        if (!(await wait(SCRATCH_MS.scratching))) return;
        const openedWho = scene.afterCharacter
          ? { ...scene.who, character: scene.afterCharacter }
          : scene.who;
        this.scene = {
          ...scene,
          who: openedWho,
          stage: "open",
          track: scene.track.map((kind, index) => (index === scene.box ? scene.result : kind)),
        };
        this.cue({
          t: "result",
          result: scene.result,
          voice: scene.who.voice,
          figure: characterFigureKey(openedWho.character),
        });
        const hold =
          scene.cause === "selfInject" && scene.result === "scar"
            ? SCRATCH_MS.skull
            : SCRATCH_MS[scene.result];
        if (!(await wait(hold))) return;
      }
      if (this.queue[0]?.key !== scene.key) {
        this.scene = null;
        if (!(await wait(260))) return;
      }
    }
    this.playing = false;
  }
}
