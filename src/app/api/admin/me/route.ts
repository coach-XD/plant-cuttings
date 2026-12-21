import { isAdminRequest } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const admin = await isAdminRequest(request);
  return Response.json({ admin }, { headers: { "cache-control": "private, no-store" } });
}
