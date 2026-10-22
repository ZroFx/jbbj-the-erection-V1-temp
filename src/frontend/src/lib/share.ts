/** Sharing helpers: copy link, X intent URL and native share sheet. */

export interface ShareData {
  title: string;
  text: string;
  url: string;
}

/** Turn an app path ("/challenge/3") into an absolute URL. */
export function absoluteUrl(path: string): string {
  return new URL(path, window.location.origin).toString();
}

/** Copy a URL to the clipboard; returns true on success. */
export async function copyLink(url: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const field = document.createElement("textarea");
    field.value = url;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(field);
    return ok;
  } catch {
    return false;
  }
}

/** Build an X (Twitter) post intent URL. */
export function xIntentUrl(text: string, url: string): string {
  const params = new URLSearchParams({ text, url });
  return `https://x.com/intent/tweet?${params.toString()}`;
}

/** Open the X intent in a new window. */
export function shareToX(text: string, url: string): void {
  window.open(xIntentUrl(text, url), "_blank", "noopener,noreferrer");
}

/** Whether the Web Share API is available. */
export function canNativeShare(): boolean {
  return (
    typeof navigator !== "undefined" && typeof navigator.share === "function"
  );
}

/** Open the native share sheet; returns false if unsupported or dismissed. */
export async function nativeShare(data: ShareData): Promise<boolean> {
  if (!canNativeShare()) return false;
  try {
    await navigator.share(data);
    return true;
  } catch {
    return false;
  }
}

/** Default on-brand share copy for a challenge. */
export function challengeShareText(title: string): string {
  return `${title} — HOW HARD R U? Everybody has a price. What's yours?`;
}
