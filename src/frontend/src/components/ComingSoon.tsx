import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { StarGlyph } from "./ascension/ChallengeMarker";

interface Props {
  eyebrow: string;
  title: string;
  lines: string[];
  ocid: string;
}

/** Premium on-brand "coming soon" screen. */
export function ComingSoon({ eyebrow, title, lines, ocid }: Props) {
  return (
    <section
      data-ocid={`${ocid}.page`}
      className="relative flex h-full items-center justify-center overflow-hidden bg-ascension px-6"
    >
      <div aria-hidden="true" className="absolute inset-0 bg-vignette" />
      <div
        aria-hidden="true"
        className="fog-layer absolute -inset-x-1/4 bottom-[-10vh] h-[50vh]"
      />
      <div
        aria-hidden="true"
        className="fog-layer absolute -left-1/4 top-[12vh] h-[30vh] w-[80vw] opacity-70"
      />
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-0 h-[28vh] w-px -translate-x-1/2 bg-gradient-to-b from-transparent to-foreground/60"
      />

      <div className="relative flex max-w-2xl flex-col items-center text-center">
        <StarGlyph className="h-5 w-5 animate-fade-in text-star star-glow" />
        <span className="label-cine mt-8 animate-fade-up text-muted-foreground">
          {eyebrow}
        </span>
        <h1 className="text-cine-title text-silver-fade mt-5 animate-fade-up pb-2 text-6xl [animation-delay:150ms] md:text-8xl">
          {title}
        </h1>
        <div className="mt-8 flex items-center gap-4 animate-fade-up [animation-delay:300ms]">
          <span className="h-px w-10 bg-foreground/25" />
          <span className="rounded-full border border-accent/60 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.24em] text-accent">
            Coming soon
          </span>
          <span className="h-px w-10 bg-foreground/25" />
        </div>
        <div className="mt-8 space-y-2 animate-fade-up [animation-delay:450ms]">
          {lines.map((line) => (
            <p
              key={line}
              className="text-sm leading-relaxed text-muted-foreground md:text-base"
            >
              {line}
            </p>
          ))}
        </div>
        <Link
          to="/"
          data-ocid={`${ocid}.secondary_button`}
          className="label-cine group mt-12 flex h-11 items-center gap-3 rounded-sm border border-foreground/30 px-6 text-[10px] text-foreground outline-none transition-smooth hover:bg-primary hover:text-primary-foreground focus-visible:ring-1 focus-visible:ring-ring animate-fade-up [animation-delay:600ms]"
        >
          <ArrowLeft
            className="h-3.5 w-3.5 transition-smooth group-hover:-translate-x-1"
            strokeWidth={1.25}
          />
          Return to the ascent
        </Link>
      </div>
    </section>
  );
}
