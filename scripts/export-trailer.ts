#!/usr/bin/env bun
import { dirname, resolve } from "node:path";
import { runTrailerExportCli } from "@stefan.inc/boardgame-engine/video-export";
import { renderTrailerAudio } from "../apps/ui/src/lib/trailer/audioScore.ts";
import {
  POSTER_TIME_MS,
  TRAILER_DURATION_MS,
  TRAILER_FPS,
  TRAILER_TIMELINE,
} from "../apps/ui/src/lib/trailer/storyboard.ts";

const repoRoot = resolve(dirname(new URL(import.meta.url).pathname), "..");
const s = (id: Parameters<typeof TRAILER_TIMELINE.shotById>[0], offsetMs: number) =>
  TRAILER_TIMELINE.shotById(id).startMs + offsetMs;

await runTrailerExportCli({
  title:
    "Export the Pandemic Legacy: Season 2 40.3s launch trailer to a 1080p MP4 with 48 kHz stereo score & spliced game voices.",
  repoRoot,
  durationMs: TRAILER_DURATION_MS,
  defaultFps: TRAILER_FPS,
  posterTimeMs: POSTER_TIME_MS,
  defaultCrf: 23,
  defaultMaxrate: "1850k",
  defaultBufsize: "3700k",
  tempPrefix: "season2-trailer-",
  voiceSrcs: TRAILER_TIMELINE.voices.map((v) => v.src),
  renderAudio: renderTrailerAudio,
  keyframes: [
    ["01-cold-iris", s("cold-open", 850)],
    ["02-atlantic-cubes", s("cold-open", 3650)],
    ["03-fog-to-paris", s("part-the-fog", 2800)],
    ["04-search-scratch-mid", s("search-companion", 1020)],
    ["05-search-companion-hi", s("search-companion", 2150)],
    ["06-crew-scar-slam", s("forge-your-crew", 2050)],
    ["07-infect-card1-drain", s("infection-incident", 720)],
    ["08-infect-empty-hold", s("infection-incident", 1320)],
    ["09-incident-skull-swell", s("infection-incident", 2320)],
    ["10-incident-track-surge", s("infection-incident", 3380)],
    ["11-unseal-hollow-slam", s("unseal-legacy", 2480)],
    ["12-wearing-off-slap", s("wearing-off", 1950)],
    ["13-frankfurt-crater", s("frankfurt-falls", 1320)],
    ["14-silence-mara", s("silence-betrayal", 1250)],
    ["15-climax-incident-full", s("climax-incident", 140)],
    ["16-climax-maren-shadow", s("climax-maren", 100)],
    ["17-title-slam", POSTER_TIME_MS],
  ],
});
