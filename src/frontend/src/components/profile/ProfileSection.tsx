import type { ReactNode } from "react";

interface ProfileSectionProps {
  ocid: string;
  index: string;
  title: string;
  count?: number;
  aside?: ReactNode;
  emptyTitle: string;
  emptyLine: string;
  isEmpty: boolean;
  children: ReactNode;
}

/** Numbered, hairline-separated profile section with an elegant empty state. */
export function ProfileSection({
  ocid,
  index,
  title,
  count,
  aside,
  emptyTitle,
  emptyLine,
  isEmpty,
  children,
}: ProfileSectionProps) {
  return (
    <section
      data-ocid={`${ocid}.section`}
      aria-labelledby={`${ocid}-title`}
      className="animate-fade-up grid gap-6 border-t border-foreground/10 py-10 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] md:gap-12"
    >
      <header className="flex flex-col gap-3">
        <span className="font-mono text-[10px] tracking-[0.3em] text-muted-foreground/70">
          {index}
        </span>
        <h2
          id={`${ocid}-title`}
          className="font-display text-3xl italic leading-none text-foreground"
        >
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {count !== undefined && (
            <span className="label-cine text-[10px] text-muted-foreground">
              {count} {count === 1 ? "entry" : "entries"}
            </span>
          )}
          {aside}
        </div>
      </header>

      {isEmpty ? (
        <div
          data-ocid={`${ocid}.empty_state`}
          className="flex min-h-32 flex-col justify-center gap-2 rounded-sm border border-dashed border-foreground/10 px-6 py-8"
        >
          <span
            aria-hidden="true"
            className="block h-px w-10 bg-foreground/60"
          />
          <p className="mt-3 font-display text-xl italic text-foreground/80">
            {emptyTitle}
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {emptyLine}
          </p>
        </div>
      ) : (
        <div className="min-w-0">{children}</div>
      )}
    </section>
  );
}
