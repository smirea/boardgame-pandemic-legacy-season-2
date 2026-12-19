<script lang="ts" module>
  import type { AbilityId, CharacterId } from "@repo/game";

  export type AbilityTarget = {
    key: string;
    character: CharacterId;
    slot: number;
    coversScar: boolean;
    scarName?: string;
    ping?: string;
    apply: () => void;
  };

  export type AbilityOffer = {
    id: AbilityId;
    name: string;
    text: string;
    cost: number;
    left: number | null;
    targets: readonly AbilityTarget[];
    reason: string | null;
    ping?: string;
    pingFallback?: string;
  };

  export type CharacterPlace = {
    place: "empty" | number;
    coversScar: boolean;
    scarName?: string;
  };
</script>

<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { Campaign, Character } from "@repo/game";
  import type { Snippet } from "svelte";
  import { flip } from "svelte/animate";
  import { fly } from "svelte/transition";
  import CharacterSheet from "./characters/CharacterSheet.svelte";

  type Props = {
    campaign: Campaign;
    characters: readonly Character[];
    offers: readonly AbilityOffer[];
    canAct: boolean;
    characterColor: (id: CharacterId) => string | null;
    refusalFor: (ability: AbilityId, character: Character) => string | null;
    idleTag?: (
      character: Character,
      places: readonly CharacterPlace[],
    ) => { text: string; tone: "played" | "muted" } | null;
    heading?: string;
    emptyText?: string;
    testid?: string;
    feedbackLabel?: string;
    extraCard?: Snippet;
    hasExtraCard?: boolean;
    slotUndo?: (character: CharacterId) => (slot: number) => (() => void) | null;
    onrenameCharacter?: (character: CharacterId, name: string) => void;
  };

  let {
    campaign,
    characters,
    offers,
    canAct,
    characterColor,
    refusalFor,
    idleTag,
    heading = "Upgrades",
    emptyText = "No abilities left for sale.",
    testid = "ability-upgrades",
    feedbackLabel = "Ability upgrades",
    extraCard,
    hasExtraCard = false,
    slotUndo,
    onrenameCharacter,
  }: Props = $props();

  const RATIO = 1.2;
  const GAP = 12;
  const MIN_HEIGHT = 185;
  let roster = $state<HTMLElement>();
  let room = $state({ width: 0, height: 0 });
  $effect(() => {
    const element = roster;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      room = { width, height };
    });
    observer.observe(element);
    return () => observer.disconnect();
  });
  const totalCards = $derived(characters.length + (hasExtraCard ? 1 : 0));
  const grid = $derived.by(() => {
    const availW = Math.max(0, room.width - 12);
    const availH = Math.max(0, room.height - 12);
    if (availW < 420) {
      const width = Math.max(220, Math.floor(availW));
      return { width, height: Math.floor(width / RATIO), cols: 1 };
    }
    let bestCols = 1;
    let bestH = 0;
    const maxCols = Math.max(
      1,
      Math.min(totalCards, Math.floor((availW + GAP) / (MIN_HEIGHT * RATIO + GAP))),
    );
    for (let cols = 1; cols <= maxCols; cols++) {
      const rows = Math.ceil(totalCards / cols);
      const height = Math.min(
        (availH - GAP * (rows - 1)) / rows,
        (availW - GAP * (cols - 1)) / cols / RATIO,
      );
      if (height > bestH) [bestCols, bestH] = [cols, height];
    }
    if (bestH < MIN_HEIGHT) {
      const cols = Math.max(1, Math.min(totalCards, maxCols));
      const width = Math.floor((availW - GAP * (cols - 1)) / cols);
      return { width, height: Math.max(MIN_HEIGHT, Math.floor(width / RATIO)), cols };
    }
    const height = Math.floor(bestH);
    return { width: Math.floor(height * RATIO), height, cols: bestCols };
  });

  type SelectedPlace = {
    character: CharacterId;
    /** `"empty"` for any open empty slot, a slot index for a scar, or `null` when only the character is picked. */
    place: "empty" | number | null;
  };

  let selectedAbility = $state<AbilityId | null>(null);
  let selectedPlace = $state<SelectedPlace | null>(null);

  /** Distinct legal target places on each character across all offers (multiple empty slots collapse into `"empty"`). */
  const placesByCharacter = $derived.by(() => {
    const map = new Map<CharacterId, CharacterPlace[]>();
    for (const offer of offers) {
      for (const target of offer.targets) {
        let list = map.get(target.character);
        if (!list) map.set(target.character, (list = []));
        const place: "empty" | number = target.coversScar ? target.slot : "empty";
        if (!list.some((entry) => entry.place === place)) {
          list.push({ place, coversScar: target.coversScar, scarName: target.scarName });
        }
      }
    }
    return map;
  });

  const activeAbility = $derived(
    selectedAbility
      ? (offers.find((offer) => offer.id === selectedAbility && offer.targets.length > 0) ?? null)
      : null,
  );
  $effect(() => {
    if (selectedAbility && !activeAbility) selectedAbility = null;
  });

  const activePlace = $derived.by(() => {
    if (!selectedPlace) return null;
    const character = characters.find((entry) => entry.id === selectedPlace!.character);
    if (!character) return null;
    const places = placesByCharacter.get(character.id) ?? [];
    if (!places.length) return null;
    if (selectedPlace.place !== null) {
      const matched = places.find((entry) => entry.place === selectedPlace!.place);
      if (!matched) return null;
      return { character, place: matched.place, scarName: matched.scarName ?? null };
    }
    return { character, place: null, scarName: null };
  });
  $effect(() => {
    if (selectedPlace && !activePlace) selectedPlace = null;
  });

  export function selectCharacter(id: CharacterId) {
    if (activeAbility) return;
    const places = placesByCharacter.get(id) ?? [];
    selectedPlace = {
      character: id,
      place: places.length === 1 ? places[0]!.place : places.length > 1 ? null : "empty",
    };
  }

  /** Legal targets of `offer` on `character`, collapsing multiple empty slots into the first legal empty slot. */
  function targetsFor(
    offer: AbilityOffer,
    character: CharacterId,
    place: "empty" | number | null,
  ): AbilityTarget[] {
    let sawEmpty = false;
    const out: AbilityTarget[] = [];
    for (const target of offer.targets) {
      if (target.character !== character) continue;
      if (place === "empty" && target.coversScar) continue;
      if (typeof place === "number" && (!target.coversScar || target.slot !== place)) continue;
      if (!target.coversScar) {
        if (sawEmpty) continue;
        sawEmpty = true;
      }
      out.push(target);
    }
    return out;
  }

  function pickAbility(offer: AbilityOffer) {
    if (!canAct) return;
    if (activePlace) {
      const matches = targetsFor(offer, activePlace.character.id, activePlace.place);
      if (matches.length === 1) {
        matches[0]!.apply();
        return;
      }
      if (matches.length > 1) {
        selectedPlace = null;
        selectedAbility = offer.id;
        return;
      }
    }
    selectedPlace = null;
    selectedAbility =
      selectedAbility === offer.id ? null : offer.targets.length > 0 ? offer.id : null;
  }

  function pickCharacter(character: Character) {
    if (!canAct) return;
    if (activeAbility) {
      const matches = targetsFor(activeAbility, character.id, null);
      if (matches.length === 1) matches[0]!.apply();
      return;
    }
    const places = placesByCharacter.get(character.id) ?? [];
    if (!places.length) return;
    selectedAbility = null;
    const nextPlace = places.length === 1 ? places[0]!.place : null;
    selectedPlace =
      selectedPlace?.character === character.id && selectedPlace.place === nextPlace
        ? null
        : { character: character.id, place: nextPlace };
  }

  function pickPlace(character: Character, place: "empty" | number) {
    if (!canAct) return;
    if (activeAbility) {
      const match = targetsFor(activeAbility, character.id, place)[0];
      if (match) match.apply();
      return;
    }
    selectedAbility = null;
    selectedPlace =
      selectedPlace?.character === character.id && selectedPlace.place === place
        ? null
        : { character: character.id, place };
  }

  const anyMultiPlace = $derived(
    activeAbility
      ? characters.some((character) => targetsFor(activeAbility, character.id, null).length > 1)
      : false,
  );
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

