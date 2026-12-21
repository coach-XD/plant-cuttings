import { readFile } from "node:fs/promises";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function json(path, options = {}) {
  const res = await fetch(base + path, options);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { res, data };
}

async function main() {
  const plants = await json("/api/plants");
  assert(plants.res.ok, "public plants should load");
  assert(plants.data.plants.length >= 5, "sample plants should be seeded");
  const pearls = plants.data.plants.find((p) => p.name === "String of pearls");
  assert(pearls?.claimed === true, "sample claimed plant should show claimed");
  assert(pearls?.scientificName === "Curio rowleyanus", "sample plants include scientific names");
  const monstera = plants.data.plants.find((p) => p.name === "Monstera deliciosa");
  assert(typeof monstera?.scientificName === "string", "scientificName is present on public plants");

  const denied = await json("/api/admin/plants");
  assert(denied.res.status === 401, "admin plants require login");

  await json("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "prime-local-password" }),
  });
  const password = (await readFile(".local-admin-password", "utf8")).trim();
  const bad = await json("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "wrong-password" }),
  });
  assert(bad.res.status === 401, "wrong PIN is rejected");
  assert(password.length === 4, "local admin PIN is 4 digits");

  const login = await fetch(base + "/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert(login.ok, "admin login succeeds");
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert(cookie, "session cookie is set");

  const adminHeaders = { cookie, "content-type": "application/json" };

  const created = await json("/api/admin/plants", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      name: "Test fern",
      scientificName: "Nephrolepis exaltata",
      description: "E2E plant",
      cuttingLimit: 1,
      visible: true,
    }),
  });
  assert(created.res.ok && created.data.id, "admin can add a plant");
  const plantId = created.data.id;
  const listedCreated = await json("/api/admin/plants", { headers: { cookie } });
  const createdPlant = listedCreated.data.plants.find((p) => p.id === plantId);
  assert(createdPlant?.scientificName === "Nephrolepis exaltata", "admin can save a scientific name");
  const unnamed = await json("/api/admin/plants", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ name: "No latin name", cuttingLimit: null, visible: true }),
  });
  assert(unnamed.res.ok && unnamed.data.id, "scientific name stays optional");
  const unnamedListed = (await json("/api/plants")).data.plants.find((p) => p.id === unnamed.data.id);
  assert(unnamedListed?.scientificName === "", "missing scientific name is stored as empty");
  await json(`/api/admin/plants/${unnamed.data.id}`, { method: "DELETE", headers: { cookie } });

  const photo = await readFile("seed/photos/zz-1.jpg");
  const form = new FormData();
  form.append("photos", new Blob([photo], { type: "image/jpeg" }), "a.jpg");
  form.append("photos", new Blob([photo], { type: "image/jpeg" }), "b.jpg");
  const upload = await fetch(base + `/api/admin/plants/${plantId}/photos`, {
    method: "POST",
    headers: { cookie },
    body: form,
  });
  const uploadData = await upload.json();
  assert(upload.ok, "multi photo upload works: " + (uploadData.error || ""));
  assert(uploadData.photos.length === 2, "two photos stored");

  const tooMany = new FormData();
  for (let i = 0; i < 4; i += 1) {
    tooMany.append("photos", new Blob([photo], { type: "image/jpeg" }), `extra-${i}.jpg`);
  }
  const overflow = await fetch(base + `/api/admin/plants/${plantId}/photos`, {
    method: "POST",
    headers: { cookie },
    body: tooMany,
  });
  assert(overflow.status === 400, "API rejects more than 5 photos");

  const first = await json("/api/requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ friendName: "Alex Rivera", note: "Tonight", plantIds: [plantId] }),
  });
  assert(first.res.ok, "friend can submit a request");

  const second = await json("/api/requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ friendName: "Sam Friend", plantIds: [plantId] }),
  });
  assert(second.res.status === 409, "cap blocks a second claim");

  const racePlant = await json("/api/admin/plants", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ name: "Race plant", cuttingLimit: 1, visible: true }),
  });
  const raceId = racePlant.data.id;
  const [a, b] = await Promise.all([
    json("/api/requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ friendName: "Racer A", plantIds: [raceId] }),
    }),
    json("/api/requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ friendName: "Racer B", plantIds: [raceId] }),
    }),
  ]);
  const wins = [a, b].filter((item) => item.res.ok).length;
  const losses = [a, b].filter((item) => item.res.status === 409).length;
  assert(wins === 1 && losses === 1, `concurrent claims should yield one winner, got ${wins}/${losses}`);

  const listed = await json("/api/admin/requests", { headers: { cookie } });
  assert(listed.res.ok && listed.data.requests.length >= 3, "admin can list requests");

  const formulaPlant = await json("/api/admin/plants", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ name: "Formula plant", cuttingLimit: null, visible: true }),
  });
  const formula = await json("/api/requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      friendName: "=1+1",
      note: "@SUM(A1)",
      plantIds: [formulaPlant.data.id],
    }),
  });
  assert(formula.res.ok, "formula-like request can still be stored");
  const csv = await fetch(base + "/api/admin/export", { headers: { cookie } });
  const csvText = await csv.text();
  assert(csv.ok, "admin can export csv");
  assert(csvText.includes("'=1+1"), "csv neutralizes formula names");
  assert(csvText.includes("'@SUM(A1)"), "csv neutralizes formula notes");

  let limited = false;
  for (let i = 0; i < 8; i += 1) {
    const attempt = await json("/api/requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ friendName: `Limiter ${i}`, plantIds: [formulaPlant.data.id] }),
    });
    if (attempt.res.status === 429) {
      limited = true;
      break;
    }
  }
  assert(limited, "public request endpoint rate limits repeated submissions");

  await json(`/api/admin/plants/${plantId}`, { method: "DELETE", headers: { cookie } });
  await json(`/api/admin/plants/${raceId}`, { method: "DELETE", headers: { cookie } });
  await json(`/api/admin/plants/${formulaPlant.data.id}`, { method: "DELETE", headers: { cookie } });

  console.log("e2e: all checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
