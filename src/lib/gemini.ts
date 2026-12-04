import { geminiKey, geminiModel } from "@/lib/config";
import { normalizeStoryboard } from "@/lib/storyboard";
import { styleLabel } from "@/lib/styles";
import { cleanMessage, clip, parseJson } from "@/lib/text";
import type { AspectId, Storyboard, StyleId } from "@/lib/types";
import { lookupWikipedia } from "@/lib/wikipedia";

type Plan = { model: string; mode: "search" | "wiki" };

type GeminiPart = { text?: string; thought?: boolean };
type GeminiResponse = {
  candidates?: {
    finishReason?: string;
    content?: { parts?: GeminiPart[] };
    groundingMetadata?: {
      webSearchQueries?: string[];
      groundingChunks?: { web?: { uri?: string; title?: string } }[];
    };
  }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
};

export class StoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoryError";
  }
}

type Attempt =
  | { type: "ok"; board: Storyboard }
  | { type: "skip" }
  | { type: "throw"; error: StoryError };

let cached: Plan | null = null;

const SYSTEM = `You help someone in South Africa turn a plain description into a short family-friendly cartoon.
Use simple words. No jargon.
Original characters only. Never use copyrighted characters, brands, or famous cartoon people.
No gore, no sexual content, no slurs, and no scams.
Pictures must not contain writing, letters, logos, or speech bubbles.
Each spoken line should take about six seconds to say out loud.
If the person wrote in Afrikaans, set language to "af" and write the narration in Afrikaans. Otherwise set language to "en" and write the narration in simple English.
Reply with one JSON object only. No markdown.`;

export async function writeStoryboard(
  idea: string,
  style: StyleId,
  aspect: AspectId,
): Promise<Storyboard> {
  if (!geminiKey()) {
    throw new StoryError(
      "Add a free Google Gemini key before the app can write the story. Pictures and the voice do not need a key.",
    );
  }

  const plans = orderPlans(planList(), cached);
  for (const plan of plans) {
    const result =
      plan.mode === "search"
        ? await grounded(plan.model, idea, style, aspect)
        : await withWikipedia(plan.model, idea, style, aspect);
    if (result.type === "ok") {
      cached = plan;
      return result.board;
    }
    if (result.type === "skip") {
      if (cached && cached.model === plan.model && cached.mode === plan.mode) {
        cached = null;
      }
      continue;
    }
    throw result.error;
  }

  throw new StoryError(
    "The free story model isn't available right now. A helper can set GEMINI_MODEL to gemini-2.5-flash or gemini-3.5-flash-lite.",
  );
}

