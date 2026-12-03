export interface ParsedYoutubeUrl {
  videoId: string;
  listId: string | null;
  embedUrl: string;
  normalizedUrl: string;
}

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Parses and normalizes a YouTube URL or 11-char video ID.
 */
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

export interface YoutubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  url: string;
}

/**
 * Recursively walks `ytInitialData` JSON to extract unique `videoRenderer` items.
 */
function collectVideoRenderers(
  node: unknown,
  out: YoutubeSearchResult[],
  seen: Set<string>,
  limit: number
): void {
  if (!node || typeof node !== "object" || out.length >= limit) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      if (out.length >= limit) break;
      collectVideoRenderers(item, out, seen, limit);
    }
    return;
  }

  const rec = node as Record<string, unknown>;
  const vr = rec.videoRenderer as Record<string, unknown> | undefined;
  if (vr && typeof vr === "object") {
    const videoId = typeof vr.videoId === "string" ? vr.videoId : "";
    if (videoId && VIDEO_ID_REGEX.test(videoId) && !seen.has(videoId)) {
      const titleObj = vr.title as
        | { runs?: Array<{ text?: string }>; simpleText?: string }
        | undefined;
      const title =
        titleObj?.runs?.map((r) => r.text ?? "").join("").trim() ||
        titleObj?.simpleText?.trim() ||
        "";

      const ownerObj = vr.ownerText as
        | { runs?: Array<{ text?: string }>; simpleText?: string }
        | undefined;
      const channel =
        ownerObj?.runs?.map((r) => r.text ?? "").join("").trim() ||
        ownerObj?.simpleText?.trim() ||
        "YouTube";

      const lenObj = vr.lengthText as
        | { simpleText?: string; runs?: Array<{ text?: string }> }
        | undefined;
      const duration =
        lenObj?.simpleText?.trim() ||
        lenObj?.runs?.map((r) => r.text ?? "").join("").trim() ||
        "LIVE";

      if (title) {
        seen.add(videoId);
        out.push({
          videoId,
          title,
          channel,
          duration,
          url: `https://www.youtube.com/watch?v=${videoId}`,
        });
      }
    }
    return;
  }

  for (const val of Object.values(rec)) {
    if (out.length >= limit) break;
    if (val && typeof val === "object") {
      collectVideoRenderers(val, out, seen, limit);
    }
  }
}

/**
 * Extracts video search results from YouTube search HTML.
 */
export function parseYoutubeSearchHtml(
  html: string,
  limit = 5
): YoutubeSearchResult[] {
  const maxResults = Math.max(1, Math.min(10, limit));
  const out: YoutubeSearchResult[] = [];
  const seen = new Set<string>();

  const markers = [
    "var ytInitialData = ",
    'window["ytInitialData"] = ',
    "ytInitialData = ",
  ];
  for (const marker of markers) {
    const startIdx = html.indexOf(marker);
    if (startIdx < 0) continue;
    const jsonStart = html.indexOf("{", startIdx + marker.length);
    if (jsonStart < 0) continue;

    // Extract balanced JSON object (respecting string literals)
    let depth = 0;
    let inStr = false;
    let escaped = false;
    let endIdx = -1;
    for (let i = jsonStart; i < html.length; i++) {
      const ch = html[i];
      if (inStr) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inStr = false;
        }
      } else {
        if (ch === '"') inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) {
            endIdx = i;
            break;
          }
        }
      }
    }

    if (endIdx > jsonStart) {
      try {
        const parsed = JSON.parse(html.slice(jsonStart, endIdx + 1));
        collectVideoRenderers(parsed, out, seen, maxResults);
        if (out.length > 0) return out;
      } catch {
        // fall through to regex fallback
      }
    }
  }

  // Fallback regex extraction if JSON wrapper differs
  const fallbackRe =
    /"videoId":"([a-zA-Z0-9_-]{11})"[\s\S]{0,600}?"title":\{"runs":\[\{"text":"([^"\\]*(?:\\.[^"\\]*)*)"/g;
  for (const m of html.matchAll(fallbackRe)) {
    if (out.length >= maxResults) break;
    const videoId = m[1];
    if (seen.has(videoId)) continue;
    seen.add(videoId);
    const title = m[2].replace(/\\"/g, '"').replace(/\\u0026/g, "&");
    out.push({
      videoId,
      title,
      channel: "YouTube",
      duration: "",
      url: `https://www.youtube.com/watch?v=${videoId}`,
    });
  }

  return out;
}

/**
 * Searches YouTube directly for real music/video results without an API key.
 */
export async function searchYoutubeVideos(
  query: string,
  limit = 5
): Promise<YoutubeSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
    },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`YouTube search HTTP ${res.status}`);
  }
  const html = await res.text();
  return parseYoutubeSearchHtml(html, limit);
}
