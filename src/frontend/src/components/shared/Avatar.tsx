import type { ExternalBlob } from "@/backend";
import { initialsFor } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useState } from "react";

const SIZES = {
  xs: "h-6 w-6 text-[9px]",
  sm: "h-8 w-8 text-[10px]",
  md: "h-10 w-10 text-xs",
  lg: "h-16 w-16 text-base",
  xl: "h-24 w-24 text-xl",
} as const;

export type AvatarSize = keyof typeof SIZES;

interface AvatarProps {
  blob?: ExternalBlob;
  /** Explicit URL (e.g. local preview before upload) — wins over `blob`. */
  src?: string;
  name: string;
  size?: AvatarSize;
  quiet?: boolean;
  className?: string;
}

/** Circular avatar from an ExternalBlob with an initials fallback. */
export function Avatar({
  blob,
  src,
  name,
  size = "md",
  quiet = false,
  className,
}: AvatarProps) {
  const url = src ?? blob?.getDirectURL();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = !!url && failedUrl !== url;

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-card font-mono uppercase tracking-wider text-foreground/80",
        quiet ? "avatar-ring-quiet" : "avatar-ring",
        SIZES[size],
        className,
      )}
    >
      {showImage ? (
        <img
          src={url}
          alt={name}
          loading="lazy"
          className="h-full w-full rounded-full object-cover"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <span aria-label={name}>{initialsFor(name)}</span>
      )}
    </span>
  );
}
