#!/usr/bin/env bun
import { botCommand, phaseOf } from "@repo/game";
import type { PublicState } from "@repo/game";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import type { BrowserContext, Page } from "playwright";
import { actionSave, sleep, WINDOW_ARGS } from "./bench.ts";

/*
 * A table of real browsers over real WebRTC:
 * - Players set their names first in the open lobby and see each other's names live.
 * - Players draw in the background of the lobby and everyone in the lobby sees the strokes.
 * - Host creates a password-protected game room; everyone in the lobby sees it listed with host/player names.
 * - A wrong room password is rejected cleanly; matching passwords connect peers into the game and leave the lobby.
 * - Commands from every seat converge, map drawing/pings/erasing sync, and both peer & host reloads reconnect.
 * - Peers automatically store the campaign in their own browser's saved games and can re-host from that save.
 *
 *   ./apps/playtest/src/netcheck.ts --url http://127.0.0.1:6390 --peers 3
 */

const { values: flags } = parseArgs({
  options: {
    url: { type: "string", default: "http://boardgame-pandemic-legacy-season-2.localhost:6190" },
    password: { type: "string", default: "table-secret" },
    peers: { type: "string", default: "3" },
    month: { type: "string", default: "7" },
    steps: { type: "string", default: "40" },
    /** Lets no browser connect directly, so the run proves the TURN relays the signal Worker hands out. */
    relay: { type: "boolean", default: false },
    width: { type: "string", default: "1440" },
    height: { type: "string", default: "810" },
  },
});
const PEERS = Number(flags.peers);
const STEPS = Number(flags.steps);

type Traffic = {
  sent: Record<string, { n: number; bytes: number }>;
  got: Record<string, { n: number; bytes: number }>;
};
type Probe = { frames: number[]; last: number; on: boolean };
type Sketch = { strokes: Record<string, number>; points: number; pings: number; uiPings: number };
declare const window: Window & {
  DEBUG?: {
    getState(): unknown;
    setState(state: unknown): void;
    send(command: unknown): string | null;
    connection(): {
      mode: string;
      room: string | null;
      saveId: string | null;
      status: string;
      peers: number;
      fatal: string | null;
      errorCode: string | null;
    };
    sketch(): Sketch;
    fetchRecord(): Promise<string | null>;
  };
  __traffic: Traffic;
  __routes: () => Promise<string[]>;
  __probe: Probe;
};

