import { describe, expect, test } from "bun:test";
import { botCommand } from "./bot";
import { createGameSession } from "./engine";
import { pendingOf } from "./helpers";
import type { GameRecord } from "./record";
import {
  applyPatches,
  diff,
  framesOf,
  gameIndexOf,
  parseRecord,
  recordStep,
  startRecord,
} from "./record";
import type { PublicState } from "./view";
import { publicState } from "./view";

/** Records a bot's games the way the host does: one recording per game, the lobby before it included. */
function recordGames(seed: number, games: number) {
  const session = createGameSession({ seed });
  const rng = { seed: seed + 1 };
  const records: GameRecord[] = [];
  const states: PublicState[][] = [];
  let before = publicState(session.state);
  let record = startRecord(before, 0);
  let seen = [before];
  for (let at = 1; records.length < games; at++) {
    const command = botCommand(before.world, rng, 3);
    session.dispatch(command);
    const after = publicState(session.state);
    if (recordStep(record, before, after, { at, by: "bot", command })) seen.push(after);
    if (gameIndexOf(after) !== gameIndexOf(record.initial)) {
      records.push(record);
      states.push(seen);
      record = startRecord(after, at);
      seen = [after];
    }
    before = after;
  }
  return { records, states };
}

const { records, states } = recordGames(7, 3);

describe("game recordings", () => {
  test("a recording plays back every state exactly, after a trip through JSON", () => {
    for (const [index, record] of records.entries()) {
      const frames = framesOf(parseRecord(JSON.parse(JSON.stringify(record))));
      expect(frames).toHaveLength(states[index]!.length);
      for (const [step, frame] of frames.entries()) expect(frame).toEqual(states[index]![step]!);
    }
  });

  test("a recording from before the stack held the game's choices plays back as the game stood at every step", () => {
    /** A state as an older build recorded it: its choices in `game.pending`, and before the Effect Stack no stack. */
    const old = (state: PublicState, stacked: boolean) =>
      ({
        ...state,
        world: {
          ...state.world,
          game: state.world.game && { ...state.world.game, pending: pendingOf(state.world) },
          stack: stacked ? state.world.stack.filter((frame) => frame.t !== "decide") : undefined,
        },
      }) as PublicState;
    const played = states[0]!;
    expect(played.some((state) => pendingOf(state.world).length > 0)).toBe(true);
    for (const stacked of [false, true]) {
      const record = startRecord(old(played[0]!, stacked), 0);
      for (let step = 1; step < played.length; step++)
        recordStep(record, old(played[step - 1]!, stacked), old(played[step]!, stacked), {
          at: step,
          by: "bot",
          command: null,
        });
      const written = JSON.parse(JSON.stringify({ ...record, v: 1 }));
      expect(framesOf(parseRecord(written))).toEqual(played);
    }
  });

  test("patches cover sets, deletions, growth and shrinkage without touching the original", () => {
    const before = {
      a: 1,
      gone: true,
      list: [1, 2, 3, 4],
      nested: { keep: "x", deep: [{ id: 1 }] },
    };
    const after = {
      a: 2,
      list: [1, 9],
      nested: { keep: "x", deep: [{ id: 1 }, { id: 2 }] },
      added: null,
    };
    const frozen = JSON.stringify(before);
    expect(applyPatches<unknown>(before, diff(before, after))).toEqual(after);
    expect(JSON.stringify(before)).toBe(frozen);
    expect(applyPatches(before, diff(before, after)).nested.keep).toBe("x");
  });

  test("a file that is not a recording is refused", () => {
    expect(() => parseRecord({ v: 1, phase: "lobby", world: {} })).toThrow("not a game recording");
  });
});
