<script lang="ts">
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import { briefingSections, pack, sealKey } from "@repo/game";
  import type { BriefingEntry, BriefingSource, Campaign, ObjectiveId } from "@repo/game";
  import { doorReports, legacyPrint, packageReports } from "#lib/cards/print.generated.ts";
  import BriefPiece from "./BriefPiece.svelte";
  import ObjectiveTag from "./ObjectiveTag.svelte";
  import RichText from "./RichText.svelte";
  import VoteButton from "./VoteButton.svelte";
  import type { Voter } from "./voters.ts";

  // Unlocks that show as a card or cubes get a grid, so the pieces line up.
  const PIECES = new Set([
    "cityImprovement",
    "infectionImprovement",
    "event",
    "gather",
    "assemble",
    "stockpileBonus",
  ]);

  type Props = {
    briefing: BriefingEntry[];
    campaign: Campaign;
    passive?: boolean;
    /** Read again after the table put the reading away, so its objectives are already on the board. */
    recap?: boolean;
    /** Rendered inside another document (such as the Box's Month summaries tab), without dialog chrome. */
    embedded?: boolean;
    /** Objectives and mandatory count as they stood for this briefing, when looking back at an earlier month. */
    objectives?: ObjectiveId[];
    required?: number;
    heading?: string;
    vote?: {
      label: string;
      tally: string;
      voters: Voter[];
      waiting: string[];
      on: boolean;
      disabled: boolean;
      onclick: () => void;
      testid?: string;
    };
    oncontinue?: () => void;
  };

  let {
    briefing,
    campaign,
    passive = false,
    recap = false,
    embedded = false,
    objectives: objectiveIds,
    required,
    heading = "New this game",
    vote,
    oncontinue,
  }: Props = $props();

  // Each card that changes the objectives brings a group of its own, and all of them would show the same list:
  // the objectives as they now stand. It is drawn once, where the first card names them.
  const sections = $derived.by(() => {
    const all = briefingSections(briefing);
    const names = (section: (typeof all)[number]) =>
      section.t === "group" && section.items[0]?.unlock.t === "objectives";
    const first = all.findIndex(names);
    return all.filter((section, index) => index === first || !names(section));
  });
  const activeObjectives = $derived(objectiveIds ?? campaign.objectives);
  const objectives = $derived(
    pack.objectives.filter((objective) => activeObjectives.includes(objective.id)),
  );
  const requiredCount = $derived(required ?? campaign.required);

  type PrintedReport = { title: string; paragraphs: string[] };

  function splitParagraphs(text: string): string[] {
    return text
      .split(/\n{2,}/)
      .map((paragraph) =>
        paragraph
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .join("\n"),
      )
      .filter(Boolean);
  }

  function reportsFor(from: BriefingSource): PrintedReport[] {
    if (from.t === "seal") {
      const doc =
        from.seal.t === "package" ? packageReports[from.seal.id] : doorReports[from.seal.id];
      if (!doc) return [];
      const paragraphs = splitParagraphs(doc.text);
      return paragraphs.length ? [{ title: doc.title, paragraphs }] : [];
    }
    if (from.t !== "legacy") return [];
    const print = legacyPrint[from.card];
    if (!print) return [];
    const reports: PrintedReport[] = [];
    for (const side of [print.a, print.b]) {
      if (side.header !== "Journal Entry" && side.header !== "FROM THE ARCHIVES") continue;
      const paragraphs = splitParagraphs(side.text);
      if (paragraphs.length) reports.push({ title: side.header, paragraphs });
    }
    const card = pack.legacyDeck.find((entry) => entry.id === from.card);
    if (card && print.boxes[0]) {
      const scratched = card.unlocks.some(
        (unlock) =>
          (unlock.t === "perimeter" && campaign.forced.includes(sealKey(unlock.seal))) ||
          (unlock.t === "scratch" && campaign.scratched.includes(unlock.box)),
      );
      if (scratched) {
        const paragraphs = splitParagraphs(print.boxes[0].revealed);
        if (paragraphs.length) reports.push({ title: "Box scratched", paragraphs });
      }
    }
    return reports;
  }

  function cardStatus(from: BriefingSource): string | null {
    if (from.t !== "legacy") return null;
    const card = pack.legacyDeck.find((entry) => entry.id === from.card);
    if (!card) return null;
    for (const unlock of card.unlocks) {
      if (unlock.t === "perimeter" && !campaign.forced.includes(sealKey(unlock.seal))) {
        if (unlock.seal.t === "door" && unlock.seal.id === "17")
          return "Hollow Men had already defected — nothing forced.";
        if (unlock.seal.t === "package" && unlock.seal.id === 8)
          return "The Plan was already complete — nothing forced.";
        return "Already explored — nothing forced.";
      }
      if (unlock.t === "scratch" && !campaign.scratched.includes(unlock.box)) {
        return "Already explored — box stayed covered.";
      }
    }
    return null;
  }
</script>

<div
  class="briefing"
  class:passive
  class:embedded
  {@attach feedback(embedded ? "Month briefing" : vote ? "Game end summary" : "Briefing", () =>
    embedded ? { sections: sections.length } : { briefing },
  )}
