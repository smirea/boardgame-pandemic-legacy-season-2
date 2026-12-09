<script lang="ts">
  import { normalizeRoomCode, sanitizeLobbyPlayerName } from "@stefan.inc/boardgame-engine";
  import { createLobbyClient } from "@stefan.inc/boardgame-engine/browser";
  import { GameLobby } from "@stefan.inc/boardgame-engine/svelte";
  import type {
    LobbyCreateRequest,
    LobbyError,
    LobbyJoinRequest,
  } from "@stefan.inc/boardgame-engine/svelte";
  import {
    createPeerId,
    createRoomCode,
    createWebRtcTransport,
    joinRoom,
    peerId,
  } from "@stefan.inc/game-networking";
  import type { Save } from "@repo/game";
  import Engraving from "#lib/board/Engraving.svelte";
  import Crash from "#lib/hud/Crash.svelte";
  import Game from "#lib/hud/Game.svelte";
  import { GameSession } from "#lib/session/session.svelte.ts";
  import { migrateLegacySave, saveLibrary } from "#lib/session/saves.ts";
  import type { CampaignSaveMeta } from "#lib/session/saves.ts";
  import {
    readActiveSession,
    writeActiveSession,
    type ActiveGameSession,
  } from "#lib/session/stored.ts";
  import { DEBUG_ID, LS } from "#lib/storage.ts";
  import { onDestroy } from "svelte";

  const browser = typeof window !== "undefined";

  let playerName = $state(browser ? LS.get("name", "") : "");
  let session = $state<GameSession | null>(null);
  let resuming = $state(false);
  let lobbyError = $state<LobbyError | null>(null);
  let inviteRoom = $state<string | null>(
    browser ? normalizeRoomCode(new URLSearchParams(location.search).get("room") ?? "") || null : null,
  );

  function setUrlRoom(room: string | null) {
    if (!browser) return;
    const url = new URL(location.href);
    if (room) url.searchParams.set("room", room);
    else url.searchParams.delete("room");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }

  function updatePlayerName(next: string) {
    const cleaned = sanitizeLobbyPlayerName(next);
    playerName = cleaned;
    LS.set({ name: cleaned });
  }

  function connectLobby(name: string) {
    const transport = createWebRtcTransport({
      signalUrl: new URL(__SIGNAL_URL__, location.href).href,
    });
    const lobbyPeerId = createPeerId();
    return createLobbyClient<CampaignSaveMeta>({
      selfId: lobbyPeerId,
      name,
      transport,
      joinCanvasRoom: (opts) =>
        joinRoom({
          room: opts.room,
          selfId: peerId(opts.selfId),
          name: opts.name,
          transport,
          parseMsg: opts.parseMsg,
          parsePresence: opts.parsePresence,
          parseState: opts.parseState,
        }),
    });
  }

  function openSession(next: ActiveGameSession, initialSave: Save | null = null) {
    lobbyError = null;
    session?.close();
    writeActiveSession(next);
    setUrlRoom(next.mode === "solo" ? null : next.room);
    try {
      session = new GameSession(
        next.mode === "join"
          ? {
              mode: "join",
              room: next.room,
              ...(next.password ? { password: next.password } : {}),
              persist: true,
            }
          : {
              mode: next.mode,
              ...(next.mode === "host" ? { room: next.room } : {}),
              ...(next.mode === "host" && next.password ? { password: next.password } : {}),
              saveId: next.saveId,
              title: next.title,
              save: initialSave,
              persist: true,
            },
      );
      window.DEBUG = session.debugApi();
    } catch (cause) {
      lobbyError = {
        ...(next.mode !== "solo" ? { room: next.room } : {}),
        message: cause instanceof Error ? cause.message : String(cause),
      };
      writeActiveSession(null);
      setUrlRoom(null);
    }
  }

  function handleCreateGame(request: LobbyCreateRequest<Save, CampaignSaveMeta>) {
    const saveId = request.save?.summary.id ?? crypto.randomUUID();
    const initialSave = request.save?.save ?? null;
    if (request.mode === "solo") {
      openSession({ mode: "solo", saveId, title: request.title }, initialSave);
    } else {
      const room = createRoomCode();
      openSession(
        {
          mode: "host",
          room,
          saveId,
          title: request.title,
          ...(request.password ? { password: request.password } : {}),
        },
        initialSave,
      );
    }
  }

  function handleJoinGame(request: LobbyJoinRequest) {
    const room = normalizeRoomCode(request.room);
    if (!room) return;
    openSession({
      mode: "join",
      room,
      ...(request.password ? { password: request.password } : {}),
    });
  }

  function leaveToLobby(nextError: LobbyError | null = null) {
    const replaced = session?.replaced;
    session?.close();
    session = null;
    if (!replaced) {
      writeActiveSession(null);
      setUrlRoom(null);
    }
    if (browser) delete window.DEBUG;
    inviteRoom = null;
    lobbyError = nextError;
  }

  // If a peer entered the wrong room password, return straight to the lobby with the password prompt open.
  $effect(() => {
    if (session?.errorCode === "wrong-password" && session.room) {
      const targetRoom = session.room;
      leaveToLobby({
        room: targetRoom,
        code: "wrong-password",
        message: "Wrong password. Try again.",
      });
    }
  });

  // On page boot: migrate any legacy localStorage save and resume an active tab session across reloads.
  if (browser) {
    const pendingActive = readActiveSession();
    if (pendingActive) {
      resuming = true;
      void (async () => {
        await migrateLegacySave();
        try {
          if (pendingActive.mode === "join") {
            openSession(pendingActive);
          } else {
            const existing = await saveLibrary.get(pendingActive.saveId);
            openSession(pendingActive, existing?.save ?? null);
          }
        } finally {
          resuming = false;
        }
      })();
    } else {
      void migrateLegacySave();
    }
  }

  onDestroy(() => {
    session?.close();
    if (browser) delete window.DEBUG;
  });

  const replayHref = `/replay?src=library${DEBUG_ID ? `&DEBUG_ID=${DEBUG_ID}` : ""}`;
