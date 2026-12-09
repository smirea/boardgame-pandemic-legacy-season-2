import { buildLobbyRoomInfo } from "@stefan.inc/boardgame-engine";
import {
  CursorTracker,
  GonePlayerTracker,
  scheduleIdle,
} from "@stefan.inc/boardgame-engine/browser";
import {
  createGameSession,
  framesOf,
  gameIndexOf,
  nextDecision,
  parseSave,
  publicState,
  recordStep,
  reject,
  startRecord,
  toSave,
} from "@repo/game";
import type {
  Command,
  EngineState,
  GameRecord,
  GameSession as Engine,
  PlayerId,
  PublicState,
  Save,
} from "@repo/game";
import {
  createHost,
  createMemoryTransport,
  createWebRtcTransport,
  joinHost,
  peerId,
} from "@stefan.inc/game-networking";
import type {
  ConnectionStatus,
  HostSession,
  PeerId,
  PeerInfo,
  Session,
} from "@stefan.inc/game-networking";
import { LS } from "../storage";
import { createDebugApi } from "./debug";
import type { DebugApi } from "./debug";
import { parseMsg, parsePresence, parseState } from "./protocol";
import type { CursorTool, Msg, Point, Presence, Stroke } from "./protocol";
import { describePhase, saveLibrary } from "./saves";
import { Sketch } from "./sketch.svelte";
import { flushGames, keepSoon, keepStoredGame } from "../replay/library.ts";
import {
  readActiveSession,
  saveStoredDrawings,
  saveStoredUndo,
  storedDrawings,
  storedId,
  storedName,
  storedRecord,
  storedUndo,
  writeActiveSession,
} from "./stored";

const DRAWINGS_SAVE_MS = 1000;
/** How long a seated player may be gone before the host gets up for them while the table waits on a vote. */
const GONE_MS = 20_000;

/** Whether the game cannot go on until everyone seated has agreed to something. */
function tableWaits(state: PublicState): boolean {
  const { campaign, table } = state.world;
  return (
    state.phase === "setup.supply" ||
    state.phase === "over" ||
    state.phase === "upkeep" ||
    campaign.briefing.length > 0 ||
    table.undoVote !== null ||
    nextDecision(state.world)?.t === "scarVote"
  );
}
/** A recording runs to a few megabytes, which the host sends in 16 KB frames. */
const RECORD_ASK_MS = 30_000;

export type Mode = "solo" | "host" | "join";
export type { MapPing, UiPing } from "./sketch.svelte";

export type GameSessionOptions = {
  mode: Mode;
  room?: string;
  password?: string;
  saveId?: string;
  title?: string;
  save?: Save | null;
  player?: string;
  /** False for isolated debug/studio sessions that neither read nor write browser storage. */
  persist?: boolean;
};

/** What the game screen needs from a session. A replay supplies the same shape with nothing behind it. */
export type SessionView = Pick<
  GameSession,
  | "state"
  | "player"
  | "rename"
  | "status"
  | "peers"
  | "cursors"
  | "drawings"
  | "pings"
  | "uiPings"
  | "notice"
  | "mode"
  | "room"
  | "roomTitle"
  | "locked"
  | "send"
  | "pointer"
  | "stroke"
  | "redraw"
  | "clearMyDrawings"
  | "ping"
  | "pingUi"
  | "exportSave"
  | "importSave"
  | "newCampaign"
  | "exportRecord"
>;

/**
 * One player's connection to a game room. The host owns the engine and gives the session every state it reaches,
 * which sends each peer the whole of it once and then what each transition changed. Peers hold that, save it into
 * their own browser's save library, and forward commands.
 */
export class GameSession {
  state = $state.raw<PublicState | null>(null);
  status = $state<ConnectionStatus>("connecting");
  peers = $state.raw<PeerInfo[]>([]);
  cursors = $state.raw<Record<string, Point & { tool?: CursorTool }>>({});
  notice = $state<{ text: string; at: number } | null>(null);
  fatal = $state<string | null>(null);
  errorCode = $state<string | null>(null);
  roomTitle = $state("");
  /** True once this browser's player joined from a newer tab, which holds the game now. */
  replaced = false;

