import { describe, expect, test } from "bun:test";
import { newCampaign, score } from "@repo/game";
import type { Campaign, Opening } from "@repo/game";
import { sceneForOpening, STORY_SCENES } from "./script.ts";

const legacyOpening = (card: string): Opening => ({
  title: card,
  text: null,
  from: { t: "legacy", card },
  seals: [],
  items: [],
});

const campaignWithWins = (delivered: boolean, earlyWins: number): Campaign => {
  const campaign = newCampaign(1);
  campaign.sampleDelivered = delivered;
  for (let i = 0; i < earlyWins; i++) {
    campaign.results.push({
      month: i + 1,
      attempt: 1,
      won: true,
      gridCities: 9,
      rationing: 0,
      characters: [],
      chronicle: null,
    });
  }
  return campaign;
};

describe("Legacy card Side A and Side B story scenes", () => {
  test("monthly Journal & Archive cards play Side A before flipping and Side B after without repeating beats", () => {
    const monthly = [
      "02-02",
      "03-02",
      "04-02",
      "05-02",
      "06-02",
      "07-02",
      "08-02",
      "09-02",
      "10-02",
      "11-02",
      "12-02",
    ];
    for (const id of monthly) {
      const full = STORY_SCENES[id]!;
      const opening = legacyOpening(id);
      const a = sceneForOpening(opening, undefined, "a");
      const b = sceneForOpening(opening, undefined, "b");
      expect(a).not.toBeNull();
      expect(b).not.toBeNull();
      const idsA = a!.beats.map((entry) => entry.id);
      const idsB = b!.beats.map((entry) => entry.id);
      expect(idsA.some((beatId) => idsB.includes(beatId))).toBe(false);
      expect([...idsA, ...idsB]).toEqual(full.beats.map((entry) => entry.id));
    }
    expect(sceneForOpening(legacyOpening("05-02"), undefined, "a")!.setPiece).toBeUndefined();
    expect(sceneForOpening(legacyOpening("05-02"), undefined, "b")!.setPiece).toBe("betrayal");
  });

  test("Prologue 00-01 plays its journal entry on Side A and has no Side B story", () => {
    const opening = legacyOpening("00-01");
    expect(sceneForOpening(opening, undefined, "a")?.beats.map((entry) => entry.id)).toEqual([
      "00_01_01",
      "00_01_02",
    ]);
    expect(sceneForOpening(opening, undefined, "b")).toBeNull();
  });

  test("ending score-band cards voice Side A tiers before flipping and Side B tiers after", () => {
    const deliveredMid = campaignWithWins(true, 10);
    expect(score(deliveredMid).total).toBeGreaterThanOrEqual(551);
    expect(score(deliveredMid).total).toBeLessThanOrEqual(700);
    expect(sceneForOpening(legacyOpening("12-12"), deliveredMid, "a")?.beats.map((e) => e.id)).toEqual([
      "12_12_551",
    ]);
    expect(sceneForOpening(legacyOpening("12-12"), deliveredMid, "b")).toBeNull();

    const deliveredLow = campaignWithWins(true, 5);
    expect(score(deliveredLow).total).toBeLessThanOrEqual(400);
    expect(sceneForOpening(legacyOpening("12-12"), deliveredLow, "a")).toBeNull();
    expect(sceneForOpening(legacyOpening("12-12"), deliveredLow, "b")?.beats.map((e) => e.id)).toEqual([
      "12_12_400",
    ]);

    const failedMid = campaignWithWins(false, 9);
    expect(score(failedMid).total).toBeGreaterThanOrEqual(401);
    expect(score(failedMid).total).toBeLessThanOrEqual(550);
    expect(sceneForOpening(legacyOpening("12-10"), failedMid, "a")?.beats.map((e) => e.id)).toEqual([
      "12_10_401",
    ]);
    expect(sceneForOpening(legacyOpening("12-10"), failedMid, "b")).toBeNull();

    const deliveredHigh = campaignWithWins(true, 12);
    expect(score(deliveredHigh).total).toBeGreaterThanOrEqual(701);
    expect(score(deliveredHigh).total).toBeLessThanOrEqual(850);
    expect(sceneForOpening(legacyOpening("12-11"), deliveredHigh, "a")).toBeNull();
    expect(sceneForOpening(legacyOpening("12-11"), deliveredHigh, "b")?.beats.map((e) => e.id)).toEqual([
      "12_11_701",
    ]);
  });

  test("generic card backs and sealed packages or doors return no Side A story", () => {
    for (const id of ["01-01", "01-02", "08-04", "10-03", "11-05"]) {
      const opening = legacyOpening(id);
      expect(sceneForOpening(opening, undefined, "a")).toBeNull();
      expect(sceneForOpening(opening, undefined, "b")).not.toBeNull();
    }
    const pkgOpening: Opening = {
      title: "Package 1",
      text: null,
      from: { t: "seal", seal: { t: "package", id: 1 } },
      seals: [{ t: "package", id: 1 }],
      items: [],
    };
    expect(sceneForOpening(pkgOpening, undefined, "a")).toBeNull();
    expect(sceneForOpening(pkgOpening, undefined, "b")?.id).toBe("pkg:1");
  });
});
