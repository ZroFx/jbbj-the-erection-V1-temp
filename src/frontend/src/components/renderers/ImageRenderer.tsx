import { markImageReady, markSceneReady } from "../../lib/ascension/sceneReady";
import type { FrameRendererProps } from "./types";

/**
 * Temporary static background: a single full-bleed image.
 *
 * This is a drop-in `FrameRenderer` so the future video swap stays a one-line
 * change in `./index.ts`. It accepts the shared frame contract but draws a
 * still frame — no scroll-driven motion — and never transforms the layer root.
 */
export function ImageRenderer(_props: FrameRendererProps) {
  return (
    <div className="absolute inset-0" data-ocid="background.canvas_target">
      <img
        src="/assets/images/home-bg.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        ref={(el) => markImageReady(el, "background")}
        onLoad={(e) => markImageReady(e.currentTarget, "background")}
        onError={() => markSceneReady("background")}
        className="absolute inset-0 h-full w-full select-none object-cover"
      />
    </div>
  );
}
