import { isAdminRequest } from "@/lib/auth";
import { getPhotoBytes } from "@/lib/catalog";
import { isUuid } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return new Response("Not found", { status: 404 });
  }
  const admin = await isAdminRequest(request);
  const photo = await getPhotoBytes(id, admin);
  if (!photo) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      "content-type": photo.contentType,
      "cache-control": admin ? "private, max-age=60" : "public, max-age=3600",
    },
  });
}
