import { writeFile } from "fs/promises";
import { STYLE_LOOK } from "@/lib/styles";
import { clip } from "@/lib/text";
import type { AspectId, StyleId } from "@/lib/types";

const USER_AGENT = "ToonTale/1.0";

type Gate = { chain: Promise<void>; nextAt: number };

function gate(): Gate {
  const root = globalThis as { toontaleImages?: Gate };
  if (!root.toontaleImages) {
    root.toontaleImages = { chain: Promise.resolve(), nextAt: 0 };
  }
  return root.toontaleImages;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function pictureSize(aspect: AspectId) {
  if (aspect === "16:9") return { width: 768, height: 432 };
  return { width: 432, height: 768 };
}

export function buildPicturePrompt(style: StyleId, look: string, visual: string) {
  return clip(
    `${STYLE_LOOK[style]}. Same characters: ${look}. Scene: ${visual}. No writing, no letters, no logo.`,
    480,
  );
}

export async function drawPicture(options: {
  prompt: string;
  file: string;
  width: number;
  height: number;
  onWait: (seconds: number) => Promise<void> | void;
}) {
  const current = gate();
  const run = current.chain.then(() => fetchPicture(options));
  current.chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function fetchPicture(options: {
  prompt: string;
  file: string;
  width: number;
  height: number;
  onWait: (seconds: number) => Promise<void> | void;
}) {
  const current = gate();
  let lastError = "The free picture drawer didn't answer. Wait a minute and tap Try again.";

  for (let attempt = 0; attempt < 4; attempt += 1) {
    await countdown(current.nextAt, options.onWait);
    const seed = Math.floor(Math.random() * 1_000_000) + 1;
    const url = new URL(
      `https://image.pollinations.ai/prompt/${encodeURIComponent(options.prompt)}`,
    );
    url.searchParams.set("width", String(options.width));
    url.searchParams.set("height", String(options.height));
    url.searchParams.set("seed", String(seed));
    url.searchParams.set("safe", "true");

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "image/jpeg,image/png" },
        signal: AbortSignal.timeout(90_000),
      });
    } catch {
      current.nextAt = Date.now() + 8_000;
      lastError = "I couldn't reach the picture drawer. Check the internet and tap Try again.";
      continue;
    }

    const retryAfter = Number(response.headers.get("retry-after"));
    if (response.status === 402 || response.status === 429) {
      const wait = Math.min(90, Math.max(5, Number.isFinite(retryAfter) ? retryAfter : 46));
      current.nextAt = Date.now() + wait * 1000;
      continue;
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    const type = response.headers.get("content-type") ?? "";
    current.nextAt = Date.now() + 46_000;

    if (response.ok && type.startsWith("image/") && isImage(bytes)) {
      await writeFile(options.file, bytes);
      return;
    }

    const preview = bytes.toString("utf8").slice(0, 240);
    if (/safety|nsfw|filter|refused/i.test(preview)) {
      throw new Error("One picture was refused. Soften what that scene shows, then try again.");
    }
    lastError = "The free picture drawer didn't answer. Wait a minute and tap Try again.";
    current.nextAt = Date.now() + 8_000;
  }

  throw new Error(lastError);
}

async function countdown(until: number, onWait: (seconds: number) => Promise<void> | void) {
  while (Date.now() < until) {
    const seconds = Math.ceil((until - Date.now()) / 1000);
    await onWait(seconds);
    await sleep(Math.min(1000, Math.max(0, until - Date.now())));
  }
  await onWait(0);
}

function isImage(bytes: Buffer) {
  if (bytes.length < 800) return false;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50;
  return jpeg || png;
}
