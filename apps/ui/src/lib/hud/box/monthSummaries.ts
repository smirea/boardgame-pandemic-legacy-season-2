import { pack, sealDef, sealKey, unlockText } from "@repo/game";
import type {
  BriefedUnlock,
  BriefingEntry,
  Campaign,
  LegacyCardDef,
  ObjectiveId,
  Seal,
  SealKey,
  Unlock,
} from "@repo/game";

const MONTH_NAMES = [
  "Prologue",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type MonthSummary = {
  /** 0 is Prologue, 1–12 are January–December. */
  month: number;
  name: string;
  /** The Legacy card codes read at the start of this month. */
  cards: string[];
  /** Start-of-month briefing entries, reconstructed from campaign state without reading unread cards. */
  briefing: BriefingEntry[];
  /** Objectives in the pool when this month began. */
  objectives: ObjectiveId[];
  /** Mandatory objectives required to win when this month began. */
  required: number;
  /** Projected starting supplies on the board calendar for this month. */
  projectedSupplies: number;
  /** True when a perimeter report forced a package or door open at the start of this month. */
  forced: boolean;
};

type MonthCards = {
  month: number;
  setup: LegacyCardDef[];
  gameEnd: LegacyCardDef[];
};

const LOST_HAVEN_SEALS: SealKey[] = ["package:6", "door:11", "door:59"];

function splitMonths(read: LegacyCardDef[]): MonthCards[] {
  const grouped = new Map<number, LegacyCardDef[]>();
  for (const card of read) {
    const list = grouped.get(card.month);
    if (list) list.push(card);
    else grouped.set(card.month, [card]);
  }
  return [...grouped.entries()]
    .toSorted(([a], [b]) => a - b)
    .map(([month, cards]) => {
      const haltAt = cards.findIndex((card) => card.halt !== undefined);
      return {
        month,
        setup: haltAt >= 0 ? cards.slice(0, haltAt + 1) : cards,
        gameEnd: haltAt >= 0 ? cards.slice(haltAt + 1) : [],
      };
    });
}

function directSealKeys(cards: LegacyCardDef[], forced: Set<SealKey>): SealKey[] {
  const keys: SealKey[] = [];
  for (const card of cards) {
    for (const unlock of card.unlocks) {
      if (unlock.t === "open") keys.push(sealKey(unlock.seal));
      else if (unlock.t === "perimeter" && forced.has(sealKey(unlock.seal)))
        keys.push(sealKey(unlock.seal));
    }
  }
  return keys;
}

/**
 * Estimates whether a `destroyOnComplete` objective (`lostHaven` or `triangulate`) had already been
 * completed and removed before `month` started, using game chronicles when present and otherwise the
 * chronological order of `campaign.opened`.
 */
function wasDestroyedBefore(
  campaign: Campaign,
  id: ObjectiveId,
  addedMonth: number,
  month: number,
  months: MonthCards[],
  openedIndex: Map<SealKey, number>,
  forced: Set<SealKey>,
): boolean {
  if (month <= addedMonth || campaign.objectives.includes(id)) return false;

  const chronicled = campaign.results.find((result) => result.chronicle?.objectives.includes(id));
  if (chronicled) return chronicled.month < month;

  const completionKeys: SealKey[] =
    id === "triangulate" ? ["door:35"] : id === "lostHaven" ? LOST_HAVEN_SEALS : [];
  const completionIndices = completionKeys
    .map((key) => openedIndex.get(key))
    .filter((index): index is number => index !== undefined);
  const completedIdx = completionIndices.length ? Math.min(...completionIndices) : undefined;

  if (completedIdx !== undefined) {
    for (const entry of months) {
      if (entry.month <= month) {
        const setupIndices = directSealKeys(entry.setup, forced)
          .map((key) => openedIndex.get(key))
          .filter((index): index is number => index !== undefined);
        if (setupIndices.length && completedIdx < Math.max(...setupIndices)) return true;
      }
      if (entry.month < month) {
        const endIndices = directSealKeys(entry.gameEnd, forced)
          .map((key) => openedIndex.get(key))
          .filter((index): index is number => index !== undefined);
        if (endIndices.length && completedIdx < Math.min(...endIndices)) return true;
      }
    }
  }

  // In attempt 1 of the current month, `closeGame` has not run yet, so absence from `campaign.objectives`
  // means the objective was already destroyed in an earlier month.
  if (month === campaign.month && campaign.attempt === 1) return true;
  if (completedIdx === undefined && month >= campaign.month) return true;
  return false;
}

/**
 * Reconstructs each read month's start-of-month briefing report purely from `Campaign` state,
 * ordered newest/current month first. Unread future months and untriggered conditional branches are
 * never included.
 */
export function monthSummaries(campaign: Campaign): MonthSummary[] {
  const read = pack.legacyDeck.slice(0, campaign.legacyIndex);
  const months = splitMonths(read);
  const openedIndex = new Map<SealKey, number>(
    campaign.opened.map((key, index) => [key, index] as const),
  );
  const forcedSet = new Set<SealKey>(campaign.forced);

  const destroyOnComplete = new Set(
    pack.objectives.filter((objective) => objective.destroyOnComplete).map((o) => o.id),
  );
  const addedAt = new Map<ObjectiveId, number>();
  let scheduledObjectives: ObjectiveId[] = ["prologueCenters"];
  let required = 1;

  const summaries: MonthSummary[] = [];

  for (const { month, setup } of months) {
    const briefing: BriefingEntry[] = [];
    const cards: string[] = [];
    const visitedSeals = new Set<SealKey>();
    let forced = false;

    const emitUnlock = (unlock: Unlock) => {
      const text = unlockText(campaign, unlock);
      if (text !== null) briefing.push({ t: "unlock", unlock: unlock as BriefedUnlock, text });
    };

    const expandSeal = (seal: Seal, isForced: boolean, parentIdx: number | null) => {
      const key = sealKey(seal);
      const idx = openedIndex.get(key);
      // Skip unopened seals, already-emitted seals, and child seals that were opened before this parent.
      if (idx === undefined || visitedSeals.has(key)) return;
      if (parentIdx !== null && idx <= parentIdx) return;
      visitedSeals.add(key);
      const def = sealDef(seal);
      briefing.push({
        t: "card",
        title: def.name,
        text: isForced ? "Opened by a perimeter report." : null,
        from: { t: "seal", seal },
      });
      const unlocks = [...def.unlocks, ...(isForced ? [] : (def.reward ?? []))];
      for (const unlock of unlocks) {
        emitUnlock(unlock);
        if (unlock.t === "open") expandSeal(unlock.seal, false, idx);
      }
    };

    for (const card of setup) {
      const applies = !card.when || (card.when === "delivered") === campaign.sampleDelivered;
      if (!applies) continue;
      cards.push(card.id);
      briefing.push({
        t: "card",
        title: card.title,
        text: card.text,
        from: { t: "legacy", card: card.id },
      });
      if (card.id === "00-02") {
        emitUnlock({ t: "objectives", add: ["prologueCenters"] });
        continue;
      }
      for (const unlock of card.unlocks) {
        if (unlock.t === "objectives") {
          scheduledObjectives = scheduledObjectives.filter((id) => !unlock.remove?.includes(id));
          for (const id of unlock.add ?? []) {
            if (!scheduledObjectives.includes(id)) scheduledObjectives.push(id);
            if (!addedAt.has(id)) addedAt.set(id, month);
          }
          emitUnlock(unlock);
          continue;
        }
        if (unlock.t === "required") {
          required = unlock.count;
          continue;
        }
        if (unlock.t === "open") {
          expandSeal(unlock.seal, false, null);
          continue;
        }
        if (unlock.t === "perimeter") {
          const key = sealKey(unlock.seal);
          if (!forcedSet.has(key)) continue;
          forced = true;
          const forcedIdx = openedIndex.get(key) ?? null;
          expandSeal(unlock.seal, true, null);
          for (const penalty of unlock.penalty ?? []) {
            emitUnlock(penalty);
            if (penalty.t === "open") expandSeal(penalty.seal, false, forcedIdx);
          }
          continue;
        }
        emitUnlock(unlock);
      }
    }

    const objectives = scheduledObjectives.filter((id) => {
      if (!destroyOnComplete.has(id)) return true;
      const addedMonth = addedAt.get(id) ?? month;
      return !wasDestroyedBefore(campaign, id, addedMonth, month, months, openedIndex, forcedSet);
    });
    const objectiveNames = objectives
      .map((id) => pack.objectives.find((entry) => entry.id === id)!.name)
      .join(", ");
    for (const entry of briefing) {
      if (entry.t === "unlock" && entry.unlock.t === "objectives") entry.text = objectiveNames;
    }

    summaries.push({
      month,
      name: MONTH_NAMES[month] ?? `Month ${month}`,
      cards,
      briefing,
      objectives,
      required,
      projectedSupplies: pack.numbers.supplyByMonth[month] ?? 0,
      forced,
    });
  }

  return summaries.toReversed();
}
