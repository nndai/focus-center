"use client";

import React, { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";

export function YoutubePlayerCard() {
  const { youtubeTracks, addYoutubeTrack, deleteYoutubeTrack } = useFocus();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (
      youtubeTracks.length > 0 &&
      (!selectedId || !youtubeTracks.some((t) => t.id === selectedId))
    ) {
      setSelectedId(youtubeTracks[0].id);
    }
  }, [youtubeTracks, selectedId]);

  const activeTrack =
    youtubeTracks.find((t) => t.id === selectedId) ?? youtubeTracks[0] ?? null;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setError(null);
    const res = await addYoutubeTrack(urlInput.trim(), titleInput.trim());
    if (!res.ok) {
      setError(res.error ?? "Link không hợp lệ.");
      return;
    }
    setUrlInput("");
    setTitleInput("");
    setShowAdd(false);
  }

  return (
    <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5 flex flex-col justify-between gap-2.5">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-mono text-[11px] uppercase text-dark-outline">
          ÂM NHẠC • YOUTUBE
        </h2>
        <button
          type="button"
          onClick={() => {
            setShowAdd((v) => !v);
            setError(null);
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-dark-surface-container border border-dark-outline-variant text-[11px] text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary transition-colors"
        >
          <Plus className="w-3 h-3" />
          <span>Thêm link</span>
        </button>
      </header>

      {/* Direct YouTube Embed */}
      <div className="relative rounded overflow-hidden border border-dark-outline-variant bg-dark-surface-container-lowest aspect-video max-h-40 w-full">
        {activeTrack ? (
          <iframe
            key={activeTrack.video_id}
            src={`https://www.youtube.com/embed/${activeTrack.video_id}?rel=0`}
            title={activeTrack.title}
            className="w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-dark-outline">
            Chưa có video YouTube nào
          </div>
        )}
      </div>

      {/* Add URL Form */}
      {showAdd && (
        <form onSubmit={handleAdd} className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Dán link YouTube (watch, youtu.be, live)..."
              className="flex-1 min-w-0 rounded bg-dark-surface-container border border-dark-outline-variant px-2 py-1 text-xs text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded bg-dark-primary text-dark-on-primary text-xs font-medium hover:bg-dark-secondary shrink-0"
            >
              Thêm
            </button>
          </div>
          <input
            type="text"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="Tên gợi nhớ (tùy chọn)..."
            className="rounded bg-dark-surface-container border border-dark-outline-variant px-2 py-1 text-xs text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
          {error && <p className="text-[11px] text-red-400">{error}</p>}
        </form>
      )}

      {/* Saved Playlist Quick Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll pb-0.5">
        {youtubeTracks.map((track) => {
          const isActive = activeTrack?.id === track.id;
          return (
            <div
              key={track.id}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 border text-[11px] shrink-0 transition-colors ${
                isActive
                  ? "bg-dark-surface-container-high border-dark-primary text-dark-primary"
                  : "bg-dark-surface-container border-dark-outline-variant text-dark-on-surface-variant hover:border-dark-outline"
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedId(track.id)}
                className="truncate max-w-[135px] text-left"
                title={track.title}
              >
                {track.title}
              </button>
              {youtubeTracks.length > 1 && (
                <button
                  type="button"
                  onClick={() => deleteYoutubeTrack(track.id)}
                  aria-label="Xóa kênh nhạc"
                  className="text-dark-outline hover:text-red-400"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
