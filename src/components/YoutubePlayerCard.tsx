"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ListMusic,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  Trash2,
  X,
} from "lucide-react";
import { useFocus } from "@/components/FocusProvider";
import { useI18n } from "@/lib/i18n";
import { useScrollbarWidth } from "@/lib/use-scrollbar-width";

type PlayMode = "once" | "repeat_one" | "loop_list" | "shuffle";

const PLAY_MODE_ORDER: PlayMode[] = ["once", "repeat_one", "loop_list", "shuffle"];
const PLAY_MODE_STORAGE_KEY = "fc_youtube_play_mode";

function loadPlayMode(): PlayMode {
  if (typeof window === "undefined") return "once";
  try {
    const raw = window.localStorage.getItem(PLAY_MODE_STORAGE_KEY);
    if (
      raw === "once" ||
      raw === "repeat_one" ||
      raw === "loop_list" ||
      raw === "shuffle"
    ) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return "once";
}

function savePlayMode(mode: PlayMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAY_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

/**
 * Compact YouTube embed player with a saved playlist modal and AI-triggered playback support.
 */
export function YoutubePlayerCard() {
  const { t } = useI18n();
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
  const [playMode, setPlayMode] = useState<PlayMode>("once");
  const [origin, setOrigin] = useState<string>("");
  const [iframeSrcVideoId, setIframeSrcVideoId] = useState<string | null>(null);
  const [iframeInitialAutoplay, setIframeInitialAutoplay] = useState<boolean>(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playlistScrollRef = useRef<HTMLDivElement | null>(null);
  const playlistScrollbarWidth = useScrollbarWidth(playlistScrollRef, modalOpen);
  const iframeReadyRef = useRef<boolean>(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const lastHandledNonceRef = useRef<number>(0);
  const pendingLoadRef = useRef<{ videoId: string; autoplay: boolean } | null>(null);
  const endedHandledRef = useRef<boolean>(false);
  const tracksRef = useRef(youtubeTracks);
  tracksRef.current = youtubeTracks;

  useEffect(() => {
    setPlayMode(loadPlayMode());
    setOrigin(window.location.origin);
  }, []);

  const cyclePlayMode = useCallback(() => {
    setPlayMode((prev) => {
      const next =
        PLAY_MODE_ORDER[(PLAY_MODE_ORDER.indexOf(prev) + 1) % PLAY_MODE_ORDER.length];
      savePlayMode(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!activeYoutubeCommand) return;
    const tracks = tracksRef.current;
    const savedMatch =
      (activeYoutubeCommand.trackId
        ? tracks.find((tr) => tr.id === activeYoutubeCommand.trackId)
        : undefined) ??
      tracks.find((tr) => tr.video_id === activeYoutubeCommand.videoId);

    if (savedMatch || activeYoutubeCommand.trackId) {
      // Track exists in saved playlist: keep current playback mode.
      setSelectedId(savedMatch?.id ?? activeYoutubeCommand.trackId ?? null);
      setOverrideVideo(null);
    } else {
      // Ad-hoc track not in saved playlist: play it and switch mode to play-once.
      setOverrideVideo({
        videoId: activeYoutubeCommand.videoId,
        title: activeYoutubeCommand.title,
        nonce: activeYoutubeCommand.nonce,
      });
      setPlayMode("once");
      savePlayMode("once");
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

  const sendYoutubeCommand = useCallback((func: string, args: unknown[] = []) => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "https://www.youtube.com"
    );
  }, []);

  // Mount the YouTube iframe ONCE with the first available video ID & origin.
  // Keeping a single live iframe avoids browser autoplay blocks when switching
  // tracks automatically in background tabs.
  useEffect(() => {
    if (!iframeSrcVideoId && activeVideoId && origin) {
      setIframeSrcVideoId(activeVideoId);
      setIframeInitialAutoplay(autoplayNonce > 0);
      loadedVideoIdRef.current = activeVideoId;
      lastHandledNonceRef.current = autoplayNonce;
    }
  }, [iframeSrcVideoId, activeVideoId, origin, autoplayNonce]);

  // Switch videos inside the existing iframe via YouTube postMessage API
  useEffect(() => {
    if (!iframeSrcVideoId || !activeVideoId) return;
    if (
      activeVideoId === loadedVideoIdRef.current &&
      autoplayNonce === lastHandledNonceRef.current
    ) {
      return;
    }

    const isSameVideo = activeVideoId === loadedVideoIdRef.current;
    loadedVideoIdRef.current = activeVideoId;
    lastHandledNonceRef.current = autoplayNonce;
    endedHandledRef.current = false;

    if (!iframeReadyRef.current) {
      pendingLoadRef.current = {
        videoId: activeVideoId,
        autoplay: autoplayNonce > 0,
      };
      return;
    }

    if (isSameVideo && autoplayNonce > 0) {
      sendYoutubeCommand("seekTo", [0, true]);
      sendYoutubeCommand("playVideo");
    } else if (autoplayNonce > 0) {
      sendYoutubeCommand("loadVideoById", [activeVideoId]);
    } else {
      sendYoutubeCommand("cueVideoById", [activeVideoId]);
    }
  }, [iframeSrcVideoId, activeVideoId, autoplayNonce, sendYoutubeCommand]);

  const handleIframeLoad = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    iframeReadyRef.current = true;
    win.postMessage(
      JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
      "https://www.youtube.com"
    );
    win.postMessage(
      JSON.stringify({
        event: "command",
        func: "addEventListener",
        args: ["onStateChange"],
      }),
      "https://www.youtube.com"
    );

    if (pendingLoadRef.current) {
      const { videoId, autoplay } = pendingLoadRef.current;
      pendingLoadRef.current = null;
      sendYoutubeCommand(autoplay ? "loadVideoById" : "cueVideoById", [videoId]);
    }
  }, [sendYoutubeCommand]);

  const switchTrackInPlayer = useCallback(
    (trackId: string, videoId: string) => {
      const nextNonce = Date.now();
      loadedVideoIdRef.current = videoId;
      lastHandledNonceRef.current = nextNonce;
      endedHandledRef.current = false;
      setOverrideVideo(null);
      setSelectedId(trackId);
      setAutoplayNonce(nextNonce);
      sendYoutubeCommand("loadVideoById", [videoId]);
    },
    [sendYoutubeCommand]
  );

  const handleVideoEnded = useCallback(() => {
    if (playMode === "once") return;

    if (playMode === "repeat_one") {
      sendYoutubeCommand("seekTo", [0, true]);
      sendYoutubeCommand("playVideo");
      return;
    }

    const tracks = tracksRef.current;
    if (tracks.length === 0) return;

    if (tracks.length === 1) {
      if (overrideVideo) {
        switchTrackInPlayer(tracks[0].id, tracks[0].video_id);
      } else {
        sendYoutubeCommand("seekTo", [0, true]);
        sendYoutubeCommand("playVideo");
      }
      return;
    }

    const currentIdx = overrideVideo
      ? -1
      : tracks.findIndex((tr) => tr.id === activeTrack?.id);

    if (playMode === "loop_list") {
      const nextTrack = tracks[(currentIdx + 1) % tracks.length];
      switchTrackInPlayer(nextTrack.id, nextTrack.video_id);
      return;
    }

    if (playMode === "shuffle") {
      const candidates =
        currentIdx >= 0
          ? tracks.filter((_, idx) => idx !== currentIdx)
          : tracks;
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (pick) {
        switchTrackInPlayer(pick.id, pick.video_id);
      }
    }
  }, [activeTrack?.id, overrideVideo, playMode, sendYoutubeCommand, switchTrackInPlayer]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== "https://www.youtube.com") return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (typeof event.data !== "string") return;
      try {
        const data = JSON.parse(event.data) as {
          event?: string;
          info?: number | { playerState?: number };
        };
        let state: number | undefined;
        if (data.event === "onStateChange" && typeof data.info === "number") {
          state = data.info;
        } else if (
          data.event === "infoDelivery" &&
          typeof data.info === "object" &&
          data.info !== null &&
          typeof data.info.playerState === "number"
        ) {
          state = data.info.playerState;
        }
        if (state === 1) {
          endedHandledRef.current = false;
        } else if (state === 0 && !endedHandledRef.current) {
          endedHandledRef.current = true;
          handleVideoEnded();
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handleVideoEnded]);

  const modeMeta: Record<
    PlayMode,
    { label: string; Icon?: React.ComponentType<{ className?: string }> }
  > = {
    once: { label: t.youtube.modeOnce },
    repeat_one: { label: t.youtube.modeRepeatOne, Icon: Repeat1 },
    loop_list: { label: t.youtube.modeLoopList, Icon: Repeat },
    shuffle: { label: t.youtube.modeShuffle, Icon: Shuffle },
  };
  const ActiveModeIcon = modeMeta[playMode].Icon;
  const activeModeLabel = modeMeta[playMode].label;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setError(null);
    const res = await addYoutubeTrack(urlInput.trim(), titleInput.trim());
    if (!res.ok) {
      setError(res.error ?? t.youtube.invalidLink);
      return;
    }
    setUrlInput("");
    setTitleInput("");
    setShowAdd(false);
  }

  return (
    <>
      <section className="bento-card rounded-lg border border-dark-outline-variant p-4 flex flex-col gap-2">
        <header className="flex items-center justify-between gap-2">
          <h2 className="font-mono text-[11px] uppercase text-dark-outline truncate">
            {t.youtube.title}
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={cyclePlayMode}
              title={activeModeLabel}
              aria-label={activeModeLabel}
              className={`inline-flex items-center justify-center w-6 h-6 rounded border transition-colors ${
                playMode === "once"
                  ? "btn-icon"
                  : "bg-dark-primary/15 border-dark-primary/50 text-dark-primary hover:bg-dark-primary/25"
              }`}
            >
              {ActiveModeIcon ? (
                <ActiveModeIcon className="w-3 h-3" />
              ) : (
                <span className="font-mono text-[10px] leading-none font-semibold">
                  1×
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setModalOpen(true);
                setError(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded btn-secondary text-[11px] transition-colors shrink-0"
            >
              <ListMusic className="w-3 h-3" />
              <span>{t.youtube.playlistBtn}</span>
            </button>
          </div>
        </header>

        {/* Compact Direct YouTube Embed */}
        <div className="relative rounded overflow-hidden border border-dark-outline-variant bg-dark-surface-container-lowest h-52 w-full">
          {iframeSrcVideoId ? (
            <iframe
              ref={iframeRef}
              onLoad={handleIframeLoad}
              src={`https://www.youtube.com/embed/${iframeSrcVideoId}?rel=0&modestbranding=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(
                origin
              )}${iframeInitialAutoplay ? "&autoplay=1" : ""}`}
              title={activeTitle}
              className="block border-0 origin-top-left"
              style={{
                width: "133.333%",
                height: "133.333%",
                transform: "scale(0.75)",
              }}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-dark-outline">
              {t.youtube.emptyVideo}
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
            className="w-full max-w-md rounded-lg bg-dark-surface-container-low border border-dark-outline-variant shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-4 pb-3 border-b border-dark-outline-variant flex items-center justify-between gap-2 shrink-0">
              <div>
                <h2 className="font-headline text-base font-semibold text-dark-on-surface">
                  {t.youtube.modalTitle}
                </h2>
                <p className="font-mono text-[11px] text-dark-outline">
                  {t.youtube.savedChannels(youtubeTracks.length)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdd((v) => !v);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded btn-primary text-xs transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.youtube.addLink}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setShowAdd(false);
                  }}
                  aria-label={t.youtube.closeAria}
                  className="w-8 h-8 rounded btn-icon flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {showAdd && (
              <div className="px-5 pt-3 shrink-0">
                <form
                  onSubmit={handleAdd}
                  className="rounded bg-dark-surface-container border border-dark-outline-variant p-3 flex flex-col gap-2"
                >
                  <input
                    type="text"
                    autoFocus
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder={t.youtube.urlPlaceholder}
                    className="w-full rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 text-xs text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder={t.youtube.titlePlaceholder}
                      className="flex-1 min-w-0 rounded bg-dark-surface-container-lowest border border-dark-outline-variant px-2.5 py-1.5 text-xs text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded btn-primary text-xs shrink-0"
                    >
                      {t.common.save}
                    </button>
                  </div>
                  {error && (
                    <p className="text-[11px] text-red-600 dark:text-red-400">
                      {error}
                    </p>
                  )}
                </form>
              </div>
            )}

            <div
              ref={playlistScrollRef}
              style={
                playlistScrollbarWidth > 0
                  ? { paddingRight: `calc(1.25rem - ${playlistScrollbarWidth}px)` }
                  : undefined
              }
              className="flex-1 min-h-0 overflow-y-auto custom-scroll px-5 py-3 flex flex-col gap-1.5"
            >
              {youtubeTracks.map((track) => {
                const isActive = activeTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    className={`flex items-center justify-between gap-2 rounded px-3 py-2 border text-xs transition-colors ${isActive
                        ? "bg-dark-primary/15 border-dark-primary/50 text-dark-primary"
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
                        aria-label={t.youtube.deleteTrackAria}
                        className="p-1 text-dark-outline hover:text-red-500 dark:hover:text-red-400 shrink-0"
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
