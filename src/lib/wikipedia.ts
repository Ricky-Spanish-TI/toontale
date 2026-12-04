import { clip } from "@/lib/text";
import type { Source } from "@/lib/types";

const USER_AGENT = "ToonTale/1.0 (family cartoon maker; local use)";

type Note = { title: string; url: string; extract: string };

export async function lookupWikipedia(queries: string[]): Promise<{
  notes: string;
  sources: Source[];
}> {
  const notes: Note[] = [];
  const seen = new Set<string>();

  for (const query of queries.slice(0, 3)) {
    const search = new URL("https://en.wikipedia.org/w/api.php");
    search.searchParams.set("action", "query");
    search.searchParams.set("list", "search");
    search.searchParams.set("srsearch", query);
    search.searchParams.set("srlimit", "1");
    search.searchParams.set("utf8", "1");
    search.searchParams.set("format", "json");

    let title = "";
    let snippet = "";
    try {
      const response = await fetch(search, {
        headers: { "User-Agent": USER_AGENT, "Api-User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) continue;
      const data = (await response.json()) as {
        query?: { search?: { title?: string; snippet?: string }[] };
      };
      const hit = data.query?.search?.[0];
      title = hit?.title?.trim() ?? "";
      snippet = stripHtml(hit?.snippet ?? "");
    } catch {
      continue;
    }
    if (!title || seen.has(title)) continue;
    seen.add(title);

    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    try {
      const response = await fetch(summaryUrl, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) {
        if (snippet) {
          notes.push({
            title,
            url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
            extract: clip(snippet, 500),
          });
        }
        continue;
      }
      const summary = (await response.json()) as {
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
        titles?: { normalized?: string };
      };
      const extract = clip(summary.extract || snippet, 700);
      if (!extract) continue;
      notes.push({
        title: summary.titles?.normalized || title,
        url:
          summary.content_urls?.desktop?.page ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
        extract,
      });
    } catch {
      continue;
    }
  }

  return {
    notes: notes.map((note) => `${note.title}\n${note.extract}`).join("\n\n"),
    sources: notes.map((note) => ({ title: note.title, url: note.url })),
  };
}

function stripHtml(value: string) {
  return value
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
