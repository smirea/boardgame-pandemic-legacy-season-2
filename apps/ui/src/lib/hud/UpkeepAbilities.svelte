<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { pack, reject } from "@repo/game";
  import type {
    AbilityId,
    Character,
    CharacterId,
    Command,
    PlayerId,
    PublicState,
  } from "@repo/game";
  import { flip } from "svelte/animate";
  import { fly } from "svelte/transition";
  import CharacterSheet from "./characters/CharacterSheet.svelte";
  import Creator from "./characters/Creator.svelte";
  import { seatColor } from "./labels.svelte.ts";
  import type { ShopItem, ShopTarget } from "./upkeepShop.ts";

  type Props = {
    snap: PublicState;
    items: ShopItem[];
    player: PlayerId;
    canSpend: boolean;
    send: (command: Command) => void;
    onbuy: (target: ShopTarget) => void;
  };

  let { snap, items, player, canSpend, send, onbuy }: Props = $props();

  const world = $derived(snap.world);
  const campaign = $derived(world.campaign);
  const game = $derived(world.game!);
  const upkeep = $derived(game.upkeep!);

  // Characters who played this game first (in seat order), then benched living characters.
  const living = $derived(
    Object.values(campaign.characters)
      .filter((character) => !character.dead && !character.worker)
      .toSorted((a, b) => seatIndex(a.id) - seatIndex(b.id) || a.id.localeCompare(b.id, undefined, { numeric: true })),
  );

  function seatIndex(id: CharacterId): number {
    const idx = game.seats.findIndex((seat) => game.players[seat]?.character === id);
    return idx >= 0 ? idx : 99;
  }

  function characterColor(id: CharacterId): string | null {
    const seat = game.seats.find((entry) => game.players[entry]?.character === id);
    return seat ? seatColor(seat) : "#a8987e";
  }

  const canMake = $derived(
    pack.jobs.some(
      (job) =>
        (job.starting || campaign.jobsFound.some((entry) => entry.job === job.id)) &&
        !Object.values(campaign.characters).some((character) => character.job === job.id),
    ) && campaign.characterCards.length > 0,
  );

  // Same optimal-fit 1.2 card sizing as CharacterSelect, with a readable height floor that scrolls for large rosters.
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
  const totalCards = $derived(living.length + (canMake ? 1 : 0));
  const grid = $derived.by(() => {
    const availW = Math.max(0, room.width - 12);
    const availH = Math.max(0, room.height - 12);
    if (availW < 420) {
      const width = Math.max(220, Math.floor(availW));
      return { width, height: Math.floor(width / RATIO), cols: 1 };
    }
    let bestCols = 1;
    let bestH = 0;
    const maxCols = Math.max(1, Math.min(totalCards, Math.floor((availW + GAP) / (MIN_HEIGHT * RATIO + GAP))));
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

  let selectedAbility = $state<AbilityId | null>(null);
  let selectedCharacter = $state<CharacterId | null>(null);
  let awaitingNew = $state<Set<CharacterId> | null>(null);

  // If the selected ability is no longer buyable for anyone, release selection cleanly.
  const activeAbility = $derived(
    selectedAbility
      ? (items.find((item) => item.key === selectedAbility && item.targets.length > 0) ?? null)
      : null,
  );
  $effect(() => {
    if (selectedAbility && !activeAbility) selectedAbility = null;
  });

  // If the selected character no longer exists or has no empty slots left, release selection.
  const activeCharacter = $derived(
    selectedCharacter
      ? (living.find(
          (character) =>
            character.id === selectedCharacter && character.slots.some((slot) => slot === null),
        ) ?? null)
      : null,
  );
  $effect(() => {
    if (selectedCharacter && !activeCharacter) selectedCharacter = null;
  });

  // Auto-select a character created here (when no ability was already picked) so the player can click upgrades right away.
  $effect(() => {
    const before = awaitingNew;
    if (!before) return;
    const created = living.find((character) => !before.has(character.id));
    if (created) {
      awaitingNew = null;
      if (!activeAbility) selectedCharacter = created.id;
    }
  });

  function targetFor(ability: AbilityId, character: CharacterId): ShopTarget | null {
    const item = items.find((entry) => entry.key === ability);
    return item?.targets.find((target) => target.character === character) ?? null;
  }

  function refusalFor(ability: AbilityId, character: Character): string | null {
    const slot = character.slots.indexOf(null);
    if (slot < 0) return "No empty slots";
    return reject(world, "upkeep", {
      type: "PURCHASE",
      purchase: { t: "ability", ability, character: character.id, slot },
    });
  }

  function pickAbility(item: ShopItem) {
    if (!canSpend) return;
    const ability = item.key as AbilityId;
    if (activeCharacter) {
      const target = targetFor(ability, activeCharacter.id);
      if (target) {
        onbuy(target);
        return;
      }
    }
    selectedCharacter = null;
    selectedAbility = selectedAbility === ability ? null : item.targets.length > 0 ? ability : null;
  }

  function pickCharacter(character: Character) {
    if (!canSpend) return;
    if (activeAbility) {
      const target = targetFor(activeAbility.key as AbilityId, character.id);
      if (target) {
        onbuy(target);
        return;
      }
      return;
    }
    if (!character.slots.some((slot) => slot === null)) return;
    selectedAbility = null;
    selectedCharacter = selectedCharacter === character.id ? null : character.id;
  }

  function slotUndoOf(characterId: CharacterId) {
    return (slot: number) => {
      if (!canSpend) return null;
      const index = upkeep.bought.findIndex(
        (entry) =>
          entry.purchase.t === "ability" &&
          entry.purchase.character === characterId &&
          entry.purchase.slot === slot,
      );
      if (index < 0) return null;
      if (reject(world, "upkeep", { type: "REFUND", index }) !== null) return null;
      return () => send({ type: "REFUND", index });
    };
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

<div
  class="abilities-layout"
  data-testid="upkeep-abilities"
  {@attach feedback("Upkeep abilities", () => ({
    characters: living.length,
    canMake,
    selectedAbility: activeAbility?.key ?? null,
    selectedCharacter: activeCharacter?.id ?? null,
  }))}
>
  <section class="roster" aria-label="Characters" bind:this={roster}>
    <div
      class="cards"
      style:--card-w={`${grid.width}px`}
      style:--card-h={`${grid.height}px`}
      style:--gap={`${GAP}px`}
    >
      {#each living as character, index (character.id)}
        {@const openSlots = character.slots.filter((slot) => slot === null).length}
        {@const match = activeAbility
          ? targetFor(activeAbility.key as AbilityId, character.id)
          : null}
        {@const whyBlocked = activeAbility
          ? match
            ? null
            : refusalFor(activeAbility.key as AbilityId, character)
          : null}
        {@const isSelected = activeCharacter?.id === character.id}
        {@const canClick =
          canSpend && (activeAbility ? match !== null : openSlots > 0)}
        {@const played = seatIndex(character.id) < 99}
        {@const slot = openSlots > 0
          ? activeAbility
            ? {
                label: match ? `+ Add ${activeAbility.name}` : activeAbility.name,
                text: match ? undefined : (whyBlocked ?? undefined),
                onclick: match && canSpend ? () => onbuy(match) : undefined,
                refusal: match ? null : whyBlocked,
                ping: match ? `upkeep-target:${match.key}` : undefined,
                testid: match ? `add-ability-${character.id}` : undefined,
              }
            : {
                label: isSelected ? "Pick an upgrade →" : "+ Add upgrade",
                onclick: canSpend ? () => pickCharacter(character) : undefined,
                chosen: isSelected,
                testid: `select-character-${character.id}`,
              }
          : null}
        <div
          class="card-slot"
          class:selected={isSelected}
          class:ready={Boolean(match && canSpend)}
          class:dim={Boolean(activeAbility && !match)}
          data-ping={`character:${character.id}`}
          data-character={character.id}
          data-name={character.name}
          animate:flip={{ duration: 280 }}
          in:fly={{ y: 20, duration: 300, delay: Math.min(index * 40, 200) }}
        >
          <CharacterSheet
            {character}
            {campaign}
            tone={activeAbility ? (match ? "mine" : "taken") : isSelected ? "mine" : "free"}
            color={characterColor(character.id)}
            toggle={canClick ? () => pickCharacter(character) : undefined}
            toggleLabel={activeAbility && match
              ? `Add ${activeAbility.name} to ${character.name}`
              : isSelected
                ? `Deselect ${character.name}`
                : `Select ${character.name} for an ability upgrade`}
            selected={isSelected}
            hitDisabled={!canClick}
            emptySlot={slot}
            slotUndo={slotUndoOf(character.id)}
            onrenameCharacter={canSpend
              ? (name) => send({ type: "RENAME_CHARACTER", character: character.id, name })
              : undefined}
          >
            {#snippet base()}
              <span class="status-tag">
                {#if activeAbility && match}
                  <b class="go">+ Add {activeAbility.name}</b>
                {:else if activeAbility && whyBlocked}
                  <span class="muted">{whyBlocked}</span>
                {:else if isSelected}
                  <b class="go">Pick an upgrade →</b>
                {:else if openSlots === 0}
                  <span class="muted">All slots full</span>
                {:else if played}
                  <span class="played">Played this game</span>
                {:else}
                  <span class="muted">Bench · {openSlots} open</span>
                {/if}
              </span>
            {/snippet}
          </CharacterSheet>
        </div>
      {/each}

      {#if canMake}
        <div
          class="card-slot creator-slot"
          in:fly={{ y: 20, duration: 300, delay: Math.min(living.length * 40, 220) }}
        >
          <Creator
            {snap}
            {player}
            {send}
            color="#e2c36a"
            canRename={() => false}
            rename={() => {}}
            look={() => {}}
            submitLabel="Create character"
            claim={false}
            disabled={!canSpend}
            oncreate={() => {
              awaitingNew = new Set(living.map((character) => character.id));
            }}
          />
        </div>
      {/if}
    </div>
  </section>

  <aside class="upgrades" aria-label="Ability upgrades">
    <div class="upgrades-head">
      <div>
        <h3>Upgrades</h3>
        <p class="hint">
          {#if activeAbility}
            Adding <b>{activeAbility.name}</b> — click a character
          {:else if activeCharacter}
            Adding to <b>{activeCharacter.name}</b> — click an upgrade
          {:else}
            Pick an upgrade or a character
          {/if}
        </p>
      </div>
      {#if activeAbility || activeCharacter}
        <button
          type="button"
          class="clear"
          onclick={() => {
            selectedAbility = null;
            selectedCharacter = null;
          }}>Clear</button
        >
      {/if}
    </div>

    <div class="upgrade-list">
      {#each items as item (item.key)}
        {@const ability = item.key as AbilityId}
        {@const selected = activeAbility?.key === item.key}
        {@const forSelected = activeCharacter ? targetFor(ability, activeCharacter.id) : null}
        {@const blockedForSelected = activeCharacter
          ? forSelected
            ? null
            : refusalFor(ability, activeCharacter)
          : null}
        {@const closed = activeCharacter ? forSelected === null : item.targets.length === 0}
        <button
          type="button"
          class="upgrade"
          class:selected
          class:direct={Boolean(forSelected && canSpend)}
          class:closed
          disabled={!canSpend || closed}
          aria-pressed={selected}
          onclick={() => pickAbility(item)}
          data-item={item.key}
          data-ping={forSelected
            ? `upkeep-target:${forSelected.key}`
            : `upkeep-item:abilities:${item.key}`}
          data-ping-fallback={`upkeep-item:abilities:${item.key} upkeep-section:abilities upkeep:panel`}
          data-testid={`ability-upgrade-${item.key}`}
        >
          <div class="head">
            <b>{item.name}</b>
            {#if item.left !== null && item.left > 1}<small class="left">×{item.left}</small>{/if}
            {@render pips(item.cost)}
          </div>
          <p class="text">{item.text}</p>
          {#if forSelected && activeCharacter}
            <span class="action">+ Add to {activeCharacter.name}</span>
          {:else if blockedForSelected}
            <small class="reason">{blockedForSelected}</small>
          {:else if item.reason}
            <small class="reason">{item.reason}</small>
          {:else if selected}
            <span class="action">Click a character slot to apply</span>
          {/if}
        </button>
      {:else}
        <p class="empty">No abilities left for sale.</p>
      {/each}
    </div>
  </aside>
</div>

<style>
  .abilities-layout {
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
    background:
      radial-gradient(ellipse 80% 75% at 50% 48%, rgb(16 13 11 / 0.52), rgb(8 7 6 / 0.82));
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

  .card-slot {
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

  .card-slot.creator-slot {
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
