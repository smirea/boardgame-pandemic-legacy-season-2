<script lang="ts">
  import { VoteButton as EngineVoteButton } from "@stefan.inc/boardgame-engine/svelte";
  import { feedback } from "@stefan.inc/feedback-engine/svelte";
  import type { Voter } from "./voters.ts";

  type Props = {
    label: string;
    tally: string;
    voters: Voter[];
    on: boolean;
    onclick: () => void;
    caption?: string;
    disabled?: boolean;
    surface?: "solid" | "outline";
    tone?: "good" | "danger";
    warn?: boolean;
    testid?: string;
  };

  let {
    label,
    tally,
    voters,
    on,
    onclick,
    caption,
    disabled = false,
    surface = "solid",
    tone = "good",
    warn = false,
    testid,
  }: Props = $props();

  const count = $derived(voters.filter((voter) => voter.voted).length);
</script>

<EngineVoteButton
  {label}
  {tally}
  {voters}
  {on}
  {onclick}
  {caption}
  {disabled}
  {surface}
  {tone}
  {warn}
  {testid}
  {@attach feedback("VoteButton", () => ({ label, count, of: voters.length }))}
/>
