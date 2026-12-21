import { createHmac, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cookies } from "next/headers";
import { sql } from "./db";

const COOKIE = "pc_admin";
const MAX_AGE_SEC = 60 * 60 * 24 * 30;

function published(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

async function localFallbackPassword(): Promise<string> {
  try {
    const existing = (await readFile(".local-admin-password", "utf8")).trim();
    if (existing) return existing;
  } catch {
    // create below
  }
  const generated = String(randomBytes(2).readUInt16BE(0) % 10000).padStart(4, "0");
  await writeFile(".local-admin-password", generated + "\n", { mode: 0o600 });
  return generated;
}

export async function adminPassword(): Promise<string | null> {
  const fromEnv = process.env.PLANT_CUTTINGS_ADMIN_PASSWORD?.trim() ?? "";
  if (fromEnv) return fromEnv;
  if (published()) return null;
  return localFallbackPassword();
}

export function passwordsMatch(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

async function sessionSecret(): Promise<string> {
  const rows = await sql<{ value: string }>("select value from app_settings where key = $1", [
    "session_secret",
  ]);
  if (rows[0]?.value) return rows[0].value;
  const secret = randomBytes(32).toString("hex");
  await sql(
    "insert into app_settings (key, value) values ($1, $2) on conflict (key) do nothing",
    ["session_secret", secret],
  );
  const again = await sql<{ value: string }>("select value from app_settings where key = $1", [
    "session_secret",
  ]);
  return again[0]?.value ?? secret;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export async function createSessionCookie(): Promise<string> {
  const secret = await sessionSecret();
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + MAX_AGE_SEC * 1000 })).toString(
    "base64url",
  );
  return `${payload}.${sign(payload, secret)}`;
}

export async function verifySessionValue(value: string | undefined): Promise<boolean> {
  if (!value) return false;
  const [payload, mac] = value.split(".");
  if (!payload || !mac) return false;
  const secret = await sessionSecret();
  const expected = sign(payload, secret);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: number };
    return typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

export async function isAdminRequest(request: Request): Promise<boolean> {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)pc_admin=([^;]+)/);
  return verifySessionValue(match?.[1] ? decodeURIComponent(match[1]) : undefined);
}

export async function isAdminFromCookies(): Promise<boolean> {
  const store = await cookies();
  return verifySessionValue(store.get(COOKIE)?.value);
}

export function sessionCookieHeader(value: string, clear = false): string {
  const secure = published() || process.env.NODE_ENV === "production" ? "; Secure" : "";
  if (clear) {
    return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  }
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SEC}${secure}`;
}

export function unauthorized(): Response {
  return Response.json({ error: "Sign in required" }, { status: 401 });
}

export async function ensureLocalPasswordHint(): Promise<void> {
  if (!published() && !(process.env.PLANT_CUTTINGS_ADMIN_PASSWORD?.trim())) {
    await mkdir(".", { recursive: true }).catch(() => undefined);
    await localFallbackPassword();
  }
}
