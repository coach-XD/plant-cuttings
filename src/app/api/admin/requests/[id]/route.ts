import { isAdminRequest, unauthorized } from "@/lib/auth";
import { deleteRequest, setRequestFulfilled } from "@/lib/catalog";
import { isUuid } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const { id } = await context.params;
  if (!isUuid(id)) return Response.json({ error: "Request not found" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send the update as JSON" }, { status: 400 });
  }
  const fulfilled = (body as { fulfilled?: unknown }).fulfilled;
  if (typeof fulfilled !== "boolean") {
    return Response.json({ error: "fulfilled must be true or false" }, { status: 400 });
  }
  const ok = await setRequestFulfilled(id, fulfilled);
  if (!ok) return Response.json({ error: "Request not found" }, { status: 404 });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const { id } = await context.params;
  if (!isUuid(id)) return Response.json({ error: "Request not found" }, { status: 404 });
  const ok = await deleteRequest(id);
  if (!ok) return Response.json({ error: "Request not found" }, { status: 404 });
  return Response.json({ ok: true });
}
