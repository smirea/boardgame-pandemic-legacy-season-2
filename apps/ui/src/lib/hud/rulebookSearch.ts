import { highlightMatches, searchChapters, searchWords } from "@stefan.inc/boardgame-engine";
import type { RulebookBlock, RulebookChapter } from "@repo/game";

export { searchWords };

function blockText(block: RulebookBlock): string {
  switch (block.t) {
    case "p":
      return `${block.lead ?? ""} ${block.text}`;
    case "list":
      return block.items.join(" ");
    case "table":
      return [block.head, ...block.rows].flat().join(" ");
    case "slot":
      return "";
  }
}

export function searchRulebook(book: RulebookChapter[], query: string) {
  return searchChapters(book, query, {
    blockText,
    isSearchable: (block) => block.t !== "slot",
  });
}

export const highlight = highlightMatches;
