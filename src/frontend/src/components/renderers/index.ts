import { ImageRenderer } from "./ImageRenderer";
import type { FrameRenderer } from "./types";

/** Swap this to change what Layer 1 draws (see ./types.ts). */
export const ACTIVE_RENDERER: FrameRenderer = ImageRenderer;

export type { FrameRenderer, FrameRendererProps } from "./types";
