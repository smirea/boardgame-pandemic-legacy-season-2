#!/usr/bin/env bun
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  AUDIO_SAMPLE_RATE,
  encodeWav16,
  renderTrailerAudio,
  type DecodedPcm,
} from "../apps/ui/src/lib/trailer/audioScore.ts";
import {
  POSTER_TIME_MS,
  TRAILER_DURATION_MS,
  TRAILER_FPS,
  TRAILER_TIMELINE,
} from "../apps/ui/src/lib/trailer/storyboard.ts";

const USAGE = `Export the Pandemic Legacy: Season 2 launch trailer to a 1080p MP4 with 48 kHz stereo score & spliced game voices.

  ./scripts/export-trailer.ts [--out docs/media/trailer.mp4] [--poster docs/media/trailer-poster.png]
                              [--fps 30] [--scale 1.5] [--url http://127.0.0.1:PORT]
                              [--keyframes-only <dir>] [--software]

  --out             Output MP4 path (default: docs/media/trailer.mp4)
  --poster          Hero poster PNG path (default: docs/media/trailer-poster.png)
  --fps             Frame rate (default: 30)
  --scale           Device pixel ratio on the 1280x720 cinema frame (1.5 -> 1920x1080 Full HD)
  --url             Existing running UI origin (if omitted, starts a temporary Vite server automatically)
  --keyframes-only  Capture 16 director keyframe PNGs into <dir> instead of encoding full video
  --software        Use SwiftShader software WebGL instead of hardware ANGLE`;

const { values } = parseArgs({
  options: {
    out: { type: "string", default: "docs/media/trailer.mp4" },
    poster: { type: "string", default: "docs/media/trailer-poster.png" },
    fps: { type: "string", default: String(TRAILER_FPS) },
    scale: { type: "string", default: "1.5" },
    url: { type: "string" },
    "keyframes-only": { type: "string" },
    software: { type: "boolean", default: false },
    help: { type: "boolean", short: "h" },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const repoRoot = resolve(dirname(new URL(import.meta.url).pathname), "..");
const outPath = resolve(repoRoot, values.out);
const posterPath = resolve(repoRoot, values.poster);
const fps = Number(values.fps);
const dpr = Number(values.scale);
if (!Number.isFinite(fps) || fps <= 0 || fps > 60) throw new Error(`Invalid --fps: ${values.fps}`);
if (!Number.isFinite(dpr) || dpr <= 0 || dpr > 3) throw new Error(`Invalid --scale: ${values.scale}`);

const VIEW_W = 1280;
const VIEW_H = 720;
const STEP_TIMEOUT_MS = 30_000;

const chromePath = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
if (!chromePath) throw new Error("No Chrome binary found. Set CHROME_PATH.");

const ffmpegPath = Bun.which("ffmpeg");
if (!ffmpegPath) {
  throw new Error("ffmpeg is required on PATH to decode spliced voice lines and encode the MP4 trailer.");
}

type Pending = { resolve: (value: any) => void; reject: (error: Error) => void };

class Cdp {
  #socket: WebSocket;
  #nextId = 0;
  #pending = new Map<number, Pending>();
  onEvent: (method: string, params: any) => void = () => {};

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id === undefined) return this.onEvent(msg.method, msg.params);
      const p = this.#pending.get(msg.id);
      this.#pending.delete(msg.id);
      if (msg.error) p?.reject(new Error(`${msg.error.message} (${msg.error.code})`));
      else p?.resolve(msg.result);
    });
  }

  static connect(url: string): Promise<Cdp> {
    return new Promise((done, fail) => {
      const socket = new WebSocket(url);
      socket.addEventListener("open", () => done(new Cdp(socket)));
      socket.addEventListener("error", () => fail(new Error(`Could not connect to Chrome CDP at ${url}`)));
    });
  }

  send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  close() {
    this.#socket.close();
  }
}

