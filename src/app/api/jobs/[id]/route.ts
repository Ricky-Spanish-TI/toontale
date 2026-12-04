import { deleteJob, getJob, retryJob } from "@/lib/jobs";
import { guard, isId, jsonError } from "@/lib/http";
import { kick } from "@/lib/runner";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const denied = await guard();
  if (denied) return denied;
  const { id } = await context.params;
  if (!isId(id)) return jsonError("That film isn't here.", 404);
  const job = await getJob(id);
  if (!job) return jsonError("That film isn't here.", 404);
  return Response.json({ job });
}

export async function POST(_request: Request, context: Context) {
  const denied = await guard();
  if (denied) return denied;
  const { id } = await context.params;
  if (!isId(id)) return jsonError("That film isn't here.", 404);
  try {
    const result = await retryJob(id);
    if (!result) return jsonError("That film isn't here.", 404);
    if (result.queued) kick();
    return Response.json({ job: result.job });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Try again in a moment.";
    return jsonError(message, /already being made/i.test(message) ? 409 : 400);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const denied = await guard();
  if (denied) return denied;
  const { id } = await context.params;
  if (!isId(id)) return jsonError("That film isn't here.", 404);
  await deleteJob(id);
  return Response.json({ ok: true });
}
