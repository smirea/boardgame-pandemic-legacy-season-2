<script lang="ts">
  import { page } from "$app/state";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { onDestroy } from "svelte";
  import { TrailerAudioPlayer, type StemToggles } from "#lib/trailer/audioScore.ts";
  import { evaluateTrailerFrame } from "#lib/trailer/director.ts";
  import { getScenarioTelemetry } from "#lib/trailer/scenarios.ts";
  import {
    TRAILER_DURATION_MS,
    TRAILER_FPS,
    TRAILER_SHOTS,
    TRAILER_TIMELINE,
    TRAILER_TOTAL_FRAMES,
  } from "#lib/trailer/storyboard.ts";
  import TrailerStage from "#lib/trailer/TrailerStage.svelte";

  const captureMode = $derived(page.url.searchParams.get("capture") === "1");
  const initialMs = $derived(Number(page.url.searchParams.get("t") ?? 0) || 0);

  let timeMs = $state(0);
  let playing = $state(false);
  let muted = $state(false);
  let loopShot = $state(false);
  let rate = $state<0.5 | 1>(1);
  let stems = $state<StemToggles>({ music: true, voice: true, sfx: true });
  let stageReady = $state(false);
  let scrubbing = $state(false);
  let timelineEl = $state<HTMLElement>();

  $effect(() => {
    if (initialMs > 0 && timeMs === 0) timeMs = Math.min(TRAILER_DURATION_MS, initialMs);
  });

  const audio = new TrailerAudioPlayer();
  let rafId = 0;
  let playOriginWall = 0;
  let playOriginMs = 0;
  let loopBounds = { start: 0, end: TRAILER_DURATION_MS };

  function stopPlayback() {
    playing = false;
    audio.stop();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  async function startPlayback(fromMs = timeMs) {
    const startAt = fromMs >= TRAILER_DURATION_MS - 40 ? 0 : fromMs;
    const current = TRAILER_TIMELINE.shotAt(startAt);
    loopBounds = loopShot
      ? { start: current.startMs, end: current.endMs }
      : { start: 0, end: TRAILER_DURATION_MS };

    timeMs = startAt;
    playing = true;
    playOriginMs = startAt;
    playOriginWall = performance.now();

    if (!captureMode) {
      audio.setMuted(muted);
      audio.setStems(stems);
      audio.setRate(rate);
      await audio.playFrom(startAt);
      playOriginWall = performance.now();
    }

    const tickFrame = (now: number) => {
      if (!playing) return;
      const next = playOriginMs + (now - playOriginWall) * rate;
      if (loopShot && next >= loopBounds.end) {
        void startPlayback(loopBounds.start);
        return;
      }
      if (next >= TRAILER_DURATION_MS) {
        timeMs = TRAILER_DURATION_MS;
        stopPlayback();
        return;
      }
      timeMs = next;
      rafId = requestAnimationFrame(tickFrame);
    };
    rafId = requestAnimationFrame(tickFrame);
  }

  function togglePlay() {
    if (playing) stopPlayback();
    else void startPlayback(timeMs);
  }

  function seekTo(ms: number) {
    const clamped = Math.max(0, Math.min(TRAILER_DURATION_MS, ms));
    timeMs = clamped;
    if (playing) void startPlayback(clamped);
  }

  function toggleMute() {
    muted = !muted;
    audio.setMuted(muted);
  }

  function toggleStem(key: keyof StemToggles) {
    stems = { ...stems, [key]: !stems[key] };
    audio.setStems(stems);
  }

  function toggleRate() {
    rate = rate === 1 ? 0.5 : 1;
    audio.setRate(rate);
    if (playing) {
      playOriginMs = timeMs;
      playOriginWall = performance.now();
    }
  }

  function jumpShot(delta: -1 | 1) {
    const current = TRAILER_TIMELINE.shotAt(timeMs);
    const nextIdx = Math.max(0, Math.min(TRAILER_SHOTS.length - 1, current.index - 1 + delta));
    seekTo(TRAILER_SHOTS[nextIdx]!.startMs + 20);
  }

  function stepFrame(delta: -1 | 1) {
    stopPlayback();
    seekTo(timeMs + delta * (1000 / TRAILER_FPS));
  }

  function seekFromPointer(event: PointerEvent) {
    if (!timelineEl) return;
    const rect = timelineEl.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    seekTo(frac * TRAILER_DURATION_MS);
  }

  function onTimelineDown(event: PointerEvent) {
    if (event.button !== 0) return;
    scrubbing = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    seekFromPointer(event);
  }

  function onTimelineMove(event: PointerEvent) {
    if (!scrubbing) return;
    seekFromPointer(event);
  }

  function onTimelineUp() {
    scrubbing = false;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (captureMode || event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (event.key === " ") {
      event.preventDefault();
      togglePlay();
    } else if (event.key === "r" || event.key === "R") {
      event.preventDefault();
      void startPlayback(0);
    } else if (event.key === "m" || event.key === "M") {
      event.preventDefault();
      toggleMute();
    } else if (event.key === "l" || event.key === "L") {
      event.preventDefault();
      loopShot = !loopShot;
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      jumpShot(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      jumpShot(1);
    } else if (event.key === ",") {
      event.preventDefault();
      stepFrame(-1);
    } else if (event.key === ".") {
      event.preventDefault();
      stepFrame(1);
    }
  }

  onDestroy(() => {
    stopPlayback();
    audio.dispose();
  });

  const frame = $derived(evaluateTrailerFrame(timeMs));
  const activeShot = $derived(frame.shot);
  const telemetry = $derived(getScenarioTelemetry(activeShot.scenario));
  const currentFrameIndex = $derived(
    Math.min(TRAILER_TOTAL_FRAMES - 1, Math.floor((timeMs / 1000) * TRAILER_FPS)),
  );
  const playheadPct = $derived((timeMs / TRAILER_DURATION_MS) * 100);
  const currentVoice = $derived(frame.activeVoices[0] ?? null);

  const fmtTime = (ms: number) => {
    const sec = Math.floor(ms / 1000);
    const centis = Math.floor((ms % 1000) / 10);
    return `00:${String(sec).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
  };

  const pct = (ms: number) => (ms / TRAILER_DURATION_MS) * 100;
</script>

<svelte:window onkeydown={handleKeydown} />

<svelte:head>
  <title>Launch Trailer Director — Season 2 /debug</title>
</svelte:head>

{#if captureMode}
  <TrailerStage
    {timeMs}
    captureMode={true}
    onseek={(ms) => (timeMs = ms)}
    onreadychange={(r) => (stageReady = r)}
  />
{:else}
  <main
    class="page"
    {@attach feedback("TrailerDirectorScreen", () => ({
      shot: activeShot.id,
      timeMs: Math.round(timeMs),
      playing,
      stems,
    }))}
  >
    <header class="page-head" {@attach feedback("TrailerHeader")}>
      <div>
        <a class="back-link" href="/debug">← All debug tools</a>
        <h1>Launch Trailer Director</h1>
        <p class="lede">
          30-second blockbuster launch trailer built on a declarative multi-track timeline using
          the real 3D chart, live fog-of-war erosion, 3D vehicles &amp; explosions, real character
          sheets, cards, Frequency Scanner, and 12 sample-accurate spliced game voice lines.
        </p>
      </div>
      <a class="btn cinema-link" href="/debug/trailer?capture=1" target="_blank" rel="noreferrer">
        Full-Bleed Cinema ↗
      </a>
    </header>

    <!-- MONITOR & LIVE VOICE CAPTION -->
    <section class="monitor-shell" {@attach feedback("TrailerMonitor")}>
      <div class="stage-frame">
        <TrailerStage
          {timeMs}
          onseek={(ms) => seekTo(ms)}
          onreadychange={(r) => (stageReady = r)}
        />
      </div>

      <div class="voice-caption-bar" {@attach feedback("ActiveVoiceMonitor", () => ({ voice: currentVoice?.id ?? null }))}>
        {#if currentVoice}
          <span class="voice-speaker" style:color={currentVoice.accentColor}>
            {currentVoice.speakerLabel}
          </span>
          <span class="voice-quote">“{currentVoice.quote}”</span>
          <code class="voice-splice">
            {currentVoice.src.split("/").pop()} [{currentVoice.clipStartSec.toFixed(2)}s–{currentVoice.clipEndSec.toFixed(2)}s]
          </code>
        {:else}
          <span class="voice-idle">SCORE &amp; FOLEY · No active voice splice at {fmtTime(timeMs)}</span>
        {/if}
      </div>

      <!-- TRANSPORT & 3-STEM MIXER -->
      <div class="transport" {@attach feedback("TrailerTransport")}>
        <div class="transport-row">
          <div class="btn-group">
            <button type="button" class="btn primary" disabled={!stageReady} onclick={togglePlay}>
              {playing ? "Pause" : timeMs >= TRAILER_DURATION_MS - 40 ? "Replay" : "Play Trailer"}
            </button>
            <button type="button" class="btn" disabled={!stageReady} onclick={() => void startPlayback(0)}>
              Restart
            </button>
            <button type="button" class="btn" onclick={() => jumpShot(-1)}>Prev</button>
            <button type="button" class="btn" onclick={() => jumpShot(1)}>Next</button>
            <button type="button" class="btn" onclick={() => stepFrame(-1)}>-1f</button>
            <button type="button" class="btn" onclick={() => stepFrame(1)}>+1f</button>
            <button type="button" class="btn" aria-pressed={loopShot} onclick={() => (loopShot = !loopShot)}>
              Loop Shot
            </button>
            <button type="button" class="btn" aria-pressed={rate === 0.5} onclick={toggleRate}>
              {rate}×
            </button>
          </div>

          <div class="btn-group stems">
            <span class="stems-label">STEMS</span>
            <button type="button" class="btn stem" aria-pressed={stems.music} onclick={() => toggleStem("music")}>
              Music
            </button>
            <button type="button" class="btn stem" aria-pressed={stems.voice} onclick={() => toggleStem("voice")}>
              Voices
            </button>
            <button type="button" class="btn stem" aria-pressed={stems.sfx} onclick={() => toggleStem("sfx")}>
              SFX
            </button>
            <button type="button" class="btn" aria-pressed={muted} onclick={toggleMute}>
              {muted ? "Unmute" : "Mute"}
            </button>
          </div>
        </div>

        <div class="timecode">
          <span class="shot-pill">{activeShot.code} · {activeShot.title}</span>
          <span class="digits">{fmtTime(timeMs)} / {fmtTime(TRAILER_DURATION_MS)}</span>
          <span class="digits muted">
            FRAME {String(currentFrameIndex).padStart(3, "0")} / {TRAILER_TOTAL_FRAMES} ({TRAILER_FPS} fps)
          </span>
        </div>

        <!-- MULTI-TRACK NLE TIMELINE -->
        <div class="nle" {@attach feedback("MultiTrackTimeline")}>
          <div class="nle-labels" aria-hidden="true">
            <span>SHOTS</span>
            <span>VOICES</span>
            <span>3D FX</span>
            <span>TITLES</span>
          </div>
          <div
            class="nle-tracks"
            bind:this={timelineEl}
            role="slider"
            tabindex="0"
            aria-label="Multi-track trailer timeline"
            aria-valuemin={0}
            aria-valuemax={TRAILER_DURATION_MS}
            aria-valuenow={Math.round(timeMs)}
            onpointerdown={onTimelineDown}
            onpointermove={onTimelineMove}
            onpointerup={onTimelineUp}
            onpointercancel={onTimelineUp}
          >
            <!-- Track 1: Shots -->
            <div class="track-lane shots-lane">
              {#each TRAILER_SHOTS as shot (shot.id)}
                <button
                  type="button"
                  class="track-block shot-block"
                  class:active={shot.id === activeShot.id}
                  style:left={`${pct(shot.startMs)}%`}
                  style:width={`${pct(shot.durationMs)}%`}
                  onclick={(e) => {
                    e.stopPropagation();
                    seekTo(shot.startMs + 25);
                  }}
                >
                  <span>{shot.code.replace("SHOT ", "")}</span>
                </button>
              {/each}
            </div>

            <!-- Track 2: Spliced Game Voices -->
            <div class="track-lane voices-lane">
              {#each TRAILER_TIMELINE.voices as v (v.id)}
                <button
                  type="button"
                  class="track-block voice-block"
                  class:active={timeMs >= v.startMs && timeMs <= v.endMs}
                  style:left={`${pct(v.startMs)}%`}
                  style:width={`${pct(v.durationMs)}%`}
                  style:--vcol={v.accentColor}
                  aria-label={`${v.speakerLabel}: ${v.quote}`}
                  onclick={(e) => {
                    e.stopPropagation();
                    seekTo(v.startMs + 15);
                  }}
                >
                  <span>{v.speaker === "sfx" ? "SCREAM" : v.speakerLabel.split(" ").pop()}</span>
                </button>
              {/each}
            </div>

            <!-- Track 3: Frame-Locked 3D FX & Foley Hits -->
            <div class="track-lane fx-lane">
              {#each TRAILER_TIMELINE.fx as f (f.id)}
                <button
                  type="button"
                  class="fx-diamond"
                  data-kind={f.kind}
                  style:left={`${pct(f.startMs)}%`}
                  aria-label={`${f.kind} at ${(f.startMs / 1000).toFixed(2)}s`}
                  onclick={(e) => {
                    e.stopPropagation();
                    seekTo(f.startMs + 20);
                  }}
                ></button>
              {/each}
            </div>

            <!-- Track 4: Editorial Supercards -->
            <div class="track-lane super-lane">
              {#each TRAILER_TIMELINE.supers as s (s.id)}
                <button
                  type="button"
                  class="track-block super-block"
                  class:active={timeMs >= s.startMs && timeMs < s.endMs}
                  style:left={`${pct(s.startMs)}%`}
                  style:width={`${pct(s.durationMs)}%`}
                  aria-label={s.headline}
                  onclick={(e) => {
                    e.stopPropagation();
                    seekTo(s.startMs + 180);
                  }}
                >
                  <span>{s.headline}</span>
                </button>
              {/each}
            </div>

            <!-- Live Playhead -->
            <div class="playhead" style:left={`${playheadPct}%`} aria-hidden="true"></div>
          </div>
        </div>
      </div>
    </section>

    <!-- TELEMETRY & DIRECTOR NOTES -->
    <section class="monitor-meta">
      <div class="meta-card" {@attach feedback("EngineTelemetryCard", () => telemetry)}>
        <h2>Active Engine State (<code>@repo/game</code>)</h2>
        <dl class="telemetry-grid">
          <div><dt>Scenario</dt><dd>{telemetry.scenario}</dd></div>
          <div><dt>Month</dt><dd>{telemetry.monthLabel}</dd></div>
          <div><dt>Revealed Cities</dt><dd>{telemetry.revealedCities} / 52</dd></div>
          <div><dt>Routes</dt><dd>{telemetry.routes}</dd></div>
          <div><dt>Supply Cubes</dt><dd>{telemetry.suppliesOnBoard}</dd></div>
          <div><dt>Plague Cubes</dt><dd>{telemetry.plagueOnBoard}</dd></div>
          <div><dt>Hollow Men</dt><dd>{telemetry.hollowMen}</dd></div>
          <div><dt>Active 3D Blasts</dt><dd>{frame.explosions.length}</dd></div>
        </dl>
      </div>

      <div class="meta-card" {@attach feedback("DirectorNotesCard")}>
        <h2>Director's Beat Notes &amp; Export</h2>
        <p class="beat-note"><strong>Surface:</strong> {activeShot.surfaceLabel}</p>
        <p class="beat-note"><strong>Camera:</strong> {activeShot.cameraNote}</p>
        <p class="beat-note"><strong>Action:</strong> {activeShot.actionSummary}</p>
        <p class="beat-note"><strong>Audio &amp; Voices:</strong> {activeShot.audioNote}</p>
        <p class="export-cmd">
          Export 1080p MP4: <code>./scripts/export-trailer.ts</code> (or <code>bun run trailer:export</code>)
        </p>
      </div>
    </section>

    <!-- STORYBOARD CARDS -->
    <section class="storyboard-section" {@attach feedback("StoryboardGrid")}>
      <h2>Blockbuster Storyboard ({TRAILER_SHOTS.length} Shots · {(TRAILER_DURATION_MS / 1000).toFixed(1)}s)</h2>
      <div class="storyboard-grid">
        {#each TRAILER_SHOTS as shot (shot.id)}
          <button
            type="button"
            class="shot-card"
            class:active={shot.id === activeShot.id}
            onclick={() => seekTo(shot.startMs + 40)}
          >
            <div class="shot-card-top">
              <span class="shot-code">{shot.code}</span>
              <span class="shot-range">
                {(shot.startMs / 1000).toFixed(2)}s–{(shot.endMs / 1000).toFixed(2)}s
              </span>
            </div>
            <strong>{shot.title}</strong>
            <span class="shot-surface">{shot.surfaceLabel}</span>
            <p>{shot.actionSummary}</p>
          </button>
        {/each}
      </div>
    </section>
  </main>
{/if}

<style>
  .page {
    min-height: 100vh;
    padding: 1.4rem max(1.5rem, calc(50vw - 40rem)) 3rem;
    display: grid;
    gap: 1.2rem;
    background: var(--table);
    color: var(--ink);
  }

  .page-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
  }

  .back-link {
    display: inline-block;
    margin-bottom: 0.35rem;
    font-size: 0.82rem;
    color: var(--muted);
    text-decoration: none;
  }

  .back-link:hover {
    color: var(--paper);
  }

  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 2.15rem;
    font-weight: 400;
    color: #f4ead6;
  }

  .lede {
    margin: 0.35rem 0 0;
    max-width: 72ch;
    font-size: 0.92rem;
    line-height: 1.45;
    color: var(--muted);
  }

  .monitor-shell {
    display: grid;
    gap: 0.65rem;
  }

  .stage-frame {
    width: 100%;
    border: 1px solid var(--line-strong);
    box-shadow: 0 20px 54px rgb(0 0 0 / 0.65);
    overflow: hidden;
  }

  .voice-caption-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.7rem;
    padding: 0.55rem 0.85rem;
    background: #171410;
    border: 1px solid var(--line);
    font-size: 0.88rem;
  }

  .voice-speaker {
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .voice-quote {
    font-family: var(--font-display);
    font-style: italic;
    font-size: 1rem;
    color: #f4ebd8;
  }

  .voice-splice {
    margin-left: auto;
    font-size: 0.76rem;
    color: var(--muted);
  }

  .voice-idle {
    color: var(--muted);
    font-size: 0.82rem;
    letter-spacing: 0.06em;
  }

  .transport {
    display: grid;
    gap: 0.7rem;
    padding: 0.85rem 1rem;
    background: var(--chrome);
    border: 1px solid var(--line);
  }

  .transport-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .btn-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  .stems-label {
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: var(--muted);
    margin-right: 0.2rem;
  }

  .btn {
    padding: 0.36rem 0.72rem;
    border: 1px solid var(--line-strong);
    background: var(--table);
    color: var(--ink);
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
  }

  .btn:hover:not(:disabled) {
    border-color: var(--paper);
    color: #fff6e5;
  }

  .btn.primary {
    background: #b6432b;
    border-color: #cf5b3e;
    color: #fff5ea;
  }

  .btn.primary:hover:not(:disabled) {
    background: #cf5b3e;
  }

  .btn[aria-pressed="true"] {
    border-color: var(--warn);
    background: rgb(214 165 73 / 0.16);
    color: #f7deb0;
  }

  .btn.stem[aria-pressed="false"] {
    opacity: 0.45;
    text-decoration: line-through;
  }

  .btn:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .cinema-link {
    flex: none;
    align-self: center;
  }

  .timecode {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.84rem;
  }

  .shot-pill {
    color: var(--warn);
    font-weight: 700;
  }

  .digits {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }

  .digits.muted {
    color: var(--muted);
  }

  /* ---- MULTI-TRACK NLE ---- */
  .nle {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr);
    gap: 0.5rem;
    padding-top: 0.25rem;
  }

  .nle-labels {
    display: grid;
    grid-template-rows: 26px 26px 18px 22px;
    gap: 4px;
    align-items: center;
    font-family: var(--font-mono);
    font-size: 0.65rem;
    letter-spacing: 0.1em;
    color: var(--muted);
  }

  .nle-tracks {
    position: relative;
    display: grid;
    grid-template-rows: 26px 26px 18px 22px;
    gap: 4px;
    cursor: ew-resize;
    touch-action: none;
  }

  .track-lane {
    position: relative;
    background: rgb(10 9 7 / 0.75);
    border: 1px solid var(--line);
    overflow: hidden;
  }

  .track-block {
    position: absolute;
    top: 1px;
    bottom: 1px;
    padding: 0 0.25rem;
    border: 1px solid rgb(231 220 198 / 0.22);
    background: rgb(231 220 198 / 0.08);
    color: var(--ink);
    font-size: 0.68rem;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .shot-block.active {
    background: rgb(207 91 62 / 0.34);
    border-color: #cf5b3e;
    color: #fff3e4;
  }

  .voice-block {
    background: color-mix(in srgb, var(--vcol) 22%, #181410);
    border-color: color-mix(in srgb, var(--vcol) 65%, transparent);
    color: #f6efe2;
    font-size: 0.64rem;
  }

  .voice-block.active {
    background: color-mix(in srgb, var(--vcol) 48%, #181410);
    border-color: var(--vcol);
  }

  .super-block {
    background: rgb(141 181 156 / 0.14);
    border-color: rgb(141 181 156 / 0.4);
    color: #d6ebe0;
    font-size: 0.62rem;
    justify-content: flex-start;
  }

  .super-block.active {
    background: rgb(141 181 156 / 0.36);
    border-color: #8db59c;
  }

  .fx-diamond {
    position: absolute;
    top: 50%;
    width: 9px;
    height: 9px;
    padding: 0;
    border: 1px solid #14120e;
    background: #d6a549;
    transform: translate(-50%, -50%) rotate(45deg);
    cursor: pointer;
  }

  .fx-diamond[data-kind="crater"],
  .fx-diamond[data-kind="braam"] {
    background: #ef5b3a;
    width: 11px;
    height: 11px;
  }

  .fx-diamond[data-kind="plague"] {
    background: #93b236;
  }

  .playhead {
    position: absolute;
    top: -3px;
    bottom: -3px;
    width: 2px;
    background: #ff6a47;
    box-shadow: 0 0 10px rgb(255 106 71 / 0.9);
    pointer-events: none;
    z-index: 10;
  }

  /* ---- META & STORYBOARD ---- */
  .monitor-meta {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }

  .meta-card {
    padding: 0.95rem 1.05rem;
    background: var(--chrome);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.5rem;
    align-content: start;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.2rem;
    font-weight: 400;
    color: var(--paper);
  }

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
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
  }

  dd {
    margin: 0.14rem 0 0;
    font-family: var(--font-mono);
    font-size: 0.88rem;
    color: var(--ink);
  }

  .beat-note {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.4;
    color: var(--muted);
  }

  .beat-note strong {
    color: var(--ink);
  }

  .export-cmd {
    margin: 0.25rem 0 0;
    padding: 0.45rem 0.65rem;
    background: var(--table);
    border-left: 3px solid var(--warn);
    font-size: 0.8rem;
    color: var(--paper);
  }

  .storyboard-section {
    display: grid;
    gap: 0.75rem;
  }

  .storyboard-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .shot-card {
    text-align: left;
    padding: 0.75rem 0.9rem;
    background: var(--chrome);
    border: 1px solid var(--line);
    color: var(--ink);
    display: grid;
    gap: 0.25rem;
    cursor: pointer;
  }

  .shot-card:hover {
    border-color: var(--line-strong);
  }

  .shot-card.active {
    border-color: var(--warn);
    background: rgb(214 165 73 / 0.09);
  }

  .shot-card-top {
    display: flex;
    justify-content: space-between;
    font-family: var(--font-mono);
    font-size: 0.72rem;
  }

  .shot-code {
    font-weight: 700;
    color: var(--warn);
  }

  .shot-range {
    color: var(--muted);
  }

  .shot-card strong {
    font-family: var(--font-display);
    font-size: 1.1rem;
    font-weight: 400;
  }

  .shot-surface {
    font-size: 0.76rem;
    color: var(--good);
  }

  .shot-card p {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.38;
    color: var(--muted);
  }
</style>
