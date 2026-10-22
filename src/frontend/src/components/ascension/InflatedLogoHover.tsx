import { useMarketData } from "@/hooks/useMarketData";
import { mcToProgress } from "@/lib/ascension/scale";
import { useAscensionStore } from "@/lib/ascension/store";
import { useVisualSettings } from "@/lib/debug/visualSettings";
import { useDialogStore } from "@/lib/ui/dialogStore";
import { goToSection } from "@/lib/ui/spatialNavStore";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  useEffect,
  useRef,
  useState,
} from "react";

type WordId = "jbbj" | "mission" | "erection";

/** Percentage rectangle of the logo box. */
interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}

interface Word {
  id: WordId;
  src: string;
  rect: Rect;
}

const LOGO_SRC = "/assets/images/jbbj-logo.png";
const LOGO_ALT = "JBBJ: THE ERECTION";

/** Word regions measured on the 1915x821 logo (percent of the logo box). */
const WORDS: Word[] = [
  {
    id: "jbbj",
    src: "/assets/images/inflated-jbbj.png",
    rect: { l: 18, t: 6, r: 75, b: 51 },
  },
  {
    id: "mission",
    src: "/assets/images/inflated-mission.png",
    rect: { l: 4, t: 51, r: 45, b: 83 },
  },
  {
    id: "erection",
    src: "/assets/images/inflated-erection.png",
    rect: { l: 45, t: 50, r: 97, b: 84 },
  },
];

const ZONE_LABELS: Record<WordId, string> = {
  jbbj: "Open JBBJ token information",
  mission: "Open the mission",
  erection: "Scroll to JBBJ's live market cap",
};

const FEATHER_X = 1.5;
const FEATHER_Y = 3;

/** Feathered rectangular mask in percent of the (identical) image box. */
function maskFor({ l, t, r, b }: Rect): CSSProperties {
  const image = [
    `linear-gradient(to right, transparent ${l}%, #000 ${l + FEATHER_X}%, #000 ${r - FEATHER_X}%, transparent ${r}%)`,
    `linear-gradient(to bottom, transparent ${t}%, #000 ${t + FEATHER_Y}%, #000 ${b - FEATHER_Y}%, transparent ${b}%)`,
  ].join(", ");
  return {
    maskImage: image,
    WebkitMaskImage: image,
    maskComposite: "intersect",
    WebkitMaskComposite: "source-in",
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
  };
}

interface Props {
  scale: number;
  /** False once the hero has faded out: zones become inert. */
  interactive?: boolean;
  imgRef?: Ref<HTMLImageElement>;
  onLoad?: (img: HTMLImageElement) => void;
  onError?: () => void;
}

/**
 * The hero logo plus three always-mounted inflated word layers that crossfade
 * in over their word on hover. Everything shares one box and one scale, so the
 * overlay never shifts layout and follows the hero's parallax and fade.
 */
