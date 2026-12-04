import { clip } from "@/lib/text";
import {
  MAX_NARRATION,
  MAX_SCENES,
  MAX_TITLE,
  MAX_VISUAL,
  type AspectId,
  type ResearchVia,
  type Scene,
  type Source,
  type Storyboard,
  type StyleId,
} from "@/lib/types";

const STYLES = new Set<StyleId>(["storybook", "comic", "clay"]);
const ASPECTS = new Set<AspectId>(["9:16", "16:9"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function dedupeSources(sources: Source[]) {
  const seen = new Set<string>();
  const clean: Source[] = [];
  for (const source of sources) {
    const url = clip(source.url, 400);
    const title = clip(source.title, 120) || "Source";
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    clean.push({ title, url });
    if (clean.length === 6) break;
  }
  return clean;
}

export function normalizeStoryboard(
  raw: unknown,
  defaults: {
    style: StyleId;
    aspect: AspectId;
    via: ResearchVia;
    sources: Source[];
    queries: string[];
  },
): Storyboard {
  const record = asRecord(raw);
  if (!record) throw new Error("no storyboard");

  const scenesIn = Array.isArray(record.scenes) ? record.scenes : [];
  const scenes: Scene[] = [];
  for (const scene of scenesIn) {
    const item = asRecord(scene);
    if (!item) continue;
    const narration = clip(item.narration, MAX_NARRATION);
    const visual = clip(item.visual, MAX_VISUAL);
    if (!narration || !visual) continue;
    scenes.push({ narration, visual });
    if (scenes.length === MAX_SCENES) break;
  }

  const modelSources = Array.isArray(record.sources)
    ? record.sources.flatMap((source) => {
        const item = asRecord(source);
        if (!item) return [];
        return [{ title: clip(item.title, 120), url: clip(item.url, 400) }];
      })
    : [];

  const language = /^af\b/i.test(clip(record.language, 12)) ? "af" : "en";

  return {
    title: clip(record.title, MAX_TITLE) || "My cartoon",
    researchSummary:
      clip(record.researchSummary, 900) ||
      "I didn't need to look anything up. The idea was clear on its own.",
    sources: dedupeSources([...defaults.sources, ...modelSources]),
    searchQueries: defaults.queries
      .map((query) => clip(query, 80))
      .filter(Boolean)
      .slice(0, 4),
    language,
    look: clip(record.look, 300),
    style: defaults.style,
    aspect: defaults.aspect,
    scenes,
    researchVia: defaults.via,
  };
}

export function readClientStoryboard(value: unknown): Storyboard | string {
  const record = asRecord(value);
  if (!record) return "The storyboard was missing.";
  const style = STYLES.has(record.style as StyleId)
    ? (record.style as StyleId)
    : null;
  const aspect = ASPECTS.has(record.aspect as AspectId)
    ? (record.aspect as AspectId)
    : null;
  if (!style || !aspect) return "Pick a look and a shape for the cartoon.";

  const via: ResearchVia =
    record.researchVia === "google" || record.researchVia === "wikipedia"
      ? record.researchVia
      : "none";

  try {
    const board = normalizeStoryboard(record, {
      style,
      aspect,
      via,
      sources: [],
      queries: Array.isArray(record.searchQueries)
        ? record.searchQueries.map((query) => clip(query, 80))
        : [],
    });
    if (board.scenes.length === 0) {
      return "Add at least one picture and one spoken line.";
    }
    return board;
  } catch {
    return "The storyboard was missing some words.";
  }
}
