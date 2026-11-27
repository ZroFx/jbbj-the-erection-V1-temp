import { clamp01, heroScale } from "../../lib/ascension/scale";
import { markImageReady, markSceneReady } from "../../lib/ascension/sceneReady";
import { goToSection, useSpatialNavStore } from "../../lib/ui/spatialNavStore";
import { InflatedLogoHover } from "./InflatedLogoHover";
import { PriceChart } from "./PriceChart";
import { TabFade } from "./TabFade";

const TITLE_FULL = "JBBJ: THE ERECTION";

const TITLE_LINKS = [
  { id: "mission", label: "MISSION", ocid: "jbbj.mission.link" },
  { id: "erection", label: "ERECTION", ocid: "jbbj.erection.link" },
] as const;

/**
 * The JBBJ tab: the large animated logo, minimal and uncluttered. It is the
 * default landing tab and crossfades with the other tabs while staying mounted
 * (the aquarium behind it never changes). Beneath the title sit the MISSION and
 * ERECTION links and the glowing market-cap line; the chart reports the
 * "chart" scene-ready flag once its history settles.
 */
export function HeroBranding({ progress }: { progress: number }) {
  const active = useSpatialNavStore((s) => s.mainSection === "jbbj");
  const current = useSpatialNavStore((s) => s.section === "jbbj");
  // Scroll fade: driven per frame, so it carries no CSS transition. It is
  // ignored while the JBBJ tab is shown so the logo stays visible after a race.
  const scrollOpacity = active ? 1 : 1 - clamp01(progress / 0.05);
  const scale = heroScale(progress);
  return (
    <div
      className="pointer-events-none absolute inset-0"
      style={{ opacity: scrollOpacity }}
    >
      {/* Tab crossfade: a one-off state change, so an opacity transition is fine. */}
      <TabFade
        active={active}
        interactive={current}
        data-testid="jbbj-tab"
        data-ocid="jbbj.page"
        className="absolute inset-0"
      >
        <div className="absolute inset-0 flex items-center justify-center px-5 pb-40 pt-12 md:pb-36 md:pt-14">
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
                interactive={current && scrollOpacity > 0}
                imgRef={(el) => markImageReady(el, "hero")}
                onLoad={(img) => markImageReady(img, "hero")}
                onError={() => markSceneReady("hero")}
              />
            </h2>
            <nav
              data-testid="jbbj-content-slot"
              data-ocid="jbbj.content.section"
              aria-label="Jump to MISSION or ERECTION"
              className="mt-2 flex w-full items-center justify-center gap-6 md:mt-3 md:gap-10"
            >
              {TITLE_LINKS.map(({ id, label, ocid }) => (
                <button
                  key={id}
                  type="button"
                  data-ocid={ocid}
                  tabIndex={current ? 0 : -1}
                  onClick={() => goToSection(id)}
                  className={`min-h-11 rounded-full px-4 font-body text-base font-semibold uppercase tracking-[0.18em] text-foreground outline-none transition-[transform,color] duration-200 ease-out hover:scale-[1.08] hover:text-primary focus-visible:scale-[1.08] focus-visible:text-primary focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none motion-reduce:hover:scale-100 md:text-lg ${current && scrollOpacity > 0 ? "pointer-events-auto" : "pointer-events-none"}`}
                >
                  {label}
                </button>
              ))}
            </nav>
            <PriceChart />
          </div>
        </div>
      </TabFade>
    </div>
  );
}
