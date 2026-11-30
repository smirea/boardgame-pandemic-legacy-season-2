<script lang="ts">
  import { ReplayCaption } from "@stefan.inc/boardgame-engine/svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { TimelineStep } from "./replay.svelte.ts";

  type Props = { step: TimelineStep | null; color: string | null };

  let { step, color }: Props = $props();
</script>

<ReplayCaption
  {step}
  {color}
  style="--bge-caption-max-width: min(36rem, calc(100% - 35rem))"
  {@attach feedback(undefined, () => step)}
/>
