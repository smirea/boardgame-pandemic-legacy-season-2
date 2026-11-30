import { expect, test } from "bun:test";
import { botCommand } from "./bot";
import { pack } from "./content/pack";
import { violations } from "./invariants";
import { createGameSession, reject } from "./engine";
import { phaseOf } from "./helpers";

function playCampaign(seed: number, seats: number) {
  const cubeTotals = new Map<number, number>();
  const session = createGameSession({ seed });
  const rng = { seed: seed * 7919 + 1 };
  let commands = 0;
  let stalled = 0;
  while (phaseOf(session.state.world) !== "finished") {
    const before = session.state.world;
    const command = botCommand(before, rng, seats);
    const reason = reject(before, command);
    if (reason) throw new Error(`bot produced an illegal ${command.type}: ${reason}`);
    session.dispatch(command);
    const after = session.state.world;
    stalled = after === before ? stalled + 1 : 0;
    if (stalled > 50)
      throw new Error(`stalled in ${phaseOf(after)} after ${JSON.stringify(command)}`);
    const { campaign } = after;
    // The calendar in the top bar shows the board's printed count, so the Legacy cards must arrive at the same one.
    if (
      after.game &&
      phaseOf(after).startsWith("playing") &&
      campaign.required !== pack.numbers.requiredByMonth[campaign.month]
    )
      throw new Error(
        `month ${campaign.month} requires ${campaign.required}, the board prints ${pack.numbers.requiredByMonth[campaign.month]}`,
      );
    const problems = violations(after, cubeTotals);
    if (problems.length)
      throw new Error(`seed ${seed}, after ${JSON.stringify(command)}: ${problems.join("; ")}`);
    if (++commands > 400_000) {
      throw new Error(
        `campaign did not finish: month ${campaign.month}, ${campaign.results.length} games, phase ${phaseOf(after)}`,
      );
    }
  }
  return { campaign: session.state.world.campaign };
}

// One campaign keeps the hook fast; `CAMPAIGNS=200 bun test packages/game/src/bot.test.ts` plays more seeds.
const runs = Number(process.env.CAMPAIGNS ?? 1);

test("the random bot plays only legal commands through whole campaigns, and every invariant holds after each one", () => {
  const months = new Set<number>();
  for (let seed = 1; seed <= runs; seed++) {
    const { campaign } = playCampaign(seed, 2 + (seed % 3));
    expect(campaign.month).toBe(13);
    expect(campaign.results.filter((result) => result.month === 12).length).toBeGreaterThanOrEqual(
      1,
    );
    for (const result of campaign.results) months.add(result.month);
  }
  expect(months.size).toBe(13);
}, 600_000);
