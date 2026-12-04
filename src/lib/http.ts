import { connection } from "next/server";
import { isAuthed } from "@/lib/auth";

export function jsonError(message: string, status: number, code?: string) {
  return Response.json({ error: message, code }, { status });
}

export async function guard() {
  await connection();
  if (!(await isAuthed())) {
    return jsonError("Type the password to continue.", 401, "password");
  }
  return null;
}

export function isId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}
