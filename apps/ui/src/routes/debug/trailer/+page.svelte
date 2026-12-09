<script lang="ts">
  import { page } from "$app/state";
  import { TrailerAudioPlayer } from "@stefan.inc/boardgame-engine/browser";
  import { TrailerWorkbench } from "@stefan.inc/boardgame-engine/svelte";
  import { renderTrailerAudio } from "#lib/trailer/audioScore.ts";
  import { evaluateTrailerFrame } from "#lib/trailer/director.ts";
  import { getScenarioTelemetry } from "#lib/trailer/scenarios.ts";
  import { TRAILER_TIMELINE } from "#lib/trailer/storyboard.ts";
  import TrailerStage from "#lib/trailer/TrailerStage.svelte";

  const captureMode = $derived(page.url.searchParams.get("capture") === "1");
  const initialMs = $derived(Number(page.url.searchParams.get("t") ?? 0) || 0);

  let stageReady = $state(false);

  const audio = new TrailerAudioPlayer({
    voiceSrcs: TRAILER_TIMELINE.voices.map((v) => v.src),
    renderAudio: renderTrailerAudio,
  });
</script>

<svelte:head>
  <title>Launch Trailer Director — Season 2 /debug</title>
</svelte:head>

<TrailerWorkbench
  timeline={TRAILER_TIMELINE}
  {audio}
  {captureMode}
  {initialMs}
  {stageReady}
  title="Launch Trailer Director"
  lede="40.3-second slow-burn escalating launch trailer built on @stefan.inc/boardgame-engine's declarative multi-track timeline using the real 3D chart, live fog erosion, Paris search & Engineer companion reveal, CharacterSheet exposure scar, Infection Step → 3D Skull Incident Track surge, Package 6 & Wearing Off, Cataclysm, and a 5-beat callback climax."
>
  {#snippet stage({ timeMs, captureMode: isCapture, seekTo })}
    <TrailerStage
      {timeMs}
      captureMode={isCapture}
      onseek={seekTo}
      onreadychange={(r) => (stageReady = r)}
    />
  {/snippet}

  {#snippet telemetry({ shot, timeMs })}
    {@const info = getScenarioTelemetry(shot.meta.scenario)}
    {@const frame = evaluateTrailerFrame(timeMs)}
    <h2>Active Engine State (<code>@repo/game</code>)</h2>
    <dl class="telemetry-grid">
      <div><dt>Scenario</dt><dd>{info.scenario}</dd></div>
      <div><dt>Month</dt><dd>{info.monthLabel}</dd></div>
      <div><dt>Revealed Cities</dt><dd>{info.revealedCities} / 52</dd></div>
      <div><dt>Routes</dt><dd>{info.routes}</dd></div>
      <div><dt>Supply Cubes</dt><dd>{info.suppliesOnBoard}</dd></div>
      <div><dt>Plague Cubes</dt><dd>{info.plagueOnBoard}</dd></div>
      <div><dt>Hollow Men</dt><dd>{info.hollowMen}</dd></div>
      <div><dt>Active 3D Blasts</dt><dd>{frame.explosions.length}</dd></div>
    </dl>
  {/snippet}
</TrailerWorkbench>

<style>
  .telemetry-grid {
    margin: 0;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .telemetry-grid div {
    padding: 0.4rem 0.5rem;
    background: var(--table);
    border: 1px solid var(--line);
  }

  dt {
    font-family: var(--font-mono);
    font-size: 0.64rem;
    text-transform: uppercase;
    color: var(--muted);
  }

  dd {
    margin: 0.15rem 0 0;
    font-size: 0.96rem;
    font-weight: 700;
    color: var(--ink);
  }
</style>
