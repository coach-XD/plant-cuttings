import { isAdminRequest, unauthorized } from "@/lib/auth";
import { deletePlant, updatePlant } from "@/lib/catalog";
import { cleanName, cleanNote, cleanScientificName, isUuid, parseLimit } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const { id } = await context.params;
  if (!isUuid(id)) return Response.json({ error: "Plant not found" }, { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send plant details as JSON" }, { status: 400 });
  }
  const data = body as {
    name?: unknown;
    scientificName?: unknown;
    description?: unknown;
    cuttingLimit?: unknown;
    visible?: unknown;
  };
  const name = cleanName(data.name, 80);
  if (!name) return Response.json({ error: "Plant name is required" }, { status: 400 });
  const cuttingLimit = parseLimit(data.cuttingLimit);
  if (cuttingLimit === undefined) {
    return Response.json({ error: "Cutting limit must be blank or a whole number from 1 to 999" }, { status: 400 });
  }
  const ok = await updatePlant(id, {
    name,
    scientificName: cleanScientificName(data.scientificName),
    description: cleanNote(data.description, 600),
    cuttingLimit,
    visible: data.visible !== false,
  });
  if (!ok) return Response.json({ error: "Plant not found" }, { status: 404 });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const { id } = await context.params;
  if (!isUuid(id)) return Response.json({ error: "Plant not found" }, { status: 404 });
  const ok = await deletePlant(id);
  if (!ok) return Response.json({ error: "Plant not found" }, { status: 404 });
  return Response.json({ ok: true });
}
