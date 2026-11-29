import {
  grid,
  hasCityImprovementSlot,
  hasInfectionImprovementSlot,
  legalPurchases,
  pack,
  purchaseCost,
  reject,
} from "@repo/game";
import type {
  CardId,
  CharacterId,
  CityId,
  Color,
  InfectionCard,
  PlayerCard,
  Purchase,
  StructureKind,
  World,
} from "@repo/game";
import { regionOf, sortHand, sortInfection } from "./handOrder.ts";
import { cityName } from "./labels.svelte.ts";

export type ShopTarget = {
  key: string;
  label: string;
  /** What the target is now, beside its name: a population, or the card's colour. */
  city: CityId | null;
  character: CharacterId | null;
  purchase: Purchase;
};

/** One thing for sale: an ability, an upgrade, a population step. Its targets are where the engine lets it go now. */
export type ShopItem = {
  key: string;
  name: string;
  text: string;
  cost: number;
  /** How many of it are left to buy, when the box holds a limited number. */
  left: number | null;
  targets: ShopTarget[];
  /** Why nothing can be bought, when no target is legal. */
  reason: string | null;
};

export type SectionId =
  | "abilities"
  | "cityCards"
  | "infectionCards"
  | "population"
  | "restore"
  | "permanent";
export type ShopSection = {
  id: SectionId;
  title: string;
  blurb: string;
  items: ShopItem[];
  /** Purchases made in this section during the current upkeep step. */
  placed: number;
};

export type CardUpgradeKind = "cityImprovement" | "infectionImprovement";

export type CardUpgradeOffer = {
  id: string;
  name: string;
  text: string;
  cost: number;
  left: number;
  placed: number;
  /** Legal purchases keyed by card id, straight from `legalPurchases(world)`. */
  legalCards: Map<CardId, Purchase>;
  reason: string | null;
};

type CardEntryBase = {
  id: CardId;
  city: CityId;
  cityName: string;
  color: Color | "haven";
  stored: boolean;
  /** Index in `upkeep.bought` when this card's upgrade was bought during the current upkeep. */
  boughtIndex: number | null;
  boughtImprovement: string | null;
  canRefund: boolean;
  refundReason: string | null;
  /** Permanent upgrade already on the card from an earlier game. */
  permanent: boolean;
  hasSlot: boolean;
  slotBadge: string | null;
  slotReason: string | null;
  /** Legal upgrade purchases for this card, keyed by improvement id. */
  legalUpgrades: Map<string, Purchase>;
};

export type CityCardShopEntry = CardEntryBase & {
  kind: "cityImprovement";
  card: Extract<PlayerCard, { kind: "city" }>;
};

export type InfectionCardShopEntry = CardEntryBase & {
  kind: "infectionImprovement";
  card: Extract<InfectionCard, { kind: "city" }>;
};

export type UpkeepCardEntry = CityCardShopEntry | InfectionCardShopEntry;

export type CardShopView = {
  kind: CardUpgradeKind;
  upgrades: CardUpgradeOffer[];
  active: UpkeepCardEntry[];
  stored: UpkeepCardEntry[];
  strikesStorage: boolean;
  placedCount: number;
};

export type UpkeepResource = {
  key: string;
  section: SectionId;
  glyph: "center" | "tower" | "shelter" | "card" | "infection" | "ability";
  color?: string;
  label: string;
  left: number;
  bought: number;
  detail: string;
  ariaLabel: string;
};

export type UpkeepResources = {
  permanent: UpkeepResource[];
  upgrades: UpkeepResource[];
};

const STRUCTURE = { center: "supply center", tower: "tower", shelter: "shelter" } as const;
const STRUCTURES: readonly StructureKind[] = ["center", "tower", "shelter"];
const STRUCTURE_LABEL: Record<StructureKind, { one: string; many: string }> = {
  center: { one: "Center", many: "Centers" },
  tower: { one: "Tower", many: "Towers" },
  shelter: { one: "Shelter", many: "Shelters" },
};

function byKey(purchase: Purchase): string {
  switch (purchase.t) {
    case "ability":
      return `ability:${purchase.ability}:${purchase.character}:${purchase.slot}`;
    case "cityImprovement":
      return `cityImprovement:${purchase.improvement}:${purchase.card}`;
    case "infectionImprovement":
      return `infectionImprovement:${purchase.improvement}:${purchase.card}`;
    case "population":
      return `population:${purchase.city}:${purchase.steps}`;
    case "restore":
      return `restore:${purchase.city}`;
    case "permanent":
      return `permanent:${purchase.structure}:${purchase.city}`;
  }
}

