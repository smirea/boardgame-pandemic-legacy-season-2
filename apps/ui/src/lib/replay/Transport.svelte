<script lang="ts" module>
  import { REPLAY_SPEEDS } from "@stefan.inc/boardgame-engine/svelte";

  export const SPEEDS: readonly number[] = REPLAY_SPEEDS;

  export const KEYS: [string, string][] = [
    ["Space", "Play or pause"],
    ["← →", "Step back or forward"],
    ["↑ ↓", "Previous or next turn"],
    ["[ ]", "Previous or next event"],
    ["S", "Change speed"],
    ["1 to 4", "Follow a player, again to stop"],
    ["B", "Show or hide bubbles"],
    ["T", "Show or hide the side panel"],
    ["Home End", "Start or end"],
    ["?", "Show these keys"],
  ];
</script>

<script lang="ts">
  import { ReplayTransport } from "@stefan.inc/boardgame-engine/svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { Marker } from "./replay.svelte.ts";

  type Props = {
    frame: number;
    total: number;
    turn: number;
    clock: string;
    markers: Marker[];
    playing: boolean;
    speed: number;
    bubbles: boolean;
    panel: boolean;
    follow: string | null;
    keys: boolean;
    go: (frame: number) => void;
    onplay: () => void;
    onspeed: () => void;
    onturn: (direction: -1 | 1) => void;
    onbubbles: () => void;
    onpanel: () => void;
    onkeys: () => void;
    onunfollow: () => void;
  };

  let {
    frame,
    total,
    turn,
    clock,
    markers,
    playing,
    speed,
    bubbles,
    panel,
    follow,
    keys,
    go,
    onplay,
    onspeed,
    onturn,
    onbubbles,
    onpanel,
    onkeys,
    onunfollow,
  }: Props = $props();

  const MARKER_DESCRIPTIONS: Record<Marker["kind"], string> = {
    turn: "A new turn starts here.",
    epidemic:
      "An Epidemic card was drawn: the infection rate rose and the discards went back on top.",
    incident:
      "An incident: a city with no supply cubes was infected, and the incident track moved up.",
    objective: "The table completed an objective.",
    reveal: "A region of the map was explored and revealed.",
    death: "A character died and leaves the campaign.",
    end: "The game ended here.",
  };

  const MARKER_COLORS: Partial<Record<Marker["kind"], string>> = {
    epidemic: "var(--danger)",
    incident: "#93b236",
    objective: "var(--good)",
    reveal: "var(--paper)",
    death: "var(--hollow)",
    end: "var(--ink)",
  };

  const MARKER_SHAPES = {
    objective: "star",
    reveal: "circle",
    end: "flag",
  } as const;
</script>

<ReplayTransport
  {frame}
  {total}
  {turn}
  {clock}
  {markers}
  markerDescriptions={MARKER_DESCRIPTIONS}
  markerColors={MARKER_COLORS}
  markerShapes={MARKER_SHAPES}
  {playing}
  {speed}
  {bubbles}
  {panel}
  {follow}
  keysOpen={keys}
  shortcuts={KEYS}
  onseek={go}
  {onplay}
  {onspeed}
  {onturn}
  {onbubbles}
  {onpanel}
  {onkeys}
  {onunfollow}
  {@attach feedback(undefined, () => ({ frame, total, turn, playing, speed, follow }))}
/>
