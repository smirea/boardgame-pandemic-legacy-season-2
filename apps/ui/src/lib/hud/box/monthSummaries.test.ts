import { describe, expect, test } from "bun:test";
import { campaignAt, newCampaign, readLegacy, sealKey } from "@repo/game";
import type { BriefingEntry } from "@repo/game";
import { monthSummaries } from "./monthSummaries.ts";

const sealKeysIn = (briefing: BriefingEntry[]) =>
  briefing.flatMap((entry) =>
    entry.t === "card" && entry.from.t === "seal" ? [sealKey(entry.from.seal)] : [],
  );

const legacyIdsIn = (briefing: BriefingEntry[]) =>
  briefing.flatMap((entry) =>
    entry.t === "card" && entry.from.t === "legacy" ? [entry.from.card] : [],
  );

describe("month summaries", () => {
  test("month summaries never include unread future months or end-of-game cards, and list months newest first", () => {
    const fresh = monthSummaries(newCampaign(1));
    expect(fresh.map((entry) => entry.month)).toEqual([0]);
    expect(fresh[0]!.cards).toEqual(["00-01", "00-02"]);

    // In October's lobby before October's setup reading runs, October is still unread.
    const octLobby = campaignAt(10);
    const beforeOct = monthSummaries(octLobby.world.campaign);
    expect(beforeOct.map((entry) => entry.month)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    expect(beforeOct[0]!.cards).toEqual(["09-01", "09-02", "09-03", "09-04"]);

    // Once October's setup runs, October appears first with only its setup cards (not 10-06/10-07).
    readLegacy(octLobby.world, "setup");
    const afterSetup = monthSummaries(octLobby.world.campaign);
    expect(afterSetup[0]!.month).toBe(10);
    expect(afterSetup[0]!.cards).toEqual(["10-01", "10-02", "10-03", "10-04", "10-05"]);

    // Reading October's game-end cards does not add them to October's start-of-month summary.
    readLegacy(octLobby.world, "gameEnd", false);
    const afterGameEnd = monthSummaries(octLobby.world.campaign);
    expect(afterGameEnd[0]!.cards).toEqual(["10-01", "10-02", "10-03", "10-04", "10-05"]);
  });

  test("each month summary reproduces the cards and unlocks read at that month's setup", () => {
    for (let month = 1; month <= 12; month++) {
      const save = campaignAt(month);
      readLegacy(save.world, "setup");
      const live = save.world.campaign.briefing;
      const summary = monthSummaries(save.world.campaign)[0]!;
      expect(summary.month).toBe(month);
      expect(legacyIdsIn(summary.briefing)).toEqual(legacyIdsIn(live));
      expect(sealKeysIn(summary.briefing)).toEqual(sealKeysIn(live));
      expect(
        summary.briefing.flatMap((entry) => (entry.t === "unlock" ? [entry.unlock.t] : [])),
      ).toEqual(live.flatMap((entry) => (entry.t === "unlock" ? [entry.unlock.t] : [])));
    }
  });

  test("forced perimeter openings include their forced seals and penalties without explorer rewards, while explored areas force nothing", () => {
    // June explored Europe on time: Frankfurt stays intact and Package 4 is not forced.
    const juneExplored = campaignAt(6);
    readLegacy(juneExplored.world, "setup");
    const juneClean = monthSummaries(juneExplored.world.campaign)[0]!;
    expect(juneClean.forced).toBe(false);
    expect(sealKeysIn(juneClean.briefing)).toEqual([]);

    // June left Europe sealed: Package 4 is forced without Relocation, and Door 21 destroys Frankfurt.
    const juneForced = campaignAt(6, 12, { unexplored: ["package:4"] });
    readLegacy(juneForced.world, "setup");
    const juneHit = monthSummaries(juneForced.world.campaign)[0]!;
    expect(juneHit.forced).toBe(true);
    expect(sealKeysIn(juneHit.briefing)).toEqual(["package:4", "door:64", "door:21"]);
    expect(
      juneHit.briefing.some((entry) => entry.t === "unlock" && entry.unlock.t === "event"),
    ).toBe(false);
    expect(
      juneHit.briefing.some(
        (entry) =>
          entry.t === "unlock" && entry.unlock.t === "destroy" && entry.unlock.city === "frankfurt",
      ),
    ).toBe(true);

    // April forcing Package 5 after Package 1 already opened J/23/L/39 does not re-emit those doors.
    const aprilForced = campaignAt(4, 12, { unexplored: ["package:5"] });
    readLegacy(aprilForced.world, "setup");
    const aprilHit = monthSummaries(aprilForced.world.campaign)[0]!;
    expect(sealKeysIn(aprilHit.briefing)).toEqual(["package:5", "door:67"]);

    // October with East Asia already explored opens only Doors P & 37 and owes no scar.
    const octExplored = campaignAt(10);
    readLegacy(octExplored.world, "setup");
    const octClean = monthSummaries(octExplored.world.campaign)[0]!;
    expect(octClean.forced).toBe(false);
    expect(sealKeysIn(octClean.briefing)).toEqual(["door:P", "door:37"]);
    expect(
      octClean.briefing.some((entry) => entry.t === "unlock" && entry.unlock.t === "owedScar"),
    ).toBe(false);

    // October forcing Package 3 includes Package 3, doors 56/63, the owed scar, and doors P/37, without Biodome Prototype.
    const octForced = campaignAt(10, 12, { unexplored: ["package:3"] });
    readLegacy(octForced.world, "setup");
    const octHit = monthSummaries(octForced.world.campaign)[0]!;
    expect(octHit.forced).toBe(true);
    expect(sealKeysIn(octHit.briefing)).toEqual([
      "package:3",
      "door:56",
      "door:63",
      "door:P",
      "door:37",
    ]);
    expect(
      octHit.briefing.some((entry) => entry.t === "unlock" && entry.unlock.t === "owedScar"),
    ).toBe(true);
    expect(
      octHit.briefing.some((entry) => entry.t === "unlock" && entry.unlock.t === "event"),
    ).toBe(false);
  });

  test("earlier month summaries keep the objectives and required count active at the start of that month", () => {
    const save = campaignAt(10);
    // Simulate lostHaven and triangulate completed during July (before August's door:M).
    const augIdx = save.world.campaign.opened.indexOf("door:M");
    save.world.campaign.opened.splice(augIdx, 0, "door:35");
    save.world.campaign.objectives = save.world.campaign.objectives.filter(
      (id) => id !== "lostHaven" && id !== "triangulate",
    );
    readLegacy(save.world, "setup");

    const byMonth = new Map(monthSummaries(save.world.campaign).map((entry) => [entry.month, entry]));
    expect(byMonth.get(0)!.objectives).toEqual(["prologueCenters"]);
    expect(byMonth.get(0)!.required).toBe(1);
    expect(byMonth.get(1)!.objectives).toEqual(["buildCenters", "reconRegion"]);
    expect(byMonth.get(1)!.required).toBe(2);
    expect(byMonth.get(2)!.objectives).toEqual(["buildCenters", "reconNewArea", "connectCities"]);
    expect(byMonth.get(3)!.objectives).toEqual([
      "buildCenters",
      "reconNewArea",
      "connectCities",
      "searches",
      "lostHaven",
    ]);
    expect(byMonth.get(3)!.required).toBe(3);
    // In campaignAt(10), package:6 was opened in April (before July), while door:35 was placed in July.
    expect(byMonth.get(7)!.objectives).toContain("triangulate");
    expect(byMonth.get(7)!.objectives).not.toContain("lostHaven");
    expect(byMonth.get(9)!.objectives).toEqual([
      "buildCenters",
      "connectCities",
      "searches",
      "reconEastAsia",
    ]);
    expect(byMonth.get(10)!.objectives).toEqual(["buildCenters", "defect"]);
    expect(byMonth.get(10)!.required).toBe(2);
  });
});
