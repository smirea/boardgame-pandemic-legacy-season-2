import { describe, expect, test } from "bun:test";
import { botCommand } from "./bot";
import { createGameSession } from "./engine";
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

  test("a recording from before the Effect Stack plays back with the stack of the phase each state names", () => {
    const bare = (state: PublicState) => {
      const world: Partial<PublicState["world"]> = { ...state.world };
      delete world.stack;
      return { ...state, world } as PublicState;
    };
    const played = states[0]!;
    const old = startRecord(bare(played[0]!), 0);
    for (let step = 1; step < played.length; step++)
      recordStep(old, bare(played[step - 1]!), bare(played[step]!), {
        at: step,
        by: "bot",
        command: null,
      });
    expect(framesOf(parseRecord(JSON.parse(JSON.stringify(old))))).toEqual(played);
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
