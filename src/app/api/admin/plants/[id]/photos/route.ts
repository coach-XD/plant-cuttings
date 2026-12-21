import { isAdminRequest, unauthorized } from "@/lib/auth";
import { addPhotos, reorderPhotos } from "@/lib/catalog";
import { isUuid } from "@/lib/validate";
import { MAX_PHOTOS_PER_PLANT } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const { id } = await context.params;
  if (!isUuid(id)) return Response.json({ error: "Plant not found" }, { status: 404 });
  const form = await request.formData();
  const files = form.getAll("photos").filter((item): item is File => item instanceof File);
  if (files.length === 0) {
    return Response.json({ error: "Choose at least one photo" }, { status: 400 });
  }
  if (files.length > MAX_PHOTOS_PER_PLANT) {
    return Response.json(
      { error: `You can upload at most ${MAX_PHOTOS_PER_PLANT} photos per plant` },
      { status: 400 },
    );
  }
  try {
    const buffers = await Promise.all(files.map(async (file) => Buffer.from(await file.arrayBuffer())));
    const photos = await addPhotos(id, buffers);
    return Response.json({ photos });
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 400;
    const message = error instanceof Error ? error.message : "Could not save those photos";
    return Response.json({ error: message }, { status: status || 400 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const { id } = await context.params;
  if (!isUuid(id)) return Response.json({ error: "Plant not found" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send the photo order as JSON" }, { status: 400 });
  }
  const photoIds = (body as { photoIds?: unknown }).photoIds;
  if (!Array.isArray(photoIds) || photoIds.some((item) => typeof item !== "string" || !isUuid(item))) {
    return Response.json({ error: "Photo order is invalid" }, { status: 400 });
  }
  try {
    await reorderPhotos(id, photoIds as string[]);
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reorder photos";
    return Response.json({ error: message }, { status: 400 });
  }
}
