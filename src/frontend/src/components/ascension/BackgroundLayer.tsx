import { ASCENSION_CONFIG as C } from "../../lib/ascension/config";
import { ACTIVE_RENDERER as Renderer } from "../renderers";

interface Props {
  progress: number;
  frame: number;
}

/**
 * Layer 1 — fixed full-screen aquarium background. It is completely static
 * relative to the viewport: a single cover-fit copy of the artwork (rendered by
 * the active renderer) with no scroll, scene-offset, drawer or overscroll
 * transform, no tiling or mirroring, and no vignette. One uniform scrim keeps
 * cream text legible without darkening the edges.
 */
export function BackgroundLayer({ frame }: Props) {
  return (
    <div
      data-testid="layer-background"
      data-ocid="layer.background.section"
      className="pointer-events-none fixed inset-0 z-0 overflow-clip bg-ascension"
    >
      <Renderer
        progress={frame / (C.frameCount - 1)}
        frame={frame}
        frameCount={C.frameCount}
      />
      <div aria-hidden="true" className="bg-scrim absolute inset-0" />
    </div>
  );
}
