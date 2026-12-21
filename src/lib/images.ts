import sharp from "sharp";

const MAX_EDGE = 1600;
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

export async function compressPlantPhoto(
  input: Buffer,
): Promise<{ bytes: Buffer; contentType: string }> {
  if (input.byteLength === 0) {
    throw new Error("Empty image");
  }
  if (input.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("Each photo must be 12 MB or smaller");
  }
  const image = sharp(input, { failOn: "none", animated: false }).rotate();
  const meta = await image.metadata();
  if (!meta.format) {
    throw new Error("That file is not a readable photo");
  }
  const bytes = await image
    .resize({
      width: MAX_EDGE,
      height: MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  return { bytes, contentType: "image/jpeg" };
}
