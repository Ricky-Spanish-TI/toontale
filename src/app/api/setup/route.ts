import { connection } from "next/server";
import { isAuthed } from "@/lib/auth";
import { appPassword, geminiKey } from "@/lib/config";

export async function GET() {
  await connection();
  return Response.json({
    ready: Boolean(geminiKey()),
    passwordRequired: Boolean(appPassword()),
    authed: await isAuthed(),
  });
}
