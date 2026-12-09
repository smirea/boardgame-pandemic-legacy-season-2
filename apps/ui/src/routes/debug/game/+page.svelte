<script lang="ts">
  import Crash from "#lib/hud/Crash.svelte";
  import Game from "#lib/hud/Game.svelte";
  import { saveLibrary } from "#lib/session/saves.ts";
  import { GameSession } from "#lib/session/session.svelte.ts";
  import { onDestroy } from "svelte";

  const DEBUG_SAVE_ID = "debug-game";

  // The real engine and the real game screen with every seat on this client and no networking.
  let session = $state.raw<GameSession | null>(null);
  let destroyed = false;

  void saveLibrary.get(DEBUG_SAVE_ID).then((existing) => {
    if (destroyed) return;
    const next = new GameSession({
      mode: "solo",
      saveId: DEBUG_SAVE_ID,
      title: "Debug game",
      save: existing?.save ?? null,
      persist: true,
    });
    session = next;
    window.DEBUG = next.debugApi();
  });

  onDestroy(() => {
    destroyed = true;
    session?.close();
    delete window.DEBUG;
  });
</script>

<svelte:head>
  <title>Legacy: debug game</title>
</svelte:head>

{#if session?.state}
  <svelte:boundary>
    <Game {session} />
    {#snippet failed(error)}
      <Crash {error} session={session!} />
    {/snippet}
  </svelte:boundary>
{/if}
