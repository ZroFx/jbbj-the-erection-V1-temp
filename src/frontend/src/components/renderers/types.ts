import type { ComponentType } from "react";

/**
 * Layer 1 renderer contract.
 *
 * A renderer receives the shared progress and the derived frame index and is
 * responsible ONLY for drawing that frame. It must never move or parallax.
 *
 * To replace the placeholder with a scroll-scrubbed video or image sequence:
 *   1. Create e.g. `VideoRenderer.tsx` implementing `FrameRendererProps`
 *      (video: set `video.currentTime = (frame / (frameCount - 1)) * duration`;
 *       image sequence: draw `frames[frame]` onto a canvas).
 *   2. Point `ACTIVE_RENDERER` in `./index.ts` at it.
 * No other layer needs to change.
 */
export interface FrameRendererProps {
  progress: number;
  frame: number;
  frameCount: number;
}

export type FrameRenderer = ComponentType<FrameRendererProps>;