async function waitForHttp(origin: string, timeoutMs = 25_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/debug/trailer?capture=1`);
      if (res.ok) return;
    } catch {
      // poll until server is listening
    }
    await Bun.sleep(200);
  }
  throw new Error(`Timed out waiting for UI server at ${origin}`);
}

/** Decodes every unique voice/SFX MP3 referenced by `TRAILER_TIMELINE.voices` into 48 kHz mono Float32 PCM. */
function decodeVoiceClips(): Map<string, DecodedPcm> {
  const staticDir = resolve(repoRoot, "apps/ui/static");
  const uniqueSrcs = [...new Set(TRAILER_TIMELINE.voices.map((v) => v.src))];
  const map = new Map<string, DecodedPcm>();
  for (const src of uniqueSrcs) {
    const filePath = resolve(staticDir, src.replace(/^\//, ""));
    if (!existsSync(filePath)) throw new Error(`Missing voice/SFX asset referenced by trailer timeline: ${filePath}`);
    const proc = Bun.spawnSync(
      [
        ffmpegPath!,
        "-v",
        "error",
        "-i",
        filePath,
        "-f",
        "f32le",
        "-ac",
        "1",
        "-ar",
        String(AUDIO_SAMPLE_RATE),
        "pipe:1",
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    if (proc.exitCode !== 0) {
      throw new Error(`ffmpeg failed decoding ${src}: ${proc.stderr.toString()}`);
    }
    const bytes = proc.stdout;
    const mono = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4));
    map.set(src, { sampleRate: AUDIO_SAMPLE_RATE, mono });
  }
  return map;
}

const workDir = await mkdtemp(join(tmpdir(), "season2-trailer-"));
const profileDir = join(workDir, "chrome-profile");
await mkdir(profileDir, { recursive: true });

let devServer: Bun.Subprocess | null = null;
let chrome: Bun.Subprocess | null = null;
let cdp: Cdp | null = null;

try {
  let origin = values.url?.replace(/\/$/, "");
  if (!origin) {
    const port = 19520 + Math.floor(Math.random() * 400);
    origin = `http://127.0.0.1:${port}`;
    console.log(`Starting temporary Vite UI server on ${origin}…`);
    devServer = Bun.spawn(
      ["bun", "--filter", "@repo/ui", "dev", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
      {
        cwd: repoRoot,
        stdout: "ignore",
        stderr: "pipe",
      },
    );
    await waitForHttp(origin, 25_000);
  } else {
    await waitForHttp(origin, 5_000);
  }

  const glArgs = values.software
    ? ["--use-gl=angle", "--use-angle=swiftshader"]
    : process.platform === "darwin"
      ? ["--use-gl=angle", "--use-angle=metal"]
      : ["--use-gl=angle", "--use-angle=swiftshader"];

  chrome = Bun.spawn(
    [
      chromePath,
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDir}`,
      ...glArgs,
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      "--mute-audio",
      "about:blank",
    ],
    { stdout: "ignore", stderr: "pipe" },
  );

  const devtoolsUrl = await (async () => {
    const decoder = new TextDecoder();
    let log = "";
    const timer = setTimeout(() => chrome?.kill(), STEP_TIMEOUT_MS);
    try {
      for await (const chunk of chrome.stderr as ReadableStream<Uint8Array>) {
        log += decoder.decode(chunk);
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(log);
        if (m) return m[1]!;
      }
    } finally {
      clearTimeout(timer);
    }
    throw new Error(`Chrome exited before exposing DevTools:\n${log}`);
  })();

  cdp = await Cdp.connect(devtoolsUrl);
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const page = (method: string, params: object = {}) => cdp!.send(method, params, sessionId);

  const pageErrors: string[] = [];
  cdp.onEvent = (method, params) => {
    if (method === "Runtime.exceptionThrown") {
      const msg = params.exceptionDetails.exception?.description ?? params.exceptionDetails.text;
      console.error("  [page error]", msg);
      pageErrors.push(msg);
    }
    if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      const txt = (params.args ?? []).map((a: any) => a.value ?? a.description ?? "").join(" ");
      console.error("  [console.error]", txt);
    }
  };

  await page("Page.enable");
  await page("Runtime.enable");
  await page("Emulation.setDeviceMetricsOverride", {
    width: VIEW_W,
    height: VIEW_H,
    deviceScaleFactor: dpr,
    mobile: false,
  });

  const evaluate = async (expression: string) => {
    const { result, exceptionDetails } = await page("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };

  const waitFor = async (expression: string, label: string) => {
    const deadline = Date.now() + STEP_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (await evaluate(expression).catch(() => false)) return;
      await Bun.sleep(120);
    }
    throw new Error(`Timed out waiting for ${label}`);
  };

  console.log(`Loading ${origin}/debug/trailer?capture=1 (${Math.round(VIEW_W * dpr)}x${Math.round(VIEW_H * dpr)})…`);
  await page("Page.navigate", { url: `${origin}/debug/trailer?capture=1` });
  await waitFor(`Boolean(window.__trailer) && window.__trailer.isReady()`, "trailer stage assets & 3D board");
  await Bun.sleep(400);

  const capturePng = async (ms: number): Promise<Buffer> => {
    await evaluate(`window.__trailer.seek(${ms})`);
    const { data } = await page("Page.captureScreenshot", { format: "png" });
    return Buffer.from(data, "base64");
  };

  if (values["keyframes-only"]) {
    const keyDir = resolve(values["keyframes-only"]);
    await mkdir(keyDir, { recursive: true });
    const keyframes = [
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
    ] as const;
    for (const [name, ms] of keyframes) {
      const png = await capturePng(ms);
      const file = join(keyDir, `${name}.png`);
      await Bun.write(file, png);
      console.log(`  keyframe ${name} (${ms} ms) -> ${file}`);
    }
    if (pageErrors.length > 0) {
      throw new Error(`Page errors during keyframe capture:\n${pageErrors.join("\n")}`);
    }
    process.exit(0);
  }

  // 1. Decode real game voice lines & mix 48 kHz stereo master soundtrack WAV
  console.log("Mixing 48 kHz stereo maritime score, frame-locked foley & 12 spliced game voice lines…");
  const audioT0 = performance.now();
  const decodedVoices = decodeVoiceClips();
  const rendered = renderTrailerAudio(decodedVoices, AUDIO_SAMPLE_RATE);
  const wavPath = join(workDir, "soundtrack.wav");
  await Bun.write(wavPath, encodeWav16(rendered));
  console.log(`  soundtrack.wav ready in ${Math.round(performance.now() - audioT0)} ms`);

  // 2. Capture hero poster PNG
  await mkdir(dirname(outPath), { recursive: true });
  await mkdir(dirname(posterPath), { recursive: true });
  await Bun.write(posterPath, await capturePng(POSTER_TIME_MS));
  console.log(`  poster saved -> ${posterPath}`);

  // 3. Stream deterministic frames directly into ffmpeg H.264 + AAC encoder
  const totalFrames = Math.round((TRAILER_DURATION_MS / 1000) * fps);
  const frameStepMs = 1000 / fps;
  console.log(`Rendering ${totalFrames} frames at ${fps} fps (${Math.round(VIEW_W * dpr)}x${Math.round(VIEW_H * dpr)})…`);

  const ffmpeg = Bun.spawn(
    [
      ffmpegPath!,
      "-y",
      "-f",
      "image2pipe",
      "-vcodec",
      "png",
      "-framerate",
      String(fps),
      "-i",
      "pipe:0",
      "-i",
      wavPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "22",
      "-maxrate",
      "4800k",
      "-bufsize",
      "9600k",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      "-shortest",
      outPath,
    ],
    { stdin: "pipe", stdout: "ignore", stderr: "pipe" },
  );

  const ffmpegStderrPromise = new Response(ffmpeg.stderr as ReadableStream<Uint8Array>).text();
  const renderT0 = performance.now();

  for (let i = 0; i < totalFrames; i++) {
    const ms = Math.min(TRAILER_DURATION_MS, i * frameStepMs);
    const png = await capturePng(ms);
    ffmpeg.stdin.write(png);
    if ((i + 1) % 60 === 0 || i === totalFrames - 1) {
      const elapsedSec = (performance.now() - renderT0) / 1000;
      const rate = (i + 1) / Math.max(0.01, elapsedSec);
      const pct = Math.round(((i + 1) / totalFrames) * 100);
      console.log(
        `  [${String(pct).padStart(3)}%] frame ${i + 1}/${totalFrames} (${(ms / 1000).toFixed(2)}s) · ${rate.toFixed(1)} fps`,
      );
    }
  }
  await ffmpeg.stdin.end();

  const exitCode = await ffmpeg.exited;
  const ffmpegLog = await ffmpegStderrPromise;
  if (exitCode !== 0) {
    throw new Error(`ffmpeg exited with code ${exitCode}:\n${ffmpegLog}`);
  }

  if (pageErrors.length > 0) {
    throw new Error(`Uncaught browser errors during export:\n${pageErrors.join("\n")}`);
  }

  const stat = await Bun.file(outPath).stat();
  console.log(`\nExported launch trailer -> ${outPath} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
} finally {
  cdp?.close();
  if (chrome) {
    chrome.kill();
    await chrome.exited;
  }
  if (devServer) {
    devServer.kill();
    await devServer.exited;
  }
  await rm(workDir, { recursive: true, force: true });
}
