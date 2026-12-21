import { isAdminRequest, unauthorized } from "@/lib/auth";
import { listRequests } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const requests = await listRequests();
  return Response.json({ requests }, { headers: { "cache-control": "private, no-store" } });
}
