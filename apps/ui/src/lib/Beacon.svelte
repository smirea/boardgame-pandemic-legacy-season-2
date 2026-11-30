<script lang="ts">
  import { Beacon as EngineBeacon } from "@stefan.inc/boardgame-engine/svelte";

  type Tone = "gold" | "danger" | "warn" | "muted" | "hollow" | "lab";
  type EngineTone = "attention" | "danger" | "warn" | "muted" | "accent" | "info";

  const TONE_MAP: Record<Tone, EngineTone> = {
    gold: "attention",
    danger: "danger",
    warn: "warn",
    muted: "muted",
    hollow: "accent",
    lab: "info",
  };

  type Props = {
    round?: boolean;
    turns?: number;
    gap?: string;
    width?: string;
    glow?: string;
    tone?: Tone;
  };

  let { round, turns, gap, width, glow, tone = "gold" }: Props = $props();
</script>

<EngineBeacon {round} {turns} {gap} {width} {glow} tone={TONE_MAP[tone]} />
