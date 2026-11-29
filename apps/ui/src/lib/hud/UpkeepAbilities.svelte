<script lang="ts">
  import { pack, reject } from "@repo/game";
  import type {
    AbilityId,
    Character,
    CharacterId,
    Command,
    PlayerId,
    PublicState,
  } from "@repo/game";
  import { fly } from "svelte/transition";
  import AbilityUpgradeBoard from "./AbilityUpgradeBoard.svelte";
  import type { AbilityOffer, AbilityTarget } from "./AbilityUpgradeBoard.svelte";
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
      .toSorted(
        (a, b) =>
          seatIndex(a.id) - seatIndex(b.id) ||
          a.id.localeCompare(b.id, undefined, { numeric: true }),
      ),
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

  let board = $state<ReturnType<typeof AbilityUpgradeBoard>>();
  let awaitingNew = $state<Set<CharacterId> | null>(null);

  $effect(() => {
    const before = awaitingNew;
    if (!before) return;
    const created = living.find((character) => !before.has(character.id));
    if (created) {
      awaitingNew = null;
      board?.selectCharacter(created.id);
    }
  });

  const offers = $derived(
    items.map(
      (item): AbilityOffer => ({
        id: item.key as AbilityId,
        name: item.name,
        text: item.text,
        cost: item.cost,
        left: item.left,
        reason: item.reason,
        ping: `upkeep-item:abilities:${item.key}`,
        pingFallback: `upkeep-item:abilities:${item.key} upkeep-section:abilities upkeep:panel`,
        targets: item.targets.flatMap((target): AbilityTarget[] => {
          if (target.purchase.t !== "ability") return [];
          return [
            {
              key: target.key,
              character: target.purchase.character,
              slot: target.purchase.slot,
              coversScar: false,
              ping: `upkeep-target:${target.key}`,
              apply: () => onbuy(target),
            },
          ];
        }),
      }),
    ),
  );

  function refusalFor(ability: AbilityId, character: Character): string | null {
    const slot = character.slots.indexOf(null);
    if (slot < 0) return "No empty slots";
    return reject(world, "upkeep", {
      type: "PURCHASE",
      purchase: { t: "ability", ability, character: character.id, slot },
    });
  }

  function idleTag(character: Character): { text: string; tone: "played" | "muted" } {
    if (seatIndex(character.id) < 99) return { text: "Played this game", tone: "played" };
    const openSlots = character.slots.filter((slot) => slot === null).length;
    return { text: `Bench · ${openSlots} open`, tone: "muted" };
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

<AbilityUpgradeBoard
  bind:this={board}
  {campaign}
  characters={living}
  {offers}
  canAct={canSpend}
  {characterColor}
  {refusalFor}
  {idleTag}
  testid="upkeep-abilities"
  feedbackLabel="Upkeep abilities"
  hasExtraCard={canMake}
  slotUndo={slotUndoOf}
  onrenameCharacter={canSpend
    ? (character, name) => send({ type: "RENAME_CHARACTER", character, name })
    : undefined}
>
  {#snippet extraCard()}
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
  {/snippet}
</AbilityUpgradeBoard>
