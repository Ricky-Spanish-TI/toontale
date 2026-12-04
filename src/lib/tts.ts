import { spawn } from "child_process";
import { writeFile } from "fs/promises";
import { EdgeTTS } from "@andresaya/edge-tts";
import { ttsVoice } from "@/lib/config";

export type Cue = { start: number; end: number; text: string };

export type VoiceChoice = { id: string; label: string };

export const FALLBACK_VOICE: VoiceChoice = {
  id: "en-US-AriaNeural",
  label: "Aria, English",
};

export function voiceChoice(language: string): VoiceChoice {
  const chosen = ttsVoice();
  if (chosen) return { id: chosen, label: "Computer voice" };
  if (language.toLowerCase().startsWith("af")) {
    return { id: "af-ZA-AdriNeural", label: "Adri, Afrikaans" };
  }
  return { id: "en-ZA-LeahNeural", label: "Leah, South African English" };
}

export class VoiceError extends Error {
  retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.retryable = retryable;
  }
}

export async function speak(text: string, voiceId: string, file: string) {
  try {
    const result = await new EdgeTTS({ timeout: 25_000 }).generate(text, voiceId, {
      rate: -8,
      outputFormat: "audio-24khz-48kbitrate-mono-mp3",
    });
    if (!result.audio || result.audio.byteLength < 500) {
      throw new VoiceError("The free voice came back empty.", true);
    }
    await writeFile(file, Buffer.from(result.audio));
    const probed = await probeDuration(file).catch(() => 0);
    const seconds = probed > 0.3 ? probed : result.duration || 3;
    return {
      seconds,
      cues: toCues(result.sentenceBoundaries, text),
    };
  } catch (error) {
    if (error instanceof VoiceError) throw error;
    const message = error instanceof Error ? error.message : "";
    const retryable = /REFUSED|NO_AUDIO|Unsupported voice|HANDSHAKE/i.test(message);
    throw new VoiceError(
      retryable
        ? "That voice isn't available."
        : "The free voice didn't answer. Check the internet and tap Try again.",
      retryable,
    );
  }
}

function toCues(
  boundaries: { offset: number; duration: number; text: string }[] | undefined,
  fallback: string,
): Cue[] {
  const cues = (boundaries ?? [])
    .map((boundary) => ({
      start: boundary.offset / 10_000_000,
      end: (boundary.offset + boundary.duration) / 10_000_000,
      text: boundary.text.replace(/\s+/g, " ").trim(),
    }))
    .filter((cue) => cue.text && cue.end > cue.start);
  if (cues.length) return cues;
  return [{ start: 0, end: 0, text: fallback }];
}

function probeDuration(file: string) {
  return new Promise<number>((resolve, reject) => {
    const proc = spawn(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    proc.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      const seconds = Number(out.trim());
      if (code === 0 && Number.isFinite(seconds)) resolve(seconds);
      else reject(new Error("probe"));
    });
  });
}