function planList(): Plan[] {
  const preferred = geminiModel();
  const searchModels = new Set(["gemini-2.5-flash", "gemini-2.5-flash-lite"]);
  const plans: Plan[] = [];
  if (searchModels.has(preferred)) {
    const other =
      preferred === "gemini-2.5-flash"
        ? "gemini-2.5-flash-lite"
        : "gemini-2.5-flash";
    plans.push(
      { model: preferred, mode: "search" },
      { model: other, mode: "search" },
      { model: preferred, mode: "wiki" },
      { model: "gemini-3.5-flash-lite", mode: "wiki" },
    );
  } else {
    plans.push(
      { model: preferred, mode: "wiki" },
      { model: "gemini-2.5-flash", mode: "search" },
      { model: "gemini-3.5-flash-lite", mode: "wiki" },
    );
  }
  const seen = new Set<string>();
  return plans.filter((plan) => {
    const key = `${plan.mode}:${plan.model}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function orderPlans(plans: Plan[], first: Plan | null) {
  if (!first) return plans;
  return [
    first,
    ...plans.filter((plan) => plan.model !== first.model || plan.mode !== first.mode),
  ];
}

async function grounded(
  model: string,
  idea: string,
  style: StyleId,
  aspect: AspectId,
): Promise<Attempt> {
  const asked = await ask(
    model,
    storyboardPrompt(idea, style, aspect, null),
    true,
  );
  if (asked.type !== "text") return asked;

  const groundedBits = readGrounding(asked.json);
  const board = await boardFromText(
    model,
    asked.text,
    style,
    aspect,
    groundedBits.sources.length || groundedBits.queries.length ? "google" : "none",
    groundedBits.sources,
    groundedBits.queries,
  );
  return board;
}

async function withWikipedia(
  model: string,
  idea: string,
  style: StyleId,
  aspect: AspectId,
): Promise<Attempt> {
  const asked = await ask(
    model,
    `The person wants this cartoon:\n"""${idea}"""\n\nReturn JSON only, in this shape:\n{"needsLookup": true, "queries": ["short encyclopedia search"]}\n\nneedsLookup is true when a real place, person, creature, event, or fact should be checked. queries has 1 to 3 short searches. If the idea is make-believe and needs no facts, needsLookup is false and queries is empty.`,
    false,
  );
  if (asked.type !== "text") return asked;

  let needs = true;
  let queries = [clip(idea, 80)];
  try {
    const parsed = parseJson(asked.text) as {
      needsLookup?: boolean;
      queries?: unknown[];
    };
    needs = Boolean(parsed.needsLookup);
    const clean = (parsed.queries ?? [])
      .map((query) => clip(query, 80))
      .filter(Boolean)
      .slice(0, 3);
    if (!needs) queries = [];
    else if (clean.length) queries = clean;
  } catch {
    needs = true;
  }

  let notes = "";
  let sources: { title: string; url: string }[] = [];
  if (needs && queries.length) {
    const found = await lookupWikipedia(queries);
    notes = found.notes || `No encyclopedia page was found for: ${queries.join("; ")}.`;
    sources = found.sources;
  }

  const story = await ask(
    model,
    storyboardPrompt(idea, style, aspect, needs ? notes : ""),
    false,
  );
  if (story.type !== "text") return story;
  return boardFromText(
    model,
    story.text,
    style,
    aspect,
    needs ? "wikipedia" : "none",
    sources,
    needs ? queries : [],
  );
}

async function boardFromText(
  model: string,
  text: string,
  style: StyleId,
  aspect: AspectId,
  via: "google" | "wikipedia" | "none",
  sources: { title: string; url: string }[],
  queries: string[],
): Promise<Attempt> {
  let raw: unknown;
  try {
    raw = parseJson(text);
  } catch {
    const repair = await ask(
      model,
      `Turn the notes below into one JSON object with title, researchSummary, sources, language, look, and scenes. JSON only.\n\n${text.slice(0, 8000)}`,
      false,
    );
    if (repair.type !== "text") return repair;
    try {
      raw = parseJson(repair.text);
    } catch {
      return {
        type: "throw",
        error: new StoryError("I couldn't read the storyboard. Tap Try again."),
      };
    }
  }

  try {
    const board = normalizeStoryboard(raw, {
      style,
      aspect,
      via,
      sources,
      queries,
    });
    if (board.scenes.length === 0 && !board.researchSummary) {
      return {
        type: "throw",
        error: new StoryError("I didn't get a story back. Try saying it a different way."),
      };
    }
    return { type: "ok", board };
  } catch {
    return {
      type: "throw",
      error: new StoryError("I couldn't read the storyboard. Tap Try again."),
    };
  }
}

function storyboardPrompt(
  idea: string,
  style: StyleId,
  aspect: AspectId,
  notes: string | null,
) {
  const research =
    notes === null
      ? "If you used Google Search, say what you found in researchSummary in 2 to 4 short sentences, and list the pages in sources. If nothing needed a lookup, say that plainly in researchSummary and leave sources empty."
      : notes
        ? `Notes from a free encyclopedia lookup:\n${notes}\n\nUse these notes when they matter. In researchSummary, say what you checked, in plain words. Put the page name and url in sources.`
        : "Nothing needed a web lookup. Say that plainly in researchSummary, and leave sources empty.";

  return `The person wants this cartoon:
"""${idea}"""

Picture style: ${styleLabel(style)}.
Shape: ${aspect === "9:16" ? "a tall phone video" : "a wide video"}.

${research}

Return JSON in this shape:
{
  "title": "short friendly title",
  "researchSummary": "plain sentences",
  "sources": [{"title": "page name", "url": "https://..."}],
  "language": "en",
  "look": "the same original characters, described once, so every picture matches",
  "scenes": [
    {"narration": "what the voice says", "visual": "the cartoon picture, with no letters in it"}
  ]
}

Use 3 scenes. Use 4 only if the story needs it. Never more than 5.
Keep the same characters in every scene.`;
}

type AskResult =
  | { type: "text"; text: string; json: GeminiResponse | null }
  | { type: "skip" }
  | { type: "throw"; error: StoryError };

async function ask(model: string, user: string, search: boolean): Promise<AskResult> {
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: search ? 8192 : 4096 },
  };
  if (search) body.tools = [{ google_search: {} }];

  const posted = await post(model, body, model.includes("2.5"));
  if (posted.type !== "ok") return posted;

  const reason = posted.json?.candidates?.[0]?.finishReason;
  if (reason === "SAFETY" || posted.json?.promptFeedback?.blockReason) {
    return {
      type: "throw",
      error: new StoryError("That idea can't be made into a cartoon here. Try a gentler story."),
    };
  }

  const text = textOf(posted.json);
  if (!text) {
    return {
      type: "throw",
      error: new StoryError("I didn't get a story back. Try again in a moment."),
    };
  }
  return { type: "text", text, json: posted.json };
}

async function post(
  model: string,
  body: Record<string, unknown>,
  quietThinking: boolean,
): Promise<
  | { type: "ok"; json: GeminiResponse | null }
  | { type: "skip" }
  | { type: "throw"; error: StoryError }
> {
  const key = geminiKey();
  if (!key) {
    return {
      type: "throw",
      error: new StoryError(
        "Add a free Google Gemini key before the app can write the story.",
      ),
    };
  }

  const send = async (payload: Record<string, unknown>) => {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(120_000),
        },
      );
      const raw = await response.text();
      return { status: response.status, raw };
    } catch {
      return { status: 0, raw: "" };
    }
  };

  let payload = body;
  if (quietThinking) {
    const generationConfig = {
      ...(body.generationConfig as object),
      thinkingConfig: { thinkingBudget: 0 },
    };
    payload = { ...body, generationConfig };
  }

  let result = await send(payload);
  if (
    quietThinking &&
    result.status === 400 &&
    /thinking/i.test(result.raw)
  ) {
    result = await send(body);
  }

  if (result.status === 0) {
    return {
      type: "throw",
      error: new StoryError("I couldn't reach Google. Check the internet and try again."),
    };
  }

  if (result.status !== 200) {
    const kind = classify(result.status, result.raw);
    if (kind === "not_found" || kind === "search_blocked") return { type: "skip" };
    return { type: "throw", error: new StoryError(messageFor(kind, result.raw)) };
  }

  try {
    return { type: "ok", json: JSON.parse(result.raw) as GeminiResponse };
  } catch {
    return { type: "ok", json: null };
  }
}

function textOf(json: GeminiResponse | null) {
  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((part) => !part.thought && part.text)
    .map((part) => part.text)
    .join("\n")
    .trim();
}

function readGrounding(json: GeminiResponse | null) {
  const meta = json?.candidates?.[0]?.groundingMetadata;
  const sources = (meta?.groundingChunks ?? [])
    .map((chunk) => ({
      title: (chunk.web?.title || "Source").trim(),
      url: chunk.web?.uri || "",
    }))
    .filter((source) => /^https?:\/\//i.test(source.url));
  const queries = (meta?.webSearchQueries ?? []).map((query) => query.trim()).filter(Boolean);
  return { sources, queries };
}

function classify(status: number, raw: string) {
  const text = raw.toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    text.includes("api key not valid") ||
    text.includes("api_key_invalid")
  ) {
    return "key" as const;
  }
  if (status === 429 || text.includes("resource_exhausted") || text.includes("quota")) {
    return "quota" as const;
  }
  if (status === 404 || (text.includes("not found") && text.includes("model"))) {
    return "not_found" as const;
  }
  if (
    text.includes("search grounding") ||
    text.includes("google_search") ||
    (text.includes("grounding") && (text.includes("not available") || text.includes("not supported"))) ||
    (text.includes("billing") && text.includes("search"))
  ) {
    return "search_blocked" as const;
  }
  if (text.includes("safety") || text.includes("blocked") || text.includes("prohibited")) {
    return "blocked" as const;
  }
  return "other" as const;
}

function messageFor(kind: ReturnType<typeof classify>, raw: string) {
  if (kind === "key") {
    return "Google didn't accept the key. Check GEMINI_API_KEY, and leave billing switched off.";
  }
  if (kind === "quota") {
    return "The free daily limit is used up. Wait and try again later. This did not cost anything.";
  }
  if (kind === "blocked") {
    return "That idea can't be made into a cartoon here. Try a gentler story.";
  }
  let detail = "";
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    detail = cleanMessage(parsed.error?.message ?? "");
  } catch {
    detail = "";
  }
  return detail
    ? `The story writer hit a snag: ${detail}`
    : "The story writer hit a snag. Try again in a moment.";
}
