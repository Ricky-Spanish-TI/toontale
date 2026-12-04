import { StoryError, writeStoryboard } from "@/lib/gemini";
import { guard, jsonError } from "@/lib/http";
import { clip } from "@/lib/text";
import { MAX_IDEA, type AspectId, type StyleId } from "@/lib/types";

const STYLES = new Set<StyleId>(["storybook", "comic", "clay"]);
const ASPECTS = new Set<AspectId>(["9:16", "16:9"]);

export async function POST(request: Request) {
  const denied = await guard();
  if (denied) return denied;

  let body: { idea?: unknown; style?: unknown; aspect?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonError("I couldn't read that. Try again.", 400);
  }

  const idea = clip(body.idea, MAX_IDEA);
  if (idea.length < 8) {
    return jsonError("Tell me a little more about the cartoon.", 400);
  }
  if (!STYLES.has(body.style as StyleId) || !ASPECTS.has(body.aspect as AspectId)) {
    return jsonError("Pick a look and a shape for the cartoon.", 400);
  }

  try {
    const storyboard = await writeStoryboard(
      idea,
      body.style as StyleId,
      body.aspect as AspectId,
    );
    return Response.json({ storyboard });
  } catch (error) {
    const message =
      error instanceof StoryError
        ? error.message
        : "The story writer hit a snag. Try again in a moment.";
    const code = /free Google Gemini key/i.test(message)
      ? "missing_key"
      : /daily limit/i.test(message)
        ? "quota"
        : undefined;
    return jsonError(message, code === "missing_key" ? 400 : 502, code);
  }
}
