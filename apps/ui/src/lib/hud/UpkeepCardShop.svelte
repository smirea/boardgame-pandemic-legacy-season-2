<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { pack } from "@repo/game";
  import type { CardId, Color, Command, World } from "@repo/game";
  import { untrack } from "svelte";
  import { CITY_COLOR } from "#lib/board/CityMarker.svelte";
  import InfectionCard from "#lib/cards/InfectionCard.svelte";
  import PlayerCard from "./PlayerCard.svelte";
  import { cardShopOf } from "./upkeepShop.ts";
  import type { CardUpgradeKind, CardUpgradeOffer, UpkeepCardEntry } from "./upkeepShop.ts";
  import { keepViewState as keep } from "@stefan.inc/boardgame-engine/svelte";

  type Props = {
    world: World;
    kind: CardUpgradeKind;
    canSpend: boolean;
    send: (command: Command) => void;
  };

  let { world, kind, canSpend, send }: Props = $props();

  const COLORS: readonly Color[] = ["blue", "yellow", "black", "red"];
  const COLOR_NAME: Record<Color, string> = {
    blue: "Blue",
    yellow: "Yellow",
    black: "Black",
    red: "Red",
  };

  const isCity = $derived(kind === "cityImprovement");
  const sectionId = $derived(isCity ? "cityCards" : "infectionCards");
  const view = $derived(cardShopOf(world, kind));

  let selectedUpgrade = $state<string | null>(null);
  let selectedCard = $state<CardId | null>(null);
  let colorFilter = $state<Color | null>(null);
  let storedOpen = $state(false);

  keep(
    untrack(() => `upkeep-${kind === "cityImprovement" ? "cityCards" : "infectionCards"}`),
    () => ({ selectedUpgrade, selectedCard, colorFilter, storedOpen }),
    (saved) => {
      selectedUpgrade = saved.selectedUpgrade ?? null;
      selectedCard = saved.selectedCard ?? null;
      colorFilter = saved.colorFilter ?? null;
      storedOpen = Boolean(saved.storedOpen);
    },
  );

  const colorFilters = $derived.by(() => {
    const all = [...view.active, ...view.stored];
    return COLORS.flatMap((color) => {
      const active = view.active.filter((entry) => entry.color === color).length;
      const total = all.filter((entry) => entry.color === color).length;
      return total > 0 ? [{ color, active, total }] : [];
    });
  });

  const filteredActive = $derived(
    colorFilter ? view.active.filter((entry) => entry.color === colorFilter) : view.active,
  );
  const filteredStored = $derived(
    colorFilter ? view.stored.filter((entry) => entry.color === colorFilter) : view.stored,
  );
  const storedPlacedCount = $derived(
    view.stored.filter((entry) => entry.boughtIndex !== null).length,
  );
  const allById = $derived(
    new Map<CardId, UpkeepCardEntry>([...view.active, ...view.stored].map((e) => [e.id, e])),
  );

  const armedUpgrade = $derived.by(() => {
    if (!canSpend || !selectedUpgrade) return null;
    const offer = view.upgrades.find((entry) => entry.id === selectedUpgrade);
    return offer && offer.legalCards.size > 0 ? selectedUpgrade : null;
  });
  const armedOffer = $derived(
    armedUpgrade ? (view.upgrades.find((entry) => entry.id === armedUpgrade) ?? null) : null,
  );

  const selectedEntry = $derived.by(() => {
    if (!canSpend || !selectedCard) return null;
    const entry = allById.get(selectedCard) ?? null;
    if (!entry) return null;
    if (colorFilter && entry.color !== colorFilter) return null;
    if (entry.stored && !storedOpen) return null;
    if (entry.boughtIndex === null && entry.legalUpgrades.size === 0) return null;
    return entry;
  });

  $effect(() => {
    if (selectedUpgrade !== null && armedUpgrade === null) selectedUpgrade = null;
  });
  $effect(() => {
    if (selectedCard !== null && selectedEntry === null) selectedCard = null;
  });
  $effect(() => {
    if (colorFilter !== null && !colorFilters.some((entry) => entry.color === colorFilter))
      colorFilter = null;
  });

  const anyBuyable = $derived(view.upgrades.some((offer) => offer.legalCards.size > 0));

  function upgradeName(id: string): string {
    const defs = isCity ? pack.cityImprovements : pack.infectionImprovements;
    return defs.find((entry) => entry.id === id)?.name ?? id;
  }

  function clickUpgrade(offer: CardUpgradeOffer) {
    if (!canSpend) return;
    if (selectedEntry) {
      if (selectedEntry.boughtImprovement === offer.id) {
        if (selectedEntry.canRefund && selectedEntry.boughtIndex !== null) {
          send({ type: "REFUND", index: selectedEntry.boughtIndex });
        }
        return;
      }
      const purchase = offer.legalCards.get(selectedEntry.id);
      if (purchase) {
        send({ type: "PURCHASE", purchase });
        return;
      }
      if (offer.legalCards.size > 0) {
        selectedCard = null;
        selectedUpgrade = offer.id;
      }
      return;
    }
    if (armedUpgrade === offer.id) {
      selectedUpgrade = null;
    } else if (offer.legalCards.size > 0) {
      selectedUpgrade = offer.id;
    }
  }

  function clickCard(entry: UpkeepCardEntry) {
    if (!canSpend) return;
    if (armedOffer) {
      const purchase = armedOffer.legalCards.get(entry.id);
      if (purchase) {
        send({ type: "PURCHASE", purchase });
        return;
      }
      if (entry.boughtImprovement === armedOffer.id && entry.canRefund && entry.boughtIndex !== null) {
        send({ type: "REFUND", index: entry.boughtIndex });
        return;
      }
      if (entry.boughtIndex !== null) {
        selectedUpgrade = null;
        selectedCard = entry.id;
      }
      return;
    }
    if (selectedEntry?.id === entry.id) {
      selectedCard = null;
    } else if (entry.boughtIndex !== null || entry.legalUpgrades.size > 0) {
      selectedCard = entry.id;
    }
  }

  function unsetCard(entry: UpkeepCardEntry) {
    if (!canSpend || !entry.canRefund || entry.boughtIndex === null) return;
    send({ type: "REFUND", index: entry.boughtIndex });
  }

  function cardAriaLabel(
    entry: UpkeepCardEntry,
    state: {
      isSelected: boolean;
      matchesApply: boolean;
      matchesUnset: boolean;
    },
  ): string {
    if (state.matchesApply && armedOffer) return `${entry.cityName} — apply ${armedOffer.name}`;
    if (state.matchesUnset && armedOffer) return `${entry.cityName} — remove ${armedOffer.name}`;
    if (entry.boughtImprovement) {
      const added = `${entry.cityName} — ${upgradeName(entry.boughtImprovement)} (added this upkeep)`;
      return state.isSelected ? `${added}, selected` : added;
    }
    if (entry.permanent && entry.card.improvement) {
      return `${entry.cityName} — ${upgradeName(entry.card.improvement)} (permanent)`;
    }
    if (!entry.hasSlot && entry.slotReason) {
      return `${entry.cityName} — ${entry.slotReason}`;
    }
    return state.isSelected ? `${entry.cityName}, selected` : entry.cityName;
  }
