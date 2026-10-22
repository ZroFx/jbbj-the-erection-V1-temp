import { ChevronUp } from "lucide-react";
import { clamp01, heroScale } from "../../lib/ascension/scale";
import { markImageReady, markSceneReady } from "../../lib/ascension/sceneReady";
import { InflatedLogoHover } from "./InflatedLogoHover";
import { PriceChart } from "./PriceChart";

const TITLE_FULL = "JBBJ: THE ERECTION";

/** Hero branding at $0 — centered in the viewport, fades out as the ascent begins. */
export function HeroBranding({ progress }: { progress: number }) {
  const heroOpacity = 1 - clamp01(progress / 0.05);
  const scale = heroScale(progress);
  const cueOpacity = 1 - clamp01(progress / 0.015);
  return (
    <div
      className="pointer-events-none absolute inset-0"
      style={{ opacity: heroOpacity }}
    >
      <div className="absolute inset-0 flex items-center justify-center px-5 pt-12 md:pt-14">
        <div
          data-testid="hero-group"
          className="relative flex max-w-full flex-col items-center text-center"
        >
          <h2
            data-testid="hero-title"
            aria-label={TITLE_FULL}
            className="m-0 flex justify-center motion-safe:animate-fade-up"
          >
            <InflatedLogoHover
              scale={scale}
              interactive={heroOpacity > 0}
              imgRef={(el) => markImageReady(el, "hero")}
              onLoad={(img) => markImageReady(img, "hero")}
              onError={() => markSceneReady("hero")}
            />
          </h2>
          <PriceChart />
        </div>
      </div>
      <div
        className="absolute inset-x-0 flex justify-center"
        style={{
          bottom: "max(4vh, calc(env(safe-area-inset-bottom, 0px) + 1rem))",
        }}
      >
        <div
          data-testid="ascend-cue"
          className="flex shrink-0 animate-fade-in flex-col items-center gap-1.5 [animation-delay:700ms]"
          style={{ opacity: cueOpacity }}
        >
          <ChevronUp className="h-4 w-4 text-foreground/70" strokeWidth={1.5} />
          <span className="label-cine text-[10px] text-foreground/70">
            Scroll up to ascend
          </span>
        </div>
      </div>
    </div>
  );
}
