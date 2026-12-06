import { NextResponse } from "next/server";
import {
  createSession,
  registerUser,
  setSessionCookie,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: { email?: string; name?: string; password?: string };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const result = await registerUser({
    email: typeof body.email === "string" ? body.email : "",
    name: typeof body.name === "string" ? body.name : "",
    password: typeof body.password === "string" ? body.password : "",
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const token = await createSession(result.user.id);
  await setSessionCookie(token);

  return NextResponse.json({ ok: true, user: result.user }, { status: 201 });
}
