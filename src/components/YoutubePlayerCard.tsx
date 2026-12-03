"use client";

import React, { useEffect, useState } from "react";
import { ListMusic, Play, Plus, Trash2, X } from "lucide-react";
import { useFocus } from "@/components/FocusProvider";

/**
 * Compact YouTube embed player with a saved playlist modal and AI-triggered playback support.
 */
export function YoutubePlayerCard() {
  const {
    youtubeTracks,
    addYoutubeTrack,
    deleteYoutubeTrack,
    activeYoutubeCommand,
  } = useFocus();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [overrideVideo, setOverrideVideo] = useState<{
    videoId: string;
    title: string;
    nonce: number;
  } | null>(null);
  const [autoplayNonce, setAutoplayNonce] = useState<number>(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeYoutubeCommand) return;
    if (activeYoutubeCommand.trackId) {
      setSelectedId(activeYoutubeCommand.trackId);
      setOverrideVideo(null);
    } else {
      setOverrideVideo({
        videoId: activeYoutubeCommand.videoId,
        title: activeYoutubeCommand.title,
        nonce: activeYoutubeCommand.nonce,
      });
    }
    if (activeYoutubeCommand.autoplay) {
      setAutoplayNonce(activeYoutubeCommand.nonce);
    }
  }, [activeYoutubeCommand]);

  useEffect(() => {
    if (
      youtubeTracks.length > 0 &&
      (!selectedId || !youtubeTracks.some((t) => t.id === selectedId))
    ) {
      setSelectedId(youtubeTracks[0].id);
    }
  }, [youtubeTracks, selectedId]);

  useEffect(() => {
    if (!modalOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModalOpen(false);
        setShowAdd(false);
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [modalOpen]);

  const activeTrack =
    youtubeTracks.find((t) => t.id === selectedId) ?? youtubeTracks[0] ?? null;
  const activeVideoId = overrideVideo?.videoId ?? activeTrack?.video_id ?? null;
  const activeTitle = overrideVideo?.title ?? activeTrack?.title ?? "";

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
    <>
      <section className="rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-4 flex flex-col gap-2">
        <header className="flex items-center justify-between gap-2">
          <h2 className="font-mono text-[11px] uppercase text-dark-outline truncate">
            ÂM NHẠC • YOUTUBE
          </h2>
          <button
            type="button"
            onClick={() => {
              setModalOpen(true);
              setError(null);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-dark-surface-container border border-dark-outline-variant text-[11px] text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary transition-colors shrink-0"
          >
            <ListMusic className="w-3 h-3" />
            <span>Danh sách</span>
          </button>
        </header>

        {/* Compact Direct YouTube Embed */}
        <div className="relative rounded overflow-hidden border border-dark-outline-variant bg-dark-surface-container-lowest h-32 w-full">
          {activeVideoId ? (
            <iframe
              key={`${activeVideoId}-${autoplayNonce}`}
              src={`https://www.youtube.com/embed/${activeVideoId}?rel=0${
                autoplayNonce ? "&autoplay=1" : ""
              }`}
              title={activeTitle}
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
      </section>

      {/* Playlist Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setModalOpen(false);
            setShowAdd(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-lg bg-dark-surface-container-low border border-dark-outline-variant p-5 shadow-2xl flex flex-col gap-3 max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-base font-semibold text-dark-on-surface">
                  Danh sách nhạc YouTube
                </h2>
                <p className="font-mono text-[11px] text-dark-outline">
                  {youtubeTracks.length} kênh đã lưu
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdd((v) => !v);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-dark-primary text-dark-on-primary text-xs font-medium hover:bg-dark-secondary transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setShowAdd(false);
                  }}
                  aria-label="Đóng danh sách nhạc"
                  className="w-8 h-8 rounded bg-dark-surface-container border border-dark-outline-variant flex items-center justify-center text-dark-on-surface-variant hover:border-dark-primary hover:text-dark-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {showAdd && (
              <form
                onSubmit={handleAdd}
                className="rounded bg-dark-surface-container border border-dark-outline-variant p-3 flex flex-col gap-2"
              >
                <input
                  type="text"
                  autoFocus
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Dán link YouTube (watch, youtu.be, live)..."
                  className="w-full rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 text-xs text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="Tên gợi nhớ (tùy chọn)..."
                    className="flex-1 min-w-0 rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 text-xs text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-dark-primary text-dark-on-primary text-xs font-medium hover:bg-dark-secondary shrink-0"
                  >
                    Lưu
                  </button>
                </div>
                {error && <p className="text-[11px] text-red-400">{error}</p>}
              </form>
            )}

            <div className="flex flex-col gap-1.5 overflow-y-auto custom-scroll pr-0.5">
              {youtubeTracks.map((track) => {
                const isActive = activeTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    className={`flex items-center justify-between gap-2 rounded px-3 py-2 border text-xs transition-colors ${
                      isActive
                        ? "bg-dark-surface-container-high border-dark-primary text-dark-primary"
                        : "bg-dark-surface-container border-dark-outline-variant text-dark-on-surface hover:border-dark-outline"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(track.id);
                        setOverrideVideo(null);
                        setAutoplayNonce(Date.now());
                        setModalOpen(false);
                        setShowAdd(false);
                      }}
                      className="inline-flex items-center gap-2 truncate flex-1 text-left"
                      title={track.title}
                    >
                      <Play className="w-3 h-3 shrink-0" />
                      <span className="truncate">{track.title}</span>
                    </button>
                    {youtubeTracks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => deleteYoutubeTrack(track.id)}
                        aria-label="Xóa kênh nhạc"
                        className="p-1 text-dark-outline hover:text-red-400 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
