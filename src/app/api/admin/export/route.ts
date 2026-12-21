import { isAdminRequest, unauthorized } from "@/lib/auth";
import { listAdminPlants, listRequests } from "@/lib/catalog";

export const dynamic = "force-dynamic";

function csvEscape(value: string): string {
  let cell = value.replace(/\r/g, " ");
  if (/^[=+\-@\t\r]/.test(value)) {
    cell = `'${cell}`;
  }
  if (/[",\n]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) return unauthorized();
  const [plants, requests] = await Promise.all([listAdminPlants(), listRequests()]);
  const lines = ["friend,note,fulfilled,submitted_at,plants"];
  for (const item of requests) {
    lines.push(
      [
        csvEscape(item.friendName),
        csvEscape(item.note),
        item.fulfilled ? "yes" : "no",
        item.createdAt,
        csvEscape(item.plants.map((p) => p.plantName).join("; ")),
      ].join(","),
    );
  }
  lines.push("");
  lines.push("plant,visible,cutting_limit,requests,remaining");
  for (const plant of plants) {
    lines.push(
      [
        csvEscape(plant.name),
        plant.visible ? "yes" : "no",
        plant.cuttingLimit == null ? "unlimited" : String(plant.cuttingLimit),
        String(plant.requestCount),
        plant.remaining == null ? "unlimited" : String(plant.remaining),
      ].join(","),
    );
  }
  return new Response(lines.join("\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="cutting-requests.csv"',
      "cache-control": "private, no-store",
    },
  });
}
