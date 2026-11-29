<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { CityId } from "@repo/game";
  import { onDestroy, onMount } from "svelte";
  import { backOut, cubicOut } from "svelte/easing";
  import { fade, fly, scale } from "svelte/transition";
  import Beacon from "#lib/Beacon.svelte";
  import { ambientMusic } from "#lib/audio/music.ts";
  import { sfxReckoning } from "#lib/audio/sfx.ts";
  import type { CitySpot, FxKind } from "#lib/board/types.ts";
  import { FATE_BANDS, meterRank, type FinaleData } from "./campaignEnd.ts";
  import FinaleFateMeter from "./FinaleFateMeter.svelte";
  import LabGemIcon from "./LabGemIcon.svelte";

  type Step =
    | "intro"
    | "months"
    | "population"
    | "sample"
    | "labs"
    | "subtotal"
    | "penalties"
    | "heartbeat"
    | "verdict";

  type Props = {
    data: FinaleData;
    /** Start straight on the sealed breakdown without replaying the animation. */
    instant?: boolean;
    /** True when opened from the settled Ending screen to inspect or replay the tally. */
    revisit?: boolean;
    onspot: (spots: ReadonlyMap<CityId, CitySpot> | null) => void;
    onpulse: (city: CityId, kind: FxKind) => void;
    onrevealEpilogue: () => void;
  };

  let {
    data,
    instant = false,
    revisit = false,
    onspot,
    onpulse,
    onrevealEpilogue,
  }: Props = $props();

  type HoverRow = "population" | "sample" | "labs" | "forsaken";

  const still =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  let step = $state<Step>("intro");
  let targetScore = $state(0);
  let shownScore = $state(0);

  let monthsShown = $state(0);
  let earlyShown = $state(0);
  let lateShown = $state(0);
  let regionsShown = $state(0);
  let popShown = $state(0);
  let sampleShown = $state(false);
  let labsShown = $state(0);
  let subtotalShown = $state(false);
  let forsakenShown = $state(0);
  let verdictReady = $state(false);
  let hoveredRow = $state<HoverRow | null>(null);

  let deltaPopup = $state<{ text: string; tone: "good" | "bonus" | "bad"; key: number } | null>(
    null,
  );
  let meterShift = $state<{ dir: "up" | "down"; key: number } | null>(null);
  let thresholdCallout = $state<{ text: string; tone: "up" | "down"; key: number } | null>(null);

  let runId = 0;
  let popupKey = 0;
  let shiftKey = 0;
  let rafId: number | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let currentRank = 0;
  let ledgerEl = $state<HTMLDivElement>();

  $effect(() => {
    const current = step;
    if (!ledgerEl) return;
    if (current === "verdict" || current === "heartbeat") {
      ledgerEl.scrollTo({ top: ledgerEl.scrollHeight, behavior: still ? "instant" : "smooth" });
      return;
    }
    const active = ledgerEl.querySelector<HTMLElement>(".row.active");
    active?.scrollIntoView({ block: "nearest", behavior: still ? "instant" : "smooth" });
  });

  const STEP_ORDER: Step[] = [
    "intro",
    "months",
    "population",
    "sample",
    "labs",
    "subtotal",
    "penalties",
    "heartbeat",
    "verdict",
  ];
  const reached = (name: Step) => STEP_ORDER.indexOf(step) >= STEP_ORDER.indexOf(name);

  const visibleRegions = $derived(data.populationGroups.slice(0, regionsShown));
  const visibleLabs = $derived(data.labs.slice(0, labsShown));
  const visibleForsaken = $derived(data.forsaken.slice(0, forsakenShown));
  const earlyPointsShown = $derived(earlyShown * 50);
  const latePointsShown = $derived(lateShown * 30);
  const labPointsShown = $derived(labsShown * 25);
  const forsakenPointsShown = $derived(forsakenShown * -5);

  const statusLine = $derived.by(() => {
    switch (step) {
      case "intro":
        return "Opening the Final Reckoning…";
      case "months":
        return "Tallying twelve months on the calendar…";
      case "population":
        return "Counting surviving populations across the grid…";
      case "sample":
        return "Checking the Pearl Lab sample…";
      case "labs":
        return "Recording laboratories discovered…";
      case "subtotal":
        return data.forsaken.length > 0
          ? "Subtotal locked — bracing for forsaken city penalties…"
          : "Subtotal locked — surveying the grid for forsaken cities…";
      case "penalties":
        return data.forsaken.length > 0
          ? "Deducting penalties for forsaken cities…"
          : "Every city on the grid endured.";
      case "heartbeat":
        return "Sealing the Final Reckoning…";
      case "verdict":
        return `${data.bracket} · Hover a row to spotlight cities on the map.`;
    }
  });

  $effect(() => {
    if (step !== "verdict") return;
    const row = hoveredRow;
    if (!row) {
      onspot(null);
      return;
    }
    const next = new Map<CityId, CitySpot>();
    if (row === "population") {
      for (const group of data.populationGroups) {
        for (const loc of group.cities) {
          next.set(loc.city, { tone: "warn", label: `+${loc.population}` });
        }
      }
    } else if (row === "sample" && data.delivered) {
      next.set("johannesburg" as CityId, { tone: "lab", label: "+100" });
    } else if (row === "labs") {
      for (const lab of data.labs) {
        next.set(lab.city, { tone: "lab", label: "+25" });
      }
    } else if (row === "forsaken") {
      for (const city of data.forsaken) {
        next.set(city.city, { tone: "danger", label: "−5" });
      }
    }
    onspot(next.size ? next : null);
  });

  function clearAsync() {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function wait(ms: number, id: number): Promise<boolean> {
    if (still) return Promise.resolve(runId === id);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(runId === id), ms);
      timers.push(timer);
    });
  }

  /** Smoothly rolls the displayed grand score to `next` using a finite RAF easing curve. */
  function rollTo(next: number, durationMs = 300) {
    targetScore = next;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (still || durationMs <= 0 || shownScore === next) {
      shownScore = next;
      return;
    }
    const startVal = shownScore;
    const diff = next - startVal;
    const startTime = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      shownScore = Math.round(startVal + diff * cubicOut(t));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        shownScore = next;
        rafId = null;
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function addDelta(
    delta: number,
    tone: "good" | "bonus" | "bad",
    rollMs = 280,
    announceThreshold = true,
  ) {
    const next = targetScore + delta;
    const nextRank = meterRank(next);
    if (delta !== 0) {
      deltaPopup = {
        text: delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`,
        tone,
        key: ++popupKey,
      };
    }
    rollTo(next, rollMs);
    if (announceThreshold && nextRank !== currentRank) {
      const dir = nextRank > currentRank ? "up" : "down";
      const band = FATE_BANDS[nextRank]!;
      meterShift = { dir, key: ++shiftKey };
      thresholdCallout = {
        text: dir === "up" ? `Crossed into ${band.short}` : `Dropped to ${band.short}`,
        tone: dir,
        key: shiftKey,
      };
      if (dir === "up") sfxReckoning("threshold", nextRank);
      else sfxReckoning("thresholdDrop");
    }
    currentRank = nextRank;
  }

  async function runSequence() {
    const id = ++runId;
    clearAsync();
    hoveredRow = null;
    onspot(null);

    step = "intro";
    targetScore = 0;
    shownScore = 0;
    currentRank = 0;
    monthsShown = 0;
    earlyShown = 0;
    lateShown = 0;
    regionsShown = 0;
    popShown = 0;
    sampleShown = false;
    labsShown = 0;
    subtotalShown = false;
    forsakenShown = 0;
    verdictReady = false;
    deltaPopup = null;
    meterShift = null;
    thresholdCallout = null;

    if (still) {
      revealAll();
      return;
    }

    if (!(await wait(420, id))) return;

    // 1. Twelve months calendar sweep
    step = "months";
    let winStep = 0;
    for (let i = 0; i < data.months.length; i++) {
      const entry = data.months[i]!;
      monthsShown = i + 1;
      if (entry.outcome === "early") {
        earlyShown += 1;
        sfxReckoning("tick", winStep++);
        addDelta(50, "good", 220);
      } else if (entry.outcome === "late") {
        lateShown += 1;
        sfxReckoning("tick", winStep++);
        addDelta(30, "good", 220);
      } else if (entry.outcome === "lost") {
        sfxReckoning("miss");
      }
      if (!(await wait(165, id))) return;
    }
    if (!(await wait(460, id))) return;

    // 2. World population sweep west-to-east across the live board
    step = "population";
    const popSpots = new Map<CityId, CitySpot>();
    for (let i = 0; i < data.populationGroups.length; i++) {
      const group = data.populationGroups[i]!;
      regionsShown = i + 1;
      popShown += group.population;
      const batch = new Map<CityId, CitySpot>();
      for (const loc of group.cities) {
        const spot: CitySpot = { tone: "warn", label: `+${loc.population}` };
        batch.set(loc.city, spot);
        popSpots.set(loc.city, spot);
        onpulse(loc.city, "build");
      }
      onspot(batch);
      sfxReckoning("tick", Math.min(9, i + 2));
      addDelta(group.population, "good", 340);
      if (!(await wait(340, id))) return;
    }
    if (!(await wait(440, id))) return;
    onspot(null);

    // 3. The Sample delivery bonus
    step = "sample";
    if (!(await wait(420, id))) return;
    sampleShown = true;
    if (data.delivered) {
      onspot(new Map([["johannesburg" as CityId, { tone: "lab", label: "+100" }]]));
      onpulse("johannesburg" as CityId, "connected");
      sfxReckoning("bonus", 2);
      addDelta(100, "bonus", 560);
    } else {
      sfxReckoning("miss");
    }
    if (!(await wait(680, id))) return;
    onspot(null);

    // 4. Discovered laboratories (+25 each)
    step = "labs";
    if (data.labs.length === 0) {
      if (!(await wait(340, id))) return;
      sfxReckoning("miss");
    } else {
      const labSpots = new Map<CityId, CitySpot>();
      for (let i = 0; i < data.labs.length; i++) {
        const lab = data.labs[i]!;
        labsShown = i + 1;
        labSpots.set(lab.city, { tone: "lab", label: "+25" });
        onspot(new Map(labSpots));
        onpulse(lab.city, "connected");
        sfxReckoning("bonus", i);
        addDelta(25, "bonus", 320);
        if (!(await wait(460, id))) return;
      }
    }
    if (!(await wait(520, id))) return;
    onspot(null);

    // 5. Subtotal hold — calm before the penalties
    step = "subtotal";
    subtotalShown = true;
    deltaPopup = null;
    sfxReckoning("subtotal");
    if (!(await wait(980, id))) return;

    // 6. Forsaken city penalties (−5 each)
    step = "penalties";
    if (data.forsaken.length === 0) {
      if (!(await wait(380, id))) return;
      sfxReckoning("bonus", 0);
      if (!(await wait(540, id))) return;
    } else {
      const pace = data.forsaken.length <= 5 ? 350 : data.forsaken.length <= 10 ? 210 : 120;
      const badSpots = new Map<CityId, CitySpot>();
      for (let i = 0; i < data.forsaken.length; i++) {
        const city = data.forsaken[i]!;
        forsakenShown = i + 1;
        badSpots.set(city.city, { tone: "danger", label: "−5" });
        onspot(new Map(badSpots));
        onpulse(city.city, "plague");
        sfxReckoning("penalty", i);
        addDelta(-5, "bad", Math.min(260, pace));
        if (!(await wait(pace, id))) return;
      }
      if (!(await wait(580, id))) return;
    }

    // 7. Suspenseful heartbeat right before sealing the Grand Total
    step = "heartbeat";
    deltaPopup = null;
    sfxReckoning("heartbeat");
    if (!(await wait(880, id))) return;

    // 8. Grand Total seals in
    step = "verdict";
    onspot(null);
    rollTo(data.breakdown.total, 0);
    currentRank = data.rank;
    sfxReckoning("verdict", data.triumphant ? 1 : 0);
    ambientMusic.accent(data.triumphant ? "triumph" : "setback");
    if (!(await wait(520, id))) return;
    verdictReady = true;
  }

  /** Completes the tally at once without skipping the epilogue reveal. */
  export function revealAll(announce = true) {
    ++runId;
    clearAsync();
    hoveredRow = null;
    onspot(null);
    monthsShown = data.months.length;
    earlyShown = data.breakdown.earlyWins.count;
    lateShown = data.breakdown.lateWins.count;
    regionsShown = data.populationGroups.length;
    popShown = data.breakdown.population.total;
    sampleShown = true;
    labsShown = data.labs.length;
    subtotalShown = true;
    forsakenShown = data.forsaken.length;
    targetScore = data.breakdown.total;
    shownScore = data.breakdown.total;
    currentRank = data.rank;
    deltaPopup = null;
    step = "verdict";
    verdictReady = true;
    if (announce && !still) {
      sfxReckoning("verdict", data.triumphant ? 1 : 0);
      ambientMusic.accent(data.triumphant ? "triumph" : "setback");
    }
  }

  /** Spacebar advances: completes tally if still counting, or opens the epilogue once sealed. */
  export function advance() {
    if (step !== "verdict") revealAll();
    else if (verdictReady) onrevealEpilogue();
  }

  onMount(() => {
    if (instant || still) revealAll(false);
    else void runSequence();
  });

  onDestroy(() => {
    ++runId;
    clearAsync();
    onspot(null);
  });
</script>

<section
  class="tally-stage"
  class:verdict={step === "verdict"}
  class:delivered={data.delivered}
  aria-label="The Final Reckoning score tally"
  data-testid="finale-tally"
  data-step={step}
  {@attach feedback("Final Reckoning tally", () => ({
    step,
    shownScore,
    total: data.breakdown.total,
    delivered: data.delivered,
  }))}
>
  <header class="head">
    <div class="title-block">
      <span class="kicker">THE FINAL RECKONING</span>
      <h1>{step === "verdict" ? "Final Campaign Score" : "Calculating the Fate of Your World"}</h1>
      <p class="status" aria-live="polite">{statusLine}</p>
    </div>

    <div
      class="odometer"
      class:sealed={step === "verdict"}
      class:dropping={step === "penalties" && data.forsaken.length > 0}
      {@attach feedback("Running score", () => ({ shownScore, step }))}
    >
      <span class="odo-label">{step === "verdict" ? "FINAL SCORE" : "RUNNING SCORE"}</span>
      <div class="odo-row">
        {#if deltaPopup && step !== "verdict"}
          {#key deltaPopup.key}
            <span class="delta {deltaPopup.tone}" in:fly={{ y: 8, duration: 180 }}>
              {deltaPopup.text}
            </span>
          {/key}
        {/if}
        <strong class="odo-num" data-testid="tally-running-score">{shownScore}</strong>
      </div>
      {#if thresholdCallout && step !== "verdict"}
        {#key thresholdCallout.key}
          <span class="callout {thresholdCallout.tone}" in:fly={{ y: 6, duration: 200 }}>
            {thresholdCallout.text}
          </span>
        {/key}
      {/if}
    </div>
  </header>

  <div class="meter-block">
    <FinaleFateMeter
      score={shownScore}
      delivered={data.delivered}
      locked={step === "verdict"}
      shift={meterShift}
    />
  </div>

  <div
    class="ledger"
    bind:this={ledgerEl}
    {@attach feedback("Tally ledger", () => ({ step, subtotalShown }))}
  >
    <!-- 1. Games Won -->
    <div
      class="row"
      class:active={step === "months"}
      class:done={reached("population")}
      {@attach feedback("Games won row", () => ({ earlyShown, lateShown }))}
    >
      <div class="row-top">
        <div class="row-label">
          <h2>Games Won</h2>
          <span class="rule">
            {earlyShown} early × 50 · {lateShown} late × 30
          </span>
        </div>
        <strong class="row-val good" data-testid="tally-games-won">
          {reached("months") ? `+${earlyPointsShown + latePointsShown}` : "—"}
        </strong>
      </div>
      {#if reached("months")}
        <ol class="months-strip" aria-label="Monthly results">
          {#each data.months as entry, idx (entry.month)}
            {@const lit = idx < monthsShown}
            <li
              class="m-cell {entry.outcome}"
              class:lit
              data-month={entry.month}
              data-outcome={entry.outcome}
            >
              <span class="m-name">{entry.short}</span>
              <b class="m-pts">
                {#if !lit}
                  ·
                {:else if entry.outcome === "early"}
                  +50
                {:else if entry.outcome === "late"}
                  +30
                {:else if entry.outcome === "lost"}
                  ✕
                {:else}
                  —
                {/if}
              </b>
            </li>
          {/each}
        </ol>
      {/if}
    </div>

    <!-- 2. Population -->
    <div
      class="row"
      class:waiting={!reached("population")}
      class:active={step === "population"}
      class:done={reached("sample")}
      class:spot-ready={step === "verdict" && data.populationGroups.length > 0}
      class:spot-lit={hoveredRow === "population"}
      role="group"
      onpointerenter={() =>
        step === "verdict" && data.populationGroups.length > 0 && (hoveredRow = "population")}
      onpointerleave={() => hoveredRow === "population" && (hoveredRow = null)}
      {@attach feedback("World population row", () => ({ popShown, regionsShown }))}
    >
      <div class="row-top">
        <div class="row-label">
          <h2>World Population</h2>
          <span class="rule">Total population of all locations on the grid</span>
        </div>
        <strong class="row-val good" data-testid="tally-population">
          {reached("population") ? `+${popShown}` : "—"}
        </strong>
      </div>
      {#if visibleRegions.length}
        <div class="chips">
          {#each visibleRegions as group (group.id)}
            <span
              class="chip"
              style:--swatch={group.color}
              in:scale={{ start: 0.85, duration: 220, easing: backOut }}
            >
              <i class="dot" aria-hidden="true"></i>
              <span>{group.shortName}</span>
              <b>+{group.population}</b>
            </span>
          {/each}
        </div>
      {/if}
    </div>

    <!-- 3. Sample + 4. Labs side by side for compact laptop fit -->
    <div class="bonus-grid">
      <div
        class="row"
        class:waiting={!reached("sample")}
        class:active={step === "sample"}
        class:done={reached("labs")}
        class:spot-ready={step === "verdict" && data.delivered}
        class:spot-lit={hoveredRow === "sample"}
        role="group"
        onpointerenter={() => step === "verdict" && data.delivered && (hoveredRow = "sample")}
        onpointerleave={() => hoveredRow === "sample" && (hoveredRow = null)}
        {@attach feedback("Sample bonus row", () => ({ delivered: data.delivered, sampleShown }))}
      >
        <div class="row-top">
          <div class="row-label">
            <h2>The Sample</h2>
            <span class="rule">Delivered to Johannesburg</span>
          </div>
          <strong
            class="row-val"
            class:bonus={sampleShown && data.delivered}
            class:zero={sampleShown && !data.delivered}
            data-testid="tally-sample"
          >
            {sampleShown ? (data.delivered ? "+100" : "0") : "—"}
          </strong>
        </div>
        {#if sampleShown}
          <div class="stamp-row" in:scale={{ start: 1.25, duration: 260, easing: backOut }}>
            <span class="stamp" class:yes={data.delivered} class:no={!data.delivered}>
              {data.delivered ? "Sample Delivered" : "Sample Not Delivered"}
            </span>
          </div>
        {/if}
      </div>

      <div
        class="row"
        class:waiting={!reached("labs")}
        class:active={step === "labs"}
        class:done={reached("subtotal")}
        class:spot-ready={step === "verdict" && data.labs.length > 0}
        class:spot-lit={hoveredRow === "labs"}
        role="group"
        onpointerenter={() => step === "verdict" && data.labs.length > 0 && (hoveredRow = "labs")}
        onpointerleave={() => hoveredRow === "labs" && (hoveredRow = null)}
        {@attach feedback("Laboratories row", () => ({ labsShown, points: labPointsShown }))}
      >
        <div class="row-top">
          <div class="row-label">
            <h2>Laboratories Found</h2>
            <span class="rule">+25 pts per lab on the board</span>
          </div>
          <strong
            class="row-val"
            class:bonus={labsShown > 0}
            class:zero={reached("labs") && labsShown === 0}
            data-testid="tally-labs"
          >
            {reached("labs") ? (labPointsShown > 0 ? `+${labPointsShown}` : "0") : "—"}
          </strong>
        </div>
        {#if visibleLabs.length}
          <div class="chips">
            {#each visibleLabs as lab (lab.city)}
              <span
                class="chip lab-chip"
                style:--swatch={lab.color}
                in:scale={{ start: 0.8, duration: 240, easing: backOut }}
              >
                <LabGemIcon gem={lab.gem} size="0.92rem" />
                <span>{lab.name.replace(" Lab", "")}</span>
                <b>+25</b>
              </span>
            {/each}
          </div>
        {:else if reached("subtotal") && data.labs.length === 0}
          <span class="none-note">No laboratories on the board</span>
        {/if}
      </div>
    </div>

    <!-- 5. Subtotal -->
    <div
      class="row subtotal-row"
      class:waiting={!subtotalShown}
      class:active={step === "subtotal"}
      {@attach feedback("Subtotal row", () => ({ subtotal: data.breakdown.subtotal, subtotalShown }))}
    >
      <div class="row-top">
        <div class="row-label">
          <h2>Subtotal</h2>
          <span class="rule">Games Won + Population + Bonuses</span>
        </div>
        <strong class="row-val gold" data-testid="tally-subtotal">
          {subtotalShown ? data.breakdown.subtotal : "—"}
        </strong>
      </div>
    </div>

    <!-- 6. Forsaken Penalties -->
    <div
      class="row penalty-row"
      class:waiting={!reached("penalties")}
      class:active={step === "penalties"}
      class:done={reached("heartbeat")}
      class:spot-ready={step === "verdict" && data.forsaken.length > 0}
      class:spot-lit={hoveredRow === "forsaken"}
      role="group"
      onpointerenter={() =>
        step === "verdict" && data.forsaken.length > 0 && (hoveredRow = "forsaken")}
      onpointerleave={() => hoveredRow === "forsaken" && (hoveredRow = null)}
      {@attach feedback("Forsaken penalties row", () => ({ forsakenShown, points: forsakenPointsShown }))}
    >
      <div class="row-top">
        <div class="row-label">
          <h2>Forsaken City Penalties</h2>
          <span class="rule">−5 pts per forsaken city on the grid</span>
        </div>
        <strong
          class="row-val"
          class:bad={forsakenShown > 0}
          class:good={reached("penalties") && data.forsaken.length === 0}
          data-testid="tally-forsaken"
        >
          {#if !reached("penalties")}
            —
          {:else if forsakenPointsShown < 0}
            −{Math.abs(forsakenPointsShown)}
          {:else}
            0
          {/if}
        </strong>
      </div>
      {#if visibleForsaken.length}
        <div class="chips">
          {#each visibleForsaken as city (city.city)}
            <span class="chip bad-chip" in:scale={{ start: 1.18, duration: 200, easing: backOut }}>
              <span>{city.name}</span>
              <b>−5</b>
            </span>
          {/each}
        </div>
      {:else if reached("penalties") && data.forsaken.length === 0}
        <div class="stamp-row" in:fade={{ duration: 220 }}>
          <span class="stamp yes">No Forsaken Cities · Every City Held</span>
        </div>
      {/if}
    </div>
  </div>

  <!-- Verdict strip + Footer controls -->
  <footer class="foot">
    {#if step === "verdict"}
      <div
        class="verdict-banner"
        class:triumphant={data.triumphant}
        in:scale={{ start: 0.9, duration: 360, easing: backOut }}
        data-testid="tally-verdict-banner"
      >
        <div class="verdict-text">
          <span class="verdict-kicker">FINAL RECKONING SEALED</span>
          <strong>{data.bracket}</strong>
        </div>
        {#if verdictReady}
          <div class="verdict-actions" in:fade={{ duration: 220 }}>
            {#if revisit}
              <button
                type="button"
                class="quiet-btn"
                onclick={() => void runSequence()}
                data-testid="tally-replay-animation"
              >
                ↻ Replay animation
              </button>
            {/if}
            <button
              type="button"
              class="primary-cta"
              onclick={onrevealEpilogue}
              data-testid="reveal-epilogue"
            >
              {#if revisit}
                Back to Ending <kbd>Space</kbd>
              {:else}
                Reveal the Fate of Your World <kbd>Space</kbd>
                <Beacon gap="0.18rem" turns={4} />
              {/if}
            </button>
          </div>
        {/if}
      </div>
    {:else}
      <div class="tally-actions">
        <button
          type="button"
          class="quiet-btn"
          onclick={() => revealAll()}
          data-testid="tally-reveal-all"
        >
          Reveal final score <kbd>Space</kbd>
        </button>
      </div>
    {/if}
  </footer>
</section>

<style>
  .tally-stage {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.52rem;
    width: min(60rem, calc(100vw - 2.6rem));
    max-height: 100%;
    padding: 0.92rem 1.35rem 0.85rem;
    border: 1px solid rgb(226 195 106 / 0.34);
    border-radius: 5px;
    background: linear-gradient(165deg, rgb(28 24 19 / 0.96), rgb(17 14 11 / 0.97));
    box-shadow:
      0 2rem 5rem rgb(0 0 0 / 0.72),
      inset 0 1px 0 rgb(255 240 200 / 0.08);
    color: var(--ink);
    overflow: hidden;
    animation: ledger-enter 420ms cubic-bezier(0.2, 0.9, 0.3, 1.05) 1 both;
  }

  @keyframes ledger-enter {
    from {
      opacity: 0;
      transform: translateY(1.2rem) scale(0.985);
    }
  }

  .head {
    flex: none;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
  }

  .title-block {
    min-width: 0;
  }

  .kicker {
    display: block;
    color: var(--warn);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  h1 {
    margin: 0.1rem 0 0;
    font-family: var(--font-display);
    font-size: clamp(1.45rem, 2.2vw, 1.9rem);
    font-weight: 400;
    line-height: 1.06;
    color: #f6ebd4;
  }

  .status {
    margin: 0.16rem 0 0;
    color: var(--muted);
    font-size: 0.81rem;
    min-height: 1.2em;
  }

  .odometer {
    position: relative;
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    min-width: 9.8rem;
    padding: 0.25rem 0.8rem 0.32rem;
    border: 1px solid rgb(226 195 106 / 0.24);
    border-radius: 4px;
    background: rgb(12 10 8 / 0.75);
    transition: border-color 260ms ease;
  }

  .odometer.dropping {
    border-color: rgb(207 91 62 / 0.6);
  }

  .odometer.sealed {
    border-color: #e8c774;
    background: linear-gradient(180deg, rgb(50 38 19 / 0.9), rgb(22 17 11 / 0.94));
    animation: verdict-stamp 560ms cubic-bezier(0.2, 0.9, 0.3, 1.22) 1 both;
  }

  @keyframes verdict-stamp {
    0% {
      transform: scale(0.92);
    }
    55% {
      transform: scale(1.09);
    }
    100% {
      transform: scale(1);
    }
  }

  .odo-label {
    color: var(--muted);
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.13em;
    text-transform: uppercase;
  }

  .odo-row {
    display: flex;
    align-items: baseline;
    gap: 0.55rem;
  }

  .odo-num {
    font-family: var(--font-display);
    font-size: clamp(2rem, 3.3vw, 2.75rem);
    font-weight: 400;
    line-height: 0.94;
    color: #fff2ce;
    font-variant-numeric: tabular-nums;
  }

  .odometer.dropping .odo-num {
    color: #f3a18d;
  }

  .delta {
    padding: 0.08rem 0.42rem;
    border-radius: 3px;
    font-size: 0.85rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .delta.good {
    background: rgb(141 181 156 / 0.2);
    color: #9fe0be;
  }

  .delta.bonus {
    background: rgb(226 195 106 / 0.24);
    color: #ffe394;
  }

  .delta.bad {
    background: rgb(207 91 62 / 0.24);
    color: #ff9c86;
  }

  .callout {
    margin-top: 0.18rem;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .callout.up {
    color: #f4d680;
  }

  .callout.down {
    color: #ff947d;
  }

  .meter-block {
    flex: none;
    padding: 0 0.1rem;
  }

  .ledger {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 0.34rem;
    min-height: 0;
    overflow-y: auto;
  }

  .bonus-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
    gap: 0.36rem;
  }

  .row {
    display: flex;
    flex-direction: column;
    gap: 0.26rem;
    padding: 0.36rem 0.68rem;
    border: 1px solid rgb(231 220 198 / 0.12);
    border-left: 3px solid rgb(231 220 198 / 0.2);
    border-radius: 3px;
    background: rgb(15 13 10 / 0.65);
    transition:
      opacity 260ms ease,
      border-color 240ms ease,
      background-color 240ms ease;
  }

  .row.waiting {
    opacity: 0.34;
  }

  .row.active {
    border-color: rgb(226 195 106 / 0.48);
    border-left-color: #e8c774;
    background: rgb(40 33 22 / 0.78);
  }

  .row.done {
    border-left-color: rgb(141 181 156 / 0.52);
  }

  .row.spot-ready {
    cursor: default;
  }

  .row.spot-lit {
    border-color: rgb(226 195 106 / 0.55);
    background: rgb(42 35 23 / 0.82);
  }

  .row.subtotal-row {
    border-top: 1px solid rgb(226 195 106 / 0.35);
    border-left-color: #d6a549;
    background: rgb(32 26 17 / 0.75);
  }

  .row.penalty-row.active,
  .row.penalty-row.done {
    border-left-color: var(--danger);
  }

  .row-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.8rem;
  }

  .row-label {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.2rem 0.6rem;
    min-width: 0;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 0.98rem;
    font-weight: 400;
    color: #f3e8d2;
  }

  .rule {
    color: var(--muted);
    font-size: 0.73rem;
  }

  .row-val {
    flex: none;
    font-family: var(--font-display);
    font-size: 1.24rem;
    font-weight: 400;
    line-height: 1;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }

  .row-val.good {
    color: #9dd4b2;
  }

  .row-val.bonus,
  .row-val.gold {
    color: #f5d882;
  }

  .row-val.bad {
    color: #f48c74;
  }

  .row-val.zero {
    color: var(--muted);
  }

  .months-strip {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 0.22rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .m-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.04rem;
    padding: 0.16rem 0.08rem;
    border: 1px solid rgb(231 220 198 / 0.1);
    border-radius: 2px;
    background: rgb(11 9 7 / 0.55);
    opacity: 0.32;
    transform: translateY(3px);
    transition:
      opacity 180ms ease,
      transform 220ms cubic-bezier(0.2, 0.9, 0.3, 1.2),
      border-color 180ms ease,
      background-color 180ms ease;
  }

  .m-cell.lit {
    opacity: 1;
    transform: translateY(0);
  }

  .m-cell.lit.early {
    border-color: rgb(141 181 156 / 0.55);
    background: rgb(61 107 85 / 0.24);
  }

  .m-cell.lit.late {
    border-color: rgb(214 165 73 / 0.52);
    background: rgb(139 90 18 / 0.24);
  }

  .m-cell.lit.lost {
    border-color: rgb(207 91 62 / 0.42);
    background: rgb(125 40 28 / 0.2);
  }

  .m-name {
    color: var(--muted);
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .m-pts {
    font-size: 0.75rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
  }

  .m-cell.lit.early .m-pts {
    color: #9fe0be;
  }

  .m-cell.lit.late .m-pts {
    color: #f3d284;
  }

  .m-cell.lit.lost .m-pts {
    color: #eb8a73;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.24rem;
    padding: 0.08rem 0.36rem;
    border: 1px solid rgb(231 220 198 / 0.16);
    border-radius: 2px;
    background: rgb(25 22 17 / 0.9);
    font-size: 0.7rem;
    color: #e6dac4;
  }

  .chip b {
    color: #a9dec0;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .chip .dot {
    width: 0.44rem;
    height: 0.44rem;
    border-radius: 50%;
    background: var(--swatch, var(--paper));
    flex: none;
  }

  .lab-chip {
    border-color: color-mix(in srgb, var(--swatch, #5ecfd4) 45%, transparent);
    background: color-mix(in srgb, var(--swatch, #5ecfd4) 12%, rgb(16 14 11 / 0.92));
  }

  .lab-chip b {
    color: #f5d882;
  }

  .bad-chip {
    border-color: rgb(207 91 62 / 0.42);
    background: rgb(88 26 19 / 0.34);
    color: #f5cdc3;
  }

  .bad-chip b {
    color: #ff947d;
  }

  .stamp-row {
    display: flex;
    align-items: center;
  }

  .stamp {
    display: inline-flex;
    align-items: center;
    padding: 0.14rem 0.58rem;
    border: 1px solid transparent;
    border-radius: 2px;
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .stamp.yes {
    border-color: rgb(141 181 156 / 0.55);
    background: rgb(61 107 85 / 0.25);
    color: #a8e4c2;
  }

  .stamp.no {
    border-color: rgb(207 91 62 / 0.45);
    background: rgb(120 38 26 / 0.25);
    color: #f3a18d;
  }

  .none-note {
    color: var(--muted);
    font-size: 0.78rem;
    font-style: italic;
  }

  .foot {
    flex: none;
    margin-top: 0;
    padding-top: 0.5rem;
    border-top: 1px solid rgb(231 220 198 / 0.12);
  }

  .tally-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.65rem;
  }

  .quiet-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.36rem 0.78rem;
    border: 1px solid var(--line-strong);
    border-radius: 3px;
    background: rgb(255 248 232 / 0.04);
    color: var(--ink);
    font: inherit;
    font-size: 0.84rem;
    cursor: pointer;
    transition:
      border-color 140ms ease,
      background-color 140ms ease;
  }

  .quiet-btn:hover,
  .quiet-btn:focus-visible {
    border-color: var(--paper);
    background: rgb(255 248 232 / 0.1);
    outline: none;
  }

  .quiet-btn.muted {
    border-color: var(--line);
    color: var(--muted);
  }

  .quiet-btn kbd,
  .primary-cta kbd {
    padding: 0.05rem 0.34rem;
    border: 1px solid rgb(231 220 198 / 0.28);
    border-radius: 2px;
    font-family: inherit;
    font-size: 0.7rem;
    opacity: 0.78;
  }

  .verdict-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.9rem;
    padding: 0.44rem 0.78rem;
    border: 1px solid rgb(226 195 106 / 0.45);
    border-radius: 4px;
    background: linear-gradient(90deg, rgb(66 44 20 / 0.55), rgb(24 20 15 / 0.8));
  }

  .verdict-banner.triumphant {
    border-color: rgb(141 181 156 / 0.58);
    background: linear-gradient(90deg, rgb(32 64 50 / 0.6), rgb(24 20 15 / 0.82));
  }

  .verdict-text {
    display: flex;
    flex-direction: column;
    gap: 0.04rem;
  }

  .verdict-kicker {
    color: var(--warn);
    font-size: 0.63rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .verdict-text strong {
    font-family: var(--font-display);
    font-size: 1.24rem;
    font-weight: 400;
    color: #fff4d8;
  }

  .verdict-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.55rem;
  }

  .primary-cta {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.46rem 1.05rem;
    border: 1px solid #e8c774;
    border-radius: 3px;
    background: linear-gradient(180deg, #e5c678, #c49841);
    color: #1c140a;
    font: inherit;
    font-size: 0.88rem;
    font-weight: 700;
    cursor: pointer;
    transition: transform 150ms ease, filter 150ms ease;
  }

  .primary-cta kbd {
    border-color: rgb(28 20 10 / 0.35);
    color: #1c140a;
  }

  .primary-cta:hover,
  .primary-cta:focus-visible {
    transform: translateY(-1px);
    filter: brightness(1.06);
    outline: none;
  }

  @media (max-width: 760px) {
    .tally-stage {
      width: calc(100vw - 1.2rem);
      padding: 0.72rem 0.78rem;
      gap: 0.45rem;
    }

    .head {
      flex-direction: column;
      gap: 0.5rem;
    }

    .odometer {
      align-self: stretch;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      min-width: 0;
    }

    .months-strip {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }

    .bonus-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .verdict-banner {
      flex-direction: column;
      align-items: stretch;
      gap: 0.55rem;
    }

    .primary-cta {
      justify-content: center;
    }
  }
</style>
