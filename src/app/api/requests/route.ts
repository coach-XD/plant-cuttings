import { submitRequest } from "@/lib/catalog";
import { clientKeyFromRequest, consumeRequestAttempt } from "@/lib/rate-limit";
import { cleanName, cleanNote, isUuid } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const allowed = await consumeRequestAttempt(clientKeyFromRequest(request));
  if (!allowed) {
    return Response.json(
      { error: "Too many cutting requests from this device. Please wait a few minutes and try again." },
      { status: 429, headers: { "retry-after": "900" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON request" }, { status: 400 });
  }
  const data = body as { friendName?: unknown; note?: unknown; plantIds?: unknown };
  const friendName = cleanName(data.friendName, 80);
  if (!friendName) {
    return Response.json({ error: "Please enter your name" }, { status: 400 });
  }
  if (!Array.isArray(data.plantIds) || data.plantIds.length === 0) {
    return Response.json({ error: "Select at least one plant" }, { status: 400 });
  }
  if (data.plantIds.length > 50) {
    return Response.json({ error: "Please select fewer plants" }, { status: 400 });
  }
  const plantIds = data.plantIds.filter((id): id is string => typeof id === "string" && isUuid(id));
  if (plantIds.length === 0) {
    return Response.json({ error: "Select at least one plant" }, { status: 400 });
  }
  const result = await submitRequest({
    friendName,
    note: cleanNote(data.note),
    plantIds,
  });
  if (!result.requestId) {
    return Response.json(
      {
        error: "Those cuttings were just claimed. Please pick other plants.",
        accepted: result.accepted,
        rejected: result.rejected,
      },
      { status: 409 },
    );
  }
  return Response.json(result);
}
