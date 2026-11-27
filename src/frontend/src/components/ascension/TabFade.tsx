import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

/** Crossfade length (ms) for tab content; inside the 300 to 500 ms brief. */
export const TAB_FADE_MS = 400;

interface TabFadeProps extends HTMLAttributes<HTMLDivElement> {
  /** The tab's content is visible (fades in); false fades out, then hides. */
  active: boolean;
  /** Pointer and focus reach; defaults to `active`. */
  interactive?: boolean;
}

/**
 * Opacity crossfade wrapper for tab interface content. Never put it on a
 * scroll layer: it only wraps content. Inactive content stays mounted but is
 * inert, pointer-transparent and, after the fade, visibility hidden.
 */
export function TabFade({
  active,
  interactive = active,
  className,
  style,
  children,
  ...rest
}: TabFadeProps) {
  return (
    <div
      {...rest}
      inert={!interactive}
      data-active={active}
      className={cn(!interactive && "pointer-events-none", className)}
      style={{
        ...style,
        opacity: active ? 1 : 0,
        visibility: active ? "visible" : "hidden",
        transition: active
          ? `opacity ${TAB_FADE_MS}ms ease-in-out`
          : `opacity ${TAB_FADE_MS}ms ease-in-out, visibility 0s linear ${TAB_FADE_MS}ms`,
      }}
    >
      {children}
    </div>
  );
}
