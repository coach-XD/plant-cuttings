"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Modal } from "./Modal";
import { compressImageFile } from "@/lib/compress-client";
import type { AdminPlant, CuttingRequest } from "@/lib/types";
import { MAX_PHOTOS_PER_PLANT } from "@/lib/types";

type Draft = {
  id?: string;
  name: string;
  scientificName: string;
  description: string;
  cuttingLimit: string;
  visible: boolean;
};

const emptyDraft: Draft = { name: "", scientificName: "", description: "", cuttingLimit: "", visible: true };

export function AdminApp() {
  const [checking, setChecking] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [plants, setPlants] = useState<AdminPlant[]>([]);
  const [requests, setRequests] = useState<CuttingRequest[]>([]);
  const [query, setQuery] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [requestTab, setRequestTab] = useState<"plant" | "friend">("plant");
  const [confirmDelete, setConfirmDelete] = useState<AdminPlant | null>(null);

  async function refresh() {
    const [plantRes, requestRes] = await Promise.all([
      fetch("/api/admin/plants", { cache: "no-store" }),
      fetch("/api/admin/requests", { cache: "no-store" }),
    ]);
    if (plantRes.status === 401 || requestRes.status === 401) {
      setSignedIn(false);
      return;
    }
    const plantData = (await plantRes.json()) as { plants: AdminPlant[] };
    const requestData = (await requestRes.json()) as { requests: CuttingRequest[] };
    setPlants(plantData.plants);
    setRequests(requestData.requests);
  }

  useEffect(() => {
    fetch("/api/admin/me")
      .then((res) => res.json())
      .then((data: { admin: boolean }) => {
        setSignedIn(data.admin);
        if (data.admin) return refresh();
      })
      .finally(() => setChecking(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return plants;
    return plants.filter(
      (plant) =>
        plant.name.toLowerCase().includes(q) ||
        (plant.scientificName ?? "").toLowerCase().includes(q) ||
        plant.description.toLowerCase().includes(q),
    );
  }, [plants, query]);

  const editingPlant = plants.find((plant) => plant.id === draft.id) ?? null;
  const photoCount = (editingPlant?.photos.length ?? 0) + pendingFiles.length;

  async function login(event: FormEvent) {
    event.preventDefault();
    setLoginError("");
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setLoginError(data.error || "Could not sign in");
      return;
    }
    setSignedIn(true);
    setPassword("");
    await refresh();
  }

  function openCreate() {
    setDraft(emptyDraft);
    setPendingFiles([]);
    setEditorError("");
    setEditorOpen(true);
  }

  function openEdit(plant: AdminPlant) {
    setDraft({
      id: plant.id,
      name: plant.name,
      scientificName: plant.scientificName,
      description: plant.description,
      cuttingLimit: plant.cuttingLimit == null ? "" : String(plant.cuttingLimit),
      visible: plant.visible,
    });
    setPendingFiles([]);
    setEditorError("");
    setEditorOpen(true);
  }

  async function addFiles(fileList: FileList | null) {
    if (!fileList) return;
    const remaining = MAX_PHOTOS_PER_PLANT - photoCount;
    if (remaining <= 0) {
      setEditorError(`Each plant can have at most ${MAX_PHOTOS_PER_PLANT} photos.`);
      return;
    }
    const chosen = Array.from(fileList).slice(0, remaining);
    try {
      const compressed = await Promise.all(chosen.map((file) => compressImageFile(file)));
      setPendingFiles((current) => [...current, ...compressed].slice(0, remaining + (editingPlant?.photos.length ?? 0) - (editingPlant?.photos.length ?? 0)));
      if (fileList.length > remaining) {
        setEditorError(`Only ${remaining} more photo${remaining === 1 ? "" : "s"} can be added (max ${MAX_PHOTOS_PER_PLANT}).`);
      } else {
        setEditorError("");
      }
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : "Could not read those photos");
    }
  }

  async function savePlant() {
    setSaving(true);
    setEditorError("");
    try {
      const payload = {
        name: draft.name,
        scientificName: draft.scientificName,
        description: draft.description,
        cuttingLimit: draft.cuttingLimit.trim() === "" ? null : Number(draft.cuttingLimit),
        visible: draft.visible,
      };
      let plantId = draft.id;
      if (plantId) {
        const res = await fetch(`/api/admin/plants/${plantId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error || "Could not save plant");
      } else {
        const res = await fetch("/api/admin/plants", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { id?: string; error?: string };
        if (!res.ok || !data.id) throw new Error(data.error || "Could not add plant");
        plantId = data.id;
        setDraft((current) => ({ ...current, id: plantId }));
      }
      if (pendingFiles.length > 0) {
        const form = new FormData();
        for (const file of pendingFiles) form.append("photos", file);
        const res = await fetch(`/api/admin/plants/${plantId}/photos`, { method: "POST", body: form });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error || "Plant saved, but photos failed");
        setPendingFiles([]);
      }
      await refresh();
      setEditorOpen(false);
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : "Could not save plant");
    } finally {
      setSaving(false);
    }
  }

  async function uploadNow(files: FileList | null) {
    if (!draft.id || !files) {
      await addFiles(files);
      return;
    }
    const remaining = MAX_PHOTOS_PER_PLANT - (editingPlant?.photos.length ?? 0);
    const chosen = Array.from(files).slice(0, remaining);
    if (chosen.length === 0) {
      setEditorError(`Each plant can have at most ${MAX_PHOTOS_PER_PLANT} photos.`);
      return;
    }
    setSaving(true);
    try {
      const compressed = await Promise.all(chosen.map((file) => compressImageFile(file)));
      const form = new FormData();
      for (const file of compressed) form.append("photos", file);
      const res = await fetch(`/api/admin/plants/${draft.id}/photos`, { method: "POST", body: form });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not upload photos");
      if (files.length > remaining) {
        setEditorError(`Added ${remaining}. Max is ${MAX_PHOTOS_PER_PLANT} photos.`);
      } else {
        setEditorError("");
      }
      await refresh();
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : "Could not upload photos");
    } finally {
      setSaving(false);
    }
  }

  async function movePhoto(photoId: string, direction: -1 | 1) {
    if (!editingPlant) return;
    const ids = editingPlant.photos.map((p) => p.id);
    const index = ids.indexOf(photoId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= ids.length) return;
    [ids[index], ids[next]] = [ids[next], ids[index]];
    await fetch(`/api/admin/plants/${editingPlant.id}/photos`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ photoIds: ids }),
    });
    await refresh();
  }

  if (checking) {
    return <p className="p-6 text-muted">Checking admin session…</p>;
  }

  if (!signedIn) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
        <form onSubmit={login} className="w-full rounded-3xl border border-line bg-paper p-6">
          <p className="text-sm uppercase tracking-[0.18em] text-sage">Sam only</p>
          <h1 className="display mt-1 text-3xl text-forest">Admin</h1>
          <p className="mt-2 text-sm text-muted">Enter the 4-digit admin PIN to manage plants and requests.</p>
          <label htmlFor="admin-pin" className="mt-4 block text-sm text-forest">
            Admin PIN
          </label>
          <input
            id="admin-pin"
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-2 w-full rounded-2xl border border-line bg-cream px-3 py-3 outline-none"
            placeholder="Admin PIN"
            autoFocus
          />
          {loginError ? <p className="mt-2 text-sm text-clay">{loginError}</p> : null}
          <button type="submit" className="mt-4 w-full rounded-full bg-forest px-4 py-3 text-paper">
            Sign in
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-30 border-b border-line bg-cream/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-sage">Plant Cuttings</p>
            <h1 className="display text-2xl text-forest">Manage plants</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRequestsOpen(true)}
              className="rounded-full bg-paper px-3 py-2 text-sm text-forest"
            >
              Requests
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="hidden rounded-full bg-forest px-3 py-2 text-sm text-paper sm:inline-flex"
            >
              + Add Plant
            </button>
            <button
              type="button"
              onClick={async () => {
                await fetch("/api/admin/logout", { method: "POST" });
                setSignedIn(false);
              }}
              className="rounded-full px-3 py-2 text-sm text-muted"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-4">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plants"
            className="w-full rounded-2xl border border-line bg-paper px-3 py-2 outline-none sm:max-w-xs"
          />
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm("Remove the sample plants and sample requests?")) return;
              await fetch("/api/admin/sample", { method: "DELETE" });
              await refresh();
            }}
            className="text-left text-sm text-clay"
          >
            Remove sample data
          </button>
        </div>

        <ul className="space-y-2">
          {filtered.map((plant) => {
            const cover = plant.photos.find((p) => p.isCover) ?? plant.photos[0];
            return (
              <li key={plant.id}>
                <button
                  type="button"
                  onClick={() => openEdit(plant)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-paper px-2 py-2 text-left"
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#e7dfd0]">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cover.url} alt="" className="h-full w-full object-cover" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-forest">{plant.name}</p>
                    <p className="truncate text-sm text-muted">
                      {plant.visible ? "Visible" : "Hidden"} · {plant.photos.length} / {MAX_PHOTOS_PER_PLANT} photos ·{" "}
                      {plant.cuttingLimit == null
                        ? `${plant.requestCount} requests`
                        : `${plant.requestCount} / ${plant.cuttingLimit} claimed`}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </main>

      <button
        type="button"
        onClick={openCreate}
        className="fixed bottom-5 right-5 z-30 rounded-full bg-forest px-5 py-3 text-paper shadow-none sm:hidden"
      >
        + Add Plant
      </button>

      <Modal
        open={editorOpen}
        title={draft.id ? "Edit plant" : "Add plant"}
        onClose={() => setEditorOpen(false)}
        wide
        footer={
          <div className="flex gap-2">
            {draft.id ? (
              <button
                type="button"
                onClick={() => editingPlant && setConfirmDelete(editingPlant)}
                className="rounded-full px-4 py-3 text-clay"
              >
                Delete
              </button>
            ) : null}
            <button
              type="button"
              disabled={saving || !draft.name.trim()}
              onClick={savePlant}
              className="flex-1 rounded-full bg-forest px-4 py-3 text-paper disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save plant"}
            </button>
          </div>
        }
      >
        <label className="block text-sm">
          Name
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="mt-1 w-full rounded-2xl border border-line bg-cream px-3 py-2 outline-none"
          />
        </label>
        <label className="mt-3 block text-sm">
          Scientific name
          <input
            value={draft.scientificName}
            onChange={(e) => setDraft({ ...draft, scientificName: e.target.value })}
            placeholder="Monstera deliciosa"
            className="mt-1 w-full rounded-2xl border border-line bg-cream px-3 py-2 outline-none"
          />
        </label>
        <label className="mt-3 block text-sm">
          Notes / care info
          <textarea
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            rows={3}
            className="mt-1 w-full rounded-2xl border border-line bg-cream px-3 py-2 outline-none"
          />
        </label>
        <label className="mt-3 block text-sm">
          Cutting limit (blank = unlimited)
          <input
            value={draft.cuttingLimit}
            onChange={(e) => setDraft({ ...draft, cuttingLimit: e.target.value })}
            inputMode="numeric"
            className="mt-1 w-full rounded-2xl border border-line bg-cream px-3 py-2 outline-none"
          />
        </label>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.visible}
            onChange={(e) => setDraft({ ...draft, visible: e.target.checked })}
          />
          Visible to friends
        </label>

        <div className="mt-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-forest">
              {photoCount} / {MAX_PHOTOS_PER_PLANT} photos
            </p>
            <label
              className={`rounded-full px-3 py-2 text-sm ${
                photoCount >= MAX_PHOTOS_PER_PLANT ? "bg-[#efe6dc] text-muted" : "bg-cream text-forest"
              }`}
            >
              {photoCount >= MAX_PHOTOS_PER_PLANT ? "Photo limit reached" : "Add photos"}
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={photoCount >= MAX_PHOTOS_PER_PLANT || saving}
                className="hidden"
                onChange={(e) => {
                  void uploadNow(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <p className="mt-1 text-xs text-muted">Pick several photos at once. You can add more later, up to 5.</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {editingPlant?.photos.map((photo, index) => (
              <div key={photo.id} className="overflow-hidden rounded-2xl border border-line bg-cream">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt="" className="aspect-square w-full object-cover" />
                <div className="flex flex-wrap gap-1 p-2 text-xs">
                  {photo.isCover ? (
                    <span className="rounded-full bg-forest px-2 py-1 text-paper">Cover</span>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(`/api/admin/photos/${photo.id}`, {
                          method: "PATCH",
                          headers: { "content-type": "application/json" },
                          body: JSON.stringify({ cover: true }),
                        });
                        await refresh();
                      }}
                    >
                      Set cover
                    </button>
                  )}
                  <button type="button" onClick={() => movePhoto(photo.id, -1)} disabled={index === 0}>
                    Up
                  </button>
                  <button
                    type="button"
                    onClick={() => movePhoto(photo.id, 1)}
                    disabled={index === editingPlant.photos.length - 1}
                  >
                    Down
                  </button>
                  <button
                    type="button"
                    className="text-clay"
                    onClick={async () => {
                      await fetch(`/api/admin/photos/${photo.id}`, { method: "DELETE" });
                      await refresh();
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
            {pendingFiles.map((file, index) => (
              <div key={`${file.name}-${index}`} className="overflow-hidden rounded-2xl border border-dashed border-sage bg-cream">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={URL.createObjectURL(file)} alt="" className="aspect-square w-full object-cover" />
                <div className="flex items-center justify-between p-2 text-xs">
                  <span>New</span>
                  <button
                    type="button"
                    className="text-clay"
                    onClick={() => setPendingFiles((current) => current.filter((_, i) => i !== index))}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
        {editorError ? <p className="mt-3 text-sm text-clay">{editorError}</p> : null}
      </Modal>

      <Modal open={requestsOpen} title="Cutting requests" onClose={() => setRequestsOpen(false)} wide>
        <div className="mb-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRequestTab("plant")}
            className={`rounded-full px-3 py-1.5 text-sm ${requestTab === "plant" ? "bg-forest text-paper" : "bg-cream"}`}
          >
            By plant
          </button>
          <button
            type="button"
            onClick={() => setRequestTab("friend")}
            className={`rounded-full px-3 py-1.5 text-sm ${requestTab === "friend" ? "bg-forest text-paper" : "bg-cream"}`}
          >
            By friend
          </button>
          <a href="/api/admin/export" className="rounded-full bg-cream px-3 py-1.5 text-sm text-forest">
            Export CSV
          </a>
          <button
            type="button"
            className="rounded-full bg-cream px-3 py-1.5 text-sm text-forest"
            onClick={async () => {
              const lines = requests.map(
                (item) =>
                  `${item.friendName}: ${item.plants.map((p) => p.plantName).join(", ")}${
                    item.note ? ` (${item.note})` : ""
                  }`,
              );
              await navigator.clipboard.writeText(lines.join("\n") || "No requests yet");
            }}
          >
            Copy summary
          </button>
        </div>

        {requestTab === "plant" ? (
          <div className="space-y-3">
            {plants.map((plant) => {
              const interested = requests.filter((item) =>
                item.plants.some((p) => p.plantId === plant.id),
              );
              return (
                <section key={plant.id} className="rounded-2xl bg-cream p-3">
                  <p className="font-medium text-forest">
                    {plant.name} · {plant.requestCount}
                    {plant.cuttingLimit == null ? " requests" : ` / ${plant.cuttingLimit}`}
                  </p>
                  {interested.length === 0 ? (
                    <p className="text-sm text-muted">No requests yet</p>
                  ) : (
                    <ul className="mt-1 text-sm">
                      {interested.map((item) => (
                        <li key={item.id}>
                          {item.friendName}
                          {item.fulfilled ? " · packed" : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            {requests.map((item) => (
              <section key={item.id} className="rounded-2xl bg-cream p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-forest">{item.friendName}</p>
                    <p className="text-xs text-muted">{new Date(item.createdAt).toLocaleString()}</p>
                  </div>
                  <span className="text-xs text-sage">{item.fulfilled ? "Packed" : "Open"}</span>
                </div>
                {item.note ? <p className="mt-1 text-sm text-muted">{item.note}</p> : null}
                <p className="mt-2 text-sm">{item.plants.map((p) => p.plantName).join(", ")}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className="rounded-full bg-paper px-3 py-1 text-sm"
                    onClick={async () => {
                      await fetch(`/api/admin/requests/${item.id}`, {
                        method: "PATCH",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({ fulfilled: !item.fulfilled }),
                      });
                      await refresh();
                    }}
                  >
                    {item.fulfilled ? "Mark open" : "Mark packed"}
                  </button>
                  <button
                    type="button"
                    className="rounded-full px-3 py-1 text-sm text-clay"
                    onClick={async () => {
                      await fetch(`/api/admin/requests/${item.id}`, { method: "DELETE" });
                      await refresh();
                    }}
                  >
                    Delete
                  </button>
                </div>
              </section>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        title="Delete plant?"
        onClose={() => setConfirmDelete(null)}
        footer={
          <button
            type="button"
            className="w-full rounded-full bg-clay px-4 py-3 text-paper"
            onClick={async () => {
              if (!confirmDelete) return;
              await fetch(`/api/admin/plants/${confirmDelete.id}`, { method: "DELETE" });
              setConfirmDelete(null);
              setEditorOpen(false);
              await refresh();
            }}
          >
            Delete {confirmDelete?.name}
          </button>
        }
      >
        <p>This removes the plant, its photos, and any requests that included it.</p>
      </Modal>
    </div>
  );
}