<div
  class="abilities-layout"
  data-testid={testid}
  {@attach feedback(feedbackLabel, () => ({
    characters: characters.length,
    selectedAbility: activeAbility?.id ?? null,
    selectedCharacter: activePlace?.character.id ?? null,
    selectedPlace: activePlace?.place ?? null,
  }))}
>
  <section class="roster" aria-label="Characters" bind:this={roster}>
    <div
      class="cards"
      style:--card-w={`${grid.width}px`}
      style:--card-h={`${grid.height}px`}
      style:--gap={`${GAP}px`}
    >
      {#each characters as character, index (character.id)}
        {@const openSlots = character.slots.filter((slot) => slot === null).length}
        {@const places = placesByCharacter.get(character.id) ?? []}
        {@const hasEmptyPlace = places.some((entry) => entry.place === "empty")}
        {@const matches = activeAbility ? targetsFor(activeAbility, character.id, null) : []}
        {@const emptyMatch = matches.find((target) => !target.coversScar) ?? null}
        {@const whyBlocked =
          activeAbility && matches.length === 0 ? refusalFor(activeAbility.id, character) : null}
        {@const isSelected = activePlace?.character.id === character.id}
        {@const isEmptyChosen = isSelected && activePlace?.place === "empty"}
        {@const canClickCard =
          canAct && (activeAbility ? matches.length === 1 : places.length > 0)}
        {@const emptySlot =
          openSlots > 0
            ? activeAbility
              ? {
                  label: emptyMatch ? `+ Add ${activeAbility.name}` : activeAbility.name,
                  text: emptyMatch ? undefined : (whyBlocked ?? undefined),
                  onclick: emptyMatch && canAct ? () => emptyMatch.apply() : undefined,
                  refusal: emptyMatch ? null : whyBlocked,
                  ping: emptyMatch?.ping,
                  testid: emptyMatch ? `add-ability-${character.id}` : undefined,
                }
              : hasEmptyPlace
                ? {
                    label: isEmptyChosen ? "Pick an upgrade →" : "+ Add upgrade",
                    onclick: canAct ? () => pickPlace(character, "empty") : undefined,
                    chosen: isEmptyChosen,
                    testid: `select-character-${character.id}`,
                  }
                : null
            : null}
        {@const scarSlot = (slot: number) => {
          if (activeAbility) {
            const match = matches.find((target) => target.coversScar && target.slot === slot);
            if (!match) return null;
            return {
              note: `+ Cover with ${activeAbility.name}`,
              onclick: canAct ? () => match.apply() : undefined,
              ping: match.ping,
              testid: `cover-scar-${character.id}-${slot}`,
            };
          }
          const place = places.find((entry) => entry.coversScar && entry.place === slot);
          if (!place) return null;
          const chosen = isSelected && activePlace?.place === slot;
          return {
            note: chosen ? "Pick an upgrade →" : "+ Cover scar",
            onclick: canAct ? () => pickPlace(character, slot) : undefined,
            chosen,
            testid: `select-scar-${character.id}-${slot}`,
          };
        }}
        {@const idle = idleTag ? idleTag(character, places) : null}
        <div
          class="card-slot"
          class:selected={isSelected}
          class:ready={Boolean(matches.length > 0 && canAct)}
          class:dim={Boolean(activeAbility && matches.length === 0)}
          data-ping={`character:${character.id}`}
          data-character={character.id}
          data-name={character.name}
          animate:flip={{ duration: 280 }}
          in:fly={{ y: 20, duration: 300, delay: Math.min(index * 40, 200) }}
        >
          <CharacterSheet
            {character}
            {campaign}
            tone={activeAbility
              ? matches.length > 0
                ? "mine"
                : "taken"
              : isSelected
                ? "mine"
                : "free"}
            color={characterColor(character.id)}
            toggle={canClickCard ? () => pickCharacter(character) : undefined}
            toggleLabel={activeAbility && matches.length === 1
              ? matches[0]!.coversScar && matches[0]!.scarName
                ? `Cover ${matches[0]!.scarName} on ${character.name} with ${activeAbility.name}`
                : `Add ${activeAbility.name} to ${character.name}`
              : isSelected
                ? `Deselect ${character.name}`
                : `Select ${character.name} for an ability upgrade`}
            selected={isSelected}
            hitDisabled={!canClickCard}
            {emptySlot}
            {scarSlot}
            slotUndo={slotUndo?.(character.id)}
            onrenameCharacter={onrenameCharacter
              ? (name) => onrenameCharacter(character.id, name)
              : undefined}
          >
            {#snippet base()}
              <span class="status-tag">
                {#if activeAbility && matches.length === 1}
                  {#if matches[0]!.coversScar && matches[0]!.scarName}
                    <b class="go">+ Cover {matches[0]!.scarName}</b>
                  {:else}
                    <b class="go">+ Add {activeAbility.name}</b>
                  {/if}
                {:else if activeAbility && matches.length > 1}
                  <b class="go">Pick a slot or scar</b>
                {:else if activeAbility && whyBlocked}
                  <span class="muted">{whyBlocked}</span>
                {:else if isSelected}
                  {#if activePlace?.scarName}
                    <b class="go">Cover {activePlace.scarName} →</b>
                  {:else}
                    <b class="go">Pick an upgrade →</b>
                  {/if}
                {:else if openSlots === 0 && places.length === 0}
                  <span class="muted">All slots full</span>
                {:else if idle}
                  <span class={idle.tone}>{idle.text}</span>
                {/if}
              </span>
            {/snippet}
          </CharacterSheet>
        </div>
      {/each}

      {#if extraCard}
        {@render extraCard()}
      {/if}
    </div>
  </section>

  <aside class="upgrades" aria-label="Ability upgrades">
    <div class="upgrades-head">
      <div>
        <h3>{heading}</h3>
        <p class="hint">
          {#if activeAbility}
            Adding <b>{activeAbility.name}</b> — select a {anyMultiPlace
              ? "character or slot"
              : "character"}
          {:else if activePlace?.scarName}
            Covering <b>{activePlace.scarName}</b> on <b>{activePlace.character.name}</b> — select an
            upgrade
          {:else if activePlace}
            Adding to <b>{activePlace.character.name}</b> — select an upgrade
          {:else}
            Pick an upgrade or a character
          {/if}
        </p>
      </div>
      {#if activeAbility || activePlace}
        <button
          type="button"
          class="clear"
          onclick={() => {
            selectedAbility = null;
            selectedPlace = null;
          }}>Clear</button
        >
      {/if}
    </div>

    <div class="upgrade-list">
      {#each offers as offer (offer.id)}
        {@const selected = activeAbility?.id === offer.id}
        {@const forSelected = activePlace
          ? targetsFor(offer, activePlace.character.id, activePlace.place)
          : []}
        {@const singleMatch = forSelected.length === 1 ? forSelected[0]! : null}
        {@const blockedForSelected =
          activePlace && forSelected.length === 0
            ? refusalFor(offer.id, activePlace.character)
            : null}
        {@const closed = activePlace ? forSelected.length === 0 : offer.targets.length === 0}
        <button
          type="button"
          class="upgrade"
          class:selected
          class:direct={Boolean(forSelected.length > 0 && canAct)}
          class:closed
          disabled={!canAct || closed}
          aria-pressed={selected}
          onclick={() => pickAbility(offer)}
          data-item={offer.id}
          data-ping={singleMatch?.ping ?? offer.ping}
          data-ping-fallback={offer.pingFallback}
          data-testid={`ability-upgrade-${offer.id}`}
        >
          <div class="head">
            <b>{offer.name}</b>
            {#if offer.left !== null && offer.left > 1}<small class="left">×{offer.left}</small>{/if}
            {@render pips(offer.cost)}
          </div>
          <p class="text">{offer.text}</p>
          {#if singleMatch && activePlace}
            {#if singleMatch.coversScar && singleMatch.scarName}
              <span class="action"
                >+ Cover {singleMatch.scarName} on {activePlace.character.name}</span
              >
            {:else}
              <span class="action">+ Add to {activePlace.character.name}</span>
            {/if}
          {:else if forSelected.length > 1 && activePlace}
            <span class="action">Pick slot on {activePlace.character.name}</span>
          {:else if blockedForSelected}
            <small class="reason">{blockedForSelected}</small>
          {:else if offer.reason}
            <small class="reason">{offer.reason}</small>
          {:else if selected}
            <span class="action">Select a character slot to apply</span>
          {/if}
        </button>
      {:else}
        <p class="empty">{emptyText}</p>
      {/each}
    </div>
  </aside>
</div>

<style>
  .abilities-layout {
    --unit: #e8892b;
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(16.5rem, 27%, 21.5rem);
    gap: 0.9rem;
    flex: 1 1 0;
    min-height: 0;
  }

  .roster {
    min-height: 0;
    overflow: auto;
    padding: 0.45rem 0.55rem;
    border-radius: 6px;
    background: radial-gradient(
      ellipse 80% 75% at 50% 48%,
      rgb(16 13 11 / 0.52),
      rgb(8 7 6 / 0.82)
    );
    scrollbar-width: thin;
  }

  .cards {
    display: flex;
    flex-wrap: wrap;
    align-content: safe center;
    justify-content: center;
    gap: var(--gap);
    min-height: 100%;
  }

  .card-slot,
  .cards :global(.card-slot) {
    position: relative;
    flex: none;
    width: var(--card-w);
    height: var(--card-h);
    padding: 0.2rem 0.25rem;
    border: 1px solid transparent;
    border-radius: 6px;
    transition:
      border-color 180ms ease,
      box-shadow 180ms ease,
      background-color 180ms ease,
      opacity 180ms ease;
  }

  .cards :global(.card-slot.creator-slot) {
    border-style: dashed;
    border-color: rgb(226 195 106 / 0.22);
    background: rgb(16 13 10 / 0.35);
  }

  .card-slot.selected,
  .card-slot.ready:hover {
    border-color: #e8892b;
    background: rgb(232 137 43 / 0.08);
    box-shadow:
      0 0 0 1px rgb(232 137 43 / 0.4),
      0 0.5rem 1.4rem rgb(0 0 0 / 0.45);
  }

  .card-slot.ready {
    border-color: rgb(232 167 74 / 0.42);
    background: rgb(232 167 74 / 0.04);
  }

  .card-slot.dim {
    opacity: 0.45;
  }

  .status-tag {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    white-space: nowrap;
  }

  .status-tag .go {
    color: #f3c46b;
    font-weight: 700;
  }

  .status-tag .played {
    color: #e6dac2;
    font-weight: 600;
  }

  .status-tag .muted {
    color: #b7a98e;
    font-style: italic;
  }

  .upgrades {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-height: 0;
    padding-left: 0.85rem;
    border-left: 1px solid var(--line);
  }

  .upgrades-head {
    display: flex;
    flex: none;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .upgrades-head h3 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.15rem;
    font-weight: 400;
    line-height: 1.1;
  }

  .hint {
    margin: 0.2rem 0 0;
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.25;
  }

  .hint b {
    color: #f3c46b;
    font-weight: 700;
  }

  .clear {
    flex: none;
    padding: 0.16rem 0.55rem;
    border: 1px solid var(--line-strong);
    border-radius: 999px;
    background: none;
    color: var(--muted);
    font: inherit;
    font-size: 0.74rem;
    cursor: pointer;
  }

  .clear:hover,
  .clear:focus-visible {
    border-color: var(--ink);
    color: var(--ink);
    outline: none;
  }

  .upgrade-list {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    gap: 0.45rem;
    min-height: 0;
    padding: 0.1rem 0.25rem 0.4rem 0.05rem;
    overflow: auto;
    scrollbar-width: thin;
  }

  .upgrade {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    width: 100%;
    padding: 0.5rem 0.65rem 0.55rem;
    border: 1px solid transparent;
    border-left: 4px solid var(--unit);
    border-radius: 3px;
    background: var(--document);
    box-shadow: 0 0.25rem 0.7rem rgb(0 0 0 / 0.3);
    color: var(--slip-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition:
      transform 140ms ease,
      border-color 140ms ease,
      box-shadow 140ms ease,
      opacity 140ms ease;
  }

  .upgrade:hover:not(:disabled),
  .upgrade:focus-visible {
    transform: translateY(-1px);
    border-color: var(--unit);
    box-shadow: 0 0.4rem 1rem rgb(0 0 0 / 0.42);
    outline: none;
  }

  .upgrade.selected,
  .upgrade.direct {
    border-color: var(--unit);
    box-shadow:
      0 0 0 2px rgb(232 137 43 / 0.42),
      0 0.4rem 1rem rgb(0 0 0 / 0.45);
  }

  .upgrade.closed {
    border-left-color: rgb(42 32 23 / 0.3);
    opacity: 0.55;
    cursor: default;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    width: 100%;
  }

  .head b {
    font-size: 0.94rem;
    line-height: 1.15;
  }

  .left {
    color: var(--slip-muted);
    font-size: 0.76rem;
  }

  .pips {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.18rem;
    align-items: center;
    margin-left: auto;
  }

  .pips i {
    width: 0.58rem;
    height: 0.58rem;
    border-radius: 50%;
    background: var(--unit);
    box-shadow:
      inset 0 -1px 0 rgb(0 0 0 / 0.3),
      0 0 0.25rem rgb(232 137 43 / 0.45);
  }

  .text {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.28;
  }

  .action {
    margin-top: 0.1rem;
    color: #964900;
    font-size: 0.76rem;
    font-weight: 700;
  }

  .reason {
    color: var(--slip-muted);
    font-size: 0.76rem;
    font-style: italic;
  }

  .empty {
    margin: 0.5rem 0;
    color: var(--muted);
    font-size: 0.85rem;
    font-style: italic;
  }

  @media (max-width: 820px) {
    .abilities-layout {
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
      overflow: auto;
    }

    .roster {
      flex: none;
      overflow: visible;
    }

    .upgrades {
      flex: none;
      padding-top: 0.6rem;
      padding-left: 0;
      border-top: 1px solid var(--line);
      border-left: 0;
    }

    .upgrade-list {
      flex: none;
      overflow: visible;
    }
  }
</style>
