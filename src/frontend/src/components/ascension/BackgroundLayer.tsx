import { type CSSProperties, useRef } from "react";
import { ASCENSION_CONFIG as C } from "../../lib/ascension/config";
import {
  SCENE_DEPTH,
  useSceneOffset,
  useSceneOverscan,
} from "../../lib/ascension/sceneOffset";
import { ACTIVE_RENDERER as Renderer } from "../renderers";

interface Props {
  progress: number;
  frame: number;
}

/** One viewport-sized copy of the artwork; side copies are mirrored so seams match. */
function Tile({ progress, frame, style, testId }: TileProps) {
  return (
    <div
      data-testid={testId}
      className="absolute inset-y-0 overflow-clip"
      style={style}
    >
      <Renderer progress={progress} frame={frame} frameCount={C.frameCount} />
      <div aria-hidden="true" className="bg-scrim absolute inset-0" />
    </div>
  );
}

interface TileProps extends Props {
  style: CSSProperties;
  testId: string;
}

/**
 * Layer 1 — fixed full-screen background. It never moves vertically; only its
 * frame changes. The chat drawer and the spatial sections slide it sideways by
 * a small depth factor. The artwork keeps its viewport size (never stretched):
 * the wrapper extends past both edges and mirrored copies fill the strips.
 */
export function BackgroundLayer({ progress, frame }: Props) {
  const shiftRef = useRef<HTMLDivElement>(null);
  const overscan = useSceneOverscan(SCENE_DEPTH.background);
  useSceneOffset(shiftRef, SCENE_DEPTH.background);
  return (
    <div
      data-testid="layer-background"
      data-ocid="layer.background.section"
      className="pointer-events-none fixed inset-0 z-0 overflow-clip bg-ascension"
    >
      <div
        ref={shiftRef}
        data-testid="layer-background-shift"
        className="absolute inset-y-0 overflow-clip will-change-transform"
        style={{ left: -overscan, right: -overscan }}
      >
        <Tile
          progress={progress}
          frame={frame}
          testId="background-tile-left"
          style={{
            right: `calc(100% - ${overscan}px)`,
            width: "100vw",
            transform: "scaleX(-1)",
          }}
        />
        <Tile
          progress={progress}
          frame={frame}
          testId="background-tile"
          style={{ left: overscan, right: overscan }}
        />
        <Tile
          progress={progress}
          frame={frame}
          testId="background-tile-right"
          style={{
            left: `calc(100% - ${overscan}px)`,
            width: "100vw",
            transform: "scaleX(-1)",
          }}
        />
        <div aria-hidden="true" className="bg-top-fade absolute inset-0" />
        <div aria-hidden="true" className="bg-top-blur absolute inset-0">
          <div className="bg-top-blur-band bg-top-blur-1" />
          <div className="bg-top-blur-band bg-top-blur-2" />
          <div className="bg-top-blur-band bg-top-blur-3" />
        </div>
        <div
          aria-hidden="true"
          className="absolute inset-y-0 bg-vignette bg-vignette-soft"
          style={{ left: overscan, right: overscan }}
        />
      </div>
    </div>
  );
}