</script>

<svelte:head>
  <title>Pandemic Legacy: Season 2</title>
</svelte:head>

{#if session?.fatal}
  <main class="landing">
    <Engraving />
    <section>
      <h1>Disconnected</h1>
      <p>{session.fatal}</p>
      <button class="primary" onclick={() => leaveToLobby()}>Back to lobby</button>
    </section>
  </main>
{:else if session?.state}
  <svelte:boundary>
    <Game {session} onleave={() => leaveToLobby()} />
    {#snippet failed(error)}
      <Crash {error} session={session!} />
    {/snippet}
  </svelte:boundary>
{:else if session || resuming}
  <main class="landing">
    <Engraving />
    <section>
      <h1>{resuming ? "Restoring table" : `Joining ${session?.room ?? "room"}`}</h1>
      <p>
        {#if resuming}
          Loading your saved campaign from this browser…
        {:else}
          Status: {session?.status}. Waiting for the host to answer.
        {/if}
      </p>
      <button onclick={() => leaveToLobby()}>Back to lobby</button>
    </section>
  </main>
{:else}
  <GameLobby
    title="Legacy"
    description="A co-op Pandemic Legacy: Season 2 campaign for two to four players. Set your name to join an open table, host your own game, or continue a campaign saved in this browser."
    {playerName}
    onPlayerNameChange={updatePlayerName}
    {connectLobby}
    {saveLibrary}
    {inviteRoom}
    error={lobbyError}
    onClearError={() => (lobbyError = null)}
    onCreateGame={handleCreateGame}
    onJoinGame={handleJoinGame}
    labels={{
      newGame: "campaign",
      createOnline: "Host new campaign",
      playSolo: "Play solo",
      savedGames: "Your saved campaigns",
      openGames: "Open games",
    }}
  >
    {#snippet background()}
      <Engraving />
    {/snippet}
    {#snippet footer()}
      <a class="replay-link" href={replayHref} target="_blank" data-testid="lobby-replays"
        >Replays</a
      >
    {/snippet}
  </GameLobby>
{/if}

<style>
  .landing {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background:
      radial-gradient(ellipse 60% 55% at 50% 50%, rgb(255 226 170 / 0.07), transparent 70%),
      var(--table);
    color: var(--ink);
    font-family: var(--font-ui);
    overflow: hidden;
  }

  section {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    width: min(26rem, 90vw);
    animation: rise 700ms 150ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
  }

  @keyframes rise {
    from {
      opacity: 0;
      translate: 0 0.8rem;
    }
  }

  h1 {
    margin: 0 0 -0.2rem;
    font-family: var(--font-display);
    font-size: 4.5rem;
    font-weight: 400;
    line-height: 0.95;
    letter-spacing: -0.01em;
  }

  p {
    margin: 0;
    color: #c3b8a3;
    font-size: 1rem;
    line-height: 1.5;
  }

  button {
    align-self: flex-start;
    padding: 0.55rem 0.95rem;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 0.95rem;
    cursor: pointer;
    transition:
      border-color 150ms ease,
      background 150ms ease;
  }

  button:hover {
    border-color: var(--paper);
    background: var(--wash);
  }

  .primary {
    border-color: var(--paper);
    background: var(--paper);
    color: var(--paper-ink);
    font-weight: 700;
  }

  .primary:hover {
    background: #e9dec5;
  }

  .replay-link {
    padding: 0.32rem 0.68rem;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: rgb(22 19 15 / 0.9);
    color: var(--muted);
    font-size: 0.8rem;
    text-decoration: none;
    transition:
      border-color 150ms ease,
      color 150ms ease;
  }

  .replay-link:hover {
    border-color: var(--paper);
    color: var(--ink);
  }
</style>