const count = <T>(list: readonly T[], value: T) => list.filter((entry) => entry === value).length;

/** The short name of what a purchase buys, for the list of allocations. */
export function purchaseName(purchase: Purchase): string {
  switch (purchase.t) {
    case "ability":
      return pack.abilities.find((entry) => entry.id === purchase.ability)!.name;
    case "cityImprovement":
      return pack.cityImprovements.find((entry) => entry.id === purchase.improvement)!.name;
    case "infectionImprovement":
      return pack.infectionImprovements.find((entry) => entry.id === purchase.improvement)!.name;
    case "population":
      return `Population +${purchase.steps}`;
    case "restore":
      return "Restored";
    case "permanent":
      return `Permanent ${STRUCTURE[purchase.structure]}`;
  }
}

/** Where a purchase went, for the list of allocations. */
export function purchaseTarget(world: World, purchase: Purchase): string {
  switch (purchase.t) {
    case "ability":
      return world.campaign.characters[purchase.character]!.name;
    case "cityImprovement": {
      const card = world.campaign.playerCards[purchase.card];
      return card?.kind === "city" ? `${cityName(card.city)} City card` : "City card";
    }
    case "infectionImprovement": {
      const card = world.campaign.infectionCards[purchase.card];
      return card?.kind === "city" ? `${cityName(card.city)} Infection card` : "Infection card";
    }
    case "population":
    case "restore":
    case "permanent":
      return cityName(purchase.city);
  }
}

/**
 * Everything the spending step can buy, grouped the way the box keeps it. Legality comes from the engine: every target
 * is a purchase `legalPurchases` lists, and an item with none says why through `reject`.
 */
