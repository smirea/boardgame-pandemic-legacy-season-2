<script lang="ts" module>
  import type { FxKind } from "./types";

  const STYLE: Record<FxKind, { color: string; size: number; duration: number }> = {
    infect: { color: "#9a6514", size: 5, duration: 900 },
    plague: { color: "#5d7a14", size: 8, duration: 1400 },
    outbreak: { color: "#b0301c", size: 16, duration: 1700 },
    epidemic: { color: "#8c1c12", size: 22, duration: 2200 },
    connected: { color: "#2f6e5c", size: 9, duration: 1500 },
    build: { color: "#2a2017", size: 6, duration: 1000 },
    hollow: { color: "#5d7a14", size: 7, duration: 1300 },
  };
</script>

<script lang="ts">
  import { Pulse3D } from "@stefan.inc/boardgame-engine/threlte";
  import type { BoardPoint } from "./projection";
  import { LAND_HEIGHT } from "./projection";

  type Props = { at: BoardPoint; kind: FxKind; delay: number };

  let { at, kind, delay }: Props = $props();

  const style = $derived(STYLE[kind]);
</script>

<Pulse3D
  at={{ x: at.x, y: at.z }}
  color={style.color}
  size={style.size}
  duration={style.duration}
  {delay}
  elevation={LAND_HEIGHT + 0.7}
/>
