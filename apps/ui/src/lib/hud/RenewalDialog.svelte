<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { pack } from "@repo/game";
  import type { AbilityId, Character, CharacterId, SeatId, World } from "@repo/game";
  import { characterVoice } from "#lib/characters/voice.svelte.ts";
  import AbilityUpgradeBoard from "./AbilityUpgradeBoard.svelte";
  import type { AbilityOffer, AbilityTarget, CharacterPlace } from "./AbilityUpgradeBoard.svelte";
  import type { RenewalPick } from "./choosing.svelte.ts";
  import { seatColor } from "./labels.svelte.ts";

  type Props = {
    world: World;
    pick: RenewalPick;
    onclose: () => void;
  };

  let { world, pick, onclose }: Props = $props();

  const campaign = $derived(world.campaign);
  const game = $derived(world.game!);

  const seatByCharacter = $derived(
    new Map<CharacterId, SeatId>(game.seats.map((seat) => [game.players[seat]!.character, seat])),
  );

  const characters = $derived(
    game.seats.map((seat) => campaign.characters[game.players[seat]!.character]!),
  );

  function characterColor(id: CharacterId): string | null {
    const seat = seatByCharacter.get(id);
    return seat ? seatColor(seat) : null;
  }

  function coverableSlotOf(character: Character): number {
    const empty = character.slots.indexOf(null);
    if (empty >= 0) return empty;
    const scar = character.slots.findIndex(
      (slot) => slot?.kind === "scar" && slot.id !== "carrier",
    );
    return scar >= 0 ? scar : 0;
  }

  function refusalFor(ability: AbilityId, character: Character): string | null {
    const seat = seatByCharacter.get(character.id);
    if (!seat) return null;
    return pick.refusal({ e: "renewal", seat, ability, slot: coverableSlotOf(character) });
  }

  const offers = $derived.by((): AbilityOffer[] => {
    const list: AbilityOffer[] = [];
    const probeSeat =
      game.seats.find((seat) => {
        const character = campaign.characters[game.players[seat]!.character]!;
        return character.slots.some(
          (slot) => slot === null || (slot.kind === "scar" && slot.id !== "carrier"),
        );
      }) ?? game.seats[0];
    const probeSlot = probeSeat
      ? coverableSlotOf(campaign.characters[game.players[probeSeat]!.character]!)
      : 0;

    for (const def of pack.abilities) {
      const left = campaign.abilitiesForSale.filter((id) => id === def.id).length;
      if (left === 0) continue;
      const targets: AbilityTarget[] = [];
      for (const seat of game.seats) {
        const character = campaign.characters[game.players[seat]!.character]!;
        let sawEmpty = false;
        for (const play of pick.candidates) {
          if (play.ability !== def.id || play.seat !== seat) continue;
          const slot = character.slots[play.slot];
          const coversScar = slot?.kind === "scar";
          if (!coversScar) {
            if (sawEmpty) continue;
            sawEmpty = true;
          }
          const scarName =
            slot?.kind === "scar"
              ? pack.scars.find((entry) => entry.id === slot.id)?.name
              : undefined;
          targets.push({
            key: `renewal:${def.id}:${character.id}:${play.slot}`,
            character: character.id,
            slot: play.slot,
            coversScar,
            scarName,
            apply: () => {
              characterVoice.playFor(character, "upgrade", { priority: "ui" });
              pick.onpick(play);
            },
          });
        }
      }
      const reason =
        targets.length > 0
          ? null
          : probeSeat
            ? pick.refusal({ e: "renewal", seat: probeSeat, ability: def.id, slot: probeSlot })
            : null;
      list.push({
        id: def.id,
        name: def.name,
        text: def.text,
        cost: def.cost,
        left,
        targets,
        reason,
      });
    }
    return [
      ...list.filter((offer) => offer.targets.length > 0),
      ...list.filter((offer) => offer.targets.length === 0),
    ];
  });

  function idleTag(
    character: Character,
    places: readonly CharacterPlace[],
  ): { text: string; tone: "played" | "muted" } | null {
    const open = character.slots.filter((slot) => slot === null).length;
    const scars = places.filter((place) => place.coversScar);
    if (open > 0 && scars.length > 0) return { text: "Empty slot or scar", tone: "played" };
    if (scars.length === 1 && scars[0]!.scarName)
      return { text: `Can cover ${scars[0]!.scarName}`, tone: "played" };
    if (scars.length > 1) return { text: `Can cover ${scars.length} scars`, tone: "played" };
    if (open > 0) return { text: `${open} open`, tone: "played" };
    return null;
  }
</script>

<div
  class="renewal"
  data-testid="renewal-dialog"
  {@attach feedback("Renewal", () => ({
    title: pick.title,
    offers: offers.filter((offer) => offer.targets.length > 0).map((offer) => offer.id),
  }))}
>
  <header>
    <div class="title">
      <h1>{pick.title}</h1>
      <p>
        Add an ability costing 2 or less to a character in this game, in an empty slot or over a
        scar.
      </p>
    </div>
    <button
      type="button"
      class="cancel"
      onclick={onclose}
      data-testid="renewal-cancel">Cancel</button
    >
  </header>

  <AbilityUpgradeBoard
    {campaign}
    {characters}
    {offers}
    canAct={true}
    {characterColor}
    {refusalFor}
    {idleTag}
    testid="renewal-abilities"
    feedbackLabel="Renewal abilities"
  />
</div>

<style>
  .renewal {
    --unit: #e8892b;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    width: min(84rem, calc(100vw - 2.5rem));
    height: min(50rem, calc(100dvh - 5rem));
    padding: 1.2rem 1.4rem;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    box-shadow: 0 2rem 5rem rgb(0 0 0 / 0.6);
    color: var(--ink);
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: 1.2rem;
    padding-bottom: 0.8rem;
    border-bottom: 1px solid var(--line);
  }

  .title {
    min-width: 0;
  }

  h1 {
    margin: 0;
    color: #f3c46b;
    font-family: var(--font-display);
    font-size: 2rem;
    font-weight: 400;
    line-height: 1;
  }

  .title p {
    margin: 0.25rem 0 0;
    color: var(--muted);
    font-size: 0.9rem;
  }

  .cancel {
    flex: none;
    padding: 0.42rem 0.95rem;
    border: 1px solid var(--line-strong);
    border-radius: 3px;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 0.88rem;
    cursor: pointer;
  }

  .cancel:hover,
  .cancel:focus-visible {
    background: var(--wash);
    border-color: var(--ink);
    outline: none;
  }
</style>
