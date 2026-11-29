<script lang="ts">
  import Glyph from "#lib/board/Glyph.svelte";
  import { withGlyphs } from "./rich.ts";
  import type { Rich } from "./rich.ts";

  /** Plain text is read for the game objects it names; a `Rich` line already says where its glyphs go. */
  let { text }: { text: Rich | string } = $props();

  const parts = $derived(typeof text === "string" ? withGlyphs(text) : text);

  function splitFirstWord(value: string): [string, string] {
    const space = value.indexOf(" ");
    return space === -1 ? [value, ""] : [value.slice(0, space), value.slice(space)];
  }
</script>

{#each parts as part, index (index)}
  {#if typeof part === "string"}{part}{:else if part.text}{@const [first, rest] = splitFirstWord(
      part.text,
    )}<span class="glyphed"
      ><span class="glyph-glue"><Glyph glyph={part.glyph} color={part.color} />&#8239;{first}</span
      >{rest}</span
    >{:else}<span class="glyphed"
      ><Glyph glyph={part.glyph} color={part.color} />{#if part.alt}<span class="sr-only"
          >{part.alt}</span
        >{/if}</span
    >{/if}
{/each}

<style>
  .glyphed {
    white-space: nowrap;
  }

  .glyph-glue {
    white-space: nowrap;
  }

  /*
   * `vertical-align: middle` centres every glyph box on baseline + 0.5ex regardless of height;
   * shifting up 0.06em lands on the optical centre between lowercase x-height and uppercase cap-height.
   */
  .glyphed :global(.glyph) {
    position: relative;
    top: -0.06em;
    vertical-align: middle;
  }
</style>