export function InflatedLogoHover({
  scale,
  interactive = true,
  imgRef,
  onLoad,
  onError,
}: Props) {
  const hoverEnabled = useVisualSettings((s) => s.logoHoverEnabled);
  const crossfadeMs = useVisualSettings((s) => s.logoCrossfadeMs);
  const openToken = useDialogStore((s) => s.openToken);
  const setTarget = useAscensionStore((s) => s.setTarget);
  const liveMc = useMarketData().marketCapUsd;
  const livingEnabled = useVisualSettings((s) => s.livingLogoEnabled);
  const livingIntensity = useVisualSettings((s) => s.livingLogoIntensity);
  const [hovered, setHovered] = useState<WordId | null>(null);
  const [inView, setInView] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const paused = !inView || !interactive;
  const enabled = hoverEnabled && interactive;
  const current = enabled ? hovered : null;

  useEffect(() => {
    const loaders = WORDS.map(({ src }) => {
      const img = new Image();
      img.src = src;
      img.decode?.().catch(() => undefined);
      return img;
    });
    return () => {
      for (const img of loaders) img.src = "";
    };
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last) setInView(last.isIntersecting);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activate = (id: WordId) => {
    if (!interactive) return;
    if (id === "jbbj") {
      openToken();
    } else if (id === "mission") {
      goToSection("mission");
    } else {
      goToSection("erection");
      if (liveMc !== null) setTarget(mcToProgress(liveMc));
    }
  };

  const enter = (id: WordId) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || e.pointerType === "pen") return;
    setHovered(id);
  };
  const leave = (id: WordId) => () =>
    setHovered((prev) => (prev === id ? null : prev));

  const layerClass = (name: string) =>
    `absolute inset-0 ${livingEnabled ? `living-logo-layer ${name}` : ""}`;

  const transform: CSSProperties = {
    transform: `scale(${scale})`,
    transformOrigin: "center",
  };

  return (
    <div
      ref={rootRef}
      data-testid="living-logo"
      data-living={livingEnabled ? "on" : "off"}
      data-paused={paused ? "true" : "false"}
      className="living-logo relative aspect-[1916/821] w-[min(86vw,44rem,calc(34svh*1916/821))] max-w-full"
      style={{ "--ll-i": livingIntensity } as CSSProperties}
    >
      {WORDS.map(({ src }) => (
        <link key={src} rel="preload" as="image" href={src} />
      ))}
      <div
        data-testid="living-logo-bob"
        data-paused={paused ? "true" : "false"}
        className={layerClass("living-logo-bob")}
      >
        <div
          data-testid="living-logo-rock"
          data-paused={paused ? "true" : "false"}
          className={layerClass("living-logo-rock")}
        >
          <div
            data-testid="living-logo-wobble"
            data-paused={paused ? "true" : "false"}
            className={layerClass("living-logo-wobble")}
          >
            <img
              ref={imgRef}
              data-testid="hero-logo"
              src={LOGO_SRC}
              alt={LOGO_ALT}
              width={1916}
              height={821}
              decoding="async"
              loading="eager"
              fetchPriority="high"
              onLoad={(e) => onLoad?.(e.currentTarget)}
              onError={onError}
              className="hero-scale-group h-auto max-h-[34svh] w-[min(86vw,44rem)] max-w-full object-contain"
              style={transform}
            />
            <div
              data-testid="logo-hover-layer"
              aria-hidden="true"
              className="hero-scale-group pointer-events-none absolute inset-0"
              style={transform}
            >
              {WORDS.map(({ id, src, rect }) => (
                <img
                  key={id}
                  data-testid={`inflated-${id}`}
                  src={src}
                  alt=""
                  aria-hidden="true"
                  width={1916}
                  height={821}
                  decoding="async"
                  loading="eager"
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain will-change-[opacity]"
                  style={{
                    ...maskFor(rect),
                    opacity: current === id ? 1 : 0,
                    transition:
                      enabled && crossfadeMs > 0
                        ? `opacity ${crossfadeMs}ms ease-in-out`
                        : "none",
                  }}
                />
              ))}
            </div>
            <div
              data-testid="logo-zone-layer"
              className="hero-scale-group pointer-events-none absolute inset-0"
              style={transform}
            >
              {WORDS.map(({ id, rect }) => (
                <div
                  key={id}
                  role="button"
                  tabIndex={interactive ? 0 : -1}
                  aria-label={ZONE_LABELS[id]}
                  aria-disabled={interactive ? undefined : true}
                  data-testid={`hover-zone-${id}`}
                  data-ocid={`hero.logo_${id}.canvas_target`}
                  className={`absolute rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${interactive ? "pointer-events-auto cursor-pointer" : "pointer-events-none"}`}
                  style={{
                    left: `${rect.l}%`,
                    top: `${rect.t}%`,
                    width: `${rect.r - rect.l}%`,
                    height: `${rect.b - rect.t}%`,
                  }}
                  onPointerEnter={enter(id)}
                  onPointerLeave={leave(id)}
                  onPointerCancel={leave(id)}
                  onFocus={() => setHovered(id)}
                  onBlur={leave(id)}
                  onClick={() => activate(id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      activate(id);
                    }
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
