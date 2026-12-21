import { listPublicPlants } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  const plants = await listPublicPlants();
  return Response.json({ plants }, { headers: { "cache-control": "no-store" } });
}
