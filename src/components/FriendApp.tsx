"use client";

import { useEffect, useMemo, useState } from "react";
import { Modal } from "./Modal";
import type { PublicPlant } from "@/lib/types";

const STORAGE_KEY = "plant-cuttings-selection";

function remainingLabel(plant: PublicPlant): string | null {
  if (plant.cuttingLimit == null) return null;
  if (plant.claimed) return "Claimed";
  return `${plant.remaining} left`;
}

export function FriendApp() {
  const [plants, setPlants] = useState<PublicPlant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [hideClaimed, setHideClaimed] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [friendName, setFriendName] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [confirm, setConfirm] = useState<{
    name: string;
    note: string;
    plants: string[];
    rejected: string[];
  } | null>(null);

  async function loadPlants() {
    const res = await fetch("/api/plants", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load plants");
    const data = (await res.json()) as { plants: PublicPlant[] };
    setPlants(data.plants);
  }

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as string[];
        if (Array.isArray(parsed)) setSelected(parsed);
      } catch {
        // ignore
      }
    }
    loadPlants()
      .catch(() => setError("The plant list could not be loaded. Please refresh."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(selected));
  }, [selected]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return plants.filter((plant) => {
      if (hideClaimed && plant.claimed) return false;
      if (!q) return true;
      return (
        plant.name.toLowerCase().includes(q) ||
        (plant.scientificName ?? "").toLowerCase().includes(q) ||
        plant.description.toLowerCase().includes(q)
      );
    });
  }, [plants, query, hideClaimed]);

  const selectedPlants = plants.filter((plant) => selected.includes(plant.id));
  const detail = plants.find((plant) => plant.id === detailId) ?? null;

  function toggle(plant: PublicPlant) {
    if (plant.claimed && !selected.includes(plant.id)) return;
    setSelected((current) =>
      current.includes(plant.id) ? current.filter((id) => id !== plant.id) : [...current, plant.id],
    );
  }

  function openDetail(plant: PublicPlant) {
    setDetailId(plant.id);
    setPhotoIndex(0);
  }

  async function submit() {
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          friendName,
          note,
          plantIds: selected,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        accepted?: { id: string; name: string }[];
        rejected?: { id: string; name: string; reason: string }[];
      };
      if (!res.ok && !data.accepted?.length) {
        setSubmitError(data.error || "Could not save your request");
        await loadPlants();
        return;
      }
      const acceptedNames = (data.accepted ?? []).map((p) => p.name);
      const rejectedNames = (data.rejected ?? []).map((p) => p.name);
      setConfirm({
        name: friendName.trim(),
        note: note.trim(),
        plants: acceptedNames,
        rejected: rejectedNames,
      });
      setSelected((data.rejected ?? []).map((p) => p.id));
      setReviewOpen(false);
      setFriendName("");
      setNote("");
      await loadPlants();
    } catch {
      setSubmitError("Could not save your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 pb-28 pt-6 sm:px-6">
      <header className="mb-6">
        <p className="text-sm uppercase tracking-[0.18em] text-sage">Sam&apos;s plant shelf</p>
        <h1 className="display mt-1 text-4xl text-forest sm:text-5xl">Plant Cuttings</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Tap a plant to see more photos, then mark the ones you would like a cutting from.
        </p>
      </header>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search plants"
          className="w-full rounded-2xl border border-line bg-paper px-4 py-3 outline-none focus:border-sage sm:max-w-sm"
        />
        <label className="flex items-center gap-2 text-sm text-forest">
          <input
            type="checkbox"
            checked={hideClaimed}
            onChange={(e) => setHideClaimed(e.target.checked)}
          />
          Hide claimed plants
        </label>
      </div>

      {loading ? <p className="text-muted">Loading plants…</p> : null}
      {error ? <p className="text-clay">{error}</p> : null}
      {!loading && visible.length === 0 ? (
        <p className="rounded-2xl bg-paper px-4 py-8 text-center text-muted">No plants match that search.</p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map((plant) => {
          const cover = plant.photos.find((p) => p.isCover) ?? plant.photos[0];
          const wanted = selected.includes(plant.id);
          const badge = remainingLabel(plant);
          return (
            <article
              key={plant.id}
              className={`overflow-hidden rounded-3xl border bg-paper ${
                wanted ? "border-leaf" : "border-line"
              }`}
            >
              <button type="button" className="block w-full text-left" onClick={() => openDetail(plant)}>
                <div className="relative aspect-[3/4] bg-[#e7dfd0]">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover.url} alt={plant.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-muted">No photo yet</div>
                  )}
                  {badge ? (
                    <span
                      className={`absolute left-2 top-2 rounded-full px-2 py-1 text-xs ${
                        plant.claimed ? "bg-[#f3e4dc] text-claimed" : "bg-paper/90 text-forest"
                      }`}
                    >
                      {badge}
                    </span>
                  ) : null}
                </div>
                <div className="px-3 pt-3">
                  <h2 className="display text-lg leading-tight text-forest">{plant.name}</h2>
                  {plant.description ? (
                    <p className="mt-1 line-clamp-2 text-sm text-muted">{plant.description}</p>
                  ) : null}
                </div>
              </button>
              <div className="p-3">
                <button
                  type="button"
                  disabled={plant.claimed && !wanted}
                  onClick={() => toggle(plant)}
                  className={`w-full rounded-full px-3 py-2 text-sm ${
                    wanted
                      ? "bg-forest text-paper"
                      : plant.claimed
                        ? "bg-[#efe6dc] text-muted"
                        : "bg-cream text-forest"
                  }`}
                >
                  {wanted ? "Wanted" : plant.claimed ? "Claimed" : "Want a cutting"}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {selected.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <p className="text-sm text-forest">
              {selected.length} plant{selected.length === 1 ? "" : "s"} selected
            </p>
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="rounded-full bg-clay px-4 py-2 text-paper"
            >
              Review & submit
            </button>
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(detail)}
        title={detail?.name ?? "Plant"}
        subtitle={detail?.scientificName || undefined}
        onClose={() => setDetailId(null)}
        wide
        footer={
          detail ? (
            <button
              type="button"
              disabled={detail.claimed && !selected.includes(detail.id)}
              onClick={() => toggle(detail)}
              className={`w-full rounded-full px-4 py-3 ${
                selected.includes(detail.id) ? "bg-forest text-paper" : "bg-clay text-paper"
              }`}
            >
              {selected.includes(detail.id)
                ? "Remove from my list"
                : detail.claimed
                  ? "Claimed"
                  : "Want a cutting"}
            </button>
          ) : null
        }
      >
        {detail ? (
          <div>
            <div className="relative overflow-hidden rounded-2xl bg-[#e7dfd0]">
              {detail.photos[photoIndex] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={detail.photos[photoIndex].url}
                  alt={`${detail.name} photo ${photoIndex + 1}`}
                  className="max-h-[52vh] w-full object-contain"
                />
              ) : (
                <div className="flex h-56 items-center justify-center text-muted">No photos yet</div>
              )}
              {detail.photos.length > 1 ? (
                <>
                  <button
                    type="button"
                    className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-paper/90 px-3 py-2"
                    onClick={() =>
                      setPhotoIndex((i) => (i - 1 + detail.photos.length) % detail.photos.length)
                    }
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-paper/90 px-3 py-2"
                    onClick={() => setPhotoIndex((i) => (i + 1) % detail.photos.length)}
                  >
                    ›
                  </button>
                </>
              ) : null}
            </div>
            {detail.photos.length > 1 ? (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {detail.photos.map((photo, index) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setPhotoIndex(index)}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border ${
                      index === photoIndex ? "border-forest" : "border-line"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
            {detail.description ? <p className="mt-4 text-muted">{detail.description}</p> : null}
            {remainingLabel(detail) ? (
              <p className="mt-2 text-sm text-forest">{remainingLabel(detail)}</p>
            ) : (
              <p className="mt-2 text-sm text-forest">Open requests</p>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={reviewOpen}
        title="Review request"
        onClose={() => setReviewOpen(false)}
        footer={
          <button
            type="button"
            disabled={submitting || !friendName.trim() || selectedPlants.length === 0}
            onClick={submit}
            className="w-full rounded-full bg-forest px-4 py-3 text-paper disabled:opacity-50"
          >
            {submitting ? "Sending…" : "Submit request"}
          </button>
        }
      >
        <label className="block text-sm text-forest">
          Your name
          <input
            value={friendName}
            onChange={(e) => setFriendName(e.target.value)}
            className="mt-1 w-full rounded-2xl border border-line bg-cream px-3 py-2 outline-none"
            required
          />
        </label>
        <label className="mt-3 block text-sm text-forest">
          Note for Sam (optional)
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Pickup timing or a short message"
            className="mt-1 w-full rounded-2xl border border-line bg-cream px-3 py-2 outline-none"
          />
        </label>
        <ul className="mt-4 space-y-2">
          {selectedPlants.map((plant) => (
            <li key={plant.id} className="flex items-center justify-between rounded-2xl bg-cream px-3 py-2">
              <span>{plant.name}</span>
              <button type="button" className="text-sm text-clay" onClick={() => toggle(plant)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        {submitError ? <p className="mt-3 text-sm text-clay">{submitError}</p> : null}
      </Modal>

      <Modal open={Boolean(confirm)} title="Request saved" onClose={() => setConfirm(null)}>
        {confirm ? (
          <div>
            <p>
              Thanks, {confirm.name}. Sam has your request for {confirm.plants.length} plant
              {confirm.plants.length === 1 ? "" : "s"}.
            </p>
            <ul className="mt-3 list-disc pl-5">
              {confirm.plants.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
            {confirm.note ? <p className="mt-3 text-muted">Note: {confirm.note}</p> : null}
            {confirm.rejected.length > 0 ? (
              <p className="mt-3 text-clay">
                {confirm.rejected.join(", ")} {confirm.rejected.length === 1 ? "was" : "were"} just
                claimed, so {confirm.rejected.length === 1 ? "it was" : "they were"} left off. You can
                submit the rest of your picks.
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
