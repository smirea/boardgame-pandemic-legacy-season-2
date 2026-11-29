import type { CityId, Phase, PopulationReason, Upkeep, World } from "@repo/game";
import type { BoardMarks, FxKind } from "#lib/board/types.ts";

const REASON: Record<PopulationReason, string> = {
  plague: "Plague",
  hollow: "Hollow Men",
  center: "Supply center",
};

type Change = Upkeep["populationChanges"][number];

/**
 * Game End's population step, played one city at a time when the game closes: the camera finds each city whose
 * population moved, its disc turns to the new number and a flag says by how much and why. The state already holds
 * every new population; the board shows each late through `lag` until its turn comes. Only a browser that sees the
 * game close plays it, so a reload or a replay seeking into the spending step shows the numbers as they are. The
 * spending sheet waits for it (`pending`) from the moment the game closes until the last flag has been read.
 */
export class PopulationShow {
  focus = $state.raw<CityId | null>(null);
  /** How many of the changes have played so far. */
  shown = $state(0);
  playing = $state(false);
  flags = $state.raw<BoardMarks["flags"]>([]);
  /** Waiting for whatever covers the board to close before it plays. */
  private armed = $state(false);

  private changes = $state.raw<Change[]>([]);
  private phase: Phase | null = null;
  private run = 0;

  /** Every change still to be shown: the show is armed or playing. */
  get pending() {
    return this.armed || this.playing;
  }

  /** How many of all the changes there are, for a caption over the board. */
  get total() {
    return this.changes.length;
  }

  constructor(private pulse: (city: CityId, kind: FxKind) => void) {}

  /** The population each city still shows as it was, as the amount to take off the state's number. */
  readonly lag: Partial<Record<CityId, number>> = $derived.by(() => {
    const lag: Partial<Record<CityId, number>> = {};
    for (const change of this.changes.slice(this.shown)) lag[change.city] = change.delta;
    return lag;
  });

  readonly marks: BoardMarks | undefined = $derived(
    this.flags.length ? { trails: [], rings: [], flags: this.flags } : undefined,
  );

  /** `held` while something covers the board, such as the Legacy briefing or its game-end summary: the show waits for it. */
  observe(world: World, live: boolean, phase: Phase, held: boolean) {
    const previous = this.phase;
    this.phase = phase;
    // A jump, such as a replay seeking, shows the state it lands on at once.
    if (phase !== "upkeep" || !live) return this.stop();
    if (previous === "over" || (previous === null && held)) {
      const changes = world.game?.upkeep?.populationChanges ?? [];
      if (changes.length) {
        this.stop();
        this.changes = changes;
        this.armed = true;
      }
    }
    if (this.armed && !held) {
      this.armed = false;
      void this.play(this.run);
    }
  }

  stop() {
    this.run++;
    this.armed = false;
    this.changes = [];
    this.shown = 0;
    this.playing = false;
    this.focus = null;
    this.flags = [];
  }

  private async play(run: number) {
    this.playing = true;
    const wait = (ms: number) =>
      new Promise<boolean>((done) => setTimeout(() => done(this.run === run), ms));
    if (!(await wait(700))) return;
    for (const change of this.changes) {
      this.focus = change.city;
      if (!(await wait(950))) return;
      this.shown += 1;
      this.flags = [
        ...this.flags,
        {
          id: change.city,
          city: change.city,
          text: `${change.delta > 0 ? "+" : "−"}${Math.abs(change.delta)} ${REASON[change.reason]}`,
          tone: change.delta > 0 ? "good" : "bad",
        },
      ];
      this.pulse(change.city, change.delta > 0 ? "build" : "infect");
      if (!(await wait(1150))) return;
    }
    // The last city's flag is read before anything covers the board again.
    if (!(await wait(1400))) return;
    this.focus = null;
    this.playing = false;
    if (!(await wait(1200))) return;
    this.flags = [];
  }
}
