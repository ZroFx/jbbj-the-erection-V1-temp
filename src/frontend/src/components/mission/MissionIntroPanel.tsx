import { Button } from "@/components/ui/button";
import { goToSection } from "@/lib/ui/spatialNavStore";
import { Play } from "lucide-react";

/**
 * The MISSION explainer panel content: a cinematic 16:9 video placeholder
 * followed by the supplied copy and an EXPLORE THE ERECTION button that glides
 * the shared camera UP to the ERECTION timeline.
 *
 * It owns only its own panel content and styling. The MISSION spatial Area
 * (SpatialPages) positions it one viewport to the LEFT of the landing, so this
 * component mounts no canvas, animation loop, timer or WebGL context and never
 * touches the shared aquarium, keeping the swimmers and camera state intact.
 */
export default function MissionIntroPanel() {
  return (
    <div className="relative mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 pb-24 pt-28 md:px-8 md:pt-32">
      {/* 16:9 video placeholder — a static surface, never a playable player. */}
      <div
        data-ocid="mission.video_placeholder"
        role="img"
        aria-label="The Mission video — coming soon"
        className="relative aspect-video w-full overflow-hidden rounded-3xl border border-primary/40 bg-card/70 shadow-2xl backdrop-blur-sm"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-accent/20 via-card/40 to-background/80"
        />
        <div className="relative flex h-full w-full flex-col items-center justify-center gap-4 px-6 text-center">
          <span
            aria-hidden="true"
            className="flex h-16 w-16 items-center justify-center rounded-full border border-primary/50 bg-background/50 text-primary/80 md:h-20 md:w-20"
          >
            <Play className="h-7 w-7 translate-x-0.5 md:h-9 md:w-9" />
          </span>
          <p className="font-display text-xl font-extrabold uppercase leading-tight tracking-tight text-foreground sm:text-2xl md:text-3xl">
            THE MISSION — COMING SOON
          </p>
        </div>
      </div>

      {/* Supplied copy, in order. */}
      <div className="flex flex-col gap-4">
        <h2
          data-ocid="mission.title"
          className="font-display text-3xl font-extrabold uppercase leading-none tracking-tight text-foreground sm:text-4xl md:text-5xl"
        >
          WELCOME TO THE ERECTION.
        </h2>

        <div className="flex flex-col gap-3 font-body text-base leading-relaxed text-foreground/85 md:text-lg">
          <p>
            Some people invest in crypto.
            <br />
            Others make questionable promises on the internet.
          </p>
          <p>
            Welcome to JBBJ — where market-cap milestones unlock ridiculous
            challenges, questionable decisions, and potentially legendary
            moments.
          </p>
          <p>The higher $JBBJ climbs, the harder things get.</p>
          <p>
            Explore THE ERECTION, discover the challenges, and watch the madness
            unfold.
          </p>
          <p>Everybody has a price.</p>
        </div>

        <p
          data-ocid="mission.tagline"
          className="font-display text-2xl font-extrabold uppercase tracking-tight text-primary sm:text-3xl"
        >
          HOW HARD R U?
        </p>
      </div>

      <div>
        <Button
          type="button"
          data-ocid="mission.explore_button"
          onClick={() => goToSection("erection")}
          className="h-12 rounded-full px-8 font-body text-sm font-semibold uppercase tracking-[0.16em]"
        >
          EXPLORE THE ERECTION
        </Button>
      </div>
    </div>
  );
}