>
  {#if !embedded}
    <h2>{heading}</h2>
  {/if}
  <div class="sections">
    {#each sections as section, index (index)}
      {#if section.t === "card"}
        {@const docs = reportsFor(section.from)}
        {@const status = cardStatus(section.from)}
        <section class="card-text">
          <h3>{section.title}</h3>
          {#if section.text}<p><RichText text={section.text} /></p>{/if}
          {#if status}<p class="status">{status}</p>{/if}
          {#each docs as doc, dIdx (dIdx)}
            <blockquote
              class="report"
              {@attach feedback("Printed report", () => ({ title: doc.title }))}
            >
              <span class="report-title">{doc.title}</span>
              {#each doc.paragraphs as paragraph, pIdx (pIdx)}
                <p>{paragraph}</p>
              {/each}
            </blockquote>
          {/each}
        </section>
      {:else}
        <section>
          <h3>{section.heading}</h3>
          {#if section.items[0]?.unlock.t === "objectives"}
            <div class="objectives">
              {#each objectives as objective (objective.id)}
                <span
                  class="tag"
                  data-brief-objective={recap || embedded ? undefined : objective.id}
                  ><ObjectiveTag {objective} {campaign} /></span
                >
              {/each}
            </div>
            <p class="note">
              Complete {Math.min(requiredCount, objectives.length)} of {objectives.length} to win.
            </p>
          {:else}
            <ul class:pieces={section.items.some((item) => PIECES.has(item.unlock.t))}>
              {#each section.items as item, index (index)}
                <li {@attach feedback("Unlock", () => item.unlock)}>
                  <BriefPiece unlock={item.unlock} {campaign} />
                  <p><RichText text={item.text} /></p>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      {/if}
    {/each}
  </div>
  {#if !embedded && vote}
    <div class="summary-vote">
      <VoteButton
        label={vote.label}
        tally={vote.tally}
        voters={vote.voters}
        on={vote.on}
        surface="outline"
        disabled={vote.disabled}
        onclick={vote.onclick}
        testid={vote.testid}
      />
      {#if vote.waiting.length && vote.voters.some((voter) => voter.voted)}
        <small class="waiting">Waiting for {vote.waiting.join(", ")}</small>
      {/if}
    </div>
  {:else if !embedded && oncontinue}
    <button
      class="primary"
      onclick={oncontinue}
      data-testid={recap ? "close-recap" : "ack-briefing"}
    >
      {recap ? "Close" : "Continue"}
    </button>
  {/if}
</div>

<style>
  .briefing {
    display: flex;
    flex-direction: column;
    width: min(62rem, 94vw);
    max-height: 100%;
    box-sizing: border-box;
    padding: 1.3rem 1.6rem 1.3rem;
    overflow: auto;
    border-radius: 2px;
    background: var(--paper);
    color: var(--paper-ink);
    box-shadow:
      0 1.5rem 4rem rgb(0 0 0 / 0.6),
      inset 0 0 3rem rgb(120 86 48 / 0.18);
  }

  .briefing.passive {
    width: min(28rem, 90vw);
    max-height: 45vh;
    padding: 0.9rem 1.1rem;
    font-size: 0.85rem;
    pointer-events: auto;
  }

  .briefing.embedded {
    width: auto;
    max-height: none;
    padding: 0;
    overflow: visible;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }

  h2 {
    margin: 0 0 0.6rem;
    font-family: var(--font-display);
    font-size: 1.7rem;
    font-weight: 400;
  }

  /* Two columns, so a month's whole briefing reads at once on a laptop screen. */
  .sections {
    flex: none;
    columns: 2 22rem;
    column-gap: 2rem;
    margin: 0 -0.4rem 1.1rem;
    padding: 0 0.4rem;
    font-size: 0.92rem;
    line-height: 1.4;
  }

  .embedded .sections {
    columns: 2 24rem;
    column-gap: 2.2rem;
    margin: 0;
    padding: 0;
  }

  /* Beside the board the briefing is a short column that scrolls, and a multi-column box would overflow sideways. */
  .passive .sections {
    flex: 1 1 auto;
    columns: auto;
    min-height: 0;
    overflow: auto;
  }

  section {
    margin-bottom: 0.85rem;
    break-inside: avoid;
    padding-left: 0.7rem;
    border-left: 2px solid rgb(42 32 23 / 0.3);
  }

  h3 {
    margin: 0 0 0.25rem;
    font-family: var(--font-display);
    font-size: 1.12rem;
    font-weight: 400;
  }

  p {
    margin: 0;
  }

  .status {
    margin-top: 0.3rem;
    color: var(--paper-muted);
    font-size: 0.86em;
    font-style: italic;
  }

  .report {
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
    margin: 0.45rem 0 0;
    padding: 0.45rem 0.65rem;
    border-left: 2px solid #7c5c34;
    background: rgb(42 32 23 / 0.05);
    font-size: 0.86em;
    line-height: 1.42;
  }

  .report p {
    white-space: pre-line;
  }

  .report-title {
    color: var(--paper-muted);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .note {
    margin-top: 0.4rem;
    color: var(--paper-muted);
    font-size: 0.85em;
  }

  /* The objectives are shown as the tags they become over the board, a little larger, so they can fly there. */
  .objectives {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding-top: 0.2rem;
    font-size: 1rem;
  }

  .tag {
    display: flex;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.7rem;
  }

  ul.pieces {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
    gap: 0.6rem 1rem;
  }

  .passive ul.pieces {
    grid-template-columns: 1fr;
  }

  .primary {
    align-self: flex-start;
    padding: 0.45rem 1.1rem;
    border: 1px solid var(--paper-ink);
    border-radius: 2px;
    background: var(--paper-ink);
    color: var(--paper);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }

  .summary-vote {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    align-self: flex-start;
  }

  .summary-vote :global(.vote) {
    flex: none;
  }

  .waiting {
    color: var(--paper-muted);
    font-size: 0.85rem;
  }
</style>
