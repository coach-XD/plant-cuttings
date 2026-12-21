import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql, withTransaction } from "./db";
import { compressPlantPhoto } from "./images";
import type { AdminPlant, CuttingRequest, PlantPhoto, PublicPlant } from "./types";
import { MAX_PHOTOS_PER_PLANT } from "./types";

type PlantRow = {
  id: string;
  name: string;
  scientific_name: string;
  description: string;
  cutting_limit: number | null;
  visible: boolean;
  is_sample: boolean;
  request_count: string | number;
};

type PhotoRow = {
  id: string;
  plant_id: string;
  sort_order: number;
  is_cover: boolean;
};

function asInt(value: string | number | null | undefined): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number.parseInt(value, 10) || 0;
  return 0;
}

function remainingFor(limit: number | null, count: number): number | null {
  if (limit == null) return null;
  return Math.max(0, limit - count);
}

function photoUrl(id: string): string {
  return `/api/photos/${id}`;
}

async function photosByPlant(plantIds: string[]): Promise<Map<string, PlantPhoto[]>> {
  const map = new Map<string, PlantPhoto[]>();
  if (plantIds.length === 0) return map;
  const rows = await sql<PhotoRow>(
    `select id, plant_id, sort_order, is_cover
     from plant_photos
     where plant_id = any($1::uuid[])
     order by is_cover desc, sort_order asc, created_at asc`,
    [plantIds],
  );
  for (const row of rows) {
    const list = map.get(row.plant_id) ?? [];
    list.push({
      id: row.id,
      sortOrder: row.sort_order,
      isCover: row.is_cover,
      url: photoUrl(row.id),
    });
    map.set(row.plant_id, list);
  }
  return map;
}

function toPublic(row: PlantRow, photos: PlantPhoto[]): PublicPlant {
  const requestCount = asInt(row.request_count);
  const remaining = remainingFor(row.cutting_limit, requestCount);
  return {
    id: row.id,
    name: row.name,
    scientificName: row.scientific_name ?? "",
    description: row.description,
    cuttingLimit: row.cutting_limit,
    requestCount,
    remaining,
    claimed: remaining === 0,
    photos,
  };
}

const plantSelect = `
  select p.id, p.name, p.scientific_name, p.description, p.cutting_limit, p.visible, p.is_sample,
         coalesce(count(ri.id), 0) as request_count
  from plants p
  left join request_items ri on ri.plant_id = p.id
`;

export async function listPublicPlants(): Promise<PublicPlant[]> {
  await ensureSeeded();
  const rows = await sql<PlantRow>(
    `${plantSelect}
     where p.visible = true
     group by p.id
     order by p.name asc`,
  );
  const photos = await photosByPlant(rows.map((r) => r.id));
  return rows.map((row) => toPublic(row, photos.get(row.id) ?? []));
}

export async function listAdminPlants(): Promise<AdminPlant[]> {
  await ensureSeeded();
  const rows = await sql<PlantRow>(
    `${plantSelect}
     group by p.id
     order by p.name asc`,
  );
  const photos = await photosByPlant(rows.map((r) => r.id));
  return rows.map((row) => ({
    ...toPublic(row, photos.get(row.id) ?? []),
    visible: row.visible,
    isSample: row.is_sample,
  }));
}

export async function getPhotoBytes(
  id: string,
  admin: boolean,
): Promise<{ bytes: Buffer; contentType: string } | null> {
  await ensureSeeded();
  const rows = await sql<{ bytes: Buffer | Uint8Array; content_type: string; visible: boolean }>(
    `select ph.bytes, ph.content_type, p.visible
     from plant_photos ph
     join plants p on p.id = ph.plant_id
     where ph.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  if (!row.visible && !admin) return null;
  const bytes = Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes);
  return { bytes, contentType: row.content_type };
}

export async function createPlant(input: {
  name: string;
  scientificName: string;
  description: string;
  cuttingLimit: number | null;
  visible: boolean;
}): Promise<string> {
  const id = randomUUID();
  await sql(
    `insert into plants (id, name, scientific_name, description, cutting_limit, visible)
     values ($1, $2, $3, $4, $5, $6)`,
    [id, input.name, input.scientificName, input.description, input.cuttingLimit, input.visible],
  );
  return id;
}

export async function updatePlant(
  id: string,
  input: {
    name: string;
    scientificName: string;
    description: string;
    cuttingLimit: number | null;
    visible: boolean;
  },
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update plants
     set name = $2, scientific_name = $3, description = $4, cutting_limit = $5, visible = $6, updated_at = now()
     where id = $1
     returning id`,
    [id, input.name, input.scientificName, input.description, input.cuttingLimit, input.visible],
  );
  return rows.length > 0;
}

