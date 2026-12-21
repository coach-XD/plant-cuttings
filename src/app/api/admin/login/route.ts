import {
  adminPassword,
  createSessionCookie,
  passwordsMatch,
  sessionCookieHeader,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const expected = await adminPassword();
  if (!expected) {
    return Response.json(
      { error: "Admin password is not configured yet. Copy it from the Secrets card after publish." },
      { status: 503 },
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Enter the admin password" }, { status: 400 });
  }
  const password = typeof (body as { password?: unknown }).password === "string"
    ? (body as { password: string }).password
    : "";
  if (!passwordsMatch(password, expected)) {
    return Response.json({ error: "That password did not match" }, { status: 401 });
  }
  const cookie = await createSessionCookie();
  return Response.json(
    { ok: true },
    { headers: { "set-cookie": sessionCookieHeader(cookie) } },
  );
}