</script>

{#snippet pips(count: number)}
  <span
    class="pips"
    role="img"
    aria-label={`${count} production unit${count === 1 ? "" : "s"}`}
  >
    {#each { length: count }, index (index)}<i></i>{/each}
  </span>
{/snippet}

{#snippet cardGrid(entries: UpkeepCardEntry[], testid: string)}
  <div class="card-grid" class:city={isCity} data-testid={testid}>
    {#each entries as entry (entry.id)}
      {@const isSelected = selectedEntry?.id === entry.id}
      {@const isNew = entry.boughtIndex !== null}
      {@const matchesApply = Boolean(armedOffer && armedOffer.legalCards.has(entry.id))}
      {@const matchesUnset = Boolean(
        armedOffer && entry.boughtImprovement === armedOffer.id && entry.canRefund,
      )}
      {@const selectableIdle = Boolean(
        !armedOffer && canSpend && (isNew || entry.legalUpgrades.size > 0),
      )}
      {@const clickable =
        canSpend &&
        (matchesApply || matchesUnset || selectableIdle || (Boolean(armedOffer) && isNew))}
      {@const dimmed = armedOffer
        ? !matchesApply && !matchesUnset
        : selectedEntry !== null && !isSelected && !isNew}
      {@const ariaLabel = cardAriaLabel(entry, {
        isSelected,
        matchesApply,
        matchesUnset,
      })}
      <div
        class="card-slot"
        class:selected={isSelected}
        class:newly-upgraded={isNew}
        class:eligible={matchesApply}
        class:unsettable={matchesUnset}
        class:clickable
        class:permanent={entry.permanent}
        class:slotless={!entry.hasSlot}
        class:dimmed
        data-card-slot={entry.id}
        data-ping={`upkeep-card:${sectionId}:${entry.id}`}
        {@attach feedback(isCity ? "City card slot" : undefined, () => ({
          card: entry.id,
          city: entry.city,
          improvement: entry.card.improvement,
          thisUpkeep: isNew,
          stored: entry.stored,
          hasSlot: entry.hasSlot,
        }))}
      >
        <div class="card-frame">
          {#if entry.kind === "cityImprovement"}
            <PlayerCard
              card={entry.card}
              label={ariaLabel}
              pressed={isSelected ? true : undefined}
              onclick={clickable ? () => clickCard(entry) : undefined}
            />
          {:else}
            <InfectionCard
              card={entry.card}
              label={ariaLabel}
              pressed={isSelected ? true : undefined}
              onclick={clickable ? () => clickCard(entry) : undefined}
            />
          {/if}
        </div>

        {#if isNew && canSpend && entry.canRefund && entry.boughtImprovement}
          <button
            type="button"
            class="unset-btn"
            aria-label={`Remove ${upgradeName(entry.boughtImprovement)} from ${entry.cityName}`}
            data-testid="card-unset"
            onclick={() => unsetCard(entry)}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2.5 2.5 9.5 9.5M9.5 2.5 2.5 9.5" />
            </svg>
          </button>
        {:else if entry.permanent}
          <span class="badge lock" aria-hidden="true">
            <svg viewBox="0 0 12 12">
              <rect x="2.4" y="5.4" width="7.2" height="5.2" rx="1" />
              <path d="M4 5.4V3.8a2 2 0 0 1 4 0v1.6" />
            </svg>
          </span>
        {/if}

        {#if !entry.hasSlot && entry.slotBadge}
          <span class="badge slotless-tag" aria-hidden="true">{entry.slotBadge}</span>
        {/if}

        {#if matchesApply && armedOffer}
          <span class="hover-cue apply" aria-hidden="true">+ {armedOffer.name}</span>
        {:else if matchesUnset && armedOffer}
          <span class="hover-cue remove" aria-hidden="true">− Remove</span>
        {/if}
      </div>
    {/each}
  </div>
{/snippet}

<div class="workbench" data-testid={`upkeep-${sectionId}`}>
  <div
    class="banner"
    role="group"
    aria-label={isCity ? "City card upgrades" : "Infection card upgrades"}
    data-testid="upgrade-banner"
    {@attach feedback(isCity ? "City upgrades banner" : "Infection upgrades banner", () => ({
      upgrades: view.upgrades.map((u) => ({ id: u.id, left: u.left, placed: u.placed })),
      selectedUpgrade: armedUpgrade,
      selectedCard: selectedEntry?.id ?? null,
    }))}
  >
    {#each view.upgrades as offer (offer.id)}
      {@const appliedToSelected = Boolean(
        selectedEntry && selectedEntry.boughtImprovement === offer.id,
      )}
      {@const canUnsetFromSelected = appliedToSelected && Boolean(selectedEntry?.canRefund)}
      {@const canApplyToSelected = Boolean(
        selectedEntry && offer.legalCards.has(selectedEntry.id),
      )}
      {@const isArmed = armedUpgrade === offer.id}
      {@const canArm = canSpend && offer.legalCards.size > 0}
      {@const clickable = canSpend && (canUnsetFromSelected || canApplyToSelected || canArm)}
      <button
        type="button"
        class="upgrade"
        class:armed={isArmed}
        class:apply={canApplyToSelected}
        class:applied={appliedToSelected}
        class:closed={!clickable}
        disabled={!clickable}
        aria-pressed={isArmed || appliedToSelected}
        data-item={offer.id}
        data-ping={`upkeep-item:${sectionId}:${offer.id}`}
        onclick={() => clickUpgrade(offer)}
      >
        <span class="head">
          <b>{offer.name}</b>
          {#if offer.left > 0}
            <small class="count">×{offer.left}</small>
          {:else}
            <small class="count done">0 left</small>
          {/if}
          {#if offer.placed > 0}
            <small class="placed">{offer.placed} placed</small>
          {/if}
          {@render pips(offer.cost)}
        </span>
        <span class="text">{offer.text}</span>
        {#if canUnsetFromSelected && selectedEntry}
          <span class="cue remove">Applied to {selectedEntry.cityName} · click to remove</span>
        {:else if canApplyToSelected && selectedEntry}
          <span class="cue apply">Apply to {selectedEntry.cityName}</span>
        {:else if isArmed}
          <span class="cue armed">Selected · click a card below</span>
        {:else if offer.reason}
          <span class="cue reason">{offer.reason}</span>
        {/if}
      </button>
    {/each}
  </div>

  <div class="bar">
    <p class="prompt" role="status">
      {#if armedOffer}
        <b>{armedOffer.name}</b> selected — click an open card to apply, or a new {armedOffer.name} card
        to remove.
        <button type="button" class="link-btn" onclick={() => (selectedUpgrade = null)}
          >Cancel</button
        >
      {:else if selectedEntry}
        {#if selectedEntry.boughtImprovement}
          <b>{selectedEntry.cityName}</b> has <b>{upgradeName(selectedEntry.boughtImprovement)}</b>
          (this upkeep).
          {#if selectedEntry.canRefund}
            <button type="button" class="link-btn danger" onclick={() => unsetCard(selectedEntry)}
              >Remove</button
            >
          {/if}
        {:else}
          <b>{selectedEntry.cityName}</b> selected — pick an upgrade above to apply.
        {/if}
        <button type="button" class="link-btn" onclick={() => (selectedCard = null)}>Clear</button>
      {:else if !canSpend}
        {isCity
          ? "An upgrade sticks to a city’s Player card."
          : "An upgrade sticks to a city’s Infection card."}
      {:else if !anyBuyable && view.placedCount > 0}
        All placed or no units left. Click × on any new sticker to remove it.
      {:else if !anyBuyable}
        No upgrades available to place right now.
      {:else}
        Pick an upgrade above, or click a card below.
      {/if}
    </p>

    {#if colorFilters.length > 1}
      <div class="filters" role="group" aria-label="Filter by region colour">
        <button
          type="button"
          class="filter"
          class:on={colorFilter === null}
          aria-pressed={colorFilter === null}
          onclick={() => (colorFilter = null)}
        >
          All <span>{view.active.length}</span>
        </button>
        {#each colorFilters as entry (entry.color)}
          <button
            type="button"
            class="filter"
            class:on={colorFilter === entry.color}
            aria-pressed={colorFilter === entry.color}
            aria-label={`${COLOR_NAME[entry.color]} cards: ${entry.active} in deck`}
            onclick={() => (colorFilter = colorFilter === entry.color ? null : entry.color)}
          >
            <i class="dot" style:background={CITY_COLOR[entry.color]} aria-hidden="true"></i>
            <span>{entry.active}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>

  <div class="scroll">
    <div
      class="deck-group"
      {@attach feedback(isCity ? "City cards grid" : "Infection cards grid", () => ({
        count: filteredActive.length,
        total: view.active.length,
        filter: colorFilter,
        placed: view.placedCount,
      }))}
    >
      {#if filteredActive.length}
        {@render cardGrid(filteredActive, `upkeep-${sectionId}-active`)}
      {:else}
        <p class="empty">
          No {colorFilter ? `${COLOR_NAME[colorFilter].toLowerCase()} ` : ""}cards in the
          {isCity ? " Player" : " Infection"} deck.
        </p>
      {/if}
    </div>

    {#if view.stored.length > 0}
      <section
        class="stored"
        aria-label="Package 6 inoculated cards"
        {@attach feedback("Package 6 cards", () => ({
          count: view.stored.length,
          open: storedOpen,
          placed: storedPlacedCount,
        }))}
      >
        <button
          type="button"
          class="stored-toggle"
          aria-expanded={storedOpen}
          data-testid="toggle-stored-cards"
          data-ping={`upkeep-stored:${sectionId}`}
          onclick={() => (storedOpen = !storedOpen)}
        >
          <svg class="chev" class:open={storedOpen} viewBox="0 0 12 12" aria-hidden="true">
            <path d="M4 2.5 8 6 4 9.5" />
          </svg>
          <b>Package 6 · Inoculated</b>
          <span class="stored-count">
            {colorFilter ? `${filteredStored.length} of ${view.stored.length}` : view.stored.length}
          </span>
          {#if storedPlacedCount > 0}
            <span class="stored-placed">{storedPlacedCount} upgraded</span>
          {/if}
          <small class="stored-note">
            {view.strikesStorage
              ? "Epidemics draw randomly from Package 6"
              : isCity
                ? "Stored out of the Player deck"
                : "Stored out of the Infection deck"}
          </small>
        </button>

        {#if storedOpen}
          {#if filteredStored.length}
            {@render cardGrid(filteredStored, `upkeep-${sectionId}-stored`)}
          {:else}
            <p class="empty">
              No {colorFilter ? `${COLOR_NAME[colorFilter].toLowerCase()} ` : ""}cards stored in
              Package 6.
            </p>
          {/if}
        {/if}
      </section>
    {/if}
  </div>
</div>

<style>
  .workbench {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    gap: 0.45rem;
    min-height: 0;
  }

  .banner {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.45rem;
    flex: none;
    padding: 0.1rem 0.2rem 0.1rem 0.1rem;
  }

  .upgrade {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
    padding: 0.45rem 0.65rem 0.5rem;
    border: 1.5px solid transparent;
    border-left: 4px solid var(--unit);
    border-radius: 3px;
    background: var(--document);
    box-shadow: 0 0.25rem 0.7rem rgb(0 0 0 / 0.32);
    color: var(--slip-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition:
      translate 140ms ease,
      border-color 140ms ease,
      box-shadow 140ms ease,
      opacity 140ms ease;
  }

  .upgrade:hover:not(:disabled) {
    translate: 0 -1px;
    border-color: rgb(232 137 43 / 0.65);
    box-shadow: 0 0.35rem 0.9rem rgb(0 0 0 / 0.42);
  }

  .upgrade.armed,
  .upgrade.apply {
    border-color: var(--unit);
    box-shadow:
      0 0 0 1px var(--unit),
      0 0.35rem 1rem rgb(232 137 43 / 0.24);
  }

  .upgrade.applied {
    border-color: var(--danger);
    border-left-color: var(--danger);
    box-shadow:
      0 0 0 1px rgb(207 91 62 / 0.5),
      0 0.3rem 0.85rem rgb(0 0 0 / 0.38);
  }

  .upgrade.closed {
    border-left-color: rgb(42 32 23 / 0.3);
    opacity: 0.55;
    cursor: default;
  }

  .upgrade .head {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    width: 100%;
  }

  .upgrade .head b {
    font-size: 0.94rem;
    line-height: 1.1;
  }

  .upgrade .head .pips {
    margin-left: auto;
  }

  .count {
    color: var(--slip-muted);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .count.done {
    opacity: 0.75;
  }

  .placed {
    padding: 0.04rem 0.32rem;
    border-radius: 2px;
    background: rgb(232 137 43 / 0.2);
    color: #8c4508;
    font-size: 0.7rem;
    font-weight: 700;
  }

  .upgrade .text {
    font-size: 0.76rem;
    line-height: 1.26;
  }

  .cue {
    margin-top: auto;
    padding-top: 0.14rem;
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.15;
  }

  .cue.armed,
  .cue.apply {
    color: #8f4706;
  }

  .cue.remove {
    color: var(--ink-danger);
  }

  .cue.reason {
    color: var(--slip-muted);
    font-weight: 400;
    font-style: italic;
  }

  .pips {
    display: inline-flex;
    align-items: center;
    gap: 0.18rem;
  }

  .pips i {
    width: 0.58rem;
    height: 0.58rem;
    border-radius: 50%;
    background: var(--unit);
    box-shadow:
      inset 0 -1px 0 rgb(0 0 0 / 0.3),
      0 0 0.25rem rgb(232 137 43 / 0.4);
  }

  .bar {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem 0.8rem;
    padding: 0.15rem 0.25rem 0.25rem 0.1rem;
    border-bottom: 1px solid var(--line);
  }

  .prompt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    margin: 0;
    color: var(--muted);
    font-size: 0.8rem;
  }

  .prompt b {
    color: var(--ink);
  }

  .link-btn {
    padding: 0.06rem 0.42rem;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--wash);
    color: var(--ink);
    font: inherit;
    font-size: 0.74rem;
    cursor: pointer;
  }

  .link-btn:hover {
    border-color: var(--ink);
  }

  .link-btn.danger:hover {
    border-color: var(--danger);
    color: var(--danger);
  }

  .filters {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
    margin-left: auto;
  }

  .filter {
    display: inline-flex;
    align-items: center;
    gap: 0.26rem;
    padding: 0.12rem 0.42rem;
    border: 1px solid transparent;
    border-radius: 3px;
    background: var(--wash);
    color: var(--muted);
    font: inherit;
    font-size: 0.74rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition:
      border-color 120ms ease,
      color 120ms ease,
      background 120ms ease;
  }

  .filter:hover {
    color: var(--ink);
    border-color: var(--line-strong);
  }

  .filter.on {
    border-color: var(--line-strong);
    background: rgb(231 220 198 / 0.12);
    color: var(--ink);
  }

  .filter span {
    font-weight: 600;
  }

  .dot {
    width: 0.52rem;
    height: 0.52rem;
    border-radius: 50%;
  }

  .scroll {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    gap: 0.85rem;
    min-height: 0;
    padding: 0.45rem 0.45rem 0.6rem 0.25rem;
    overflow: auto;
    scrollbar-width: thin;
  }

  .card-grid {
    --card-size: 0.76rem;
    display: grid;
    grid-template-columns: repeat(auto-fill, calc(11 * var(--card-size)));
    gap: 0.6rem 0.55rem;
    align-items: start;
  }

  .card-grid.city {
    --card-size: 0.72rem;
    grid-template-columns: repeat(auto-fill, calc(8.4 * var(--card-size)));
    gap: 0.65rem 0.52rem;
  }

  .card-slot {
    position: relative;
    border-radius: 0.35rem;
    transition:
      translate 140ms ease,
      opacity 140ms ease;
  }

  .card-frame {
    border-radius: 0.34rem;
    transition: box-shadow 140ms ease;
  }

  .card-slot.clickable:hover {
    translate: 0 -2px;
  }

  .card-slot.eligible .card-frame {
    box-shadow: 0 0 0 1.5px rgb(232 137 43 / 0.55);
  }

  .card-slot.eligible:hover .card-frame,
  .card-slot.selected .card-frame {
    box-shadow:
      0 0 0 2px var(--unit),
      0 0.35rem 0.9rem rgb(232 137 43 / 0.28);
  }

  .card-slot.selected {
    translate: 0 -3px;
  }

  .card-slot.newly-upgraded .card-frame {
    box-shadow: 0 0 0 2px var(--unit);
  }

  .card-slot.newly-upgraded.unsettable:hover .card-frame {
    box-shadow:
      0 0 0 2px var(--danger),
      0 0.3rem 0.8rem rgb(207 91 62 / 0.28);
  }

  .card-slot.permanent {
    opacity: 0.82;
  }

  .card-slot.slotless {
    opacity: 0.68;
  }

  .card-slot.dimmed {
    opacity: 0.42;
  }

  .card-slot.dimmed.slotless {
    opacity: 0.36;
  }

  .unset-btn {
    position: absolute;
    top: -0.34rem;
    right: -0.34rem;
    z-index: 4;
    display: grid;
    place-items: center;
    width: 1.25rem;
    height: 1.25rem;
    padding: 0;
    border: 1.5px solid var(--unit);
    border-radius: 50%;
    background: var(--panel-solid);
    color: var(--ink);
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.6);
    cursor: pointer;
    transition:
      background 120ms ease,
      border-color 120ms ease,
      transform 120ms ease;
  }

  .unset-btn:hover {
    border-color: var(--danger);
    background: var(--danger);
    color: #fff;
    transform: scale(1.08);
  }

  .unset-btn svg {
    width: 0.62rem;
    height: 0.62rem;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  .badge {
    position: absolute;
    z-index: 3;
    pointer-events: none;
  }

  .badge.lock {
    top: 0.22rem;
    right: 0.22rem;
    display: grid;
    place-items: center;
    width: 1.05rem;
    height: 1.05rem;
    border: 1px solid rgb(231 220 198 / 0.24);
    border-radius: 50%;
    background: rgb(20 16 12 / 0.84);
    color: var(--muted);
  }

  .badge.lock svg {
    width: 0.62rem;
    height: 0.62rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .badge.slotless-tag {
    left: 50%;
    bottom: 0.32rem;
    translate: -50% 0;
    padding: 0.08rem 0.36rem;
    border: 1px solid rgb(231 220 198 / 0.25);
    border-radius: 2px;
    background: rgb(20 16 12 / 0.88);
    color: var(--ink);
    font-size: 0.62rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  .hover-cue {
    position: absolute;
    left: 50%;
    top: -0.45rem;
    z-index: 4;
    translate: -50% 0;
    padding: 0.06rem 0.4rem;
    border-radius: 2px;
    font-size: 0.66rem;
    font-weight: 700;
    white-space: nowrap;
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.55);
    opacity: 0;
    pointer-events: none;
    transition: opacity 120ms ease;
  }

  .hover-cue.apply {
    background: var(--unit);
    color: #1f1408;
  }

  .hover-cue.remove {
    background: var(--danger);
    color: #fff;
  }

  .card-slot:is(:hover, :focus-within) .hover-cue {
    opacity: 1;
  }

  .empty {
    margin: 0.4rem 0;
    color: var(--muted);
    font-size: 0.82rem;
    font-style: italic;
  }

  .stored {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--line);
  }

  .stored-toggle {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    width: 100%;
    padding: 0.35rem 0.55rem;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: var(--wash);
    color: var(--ink);
    font: inherit;
    font-size: 0.82rem;
    text-align: left;
    cursor: pointer;
    transition:
      border-color 130ms ease,
      background 130ms ease;
  }

  .stored-toggle:hover {
    border-color: var(--line-strong);
    background: rgb(231 220 198 / 0.08);
  }

  .chev {
    flex: none;
    width: 0.72rem;
    height: 0.72rem;
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 150ms ease;
  }

  .chev.open {
    transform: rotate(90deg);
  }

  .stored-count {
    padding: 0.03rem 0.36rem;
    border-radius: 2px;
    background: rgb(231 220 198 / 0.1);
    color: var(--ink);
    font-size: 0.74rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .stored-placed {
    padding: 0.03rem 0.36rem;
    border-radius: 2px;
    background: rgb(232 137 43 / 0.22);
    color: var(--unit);
    font-size: 0.72rem;
    font-weight: 700;
  }

  .stored-note {
    margin-left: auto;
    color: var(--muted);
    font-size: 0.76rem;
  }
</style>