export async function deletePlant(id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>("delete from plants where id = $1 returning id", [id]);
  return rows.length > 0;
}

export async function addPhotos(plantId: string, files: Buffer[]): Promise<PlantPhoto[]> {
  return withTransaction(async (tx) => {
    const plant = await tx.query<{ id: string }>("select id from plants where id = $1 for update", [
      plantId,
    ]);
    if (plant.rows.length === 0) {
      throw Object.assign(new Error("Plant not found"), { status: 404 });
    }
    const countRows = await tx.query<{ n: string | number }>(
      "select count(*) as n from plant_photos where plant_id = $1",
      [plantId],
    );
    const existing = asInt(countRows.rows[0]?.n);
    if (existing + files.length > MAX_PHOTOS_PER_PLANT) {
      throw Object.assign(
        new Error(`Each plant can have at most ${MAX_PHOTOS_PER_PLANT} photos (${existing} / ${MAX_PHOTOS_PER_PLANT} used)`),
        { status: 400 },
      );
    }
    const coverRows = await tx.query<{ n: string | number }>(
      "select count(*) as n from plant_photos where plant_id = $1 and is_cover = true",
      [plantId],
    );
    let needsCover = asInt(coverRows.rows[0]?.n) === 0;
    const created: PlantPhoto[] = [];
    for (const [index, file] of files.entries()) {
      const compressed = await compressPlantPhoto(file);
      const id = randomUUID();
      const isCover = needsCover;
      needsCover = false;
      await tx.query(
        `insert into plant_photos (id, plant_id, sort_order, is_cover, content_type, bytes)
         values ($1, $2, $3, $4, $5, $6)`,
        [id, plantId, existing + index, isCover, compressed.contentType, compressed.bytes],
      );
      created.push({
        id,
        sortOrder: existing + index,
        isCover,
        url: photoUrl(id),
      });
    }
    return created;
  });
}

export async function deletePhoto(photoId: string): Promise<boolean> {
  return withTransaction(async (tx) => {
    const rows = await tx.query<{ id: string; plant_id: string; is_cover: boolean }>(
      "delete from plant_photos where id = $1 returning id, plant_id, is_cover",
      [photoId],
    );
    const row = rows.rows[0];
    if (!row) return false;
    if (row.is_cover) {
      const next = await tx.query<{ id: string }>(
        `select id from plant_photos where plant_id = $1 order by sort_order asc, created_at asc limit 1`,
        [row.plant_id],
      );
      if (next.rows[0]) {
        await tx.query("update plant_photos set is_cover = true where id = $1", [next.rows[0].id]);
      }
    }
    return true;
  });
}

export async function setCoverPhoto(photoId: string): Promise<boolean> {
  return withTransaction(async (tx) => {
    const rows = await tx.query<{ plant_id: string }>(
      "select plant_id from plant_photos where id = $1",
      [photoId],
    );
    const plantId = rows.rows[0]?.plant_id;
    if (!plantId) return false;
    await tx.query("update plant_photos set is_cover = false where plant_id = $1", [plantId]);
    await tx.query("update plant_photos set is_cover = true where id = $1", [photoId]);
    return true;
  });
}