export function shopOf(world: World): ShopSection[] {
  const { campaign } = world;
  const bought = world.game?.upkeep?.bought ?? [];
  const legal = legalPurchases(world);
  const budget = world.game?.upkeep?.units ?? 0;
  const why = (probe: Purchase | null, cost: number) => {
    if (probe) return reject(world, "upkeep", { type: "PURCHASE", purchase: probe }) ?? null;
    return cost > budget ? "Not enough production units" : "Nothing can take it now";
  };
  const item = (
    key: string,
    name: string,
    text: string,
    cost: number,
    left: number | null,
    targets: ShopTarget[],
    probe: Purchase | null,
  ): ShopItem => ({
    key,
    name,
    text,
    cost,
    left,
    targets,
    reason: targets.length ? null : why(probe, cost),
  });

  const living = Object.values(campaign.characters).filter(
    (character) => !character.dead && !character.worker,
  );
  const boughtAbilities = bought.flatMap((entry) =>
    entry.purchase.t === "ability" ? [entry.purchase.ability] : [],
  );
  const abilities = pack.abilities
    .filter(
      (def) =>
        campaign.abilitiesForSale.includes(def.id) || boughtAbilities.includes(def.id),
    )
    .map((def) => {
      const left = count(campaign.abilitiesForSale, def.id);
      const targets = living.flatMap((character): ShopTarget[] => {
        const purchase = legal.find(
          (entry) =>
            entry.t === "ability" && entry.ability === def.id && entry.character === character.id,
        );
        return purchase
          ? [
              {
                key: byKey(purchase),
                label: character.name,
                city: null,
                character: character.id,
                purchase,
              },
            ]
          : [];
      });
      const slot = living[0]?.slots.indexOf(null) ?? -1;
      const probe: Purchase | null =
        living[0] && slot >= 0
          ? { t: "ability", ability: def.id, character: living[0].id, slot }
          : null;
      const built = item(def.id, def.name, def.text, def.cost, left, targets, probe);
      if (!built.targets.length && left === 0) built.reason = "All placed";
      return built;
    });

  const cardItems = (kind: CardUpgradeKind) => {
    const forSale: readonly string[] =
      kind === "cityImprovement"
        ? campaign.cityImprovementsForSale
        : campaign.infectionImprovementsForSale;
    const defs = kind === "cityImprovement" ? pack.cityImprovements : pack.infectionImprovements;
    const cards = kind === "cityImprovement" ? campaign.playerCards : campaign.infectionCards;
    const boughtIds = bought.flatMap((entry) =>
      entry.purchase.t === kind ? [entry.purchase.improvement] : [],
    );
    return defs
      .filter((def) => forSale.includes(def.id) || boughtIds.includes(def.id))
      .map((def) => {
        const left = count(forSale, def.id);
        const seen = new Set<CityId>();
        const targets: ShopTarget[] = [];
        for (const purchase of legal) {
          if (purchase.t !== kind || purchase.improvement !== def.id) continue;
          const card = cards[purchase.card];
          if (card?.kind !== "city" || seen.has(card.city)) continue;
          seen.add(card.city);
          targets.push({
            key: byKey(purchase),
            label: cityName(card.city),
            city: card.city,
            character: null,
            purchase,
          });
        }
        const built = item(
          def.id,
          def.name,
          def.text,
          def.cost,
          left,
          targets.toSorted((a, b) => a.label.localeCompare(b.label)),
          null,
        );
        if (!built.targets.length && left === 0) built.reason = "All placed";
        return built;
      });
  };

  const cities = (t: "population" | "restore") =>
    legal
      .filter((purchase) => purchase.t === t)
      .map((purchase): ShopTarget => ({
        key: byKey(purchase),
        label: cityName((purchase as { city: CityId }).city),
        city: (purchase as { city: CityId }).city,
        character: null,
        purchase,
      }))
      .toSorted((a, b) => a.label.localeCompare(b.label));

  const population = item(
    "population",
    "Population +1",
    "Raise a location by one, up to 8. A forsaken city is restored first.",
    purchaseCost({ t: "population", city: pack.cities[0]!.id, steps: 1 }),
    null,
    cities("population"),
    null,
  );
  const forsaken = pack.cities.some(
    (city) =>
      city.kind === "city" &&
      campaign.locations[city.id]?.revealed &&
      campaign.locations[city.id]!.population === 0,
  );
  const restore = item(
    "restore",
    "Restore a forsaken city",
    "Back to population 1. It stays infested.",
    purchaseCost({ t: "restore", city: pack.cities[0]!.id }),
    null,
    cities("restore"),
    null,
  );
  if (!restore.targets.length && !forsaken) restore.reason = "No city is forsaken";

  const boughtPermanent = bought.flatMap((entry) =>
    entry.purchase.t === "permanent" ? [entry.purchase.structure] : [],
  );
  const permanent = STRUCTURES.filter(
    (structure) =>
      campaign.permanentForSale.includes(structure) || boughtPermanent.includes(structure),
  ).map((structure) => {
    const left = count(campaign.permanentForSale, structure);
    const targets = legal
      .filter((purchase) => purchase.t === "permanent" && purchase.structure === structure)
      .map((purchase): ShopTarget => ({
        key: byKey(purchase),
        label: cityName((purchase as { city: CityId }).city),
        city: (purchase as { city: CityId }).city,
        character: null,
        purchase,
      }))
      .toSorted((a, b) => a.label.localeCompare(b.label));
    const cost = pack.numbers.costs.permanent[structure];
    const shop = item(
      structure,
      `Permanent ${STRUCTURE[structure]}`,
      "Stands at the start of every later game.",
      cost,
      left,
      targets,
      null,
    );
    if (!shop.targets.length) {
      if (left === 0) shop.reason = "All placed";
      else if (cost <= budget)
        shop.reason = `No ${STRUCTURE[structure]} standing can be made permanent`;
    }
    return shop;
  });

  const placedOf = (t: Purchase["t"]) => bought.filter((entry) => entry.purchase.t === t).length;

  const sections: ShopSection[] = [
    {
      id: "abilities",
      title: "Abilities",
      blurb: "An ability fills an empty slot on a character card.",
      items: abilities,
      placed: placedOf("ability"),
    },
    {
      id: "cityCards",
      title: "City cards",
      blurb: "An upgrade sticks to a city’s Player card.",
      items: cardItems("cityImprovement"),
      placed: placedOf("cityImprovement"),
    },
    {
      id: "infectionCards",
      title: "Infection cards",
      blurb: "An upgrade sticks to a city’s Infection card.",
      items: cardItems("infectionImprovement"),
      placed: placedOf("infectionImprovement"),
    },
    {
      id: "population",
      title: "Population",
      blurb: "Grow a location on the grid.",
      items: [population],
      placed: placedOf("population"),
    },
    {
      id: "restore",
      title: "Forsaken cities",
      blurb: "Bring a city at 0 back.",
      items: [restore],
      placed: placedOf("restore"),
    },
    {
      id: "permanent",
      title: "Permanent structures",
      blurb: "A structure standing now stays for every later game.",
      items: permanent,
      placed: placedOf("permanent"),
    },
  ];
  return sections.filter((section) => section.items.length > 0);
}

