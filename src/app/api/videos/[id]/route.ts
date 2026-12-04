import { readFile } from "fs/promises";
import type { NextRequest } from "next/server";
import { getJob, posterPath, videoPath } from "@/lib/jobs";
import { guard, isId, jsonError } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  const denied = await guard();
  if (denied) return denied;
  const { id } = await context.params;
  if (!isId(id)) return jsonError("That film isn't here.", 404);

  const job = await getJob(id);
  const poster = request.nextUrl.searchParams.has("poster");
  if (!job) return jsonError("That film isn't here.", 404);
  if (!poster && !job.hasVideo) {
    return jsonError("The video file isn't here. Tap Try again to make it once more.", 404);
  }
  if (poster && !job.hasPoster) return jsonError("That picture isn't here.", 404);

  const file = poster ? posterPath(id) : videoPath(id);
  const data = await readFile(file);
  const type = poster ? "image/jpeg" : "video/mp4";
  const download = !poster && request.nextUrl.searchParams.has("download");
  const filename = fileName(job.storyboard.title);
  const headers = new Headers({
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
  });
  if (download) {
    headers.set(
      "Content-Disposition",
      `attachment; filename="cartoon.mp4"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
  }

  const range = request.headers.get("range");
  if (!range || poster) {
    headers.set("Content-Length", String(data.length));
    return new Response(new Uint8Array(data), { status: 200, headers });
  }

  const match = /bytes=(\d*)-(\d*)/.exec(range);
  if (!match) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${data.length}` },
    });
  }
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Number(match[2]) : data.length - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= data.length) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${data.length}` },
    });
  }
  const safeEnd = Math.min(end, data.length - 1);
  const chunk = data.subarray(start, safeEnd + 1);
  headers.set("Content-Length", String(chunk.length));
  headers.set("Content-Range", `bytes ${start}-${safeEnd}/${data.length}`);
  return new Response(new Uint8Array(chunk), { status: 206, headers });
}

function fileName(title: string) {
  const safe = title.replace(/[^\w\s-]+/g, "").trim().slice(0, 50) || "cartoon";
  return `ToonTale - ${safe}.mp4`;
}
