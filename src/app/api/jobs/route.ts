import { createJob, listJobs } from "@/lib/jobs";
import { guard, jsonError } from "@/lib/http";
import { kick } from "@/lib/runner";
import { readClientStoryboard } from "@/lib/storyboard";
import { clip } from "@/lib/text";
import { MAX_IDEA } from "@/lib/types";

export async function GET() {
  const denied = await guard();
  if (denied) return denied;
  return Response.json({ jobs: await listJobs() });
}

export async function POST(request: Request) {
  const denied = await guard();
  if (denied) return denied;

  let body: { idea?: unknown; storyboard?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonError("I couldn't read that. Try again.", 400);
  }

  const storyboard = readClientStoryboard(body.storyboard);
  if (typeof storyboard === "string") return jsonError(storyboard, 400);
  const idea = clip(body.idea, MAX_IDEA);

  try {
    const job = await createJob(idea, storyboard);
    kick();
    return Response.json({ job });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The video couldn't be started.";
    const status = /already being made/i.test(message) ? 409 : 400;
    return jsonError(message, status);
  }
}