  readonly mode: Mode;
  readonly room: string | null;
  readonly locked: boolean;
  readonly selfId;
  /** This browser's person at the table: the same id the connection introduces it by. */
  readonly player: PlayerId;
  saveId: string | null;

  readonly #net: Session<Msg, Presence, PublicState>;
  /** The same session, on the browser that hosts. */
  readonly #host: HostSession<Msg, Presence, PublicState> | null = null;
  /** The game itself, which only the host runs. */
  readonly #engine: Engine | null = null;
  readonly #sketch: Sketch;
  /** The game in progress, recorded step by step. Only the host keeps one. */
  #record: GameRecord | null = null;
  #sender: { command: Command; by: string | null } | null = null;
  /** A peer's requests for the host's recording, answered together by the next one that arrives. */
  #recordAsks: ((record: string | null) => void)[] = [];
  /** Prevents re-seating a player mid-game after they explicitly vacated their seat. */
  #resumedGame: number | null = null;
  readonly #cursors = new CursorTracker();
  readonly #unsubCursors: () => void;
  #storageFailed = false;
  #drawingsTimer: ReturnType<typeof setTimeout> | null = null;
  #cancelIdleSave: (() => void) | null = null;
  readonly #gone: GonePlayerTracker;

  /** False for a session that stands apart from this browser's saves, which neither reads nor writes storage. */
  readonly #persist: boolean;

