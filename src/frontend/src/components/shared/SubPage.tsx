import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface SubPageProps {
  children: ReactNode;
  ocid: string;
  className?: string;
}

/**
 * Scrollable cinematic shell for sub-pages. The Layout root is a fixed
 * h-dvh viewport, so sub-pages own their own scroll container.
 */
export function SubPage({ children, ocid, className }: SubPageProps) {
  return (
    <div
      data-ocid={`${ocid}.page`}
      className="relative h-full overflow-y-auto overscroll-contain bg-ascension"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-vignette"
      />
      <div
        aria-hidden="true"
        className="fog-layer pointer-events-none fixed -left-1/4 top-[8vh] h-[40vh] w-[90vw] opacity-60"
      />
      <div
        className={cn(
          "relative mx-auto w-full max-w-6xl px-5 pb-24 pt-28 md:px-8 md:pt-32",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

interface SubPageHeadingProps {
  eyebrow: ReactNode;
  title: string;
  children?: ReactNode;
}

export function SubPageHeading({
  eyebrow,
  title,
  children,
}: SubPageHeadingProps) {
  return (
    <header className="animate-fade-up">
      <div className="label-cine flex flex-wrap items-center gap-3 text-muted-foreground">
        {eyebrow}
      </div>
      <h1 className="text-cine-title text-silver-fade mt-5 break-words pb-2 text-5xl md:text-7xl">
        {title}
      </h1>
      {children}
    </header>
  );
}
