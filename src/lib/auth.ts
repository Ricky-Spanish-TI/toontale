import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { appPassword } from "@/lib/config";

const COOKIE = "toontale_session";

function sign(password: string) {
  return createHmac("sha256", password).update("toontale-session-v1").digest("hex");
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function isAuthed() {
  const password = appPassword();
  if (!password) return true;
  const jar = await cookies();
  const got = jar.get(COOKIE)?.value ?? "";
  return safeEqual(got, sign(password));
}

export async function grantSession(request: NextRequest, password: string) {
  const expected = appPassword();
  if (!expected || !safeEqual(password, expected)) return false;
  const jar = await cookies();
  const secure =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto")?.includes("https") === true;
  jar.set(COOKIE, sign(expected), {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return true;
}
