export interface ParsedYoutubeUrl {
  videoId: string;
  listId: string | null;
  embedUrl: string;
  normalizedUrl: string;
}

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export function parseYoutubeUrl(input: string): ParsedYoutubeUrl | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return {
      videoId: trimmed,
      listId: null,
      embedUrl: `https://www.youtube.com/embed/${trimmed}?rel=0`,
      normalizedUrl: `https://www.youtube.com/watch?v=${trimmed}`,
    };
  }

  let url: URL;
  try {
    url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  let videoId: string | null = null;
  const listId = url.searchParams.get("list");

  if (host === "youtu.be") {
    const seg = url.pathname.split("/").filter(Boolean)[0];
    if (seg && VIDEO_ID_REGEX.test(seg)) videoId = seg;
  } else if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com"
  ) {
    const vParam = url.searchParams.get("v");
    if (vParam && VIDEO_ID_REGEX.test(vParam)) {
      videoId = vParam;
    } else {
      const parts = url.pathname.split("/").filter(Boolean);
      // /live/ID, /shorts/ID, /embed/ID
      if (
        parts.length >= 2 &&
        ["live", "shorts", "embed"].includes(parts[0]) &&
        VIDEO_ID_REGEX.test(parts[1])
      ) {
        videoId = parts[1];
      }
    }
  }

  if (!videoId) return null;

  const embedUrl = listId
    ? `https://www.youtube.com/embed/${videoId}?list=${encodeURIComponent(listId)}&rel=0`
    : `https://www.youtube.com/embed/${videoId}?rel=0`;

  return {
    videoId,
    listId,
    embedUrl,
    normalizedUrl: `https://www.youtube.com/watch?v=${videoId}${listId ? `&list=${listId}` : ""}`,
  };
}
