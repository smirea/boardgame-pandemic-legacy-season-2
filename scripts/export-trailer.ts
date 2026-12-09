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

await runTrailerExportCli({
  title:
    "Export the Pandemic Legacy: Season 2 launch trailer to a 1080p MP4 with 48 kHz stereo score & spliced game voices.",
  repoRoot,
  durationMs: TRAILER_DURATION_MS,
  defaultFps: TRAILER_FPS,
  posterTimeMs: POSTER_TIME_MS,
  defaultCrf: 23,
  defaultMaxrate: "2800k",
  defaultBufsize: "5600k",
  tempPrefix: "season2-trailer-",
  voiceSrcs: TRAILER_TIMELINE.voices.map((v) => v.src),
  renderAudio: renderTrailerAudio,
  keyframes: [
    ["01-cold-iris", 520],
    ["02-atlantic-cubes", 2200],
    ["03-fog-erosion-vehicles", 5100],
    ["04-crew-triad", 7550],
    ["05-crew-scar-slam", 8550],
    ["06-unseal-crate-doors", 10700],
    ["07-unseal-hollow-slam", 11650],
    ["08-frequency-scanner", 13650],
    ["09-wearing-off-slap", 16850],
    ["10-frankfurt-crater", 19250],
    ["11-istanbul-plague", 20450],
    ["12-utopia-mara", 23100],
    ["13-utopia-vey", 24500],
    ["14-climax-airliner", 25400],
    ["15-climax-triple-blast", 26300],
    ["16-title-slam", POSTER_TIME_MS],
  ],
});
