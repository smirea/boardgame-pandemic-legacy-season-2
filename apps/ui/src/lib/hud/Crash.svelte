<script lang="ts">
  import { CrashScreen } from "@stefan.inc/boardgame-engine/svelte";
  import type { GameSession } from "#lib/session/session.svelte.ts";

  let { error, session }: { error: unknown; session: GameSession } = $props();
</script>

<CrashScreen
  {error}
  message="The campaign is safe in this browser. Reloading usually brings the game back where it was."
  exportSave={() => session.exportSave()}
  saveFilename={`campaign-${new Date().toISOString().slice(0, 10)}.json`}
/>
