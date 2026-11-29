<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { FATE_BANDS, meterPercent, meterRank } from "./campaignEnd.ts";

  type Props = {
    score: number;
    delivered: boolean;
    /** True once the Grand Total has sealed in and the winning bracket locks. */
    locked?: boolean;
    /** Brief directional pulse when crossing a threshold upward or downward during the tally. */
    shift?: { dir: "up" | "down"; key: number } | null;
    /** Compact variant for the settled Campaign Dossier header. */
    compact?: boolean;
  };

  let {
    score,
    delivered,
    locked = false,
    shift = null,
    compact = false,
  }: Props = $props();

  const pct = $derived(meterPercent(score) / 100);
  const rank = $derived(meterRank(score));
  const activeBand = $derived(FATE_BANDS[rank]!);
  const THRESHOLDS = [401, 551, 701, 851] as const;
</script>

<div
  class="fate-meter"
  class:delivered
  class:locked
  class:compact
  style:--pct={pct}
  role="group"
  aria-label={`Score bracket meter: ${score} points, ${activeBand.label}`}
  data-testid="fate-meter"
  data-rank={rank}
  {@attach feedback("Fate meter", () => ({
    score,
    band: activeBand.short,
    delivered,
    locked,
  }))}
>
  <div class="bands" aria-hidden="true">
    {#each FATE_BANDS as band (band.rank)}
      {@const reached = band.rank <= rank}
      {@const current = band.rank === rank}
      <div
        class="band"
        class:reached
        class:current
        class:sealed={locked && current}
        data-band={band.short}
      >
        <span class="range">{band.short}</span>
        {#if locked && current}
          <span class="seal-dot"></span>
        {/if}
      </div>
    {/each}
  </div>

  <div class="rail" aria-hidden="true">
    <div class="fill" class:drop={shift?.dir === "down"}></div>
    {#each THRESHOLDS as mark, idx (mark)}
      <span class="tick" style:--at={`${(idx + 1) * 20}%`} class:passed={score >= mark}>
        <b>{mark}</b>
      </span>
    {/each}
    <div class="needle-carrier">
      <div class="needle">
        <span class="diamond"></span>
      </div>
    </div>
    {#if shift}
      {#key shift.key}
        <div class="flash {shift.dir}"></div>
      {/key}
    {/if}
  </div>
</div>

<style>
  .fate-meter {
    --bar-from: #7d3629;
    --bar-mid: #c58b3a;
    --bar-to: #d6a549;
    --accent-ring: #e8c774;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
    width: 100%;
  }

  .fate-meter.delivered {
    --bar-from: #5d4a2a;
    --bar-mid: #8db59c;
    --bar-to: #e2c36a;
    --accent-ring: #9fe0be;
  }

  .bands {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.25rem;
  }

  .band {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    padding: 0.24rem 0.2rem;
    border: 1px solid rgb(231 220 198 / 0.1);
    border-radius: 2px;
    background: rgb(14 12 9 / 0.55);
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    transition:
      color 140ms ease,
      border-color 140ms ease,
      background-color 140ms ease,
      transform 160ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
  }

  .compact .band {
    padding: 0.18rem 0.2rem;
    font-size: 0.68rem;
    gap: 0.22rem;
  }

  .band.reached {
    border-color: rgb(231 220 198 / 0.2);
    color: rgb(231 220 198 / 0.78);
  }

  .band.current {
    border-color: var(--accent-ring);
    background: rgb(226 195 106 / 0.14);
    color: #fff3d2;
    transform: translateY(-1px);
  }

  .band.sealed {
    border-color: #e8c774;
    background: linear-gradient(180deg, rgb(232 199 116 / 0.28), rgb(176 132 52 / 0.16));
    color: #fff7e0;
    animation: band-seal 620ms cubic-bezier(0.2, 0.9, 0.3, 1.2) 1 both;
  }

  @keyframes band-seal {
    0% {
      transform: scale(0.95);
      opacity: 0.7;
    }
    55% {
      transform: scale(1.06);
      opacity: 1;
    }
    100% {
      transform: scale(1);
      opacity: 1;
    }
  }

  .seal-dot {
    width: 0.42rem;
    height: 0.42rem;
    border-radius: 50%;
    background: #f5d882;
    flex: none;
  }

  .rail {
    position: relative;
    height: 0.56rem;
    margin-bottom: 0.92rem;
    border: 1px solid rgb(231 220 198 / 0.18);
    border-radius: 999px;
    background: rgb(11 9 7 / 0.85);
    overflow: visible;
  }

  .compact .rail {
    height: 0.44rem;
    margin-bottom: 0.8rem;
  }

  .fill {
    position: absolute;
    inset: 1px;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--bar-from) 0%, var(--bar-mid) 58%, var(--bar-to) 100%);
    transform-origin: left center;
    transform: scaleX(var(--pct));
    transition: transform 95ms linear;
  }

  .fill.drop {
    background: linear-gradient(90deg, #7d251a 0%, #c84b36 65%, #e2835b 100%);
  }

  .tick {
    position: absolute;
    left: var(--at);
    top: -0.18rem;
    bottom: -0.18rem;
    width: 1px;
    background: rgb(231 220 198 / 0.32);
    transform: translateX(-50%);
    pointer-events: none;
  }

  .tick.passed {
    background: rgb(255 238 188 / 0.72);
  }

  .tick b {
    position: absolute;
    top: calc(100% + 0.16rem);
    left: 50%;
    transform: translateX(-50%);
    color: var(--muted);
    font-size: 0.66rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .tick.passed b {
    color: rgb(231 220 198 / 0.85);
  }

  .needle-carrier {
    position: absolute;
    inset: 0;
    transform: translateX(calc(var(--pct) * 100%));
    transition: transform 95ms linear;
    pointer-events: none;
  }

  .needle {
    position: absolute;
    left: 0;
    top: 50%;
    transform: translate(-50%, -50%);
    display: grid;
    place-items: center;
  }

  .diamond {
    width: 0.76rem;
    height: 0.76rem;
    border: 1.5px solid #2a1e10;
    background: #f8dfa0;
    transform: rotate(45deg);
    box-shadow: 0 0 0 2px rgb(248 223 160 / 0.3);
  }

  .compact .diamond {
    width: 0.62rem;
    height: 0.62rem;
  }

  .flash {
    position: absolute;
    inset: -3px;
    border-radius: 999px;
    pointer-events: none;
    animation: meter-flash 650ms ease-out 1 both;
  }

  .flash.up {
    border: 2px solid #f5d882;
  }

  .flash.down {
    border: 2px solid #e05a42;
  }

  @keyframes meter-flash {
    0% {
      opacity: 0.95;
      transform: scale(1, 1.15);
    }
    100% {
      opacity: 0;
      transform: scale(1.01, 2.2);
    }
  }

  @media (max-width: 640px) {
    .band {
      padding: 0.18rem 0.1rem;
      font-size: 0.62rem;
      letter-spacing: 0;
    }

    .tick b {
      font-size: 0.58rem;
    }
  }
</style>