/**
 * Full card-upgrade workbench data for City cards or Infection cards: the available (and this-upkeep placed) upgrades
 * in stable pack order, plus every on-grid city card separated into active deck vs Package 6 inoculated storage.
 * Purchase and refund legality come straight from `legalPurchases` and `reject`.
 */
export function cardShopOf(world: World, kind: CardUpgradeKind): CardShopView {
  const { campaign } = world;
  const bought = world.game?.upkeep?.bought ?? [];
  const budget = world.game?.upkeep?.units ?? 0;
  const onGrid = grid(campaign);
  const legal = legalPurchases(world);

  const boughtByCard = new Map<
    CardId,
    { index: number; improvement: string; canRefund: boolean; refundReason: string | null }
  >();
  const placedByUpgrade = new Map<string, number>();
  for (const [index, entry] of bought.entries()) {
    if (entry.purchase.t !== kind) continue;
    const refundReason = reject(world, "upkeep", { type: "REFUND", index });
    boughtByCard.set(entry.purchase.card, {
      index,
      improvement: entry.purchase.improvement,
      canRefund: refundReason === null,
      refundReason,
    });
    placedByUpgrade.set(
      entry.purchase.improvement,
      (placedByUpgrade.get(entry.purchase.improvement) ?? 0) + 1,
    );
  }

  const legalByUpgrade = new Map<string, Map<CardId, Purchase>>();
  const legalByCard = new Map<CardId, Map<string, Purchase>>();
  for (const purchase of legal) {
    if (purchase.t !== kind) continue;
    let forUpgrade = legalByUpgrade.get(purchase.improvement);
    if (!forUpgrade) legalByUpgrade.set(purchase.improvement, (forUpgrade = new Map()));
    forUpgrade.set(purchase.card, purchase);
    let forCard = legalByCard.get(purchase.card);
    if (!forCard) legalByCard.set(purchase.card, (forCard = new Map()));
    forCard.set(purchase.improvement, purchase);
  }

  const storedSet = new Set<CardId>(
    kind === "cityImprovement" ? campaign.stored.player : campaign.stored.infection,
  );

  let active: UpkeepCardEntry[];
  let stored: UpkeepCardEntry[];
  let openProbeCard: CardId | null = null;

  if (kind === "cityImprovement") {
    const cityCards = Object.values(campaign.playerCards).filter(
      (card): card is Extract<PlayerCard, { kind: "city" }> =>
        card.kind === "city" && onGrid.has(card.city),
    );
    const toEntry = (
      card: Extract<PlayerCard, { kind: "city" }>,
      isStored: boolean,
    ): CityCardShopEntry => {
      const boughtInfo = boughtByCard.get(card.id) ?? null;
      const hasSlot = hasCityImprovementSlot(card);
      const name = cityName(card.city);
      if (hasSlot && card.improvement === null && !openProbeCard) openProbeCard = card.id;
      const slotBadge = hasSlot
        ? null
        : card.search.length > 0
          ? card.companion
            ? "No upgrade slot"
            : "Search · no slot"
          : "Cannot upgrade";
      const slotReason = hasSlot
        ? null
        : card.search.length > 0
          ? "Search cards have no improvement slot"
          : `${name} cannot be improved`;
      return {
        kind: "cityImprovement",
        id: card.id,
        card,
        city: card.city,
        cityName: name,
        color: regionOf(card.city),
        stored: isStored,
        boughtIndex: boughtInfo?.index ?? null,
        boughtImprovement: boughtInfo?.improvement ?? null,
        canRefund: boughtInfo?.canRefund ?? false,
        refundReason: boughtInfo?.refundReason ?? null,
        permanent: card.improvement !== null && boughtInfo === null,
        hasSlot,
        slotBadge,
        slotReason,
        legalUpgrades: legalByCard.get(card.id) ?? new Map(),
      };
    };
    const sortCity = (list: Extract<PlayerCard, { kind: "city" }>[]) =>
      sortHand(list, (card) => (card.kind === "city" ? cityName(card.city) : "")) as Extract<
        PlayerCard,
        { kind: "city" }
      >[];
    active = sortCity(cityCards.filter((card) => !storedSet.has(card.id))).map((card) =>
      toEntry(card, false),
    );
    stored = sortCity(cityCards.filter((card) => storedSet.has(card.id))).map((card) =>
      toEntry(card, true),
    );
  } else {
    const infCards = Object.values(campaign.infectionCards).filter(
      (card): card is Extract<InfectionCard, { kind: "city" }> =>
        card.kind === "city" && onGrid.has(card.city),
    );
    const toEntry = (
      card: Extract<InfectionCard, { kind: "city" }>,
      isStored: boolean,
    ): InfectionCardShopEntry => {
      const boughtInfo = boughtByCard.get(card.id) ?? null;
      const hasSlot = hasInfectionImprovementSlot(card);
      const name = cityName(card.city);
      if (hasSlot && card.improvement === null && !openProbeCard) openProbeCard = card.id;
      return {
        kind: "infectionImprovement",
        id: card.id,
        card,
        city: card.city,
        cityName: name,
        color: regionOf(card.city),
        stored: isStored,
        boughtIndex: boughtInfo?.index ?? null,
        boughtImprovement: boughtInfo?.improvement ?? null,
        canRefund: boughtInfo?.canRefund ?? false,
        refundReason: boughtInfo?.refundReason ?? null,
        permanent: card.improvement !== null && boughtInfo === null,
        hasSlot,
        slotBadge: hasSlot ? null : "Cannot upgrade",
        slotReason: hasSlot ? null : `${name} cannot be improved`,
        legalUpgrades: legalByCard.get(card.id) ?? new Map(),
      };
    };
    const sortInf = (list: Extract<InfectionCard, { kind: "city" }>[]) =>
      sortInfection(list, (card) => (card.kind === "city" ? cityName(card.city) : "")) as Extract<
        InfectionCard,
        { kind: "city" }
      >[];
    active = sortInf(infCards.filter((card) => !storedSet.has(card.id))).map((card) =>
      toEntry(card, false),
    );
    stored = sortInf(infCards.filter((card) => storedSet.has(card.id))).map((card) =>
      toEntry(card, true),
    );
  }

  const forSale: readonly string[] =
    kind === "cityImprovement"
      ? campaign.cityImprovementsForSale
      : campaign.infectionImprovementsForSale;
  const defs = kind === "cityImprovement" ? pack.cityImprovements : pack.infectionImprovements;
  const upgrades: CardUpgradeOffer[] = defs
    .filter((def) => forSale.includes(def.id) || placedByUpgrade.has(def.id))
    .map((def) => {
      const left = count(forSale, def.id);
      const placed = placedByUpgrade.get(def.id) ?? 0;
      const legalCards = legalByUpgrade.get(def.id) ?? new Map();
      let reason: string | null = null;
      if (legalCards.size === 0) {
        if (left === 0) {
          reason = placed > 0 ? "All placed" : "None left";
        } else if (openProbeCard) {
          const probe =
            kind === "cityImprovement"
              ? ({
                  t: "cityImprovement",
                  improvement: def.id as (typeof pack.cityImprovements)[number]["id"],
                  card: openProbeCard,
                } as const)
              : ({
                  t: "infectionImprovement",
                  improvement: def.id as (typeof pack.infectionImprovements)[number]["id"],
                  card: openProbeCard,
                } as const);
          reason =
            reject(world, "upkeep", { type: "PURCHASE", purchase: probe }) ??
            (def.cost > budget ? "Not enough production units" : "No eligible card");
        } else {
          reason = def.cost > budget ? "Not enough production units" : "No eligible card";
        }
      }
      return {
        id: def.id,
        name: def.name,
        text: def.text,
        cost: def.cost,
        left,
        placed,
        legalCards,
        reason,
      };
    });

  return {
    kind,
    upgrades,
    active,
    stored,
    strikesStorage:
      kind === "infectionImprovement" && campaign.rules.includes("epidemicFromStorage"),
    placedCount: boughtByCard.size,
  };
}

