<script lang="ts">
  /** A price in production units, one dot each. */
  let { count }: { count: number } = $props();
</script>

<span class="pips" role="img" aria-label={`${count} production unit${count === 1 ? "" : "s"}`}>
  {#each { length: count }, index (index)}<i></i>{/each}
</span>

<style>
  .pips {
    display: inline-flex;
    align-items: center;
    gap: 0.18rem;
  }

  .pips i {
    width: 0.58rem;
    height: 0.58rem;
    border-radius: 50%;
    background: var(--unit);
    box-shadow:
      inset 0 -1px 0 rgb(0 0 0 / 0.3),
      0 0 0.25rem rgb(232 137 43 / 0.4);
  }
</style>