export async function reorderPhotos(plantId: string, photoIds: string[]): Promise<void> {
  await withTransaction(async (tx) => {
    const existing = await tx.query<{ id: string }>(
      "select id from plant_photos where plant_id = $1",
      [plantId],
    );
    const allowed = new Set(existing.rows.map((r) => r.id));
    if (photoIds.length !== allowed.size || photoIds.some((id) => !allowed.has(id))) {
      throw Object.assign(new Error("Photo order must include every photo for this plant"), {
        status: 400,
      });
    }
    for (const [index, id] of photoIds.entries()) {
      await tx.query("update plant_photos set sort_order = $2 where id = $1 and plant_id = $3", [
        id,
        index,
        plantId,
      ]);
    }
  });
}

export async function submitRequest(input: {
  friendName: string;
  note: string;
  plantIds: string[];
}): Promise<{
  requestId: string | null;
  accepted: { id: string; name: string }[];
  rejected: { id: string; name: string; reason: string }[];
}> {
  const uniqueIds = [...new Set(input.plantIds)];
  return withTransaction(async (tx) => {
    const accepted: { id: string; name: string }[] = [];
    const rejected: { id: string; name: string; reason: string }[] = [];
    const locked = [...uniqueIds].sort();
    for (const plantId of locked) {
      const plants = await tx.query<{
        id: string;
        name: string;
        visible: boolean;
        cutting_limit: number | null;
      }>("select id, name, visible, cutting_limit from plants where id = $1 for update", [plantId]);
      const plant = plants.rows[0];
      if (!plant || !plant.visible) {
        rejected.push({ id: plantId, name: plant?.name ?? "Unknown plant", reason: "This plant is no longer listed" });
        continue;
      }
      if (plant.cutting_limit != null) {
        const countRows = await tx.query<{ n: string | number }>(
          "select count(*) as n from request_items where plant_id = $1",
          [plantId],
        );
        if (asInt(countRows.rows[0]?.n) >= plant.cutting_limit) {
          rejected.push({
            id: plant.id,
            name: plant.name,
            reason: "This cutting was just claimed",
          });
          continue;
        }
      }
      accepted.push({ id: plant.id, name: plant.name });
    }
    if (accepted.length === 0) {
      return { requestId: null, accepted, rejected };
    }
    const requestId = randomUUID();
    await tx.query(
      "insert into cutting_requests (id, friend_name, note) values ($1, $2, $3)",
      [requestId, input.friendName, input.note],
    );
    for (const plant of accepted) {
      await tx.query(
        "insert into request_items (id, request_id, plant_id) values ($1, $2, $3)",
        [randomUUID(), requestId, plant.id],
      );
    }
    return { requestId, accepted, rejected };
  });
}

export async function listRequests(): Promise<CuttingRequest[]> {
  await ensureSeeded();
  const requests = await sql<{
    id: string;
    friend_name: string;
    note: string;
    fulfilled: boolean;
    is_sample: boolean;
    created_at: Date | string;
  }>(
    `select id, friend_name, note, fulfilled, is_sample, created_at
     from cutting_requests
     order by created_at desc`,
  );
  const items = await sql<{ request_id: string; plant_id: string; plant_name: string }>(
    `select ri.request_id, ri.plant_id, p.name as plant_name
     from request_items ri
     join plants p on p.id = ri.plant_id
     order by p.name asc`,
  );
  const byRequest = new Map<string, { plantId: string; plantName: string }[]>();
  for (const item of items) {
    const list = byRequest.get(item.request_id) ?? [];
    list.push({ plantId: item.plant_id, plantName: item.plant_name });
    byRequest.set(item.request_id, list);
  }
  return requests.map((row) => ({
    id: row.id,
    friendName: row.friend_name,
    note: row.note,
    fulfilled: row.fulfilled,
    isSample: row.is_sample,
    createdAt: new Date(row.created_at).toISOString(),
    plants: byRequest.get(row.id) ?? [],
  }));
}

export async function setRequestFulfilled(id: string, fulfilled: boolean): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "update cutting_requests set fulfilled = $2 where id = $1 returning id",
    [id, fulfilled],
  );
  return rows.length > 0;
}

export async function deleteRequest(id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>("delete from cutting_requests where id = $1 returning id", [
    id,
  ]);
  return rows.length > 0;
}