/** Counts every frame each data channel carries, by its label, and how long each animation frame took. */
const INSTRUMENT = (relayOnly: boolean) => {
  const Native = RTCPeerConnection;
  const made: RTCPeerConnection[] = [];
  globalThis.RTCPeerConnection = new Proxy(Native, {
    construct(target, [config]: [RTCConfiguration?]) {
      const connection = new target(
        relayOnly ? { ...config, iceTransportPolicy: "relay" } : config,
      );
      made.push(connection);
      return connection;
    },
  });
  window.__routes = async () => {
    const routes: string[] = [];
    for (const connection of made) {
      if (connection.connectionState !== "connected") continue;
      const stats = [...(await connection.getStats()).values()] as Record<string, string>[];
      const pair = stats.find(
        (entry) => entry["type"] === "candidate-pair" && entry["state"] === "succeeded",
      );
      const local = stats.find((entry) => entry["id"] === pair?.["localCandidateId"]);
      routes.push(local?.["candidateType"] ?? "unknown");
    }
    return routes;
  };
  const traffic: Traffic = (window.__traffic = { sent: {}, got: {} });
  const tally = (side: Traffic["sent"], label: string, size: number) => {
    const lane = (side[label] ??= { n: 0, bytes: 0 });
    lane.n++;
    lane.bytes += size;
  };
  const sizeOf = (data: unknown) =>
    typeof data === "string"
      ? data.length
      : ((data as ArrayBuffer | ArrayBufferView).byteLength ?? 0);
  const send = RTCDataChannel.prototype.send;
  RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: never) {
    tally(traffic.sent, this.label, sizeOf(data));
    return send.call(this, data);
  };
  const create = RTCPeerConnection.prototype.createDataChannel;
  RTCPeerConnection.prototype.createDataChannel = function (
    this: RTCPeerConnection,
    ...args: Parameters<typeof create>
  ) {
    const channel = create.apply(this, args);
    channel.addEventListener("message", (event) =>
      tally(traffic.got, channel.label, sizeOf(event.data)),
    );
    return channel;
  };
  const probe: Probe = (window.__probe = { frames: [], last: 0, on: false });
  const tick = (now: number) => {
    if (probe.on && probe.last) probe.frames.push(now - probe.last);
    probe.last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const hash = (text: string) => createHash("sha1").update(text).digest("hex").slice(0, 10);

const browser = await chromium.launch({
  headless: false,
  args: [...WINDOW_ARGS, "--disable-background-timer-throttling"],
});

type Tab = { name: string; context: BrowserContext; page: Page; errors: string[] };
async function openLobbyTab(name: string): Promise<Tab> {
  const context = await browser.newContext({
    viewport: { width: Number(flags.width), height: Number(flags.height) },
    deviceScaleFactor: 1,
  });
  await context.addInitScript(INSTRUMENT, flags.relay);
  const page = await context.newPage();
  const tab: Tab = { name, context, page, errors: [] };
  page.on("pageerror", (error) => tab.errors.push(error.message));
  await page.goto(`${flags.url}/`);
  await page.locator("[data-testid=lobby-player-name-input]").fill(name);
  await page.locator("[data-testid=lobby-name-submit]").click();
  await page.locator("[data-testid=lobby-open-games]").waitFor({ state: "visible", timeout: 15_000 });
  return tab;
}

const stateOf = (tab: Tab) =>
  tab.page.evaluate(() => JSON.stringify(window.DEBUG?.getState() ?? null));
const connection = (tab: Tab) => tab.page.evaluate(() => window.DEBUG?.connection() ?? null);

const failures: string[] = [];
const check = (ok: boolean, text: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
  if (!ok) failures.push(text);
};

async function waitFor(predicate: () => Promise<boolean>, timeout = 15_000): Promise<boolean> {
  const started = performance.now();
  while (performance.now() - started < timeout) {
    if (await predicate()) return true;
    await sleep(50);
  }
  return false;
}

async function converged(host: Tab, tabs: Tab[], timeout = 10_000): Promise<number | null> {
  const started = performance.now();
  while (performance.now() - started < timeout) {
    const want = hash(await stateOf(host));
    const have = await Promise.all(tabs.map(async (tab) => hash(await stateOf(tab))));
    if (want !== hash("null") && have.every((value) => value === want))
      return performance.now() - started;
    await sleep(15);
  }
  for (const tab of [host, ...tabs]) {
    const text = await stateOf(tab);
    const state = JSON.parse(text) as {
      phase: string;
      world: { game: { log: unknown[] } | null };
    } | null;
    console.log(
      `     ${tab.name}: ${JSON.stringify(await connection(tab))} state ${hash(text)} ${state?.phase} log ${state?.world.game?.log.length}`,
    );
  }
  return null;
}

const allTabs: Tab[] = [];
try {
  // Everyone sets their name first and enters the open lobby.
  const host = await openLobbyTab("Captain Ada");
  allTabs.push(host);
  const peers = await Promise.all(
    Array.from({ length: PEERS }, (_, index) => openLobbyTab(`Crew ${index + 1}`)),
  );
  allTabs.push(...peers);
  const bystander = await openLobbyTab("Bystander");
  allTabs.push(bystander);

  const expectedNames = [host, ...peers, bystander].map((t) => t.name);
  const seesEveryone = await waitFor(async () => {
    const text = await bystander.page.locator("[data-testid=lobby-peers]").innerText();
    return expectedNames.every((name) => text.includes(name));
  }, 15_000);
  check(seesEveryone, `everyone's name is visible in the open lobby (${expectedNames.length} players)`);

  // Anyone can draw in the background of the lobby, and everyone in the lobby sees the strokes.
  // Drag in the left margin outside the centered cards so the background canvas receives the drag.
  await host.page.mouse.move(40, 220);
  await host.page.mouse.down();
  for (let step = 1; step <= 20; step++) {
    await host.page.mouse.move(40 + step * 3, 220 + step * 16);
  }
  await host.page.mouse.up();
  const lobbyDrawSynced = await waitFor(async () => {
    const counts = await Promise.all(
      [host, ...peers, bystander].map((tab) =>
        tab.page.locator("svg.bge-sketch-2d path").count(),
      ),
    );
    return counts.every((n) => n >= 2);
  }, 10_000);
  check(lobbyDrawSynced, `a background drawing made in the lobby appears on every lobby screen`);

  // Host creates a password-protected game room from the lobby.
  await host.page.locator("[data-testid=create-room-title]").fill("Netcheck Campaign");
  if (flags.password) {
    await host.page.locator("[data-testid=create-room-password]").fill(flags.password);
  }
  await host.page.locator("[data-testid=create-online-game]").click();
  await host.page.waitForFunction(() => Boolean(window.DEBUG?.getState()), null, { timeout: 30_000 });
  const room = (await connection(host))?.room;
  check(Boolean(room), `host created room ${room} and left the lobby`);

  // Everyone still in the lobby sees the host's game listed with its title, host name, and lock state.
  const roomVisible = await waitFor(async () => {
    const card = bystander.page.locator(`[data-testid="lobby-room-${room}"]`);
    if (!(await card.isVisible().catch(() => false))) return false;
    const text = await card.innerText();
    return text.includes("Netcheck Campaign") && text.includes("Captain Ada");
  }, 10_000);
  check(roomVisible, `everyone in the lobby sees the host's open game with its player names`);

  // A peer trying to join with the wrong password is refused cleanly and shown an inline error.
  if (flags.password) {
    const firstPeer = peers[0]!;
    await firstPeer.page.locator(`[data-testid="lobby-join-${room}"]`).click();
    await firstPeer.page.locator("[data-testid=room-password-input]").fill("definitely-wrong");
    await firstPeer.page.locator("[data-testid=room-password-submit]").click();
    const rejected = await firstPeer.page
      .locator("[data-testid=room-password-error]")
      .waitFor({ state: "visible", timeout: 10_000 })
      .then(
        () => true,
        () => false,
      );
    check(rejected, `wrong room password is rejected cleanly with an inline retry prompt`);
    // Now enter the right password for peer 1.
    await firstPeer.page.locator("[data-testid=room-password-input]").fill(flags.password);
    await firstPeer.page.locator("[data-testid=room-password-submit]").click();
    await firstPeer.page.waitForFunction(() => Boolean(window.DEBUG), null, { timeout: 30_000 });
  }

  // Remaining peers join with the right password.
  const joinStarted = performance.now();
  await Promise.all(
    peers.slice(flags.password ? 1 : 0).map(async (tab) => {
      await tab.page.locator(`[data-testid="lobby-join-${room}"]`).click();
      if (flags.password) {
        await tab.page.locator("[data-testid=room-password-input]").fill(flags.password);
        await tab.page.locator("[data-testid=room-password-submit]").click();
      }
      await tab.page.waitForFunction(() => Boolean(window.DEBUG), null, { timeout: 30_000 });
    }),
  );

  const tabs = [host, ...peers];
  const joined = await converged(host, peers, 30_000);
  check(
    joined !== null,
    `${PEERS} peers joined room ${room} and hold the host's state (${((performance.now() - joinStarted) / 1000).toFixed(1)} s)`,
  );

  // Bystander in the lobby now sees all game players listed inside the room card and gone from the lobby roster.
  const listedPlayersUpdated = await waitFor(async () => {
    const roomPlayers = await bystander.page
      .locator(`[data-testid="lobby-room-players-${room}"]`)
      .innerText();
    const lobbyPeers = await bystander.page.locator("[data-testid=lobby-peers]").innerText();
    return (
      tabs.every((t) => roomPlayers.includes(t.name)) &&
      !lobbyPeers.includes("Captain Ada") &&
      lobbyPeers.includes("Bystander")
    );
  }, 10_000);
  check(
    listedPlayersUpdated,
    `every game player's name shows on the listed room and they left the lobby channel`,
  );

  const seated = async () =>
    (JSON.parse(await stateOf(host)) as PublicState).world.table.seats.length;
  for (
    const started = performance.now();
    (await seated()) < PEERS + 1 && performance.now() - started < 5000;
  )
    await sleep(50);
  check(
    (await seated()) === PEERS + 1,
    `everyone was seated in the game lobby as they arrived (${await seated()} seats)`,
  );

  // Bystander drawing in the lobby does NOT leak into the game room.
  await bystander.page.mouse.move(45, 300);
  await bystander.page.mouse.down();
  for (let step = 1; step <= 10; step++) await bystander.page.mouse.move(45 + step * 3, 300 + step * 10);
  await bystander.page.mouse.up();
  await sleep(300);
  const gameSketchCount = await host.page.evaluate(() => window.DEBUG!.sketch().points);
  check(gameSketchCount === 0, `lobby drawings stay isolated from active games`);

  // The host loads a game under way, which reloads the host and peers follow into that game.
  const save = actionSave(Number(flags.month));
  await Promise.all([
    host.page.waitForEvent("load"),
    host.page.evaluate((next) => window.DEBUG!.setState(next), save),
  ]);
  await host.page.waitForFunction(
    (phase) => (window.DEBUG?.getState() as PublicState | null)?.phase === phase,
    phaseOf(save.world),
    { timeout: 30_000 },
  );
  const followed = await converged(host, peers, 30_000);
  check(followed !== null, `after the host loaded a save, every peer followed it into that game`);
  const routes = await host.page.evaluate(() => window.__routes());
  check(
    routes.length >= PEERS && (!flags.relay || routes.every((route) => route === "relay")),
    `the host reaches its ${PEERS} peers by: ${routes.join(", ")}`,
  );
  const seen = await connection(host);
  check(
    seen?.peers === PEERS + 1,
    `the host counts ${PEERS + 1} players connected (${seen?.peers})`,
  );
  for (const tab of tabs) await tab.page.waitForSelector(".anchor[data-city]", { timeout: 60_000 });
  await sleep(3000);

  // Commands from every seat converge across all browsers.
  let moving = true;
  const wander = async (tab: Tab, phase: number) => {
    for (let step = 0; moving; step++) {
      const x = Number(flags.width) / 2 + Math.sin(step / 11 + phase) * 380;
      const y = Number(flags.height) / 2 + Math.cos(step / 7 + phase * 2) * 170;
      await tab.page.mouse.move(x, y).catch(() => {});
      await sleep(16);
    }
  };
  const wandering = tabs.map((tab, index) => wander(tab, index * 1.7));

  const watched = peers[0]!;
  await Promise.all(
    tabs.map((tab) =>
      tab.page.evaluate(() => {
        window.__traffic.sent = {};
        window.__traffic.got = {};
        window.__probe.frames = [];
        window.__probe.on = true;
      }),
    ),
  );
  const rng = { seed: 11 };
  const latencies: number[] = [];
  let stuck = 0;
  for (let step = 0; step < STEPS; step++) {
    const state = JSON.parse(await stateOf(host)) as PublicState;
    if (!state.phase.startsWith("playing")) break;
    const command =
      state.world.campaign.briefing.length > 0
        ? ({ type: "ACK_BRIEFING" } as const)
        : botCommand(state.world, rng, 4);
    const sender = tabs[step % tabs.length]!;
    const before = hash(JSON.stringify(state));
    const refused = await sender.page.evaluate((next) => window.DEBUG!.send(next), command);
    if (refused) {
      check(false, `step ${step}: ${sender.name} was refused ${command.type}: ${refused}`);
      continue;
    }
    const started = performance.now();
    while (hash(await stateOf(host)) === before && performance.now() - started < 5000)
      await sleep(5);
    const took = await converged(host, peers, 5000);
    if (took === null) stuck++;
    else latencies.push(performance.now() - started);
    await sleep(250);
  }
  check(
    stuck === 0,
    `every browser held the host's state after each of ${latencies.length + stuck} commands (${stuck} did not)`,
  );
  const hostRecord = await host.page.evaluate(() => window.DEBUG!.fetchRecord());
  const peerRecord = await watched.page.evaluate(() => window.DEBUG!.fetchRecord());
  check(
    hostRecord !== null && peerRecord === hostRecord,
    `a peer saving the game's recording gets the host's (${peerRecord?.length ?? 0} bytes)`,
  );

  moving = false;
  await Promise.all(wandering);

  // Wait for camera to settle before drawing on the in-game map.
  const cityAt = (tab: Tab) =>
    tab.page.evaluate(() => {
      const box = document.querySelector(".anchor[data-city]")!.getBoundingClientRect();
      return `${box.x.toFixed(1)},${box.y.toFixed(1)},${box.width.toFixed(1)}`;
    });
  for (const tab of [host, watched]) {
    let still = 0;
    for (let last = "", tries = 0; still < 4 && tries < 120; tries++) {
      const now = await cityAt(tab);
      still = now === last ? still + 1 : 0;
      last = now;
      await sleep(200);
    }
    check(still >= 4, `${tab.name}'s board came to rest before drawing`);
  }

  const sketches = () =>
    Promise.all(tabs.map((tab) => tab.page.evaluate(() => JSON.stringify(window.DEBUG!.sketch()))));
  const agree = async (what: (sketch: Sketch) => boolean, timeout = 3000, lines = false) => {
    for (
      const started = performance.now();
      performance.now() - started < timeout;
      await sleep(40)
    ) {
      const seen = (await sketches()).map((text) =>
        lines ? JSON.stringify({ ...(JSON.parse(text) as Sketch), pings: 0, uiPings: 0 }) : text,
      );
      if (seen.every((text) => text === seen[0]) && what(JSON.parse(seen[0]!) as Sketch))
        return true;
    }
    console.log(`     sketches: ${(await sketches()).join(" | ")}`);
    return false;
  };
  const scribble = async (tab: Tab, y: number) => {
    await tab.page.mouse.move(420, y);
    await tab.page.keyboard.down("f");
    await tab.page.mouse.down();
    for (let step = 1; step <= 30; step++)
      await tab.page.mouse.move(420 + step * 14, y + Math.sin(step / 3) * 40);
    await tab.page.mouse.up();
    await tab.page.keyboard.up("f");
  };
  await scribble(host, 330);
  check(
    await agree((sketch) => sketch.points > 10 && Object.keys(sketch.strokes).length === 1),
    `in-game host drawing reaches every peer`,
  );
  const hostLines = Object.keys((JSON.parse((await sketches())[0]!) as Sketch).strokes);
  await scribble(watched, 450);
  check(
    await agree((sketch) => Object.keys(sketch.strokes).length === 2),
    `in-game peer drawing reaches everyone`,
  );
  await watched.page.click("[data-testid=draw-clear]");
  check(
    await agree(
      (sketch) => JSON.stringify(Object.keys(sketch.strokes)) === JSON.stringify(hostLines),
    ),
    `peer Erase mine leaves only the host's strokes`,
  );

  // Peer reload reconnects automatically to the same password-protected room.
  await watched.page.reload();
  await watched.page.waitForFunction(() => Boolean(window.DEBUG), null, { timeout: 30_000 });
  const back = await converged(host, peers, 20_000);
  check(
    back !== null && (await agree((sketch) => sketch.points > 10, 5000, true)),
    `reloaded peer reconnected to room ${room} with state and map drawings`,
  );

  // Host reload restores its saved game from IndexedDB and all peers reconnect cleanly.
  const reloadStarted = performance.now();
  await host.page.reload();
  await host.page.waitForFunction(() => Boolean(window.DEBUG?.getState()), null, {
    timeout: 30_000,
  });
  const everyone = await waitFor(
    async () => (await connection(host))?.peers === PEERS + 1,
    40_000,
  );
  check(
    everyone && (await converged(host, peers, 10_000)) !== null,
    `after host reload, all ${PEERS} peers reconnected with state (${((performance.now() - reloadStarted) / 1000).toFixed(1)} s)`,
  );

  // Peer leaves to lobby, sees the campaign saved in their OWN browser, and hosts a new room from that save!
  const expectedMonth = (JSON.parse(await stateOf(host)) as PublicState).world.campaign.month;
  await watched.page.getByRole("button", { name: "Menu" }).click();
  await watched.page.locator("[data-testid=leave-to-lobby]").click();
  await watched.page
    .locator("[data-testid=lobby-saved-games]")
    .waitFor({ state: "visible", timeout: 15_000 });

  const peerHasSave = await waitFor(async () => {
    const text = await watched.page.locator("[data-testid=lobby-saved-games]").innerText();
    return text.includes("Netcheck Campaign");
  }, 10_000);
  check(peerHasSave, `peer automatically saved the campaign in their own browser`);

  await watched.page.locator("[data-testid^=lobby-save-host-]").first().click();
  await watched.page.waitForFunction(() => Boolean(window.DEBUG?.getState()), null, {
    timeout: 30_000,
  });
  const peerHostedState = JSON.parse(await stateOf(watched)) as PublicState;
  const peerNewRoom = (await connection(watched))?.room;
  check(
    peerHostedState.world.campaign.month === expectedMonth &&
      Boolean(peerNewRoom) &&
      peerNewRoom !== room,
    `peer hosted a brand new room (${peerNewRoom}) directly from their own browser save at month ${expectedMonth}`,
  );

  for (const tab of allTabs)
    if (tab.errors.length)
      check(false, `${tab.name} page errors: ${[...new Set(tab.errors)].join(" | ")}`);
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
