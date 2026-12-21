import { isAdminRequest, unauthorized } from "@/lib/auth";
import { createPlant, listAdminPlants } from "@/lib/catalog";
import { cleanName, cleanNote, cleanScientificName, parseLimit } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const plants = await listAdminPlants();
  return Response.json({ plants }, { headers: { "cache-control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!(await isAdminRequest(request))) return unauthorized();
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
  const id = await createPlant({
    name,
    scientificName: cleanScientificName(data.scientificName),
    description: cleanNote(data.description, 600),
    cuttingLimit,
    visible: data.visible !== false,
  });
  return Response.json({ id });
}
