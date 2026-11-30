<script lang="ts">
  import { HotkeysModal } from "@stefan.inc/boardgame-engine/svelte";
  import type { HotkeySection } from "@stefan.inc/boardgame-engine/svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";

  let { onclose }: { onclose: () => void } = $props();

  const sections: HotkeySection[] = [
    {
      heading: "Map & table",
      rows: [
        { keys: ["W A S D", "Arrows"], label: "Pan the map" },
        { keys: ["R"], label: "Fit the whole map in view" },
        { keys: ["Hold F", "Drag"], join: "+", label: "Draw on the map (shared live)" },
        { keys: ["E"], label: "Toggle eraser when drawings are on the map" },
        { keys: ["Tab"], label: "Ping the map or element at your pointer" },
      ],
    },
    {
      heading: "Turn & actions",
      rows: [
        { keys: ["Space"], label: "Advance turn (end actions, draw, infect)" },
        { keys: ["Z"], label: "Undo last action" },
        { keys: ["Esc", "Right-click"], label: "Cancel action, exit eraser, or close panel" },
      ],
    },
    {
      heading: "Reference",
      rows: [
        { keys: ["Hold O"], label: "Show printed original scans" },
        { keys: ["?"], label: "Show or hide keyboard shortcuts" },
        { keys: ["⌥⌘ Click"], label: "Give feedback on an element" },
      ],
    },
  ];
</script>

<HotkeysModal {sections} {onclose} {@attach feedback("Keyboard shortcuts", () => undefined)} />