export async function deleteSampleData(): Promise<void> {
  await sql("delete from cutting_requests where is_sample = true");
  await sql("delete from plants where is_sample = true");
}

const SAMPLE_PLANTS: {
  id: string;
  name: string;
  scientificName: string;
  description: string;
  cuttingLimit: number | null;
  photos: string[];
}[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Monstera deliciosa",
    scientificName: "Monstera deliciosa",
    description: "Easy to root in water. Prefers bright, indirect light.",
    cuttingLimit: null,
    photos: ["monstera-1.jpg", "monstera-2.jpg"],
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Marble Queen pothos",
    scientificName: "Epipremnum aureum 'Marble Queen'",
    description: "Take a 2-node cutting. Keep the soil lightly moist.",
    cuttingLimit: 2,
    photos: ["pothos-1.jpg", "pothos-2.jpg"],
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    name: "String of pearls",
    scientificName: "Curio rowleyanus",
    description: "Let cuttings callus overnight before planting.",
    cuttingLimit: 1,
    photos: ["pearls-1.jpg", "pearls-2.jpg"],
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    name: "Snake plant",
    scientificName: "Dracaena trifasciata",
    description: "Very forgiving. Water sparingly after the cutting roots.",
    cuttingLimit: null,
    photos: ["snake-1.jpg"],
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    name: "Fiddle leaf fig",
    scientificName: "Ficus lyrata",
    description: "Needs a warm spot and steady light while rooting.",
    cuttingLimit: 3,
    photos: ["fiddle-1.jpg"],
  },
  {
    id: "66666666-6666-4666-8666-666666666666",
    name: "ZZ plant",
    scientificName: "Zamioculcas zamiifolia",
    description: "Slow to root, then almost impossible to kill.",
    cuttingLimit: null,
    photos: ["zz-1.jpg"],
  },
  {
    id: "77777777-7777-4777-8777-777777777777",
    name: "Philodendron Brasil",
    scientificName: "Philodendron hederaceum 'Brasil'",
    description: "Fast grower. A short vine cutting roots quickly in water.",
    cuttingLimit: 4,
    photos: ["brasil-1.jpg"],
  },
];

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  seedPromise ??= seedIfEmpty().catch((error: unknown) => {
    seedPromise = null;
    throw error;
  });
  await seedPromise;
}

async function seedIfEmpty(): Promise<void> {
  const existing = await sql<{ n: string | number }>("select count(*) as n from plants");
  if (asInt(existing[0]?.n) > 0) return;

  for (const plant of SAMPLE_PLANTS) {
    await sql(
      `insert into plants (id, name, scientific_name, description, cutting_limit, visible, is_sample)
       values ($1, $2, $3, $4, $5, true, true)`,
      [plant.id, plant.name, plant.scientificName, plant.description, plant.cuttingLimit],
    );
    for (const [index, file] of plant.photos.entries()) {
      const raw = await readFile(path.join(process.cwd(), "seed/photos", file));
      const compressed = await compressPlantPhoto(raw);
      await sql(
        `insert into plant_photos (id, plant_id, sort_order, is_cover, content_type, bytes)
         values ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), plant.id, index, index === 0, compressed.contentType, compressed.bytes],
      );
    }
  }

  const maya = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const jordan = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await sql(
    `insert into cutting_requests (id, friend_name, note, fulfilled, is_sample)
     values ($1, $2, $3, false, true), ($4, $5, $6, false, true)`,
    [
      maya,
      "Maya Chen",
      "Can pick up Saturday afternoon.",
      jordan,
      "Jordan Hale",
      "Happy to trade a pothos cutting.",
    ],
  );
  await sql(
    `insert into request_items (id, request_id, plant_id) values
     ($1, $2, $3), ($4, $2, $5), ($6, $7, $8)`,
    [
      randomUUID(),
      maya,
      "22222222-2222-4222-8222-222222222222",
      randomUUID(),
      "44444444-4444-4444-8444-444444444444",
      randomUUID(),
      jordan,
      "33333333-3333-4333-8333-333333333333",
    ],
  );
}
