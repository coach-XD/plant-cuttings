import { randomUUID } from "node:crypto";
import { withTransaction } from "./db";

const MAX_ATTEMPTS = 8;

export function clientKeyFromRequest(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown";
  return ip.slice(0, 128);
}

export async function consumeRequestAttempt(clientKey: string): Promise<boolean> {
  return withTransaction(async (tx) => {
    await tx.query("delete from request_attempts where created_at < now() - interval '1 day'");
    const rows = await tx.query<{ n: string | number }>(
      `select count(*) as n
       from request_attempts
       where client_key = $1
         and created_at > now() - interval '15 minutes'`,
      [clientKey],
    );
    const raw = rows.rows[0]?.n;
    const used = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? "0"), 10);
    if (used >= MAX_ATTEMPTS) return false;
    await tx.query("insert into request_attempts (id, client_key) values ($1, $2)", [
      randomUUID(),
      clientKey,
    ]);
    return true;
  });
}
