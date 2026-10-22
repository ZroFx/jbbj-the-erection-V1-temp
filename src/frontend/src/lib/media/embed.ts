const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;
const VIMEO_ID = /^\d{4,15}$/;

function parseHttpUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/** Whether the string is a plain http(s) URL that is safe to link to. */
export function isHttpUrl(raw: string): boolean {
  return parseHttpUrl(raw) !== null;
}

/**
 * Safe embed URL for YouTube (watch, youtu.be, shorts, embed) and Vimeo links,
 * or null when the link is not a recognised video host.
 */
export function getEmbedUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const url = parseHttpUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const parts = url.pathname.split("/").filter(Boolean);

  let youtubeId: string | null = null;
  if (host === "youtu.be") {
    youtubeId = parts[0] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (parts[0] === "watch") youtubeId = url.searchParams.get("v");
    else if (
      parts[0] === "shorts" ||
      parts[0] === "embed" ||
      parts[0] === "live"
    )
      youtubeId = parts[1] ?? null;
  }
  if (youtubeId) {
    return YOUTUBE_ID.test(youtubeId)
      ? `https://www.youtube.com/embed/${youtubeId}`
      : null;
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = [...parts].reverse().find((p) => VIMEO_ID.test(p));
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  return null;
}

export type UrlMediaClass = "image" | "video" | "other";

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv|ogg)$/i;

/** Classifies a URL as image, video or other by its file extension. */
export function classifyUrl(raw: string | null | undefined): UrlMediaClass {
  if (!raw) return "other";
  const url = parseHttpUrl(raw);
  const path = url ? url.pathname : raw.split(/[?#]/)[0];
  if (IMAGE_EXT.test(path)) return "image";
  if (VIDEO_EXT.test(path)) return "video";
  return "other";
}
