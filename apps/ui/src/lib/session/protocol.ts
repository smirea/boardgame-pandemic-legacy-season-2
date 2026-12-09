import { parseSave, SAVE_VERSION } from "@repo/game";
import type { Command, GameRecord, PublicState } from "@repo/game";

export type Point = { x: number; z: number };

export type Stroke = { id: string; points: Point[] };

export type CursorTool = "pen" | "eraser";

/** What players draw on the map and point at. The host passes each one on to everyone else. */
export type SketchMsg =
  /** Points added to the end of one of a player's strokes, which starts the stroke if it is new. */
  | { t: "stroke"; player: string; id: string; points: Point[] }
  /** All of a player's strokes, in place of what was held: after an erase, and for a browser that just joined. */
  | { t: "strokes"; player: string; strokes: Stroke[] }
  | { t: "draw-clear" }
  | { t: "ping"; id: string; player: string; x: number; z: number }
  /** A ping aimed at a UI element by semantic target IDs, most specific first. */
  | { t: "ui-ping"; id: string; player: string; targets: string[] };

/** The game state itself is not a message: the session mirrors it from the host to every peer. */
export type Msg =
  /** A peer whose link just came up asks for what is drawn on the map and the campaign's save id. */
  | { t: "draw-ask" }
  | { t: "save-meta"; saveId: string; name: string }
  | { t: "command"; command: Command }
  | { t: "rejected"; reason: string }
  /** A peer asks for the host's recording of the game, which only the host keeps. */
  | { t: "record-ask" }
  | { t: "record"; record: GameRecord | null }
  | SketchMsg;

/** A cursor position on the board plane, with the drawing tool held if any, or null when off the board. */
export type Presence = (Point & { tool?: CursorTool }) | null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isPoint = (value: unknown) =>
  isRecord(value) && Number.isFinite(value["x"]) && Number.isFinite(value["z"]);
const isPoints = (value: unknown) => Array.isArray(value) && value.every(isPoint);
const isStroke = (value: unknown) =>
  isRecord(value) && typeof value["id"] === "string" && isPoints(value["points"]);
const isPingTargets = (value: unknown) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= 8 &&
  value.every((entry) => typeof entry === "string" && entry.length > 0 && entry.length <= 256);

/**
 * Wire boundary. Friends are trusted not to forge states, but a malformed frame must not reach the
 * engine, so each message is checked for its tag and the fields the handlers read.
 */
export function parseMsg(raw: unknown): Msg {
  if (!isRecord(raw)) throw new TypeError("message is not an object");
  const ok = (() => {
    switch (raw["t"]) {
      case "draw-ask":
      case "record-ask":
      case "draw-clear":
        return true;
      case "save-meta":
        return typeof raw["saveId"] === "string" && typeof raw["name"] === "string";
      case "command":
        return isRecord(raw["command"]) && typeof raw["command"]["type"] === "string";
      case "rejected":
        return typeof raw["reason"] === "string";
      case "record":
        return raw["record"] === null || isRecord(raw["record"]);
      case "stroke":
        return (
          typeof raw["player"] === "string" &&
          typeof raw["id"] === "string" &&
          isPoints(raw["points"])
        );
      case "strokes":
        return (
          typeof raw["player"] === "string" &&
          Array.isArray(raw["strokes"]) &&
          raw["strokes"].every(isStroke)
        );
      case "ping":
        return typeof raw["id"] === "string" && typeof raw["player"] === "string" && isPoint(raw);
      case "ui-ping":
        return (
          typeof raw["id"] === "string" &&
          typeof raw["player"] === "string" &&
          isPingTargets(raw["targets"])
        );
      default:
        return false;
    }
  })();
  if (!ok) throw new TypeError(`malformed ${String(raw["t"])} message`);
  return raw as Msg;
}

/**
 * A whole state from the host, checked as strictly as a save: a host on another build of the game sends a world this
 * build cannot draw, and the peer is told so instead of being shown half of it.
 */
export function parseState(raw: unknown): PublicState {
  if (!isRecord(raw) || typeof raw["phase"] !== "string" || !isRecord(raw["world"]))
    throw new TypeError("malformed state");
  parseSave({ v: SAVE_VERSION, world: raw["world"] });
  return raw as PublicState;
}

export function parsePresence(raw: unknown): Presence {
  if (raw === null) return null;
  if (!isPoint(raw)) throw new TypeError("bad presence");
  const { x, z, tool } = raw as { x: number; z: number; tool?: unknown };
  if (tool === undefined) return { x, z };
  if (tool !== "pen" && tool !== "eraser") throw new TypeError("bad presence tool");
  return { x, z, tool };
}
