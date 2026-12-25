<script lang="ts">
  import type { RunSummary } from "@repo/game";
  import { createQuery } from "@tanstack/svelte-query";
  import "#lib/debug/listPage.css";
  import { when } from "#lib/debug/when.ts";

  const runs = createQuery(() => ({
    queryKey: ["runs"],
    queryFn: async (): Promise<RunSummary[]> => {
      const response = await fetch("/api/runs");
      if (!response.ok) throw new Error(`/api/runs answered ${response.status}`);
      return response.json();
    },
  }));

  const replay = (run: string) =>
    `/replay?index=${encodeURIComponent(`/api/runs/${run}/index.json`)}`;
</script>

<svelte:head>
  <title>Legacy: playtest runs</title>
</svelte:head>

<main class="debug-list">
  <header>
    <h1>Playtest runs</h1>
  </header>

  {#if runs.isPending}
    <p class="hint">Loading runs…</p>
  {:else if runs.isError}
    <p class="error">{runs.error.message}</p>
  {:else if !runs.data.length}
    <p class="hint">
      No run has recorded a game yet. Recordings land in <code
        >apps/playtest/runs/&lt;run&gt;/records</code
      >.
    </p>
  {:else}
    <ol data-testid="runs">
      {#each runs.data as run (run.run)}
        <li>
          <a href={replay(run.run)}>
            <span class="name">{run.run}</span>
            <span class="score">
              {#if run.won}<b class="won">{run.won} won</b>{/if}
              {#if run.lost}<b class="lost">{run.lost} lost</b>{/if}
              {#if run.games > run.won + run.lost}<b class="live"
                  >{run.games - run.won - run.lost} in play</b
                >{/if}
            </span>
            <span class="meta"
              >{run.games}
              {run.games === 1 ? "game" : "games"}, last played {when(run.updatedAt)}</span
            >
          </a>
        </li>
      {/each}
    </ol>
  {/if}
</main>

<style>
  main {
    font-variant-numeric: tabular-nums;
  }

  .hint {
    color: var(--muted);
  }

  .error {
    color: var(--danger);
  }

  .name {
    font-family: var(--font-display);
    font-size: 1.2rem;
  }

  .score {
    display: flex;
    gap: 0.4rem;
    align-items: center;
  }

  .score b {
    padding: 0.05rem 0.45rem;
    border: 1px solid currentcolor;
    border-radius: 2px;
    font-size: 0.75rem;
    font-weight: 600;
  }

  .won {
    color: var(--good);
  }

  .lost {
    color: var(--danger);
  }

  .live {
    color: var(--muted);
  }

  .meta {
    grid-column: 1 / -1;
    color: var(--muted);
    font-size: 0.8rem;
  }

  code {
    color: var(--ink);
  }
</style>
