import { connection } from "next/server";
import type { NextRequest } from "next/server";
import { grantSession } from "@/lib/auth";
import { appPassword } from "@/lib/config";
import { jsonError } from "@/lib/http";

export async function POST(request: NextRequest) {
  await connection();
  if (!appPassword()) return Response.json({ ok: true });
  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = String(body.password ?? "");
  } catch {
    return jsonError("Type the password to continue.", 400);
  }
  const ok = await grantSession(request, password);
  if (!ok) return jsonError("That password isn't right.", 401, "password");
  return Response.json({ ok: true });
}
