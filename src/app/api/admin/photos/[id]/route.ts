import { isAdminRequest, unauthorized } from "@/lib/auth";
import { deletePhoto, setCoverPhoto } from "@/lib/catalog";
import { isUuid } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const { id } = await context.params;
  if (!isUuid(id)) return Response.json({ error: "Photo not found" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send photo changes as JSON" }, { status: 400 });
  }
  if ((body as { cover?: unknown }).cover === true) {
    const ok = await setCoverPhoto(id);
    if (!ok) return Response.json({ error: "Photo not found" }, { status: 404 });
    return Response.json({ ok: true });
  }
  return Response.json({ error: "Nothing to update" }, { status: 400 });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const { id } = await context.params;
  if (!isUuid(id)) return Response.json({ error: "Photo not found" }, { status: 404 });
  const ok = await deletePhoto(id);
  if (!ok) return Response.json({ error: "Photo not found" }, { status: 404 });
  return Response.json({ ok: true });
}
