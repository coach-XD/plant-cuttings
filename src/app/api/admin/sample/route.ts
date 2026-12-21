import { isAdminRequest, unauthorized } from "@/lib/auth";
import { deleteSampleData } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  if (!(await isAdminRequest(request))) return unauthorized();
  await deleteSampleData();
  return Response.json({ ok: true });
}