  constructor(options: GameSessionOptions) {
    this.mode = options.mode;
    this.#persist = options.persist ?? options.save === undefined;
    this.selfId = options.player ? peerId(options.player) : storedId();
    this.player = this.selfId as string as PlayerId;
    this.room = options.mode === "solo" ? null : (options.room ?? null);
    this.locked = Boolean(options.password);
    this.saveId =
      options.mode === "join"
        ? null
        : (options.saveId ?? (this.#persist ? crypto.randomUUID() : null));
    this.roomTitle =
      options.title?.trim() || (options.mode === "join" ? "" : `${storedName()}'s campaign`);

    const transport =
      options.mode === "solo"
        ? createMemoryTransport()
        : createWebRtcTransport({
            signalUrl: new URL(__SIGNAL_URL__, location.href).href,
          });
    const config = {
      selfId: this.selfId,
      name: storedName(),
      transport,
      ...(this.room ? { room: this.room } : {}),
      ...(options.password ? { password: options.password } : {}),
      parseMsg,
      parsePresence,
    };
    if (options.mode === "join")
      this.#net = joinHost<Msg, Presence, PublicState>({ ...config, parseState });
    else this.#net = this.#host = createHost<Msg, Presence, PublicState>(config);

    const keepsDrawings = options.mode !== "join" && this.#persist;
    this.#sketch = new Sketch(
      this.selfId,
      (msg) => {
        if (this.status === "connected") this.#net.send(msg);
      },
      keepsDrawings ? () => this.#saveDrawingsSoon() : undefined,
    );
    if (keepsDrawings) {
      this.#sketch.restore(storedDrawings(this.saveId));
      addEventListener("pagehide", this.#saveDrawings);
    }

    this.#unsubCursors = this.#cursors.subscribe((tracked) => {
      const next: Record<string, Point & { tool?: CursorTool }> = {};
      for (const [id, entry] of Object.entries(tracked)) {
        next[id] = entry.tool
          ? { x: entry.x, z: entry.y, tool: entry.tool }
          : { x: entry.x, z: entry.y };
      }
      this.cursors = next;
    });
    this.#gone = new GonePlayerTracker({
      graceMs: GONE_MS,
      onTimeout: (player) => this.#apply({ type: "LEAVE", player: player as PlayerId }, null),
    });

    this.#net.on("status", (status) => {
      this.status = status;
      // The game arrives whole with the link. Drawings and save metadata are asked for once connected.
      if (!this.#engine && status === "connected") this.#net.send({ t: "draw-ask" });
      if (this.#host && status === "connected") this.#publishRoom();
    });
    this.#net.on("state", (state) => {
      this.state = state;
      this.#sitDown();
      this.#persistPeerState();
    });
    this.#net.on("peers", (peers) => this.#onPeers(peers));
    this.#net.on("presence", (presence, from) => {
      this.#cursors.update(
        from,
        presence
          ? { x: presence.x, y: presence.z, ...(presence.tool ? { tool: presence.tool } : {}) }
          : null,
      );
    });
    this.#net.on("error", (error) => {
      if (error.code === "replaced") this.replaced = true;
      if (error.code === "invalid-state") {
        this.errorCode = error.code;
        this.fatal =
          "The host is running a different version of the game. Reload this page, and ask the host to reload theirs.";
      } else if (error.fatal) {
        this.errorCode = error.code;
        this.fatal = error.message;
      } else console.warn(error.code, error.message);
    });
    this.#net.on("message", (msg, from) => this.#onMessage(msg, from));
    this.status = this.#net.status;

    if (options.mode !== "join") {
      const save = options.save ?? null;
      const undo = this.#persist && save ? storedUndo(this.saveId) : [];
      // Read before the first change can put a new game's recording in its place.
      if (this.#persist)
        void keepStoredGame().catch((error) =>
          console.warn("The last recording was not kept:", error),
        );
      this.#record = this.#persist ? storedRecord(save) : null;
      this.#engine = createGameSession({ seed: Math.floor(Math.random() * 2 ** 31), save, undo });
      this.#engine.subscribe(({ after }) => this.#reached(after));
      this.#reached(this.#engine.state);
      this.#sitDown();
      this.#tidyLobby();
    }
  }

  /** Takes a state the host's game has reached: shows it, records it, saves it and sends it to every peer. */
  #reached(engine: EngineState) {
    const before = this.state;
    const after = publicState(engine);
    if (
      before &&
      before.world === after.world &&
      before.phase === after.phase &&
      before.canUndo === after.canUndo
    )
      return;
    this.state = after;
    if (before) this.#remember(before, after);
    else if (this.#record) {
      const tip = framesOf(this.#record).at(-1)!;
      if (recordStep(this.#record, tip, after, { at: Date.now(), by: null, command: null })) {
        this.#store({ record: this.#record });
        if (this.#persist) keepSoon(this.#record, after);
      }
    }
    if (before && before.phase !== "lobby" && after.phase === "lobby")
      queueMicrotask(() => {
        this.#tidyLobby();
        this.#sitDown();
      });
    this.#persistHostState(engine, before === null);
    if (this.#net.status !== "closed") {
      this.#host!.setState(after);
      this.#publishRoom();
    }
    queueMicrotask(() => this.#tidyVotes());
  }

  #persistHostState(engine: EngineState, immediate: boolean) {
    if (!this.#persist || !this.saveId) return;
    const save = this.save();
    if (!save) return;
    const payload = { id: this.saveId, name: this.roomTitle, save };
    if (immediate) {
      void saveLibrary.put(payload).catch((error) => this.#onSaveError(error));
    } else {
      saveLibrary.putSoon(payload);
    }
    try {
      saveStoredUndo(this.saveId, engine.undo);
    } catch (error) {
      console.warn("Could not keep undo stack:", error);
    }
  }

  #persistPeerState() {
    if (!this.#persist || this.#engine || !this.saveId) return;
    const save = this.save();
    if (!save) return;
    saveLibrary.putSoon({
      id: this.saveId,
      ...(this.roomTitle ? { name: this.roomTitle } : {}),
      save,
    });
  }

  #onSaveError(error: unknown) {
    console.warn("The game could not be saved in this browser:", error);
    if (!this.#storageFailed) {
      this.#say(
        "This browser cannot save the game: its storage is full. Export the campaign from the Menu.",
      );
      this.#storageFailed = true;
    }
  }

  #publishedPlayers(): string[] {
    const names: string[] = [];
    const seen = new Set<string>();
    for (const peer of this.peers) {
      if (!peer.connected) continue;
      const seated = this.state?.world.table.seats.find(
        (entry) => (entry.player as string) === peer.id,
      )?.name;
      const label = (seated || peer.name || "").trim();
      if (label && !seen.has(peer.id)) {
        seen.add(peer.id);
        names.push(label);
      }
    }
    if (names.length === 0) {
      const selfName = this.#nameOf(this.selfId) ?? storedName();
      if (selfName) names.push(selfName);
    }
    return names;
  }

  #publishRoom() {
    if (!this.#host || this.mode !== "host" || !this.state || this.#net.status === "closed") return;
    const { campaign } = this.state.world;
    this.#host.publish(
      buildLobbyRoomInfo({
        title: this.roomTitle,
        hostName: this.#nameOf(this.selfId) ?? storedName(),
        players: this.#publishedPlayers(),
        maxPlayers: 4,
        status: describePhase(this.state),
        ...(this.saveId ? { saveId: this.saveId } : {}),
        meta: {
          month: campaign.month,
          attempt: campaign.attempt,
          phase: this.state.phase,
        },
      }),
    );
  }

  get drawings() {
    return this.#sketch.drawings;
  }

  get pings() {
    return this.#sketch.pings;
  }

  get uiPings() {
    return this.#sketch.uiPings;
  }

  get record() {
    return this.#record;
  }

  #onPeers(peers: PeerInfo[]) {
    this.peers = peers;
    const present = new Set(
      peers.filter((peer) => peer.connected).map((peer) => peer.id as string),
    );
    this.#cursors.retain(present);
    this.#tidyLobby();
    this.#tidyVotes();
    this.#publishRoom();
  }

  #onMessage(msg: Msg, from: PeerId) {
    switch (msg.t) {
      case "draw-ask": {
        if (!this.#engine) return;
        if (this.saveId) {
          this.#net.send({ t: "save-meta", saveId: this.saveId, name: this.roomTitle }, from);
        }
        // What the peer holds of the map's drawings may be from before this host restarted, so it starts clean.
        this.#net.send({ t: "draw-clear" }, from);
        for (const drawn of this.#sketch.whole()) this.#net.send(drawn, from);
        return;
      }
      case "save-meta": {
        if (this.#engine) return;
        this.saveId = msg.saveId;
        this.roomTitle = msg.name;
        this.#persistPeerState();
        return;
      }
      case "rejected":
        return this.#say(msg.reason);
      case "record-ask":
        if (this.#engine) this.#net.send({ t: "record", record: this.#record }, from);
        return;
      case "record": {
        if (this.#engine) return;
        const record = msg.record && JSON.stringify(msg.record);
        for (const answer of this.#recordAsks.splice(0)) answer(record);
        return;
      }
      case "command": {
        if (!this.#engine) return;
        const reason = this.#apply(msg.command, this.#nameOf(from));
        if (reason) this.#net.send({ t: "rejected", reason }, from);
        return;
      }
      default:
        this.#sketch.receive(msg);
        if (this.#engine) this.#net.send(msg, { except: from });
    }
  }

  #nameOf(player: string): string | null {
    return (
      this.state?.world.table.seats.find((entry) => entry.player === player)?.name ??
      this.peers.find((peer) => peer.id === player)?.name ??
      null
    );
  }

  /** A player in the lobby is seated as soon as they arrive. Playing on one screen, they hold two seats from the start. */
  #sitDown() {
    const state = this.state;
    if (!state) return;
    const held = () =>
      this.state!.world.table.seats.filter((entry) => entry.player === this.player).length;
    const name = storedName();
    if (state.phase === "lobby") {
      this.#resumedGame = null;
      const join: Command = { type: "JOIN", player: this.player, name };
      if (held() === 0 && !this.explain(join)) this.send(join);
      const another: Command = { type: "ADD_SEAT", player: this.player };
      if (this.mode === "solo" && held() === 1 && !this.explain(another)) this.send(another);
      return;
    }
    const { game, campaign, table } = state.world;
    if (
      !game ||
      this.mode === "solo" ||
      state.phase === "upkeep" ||
      state.phase === "over" ||
      state.phase === "finished"
    )
      return;
    const index = gameIndexOf(state);
    if (this.#resumedGame === index) return;
    this.#resumedGame = index;
    if (held() > 0) return;
    const present = new Set(
      this.peers.filter((peer) => peer.connected).map((peer) => peer.id as string),
    );
    for (const seat of game.seats) {
      const character = campaign.characters[game.players[seat]!.character];
      if (character?.player !== this.player) continue;
      const holder = table.seats.find((entry) => entry.seat === seat);
      if (holder && holder.player !== this.player && present.has(holder.player)) continue;
      const take: Command = { type: "TAKE_SEAT", player: this.player, name, seat };
      if (!this.explain(take)) this.send(take);
    }
  }

  /** The host gets up for anyone who left the lobby, so the rest are not left waiting on them to ready. */
  #tidyLobby() {
    const state = this.state;
    if (!this.#engine || this.mode === "solo" || state?.phase !== "lobby") return;
    const here = new Set(
      this.peers.filter((peer) => peer.connected).map((peer) => peer.id as string),
    );
    here.add(this.selfId);
    const gone = new Set(
      state.world.table.seats.map((entry) => entry.player).filter((player) => !here.has(player)),
    );
    for (const player of gone) this.#apply({ type: "LEAVE", player }, null);
  }

  #tidyVotes() {
    const state = this.state;
    const here = new Set(
      this.peers.filter((peer) => peer.connected).map((peer) => peer.id as string),
    );
    here.add(this.selfId);
    this.#gone.reconcile({
      active: Boolean(this.#engine && this.mode !== "solo" && state && state.phase !== "lobby"),
      waiting: state ? tableWaits(state) : false,
      selfId: this.selfId,
      seatedIds: state ? state.world.table.seats.map((entry) => entry.player) : [],
      connectedIds: here,
    });
  }

  /** Keeps the name for next time and renames this player across the networking roster and seated table. */
  rename(name: string) {
    const cleaned = name.trim();
    if (!cleaned) return;
    LS.set({ name: cleaned });
    if (this.#net.status !== "closed") this.#net.setName(cleaned);
    const join: Command = { type: "JOIN", player: this.player, name: cleaned };
    if (!this.explain(join)) this.send(join);
    this.#publishRoom();
  }

  get online() {
    return this.status === "connected";
  }

  #say(text: string) {
    this.notice = { text, at: Date.now() };
  }

  #store(values: Parameters<typeof LS.set>[0]) {
    if (!this.#persist) return;
    try {
      LS.set(values);
    } catch (error) {
      console.warn("The game could not be saved in this browser:", error);
      if ("record" in values) LS.delete("record");
      this.#onSaveError(error);
    }
  }

  #saveDrawingsSoon() {
    if (this.#drawingsTimer !== null) return;
    this.#drawingsTimer = setTimeout(() => {
      this.#cancelIdleSave = scheduleIdle(this.#saveDrawings, {
        timeout: 2000,
        fallbackDelayMs: 0,
      });
    }, DRAWINGS_SAVE_MS);
  }

  #saveDrawings = () => {
    if (this.#drawingsTimer === null) return;
    clearTimeout(this.#drawingsTimer);
    this.#drawingsTimer = null;
    this.#cancelIdleSave?.();
    this.#cancelIdleSave = null;
    if (this.#persist && this.saveId) {
      try {
        saveStoredDrawings(this.saveId, this.#sketch.drawings);
      } catch (error) {
        this.#onSaveError(error);
      }
    }
  };

  /** Adds the change to the recording of the game it belongs to, starting a new recording when a new game begins. */
  #remember(before: PublicState, after: PublicState) {
    if (!this.#record || gameIndexOf(this.#record.initial) !== gameIndexOf(before))
      this.#record = startRecord(before, Date.now());
    const sender = this.#sender;
    this.#sender = null;
    const entry = { at: Date.now(), by: sender?.by ?? null, command: sender?.command ?? null };
    if (!recordStep(this.#record, before, after, entry)) return;
    this.#store({ record: this.#record });
    if (this.#persist) keepSoon(this.#record, after);
  }

  #apply(
    command: Command,
    by: string | null = this.mode === "solo" ? null : this.#nameOf(this.selfId),
  ): string | null {
    const reason = this.#engine!.check(command);
    if (!reason) {
      this.#sender = { command, by };
      try {
        this.#engine!.dispatch(command);
      } finally {
        this.#sender = null;
      }
    }
    return reason;
  }

  /** Why a command would be refused right now, checked against the state this client can see. */
  explain(command: Command): string | null {
    if (!this.state) return "Not connected";
    return reject(this.state.world, command, this.state.canUndo);
  }

  send(command: Command) {
    if (this.#engine) {
      const reason = this.#apply(command);
      if (reason) this.#say(reason);
    } else if (this.online) {
      this.#net.send({ t: "command", command });
    } else {
      this.#say("Reconnecting to the host");
    }
  }

  pointer(point: Presence) {
    if (this.status === "connected") this.#net.sendPresence(point);
  }

  /** Adds a point to this player's stroke `id` on the map, starting it if it is new. */
  stroke(id: string, point: Point) {
    this.#sketch.stroke(id, point);
  }

  /** Puts `strokes` in place of a player's strokes on the map, as an eraser does. */
  redraw(player: string, strokes: Stroke[]) {
    this.#sketch.redraw(player, strokes);
  }

  clearMyDrawings() {
    this.#sketch.clearMine();
  }

  ping(point: Point) {
    this.#sketch.ping(point);
  }

  pingUi(targets: string[]) {
    this.#sketch.pingUi(targets);
  }

  save(): Save | null {
    return this.state ? toSave(this.state.world) : null;
  }

  /** Any player can export: everyone holds the whole state. */
  exportSave(): string {
    return JSON.stringify(this.save());
  }

  /**
   * The recording of the game in progress, or of the last one until the next begins. Only the host keeps one, so a
   * peer asks the host for it.
   */
  exportRecord(): Promise<string | null> {
    if (this.#engine) return Promise.resolve(this.#record ? JSON.stringify(this.#record) : null);
    if (!this.online) return Promise.reject(new Error("Reconnecting to the host"));
    return new Promise((resolve, reject) => {
      const answer = (record: string | null) => {
        clearTimeout(timer);
        resolve(record);
      };
      const timer = setTimeout(() => {
        this.#recordAsks = this.#recordAsks.filter((entry) => entry !== answer);
        reject(new Error("The host did not send the recording"));
      }, RECORD_ASK_MS);
      this.#recordAsks.push(answer);
      this.#net.send({ t: "record-ask" });
    });
  }

  /** Replaces the active room's campaign with an imported save, persists it to the save library, and reloads. */
  importSave(raw: unknown) {
    if (!this.#engine) throw new Error("Only the host can load a campaign");
    const save = parseSave(typeof raw === "string" ? JSON.parse(raw) : raw);
    const targetId = this.saveId ?? crypto.randomUUID();
    this.saveId = targetId;
    const active = readActiveSession();
    if (active && active.mode !== "join") {
      writeActiveSession({ ...active, saveId: targetId });
    }
    void Promise.all([
      saveLibrary.put({ id: targetId, name: this.roomTitle, save }),
      flushGames(),
    ]).finally(() => {
      LS.delete("record");
      LS.delete("undo");
      saveStoredDrawings(targetId, {});
      location.reload();
    });
  }

  /** Starts a fresh campaign in a new save slot without erasing earlier saved campaigns. */
  newCampaign() {
    if (!this.#engine) throw new Error("Only the host can start a new campaign");
    const nextSaveId = crypto.randomUUID();
    const active = readActiveSession();
    if (active && active.mode !== "join") {
      writeActiveSession({ ...active, saveId: nextSaveId, title: `${storedName()}'s campaign` });
    }
    void Promise.all([saveLibrary.flush(), flushGames()]).finally(() => {
      LS.delete("record");
      LS.delete("undo");
      location.reload();
    });
  }

  debugApi(): DebugApi {
    return createDebugApi(this);
  }

  close() {
    void saveLibrary.flush();
    void flushGames();
    this.#saveDrawings();
    this.#gone.dispose();
    removeEventListener("pagehide", this.#saveDrawings);
    this.#unsubCursors();
    this.#cursors.dispose();
    this.#sketch.dispose();
    try {
      if (this.#host && this.#net.status !== "closed") this.#host.publish(null);
    } catch {
      // session already closing
    }
    this.#net.close();
  }
}
