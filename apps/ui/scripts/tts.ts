/** What the voice generators share: the Gemini key, Voice Design, spoken takes with retries, and the MP3 encode. */
import type { GoogleGenAI } from "@google/genai";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const TTS_MODEL = "gemini-3.8-flash-tts";

type VoiceBrief = {
  displayName: string;
  gender: "male" | "female" | "neutral";
  languageCode: string;
  accent: string;
  tone: string;
  designPrompt: string;
};

export function loadKey(): string {
  const fromEnv = process.env.GEMINI_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  const localPath = resolve(dirname(import.meta.path), "../../..", ".env.local");
  if (existsSync(localPath)) {
    const raw = readFileSync(localPath, "utf8");
    const match = /^GEMINI_API_KEY=(.+)$/m.exec(raw);
    if (match?.[1]) return match[1].trim().replace(/^['"]|['"]$/g, "");
  }
  throw new Error("GEMINI_API_KEY is missing. Set it in .env.local or the environment.");
}

export function voiceDesignHash(brief: VoiceBrief): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        model: TTS_MODEL,
        displayName: brief.displayName,
        gender: brief.gender,
        languageCode: brief.languageCode,
        accent: brief.accent,
        designPrompt: brief.designPrompt,
      }),
    )
    .digest("hex")
    .slice(0, 16);
}

export async function withRetry<T>(label: string, run: () => Promise<T>, attempt = 1): Promise<T> {
  try {
    return await run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const retryable =
      /\b(429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|deadline|fetch failed)\b/i.test(msg);
    if (retryable && attempt <= 4) {
      const delay = 1500 * attempt * attempt;
      console.warn(`  retrying ${label} in ${delay}ms: ${msg.slice(0, 120)}`);
      await Bun.sleep(delay);
      return withRetry(label, run, attempt + 1);
    }
    throw err;
  }
}

/** Designs a custom voice and returns its id. */
export function createVoice(ai: GoogleGenAI, brief: VoiceBrief, id: string): Promise<string> {
  return withRetry(`voice design for ${id}`, async () => {
    const created = await ai.voices.create({
      store: true,
      voice: {
        type: "prompted",
        model: TTS_MODEL,
        display_name: brief.displayName,
        language_code: brief.languageCode,
        gender: brief.gender,
        accent: brief.accent,
        description: brief.tone,
        prompted: {
          input: brief.designPrompt,
        },
      },
    });
    const voiceId = (created as { id?: string }).id;
    if (!voiceId) throw new Error(`Voice Design did not return a voice id for ${id}`);
    return voiceId;
  });
}

/** One spoken take, as the model returns it. */
export async function speak(
  ai: GoogleGenAI,
  voice: string,
  text: string,
  style: string,
  label: string,
): Promise<{ raw: Buffer; mime: string }> {
  const response = await ai.models.generateContent({
    model: TTS_MODEL,
    contents: [{ role: "user", parts: [{ text, speechMetadata: { style } }] }],
    config: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { voice } } },
  });
  const part = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  const b64 = part?.inlineData?.data;
  if (!b64) throw new Error(`No audio returned for ${label}`);
  const raw = Buffer.from(b64, "base64");
  if (raw.byteLength < 1024)
    throw new Error(`Audio response unexpectedly small (${raw.byteLength} bytes) for ${label}`);
  return { raw, mime: part?.inlineData?.mimeType ?? "audio/wav" };
}

export function encodeMp3(
  audio: Buffer,
  mime: string,
  filters: string,
  bitrate: string,
): Uint8Array {
  const inputArgs = /audio\/L16|pcm/i.test(mime)
    ? ["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "pipe:0"]
    : ["-i", "pipe:0"];
  const result = spawnSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      ...inputArgs,
      "-af",
      filters,
      "-codec:a",
      "libmp3lame",
      "-b:a",
      bitrate,
      "-f",
      "mp3",
      "pipe:1",
    ],
    { input: audio, maxBuffer: 32 * 1024 * 1024 },
  );
  if (result.status !== 0) {
    throw new Error(`ffmpeg failed (${result.status}): ${result.stderr?.toString("utf8")}`);
  }
  const out = new Uint8Array(result.stdout);
  if (out.byteLength < 512)
    throw new Error(`Encoded MP3 unexpectedly small (${out.byteLength} bytes)`);
  return out;
}