function listBreakdown<T extends { id: string; name: string; cost: number }>(
  defs: readonly T[],
  forSale: readonly string[],
): string {
  const parts = defs.flatMap((def) => {
    const qty = count(forSale, def.id);
    if (!qty) return [];
    const copy = qty > 1 ? ` ×${qty}` : "";
    const unit = def.cost === 1 ? "unit" : "units";
    return [`${def.name}${copy} (${def.cost} ${unit})`];
  });
  return parts.length ? parts.join(" · ") : "All placed this upkeep";
}

/** Finite campaign sticker pools shown in the Upkeep header whenever unlocked and available (or just spent this upkeep). */
export function upkeepResources(world: World): UpkeepResources {
  const { campaign, game } = world;
  const bought = game?.upkeep?.bought ?? [];

  const permanent: UpkeepResource[] = [];
  for (const structure of STRUCTURES) {
    const left = count(campaign.permanentForSale, structure);
    const boughtCount = bought.filter(
      (entry) => entry.purchase.t === "permanent" && entry.purchase.structure === structure,
    ).length;
    if (left === 0 && boughtCount === 0) continue;
    const onMap = Object.values(campaign.locations).filter((loc) =>
      loc.permanent.includes(structure),
    ).length;
    const standingReady = game
      ? Object.entries(game.locations).filter(
          ([city, loc]) =>
            loc[structure] && !campaign.locations[city as CityId]?.permanent.includes(structure),
        ).length
      : 0;
    const cost = pack.numbers.costs.permanent[structure];
    const full = STRUCTURE[structure];
    const parts = [
      left > 0
        ? `${left} permanent ${full} sticker${left === 1 ? "" : "s"} left (${cost} units${left === 1 ? "" : " each"})`
        : `All permanent ${full} stickers placed`,
      `${onMap} permanent on map`,
      ...(standingReady > 0 ? [`${standingReady} standing ready`] : []),
    ];
    permanent.push({
      key: `permanent:${structure}`,
      section: "permanent",
      glyph: structure,
      label: left === 1 ? STRUCTURE_LABEL[structure].one : STRUCTURE_LABEL[structure].many,
      left,
      bought: boughtCount,
      detail: parts.join(" · "),
      ariaLabel: `Permanent ${full} stickers: ${left} left`,
    });
  }

  const upgrades: UpkeepResource[] = [];
  const abilitiesLeft = campaign.abilitiesForSale.length;
  const abilitiesBought = bought.filter((entry) => entry.purchase.t === "ability").length;
  if (abilitiesLeft > 0 || abilitiesBought > 0) {
    upgrades.push({
      key: "abilities",
      section: "abilities",
      glyph: "ability",
      label: abilitiesLeft === 1 ? "Ability" : "Abilities",
      left: abilitiesLeft,
      bought: abilitiesBought,
      detail: listBreakdown(pack.abilities, campaign.abilitiesForSale),
      ariaLabel: `Character ability stickers: ${abilitiesLeft} left`,
    });
  }

  const cityLeft = campaign.cityImprovementsForSale.length;
  const cityBought = bought.filter((entry) => entry.purchase.t === "cityImprovement").length;
  if (cityLeft > 0 || cityBought > 0) {
    upgrades.push({
      key: "cityCards",
      section: "cityCards",
      glyph: "card",
      color: "#c99b4a",
      label: "City",
      left: cityLeft,
      bought: cityBought,
      detail: listBreakdown(pack.cityImprovements, campaign.cityImprovementsForSale),
      ariaLabel: `City card upgrades: ${cityLeft} left`,
    });
  }

  const infLeft = campaign.infectionImprovementsForSale.length;
  const infBought = bought.filter((entry) => entry.purchase.t === "infectionImprovement").length;
  if (infLeft > 0 || infBought > 0) {
    upgrades.push({
      key: "infectionCards",
      section: "infectionCards",
      glyph: "infection",
      color: "#93b236",
      label: "Infection",
      left: infLeft,
      bought: infBought,
      detail: listBreakdown(pack.infectionImprovements, campaign.infectionImprovementsForSale),
      ariaLabel: `Infection card upgrades: ${infLeft} left`,
    });
  }

  return { permanent, upgrades };
}
