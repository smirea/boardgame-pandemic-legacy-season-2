# Pandemic Legacy: Season 2

https://github.com/user-attachments/assets/5c0f7b7b-5461-4fce-ba7d-1afdd8399029

A co-op legacy board game for two to four friends, played in the browser on a 3D world map. Full rules, printed story, voice-acted narrative sequences, procedural sound effects, and adaptive ambient music. One player hosts and owns the campaign. Everyone else connects straight to the host over WebRTC. There is no game server.

```sh
bun install            # also installs the git hooks
bun run env:generate   # after editing .env or .env.local
bun run dev            # UI at http://boardgame-pandemic-legacy-season-2.localhost
bun run trailer:export # deterministically renders docs/media/trailer.mp4 + poster
```

## Play

On an unfolded iPhone Duo, turn the screen to landscape. Drag to pan the map, pinch to zoom and use Fit to see the whole board. Hold a city to inspect it. Tap a card or counter to see its details, then tap a listed action or tap the same item again to open it. Menu → Controls lists the touch and keyboard controls.

- **On one screen.** Set your name in the open lobby and choose "Play solo", or go to `/debug/game`. This runs the real game with every seat on one client and no networking, so one person can play a whole campaign. The table turns each turn to seat the active character at the bottom right.
- **With friends.** `bun run dev` starts an open signaling Worker too. Set your name to enter the lobby, where everyone sees open games, who is in the lobby, and can draw together on the background. Create a fresh campaign or host any saved campaign from your browser (with an optional per-room password), or join any listed game or invite link (`?room=CODE`). Once you join a table you leave the lobby and talk only to your peers over WebRTC. Every player's browser stores the campaigns they play locally, so anyone can later host a saved campaign from their own browser.

The dev page reaches the Worker at `/signal` on its own address, so a browser on another machine plays through whatever host name serves the page. The Worker only introduces players to the host without storing game data; game traffic goes peer to peer over WebRTC. A build (`bun run build`, the playtest lab) uses `SIGNAL_URL` instead.

To try several players in one browser, give each tab its own identity with `?DEBUG_ID=alice`, `?DEBUG_ID=bob`.

## Layout

- `packages/game`: the rules. The Effect Stack engine in `engine.ts` owns the phases, pure functions own the rules, and `content/` holds the map, cards and the Legacy deck. No browser APIs.
- `apps/signal`: the Cloudflare Worker used only to connect players. The networking itself is [`@stefan.inc/game-networking`](https://github.com/smirea/game-networking): a host, peers, a reliable lane for the game and a lossy lane for cursors.
- `apps/playtest`: the playtest lab, where AI players run the campaign in real browser tabs.
- `apps/ui`: the SvelteKit SPA. `lib/board` is the 3D board, `lib/hud` the screen around it, `lib/session` the bridge between the actor and the network.
- `docs/mechanics`: the rules catalogue the engine was built from, and `coverage.md`, which lists what is built, partly built, or missing.

## Things to know

- **Saves.** Every player's browser stores the campaigns they play (host, peer, or solo) in IndexedDB as plain `{ v, world }` JSON. Anyone can export a backup from the lobby or in-game menu, import one, or host any saved campaign directly from the lobby.
- **Changing the map.** Edit `packages/game/src/content/world.ts`, then run `apps/ui/scripts/gen-geometry.ts`. It regenerates board positions and the city pairs players may join with a supply line or sea lane.
- **Checking the rules.** `bun test` runs the rule tests and plays a full campaign with a random bot, checking that every command is legal and every invariant holds after it. `CAMPAIGNS=200 bun test packages/game/src/bot.test.ts` plays more seeds.
- **Cards.** City cards have no hand-made art. `apps/ui/src/lib/cards/mapArt.ts` draws each one from the map data: a crop around the city with a pin on it. `/debug/cards` shows every generated Player and Infection card.
- **Console helpers.** `window.DEBUG.getState()`, `saveState()`, `loadState()` and `setState(save)` are available while a game is open.
- **Scenario builders.** Tests and tools build a lobby of any month with `campaignAt(month)` in `packages/game/src/scenarios.ts`, for reaching late mechanics without playing nine months.
- **Playing a whole campaign with AI players.** `apps/playtest/README.md` covers the lab: configs, saves, player memories, and the parity report.
- **Replaying a game.** The host records every game as it is played. The menu saves the recording to a file, and `/replay` plays one back on the real game screen, step by step.

`AGENTS.md` lists the stack, conventions and product principles.
