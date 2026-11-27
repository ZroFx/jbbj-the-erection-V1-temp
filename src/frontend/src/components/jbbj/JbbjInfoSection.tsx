import { BarChart3, Info, Repeat2 } from "lucide-react";
import type { ReactNode } from "react";

interface InfoEntry {
  id: string;
  icon: ReactNode;
  title: string;
  description: string;
  /** Optional status chip, e.g. "Coming soon". */
  status?: string;
}

/**
 * Append an entry here to add a card to the section. Copy stays descriptive:
 * no figures and no trading controls until real data sources exist.
 */
const INFO_ENTRIES: readonly InfoEntry[] = [
  {
    id: "about",
    icon: <Info className="h-5 w-5" />,
    title: "About JBBJ",
    description:
      "JBBJ is a playful community token on the Internet Computer. Race to the top, take on challenges and watch the Erection Level rise with the market cap.",
  },
  {
    id: "token_data",
    icon: <BarChart3 className="h-5 w-5" />,
    title: "Token data and on-chain analytics",
    description:
      "A home for JBBJ token facts and the on-chain activity behind them.",
    status: "Coming soon",
  },
  {
    id: "icpswap",
    icon: <Repeat2 className="h-5 w-5" />,
    title: "ICPSwap",
    description: "A planned spot for ICPSwap access for JBBJ.",
    status: "Coming soon",
  },
];

function InfoCard({ entry }: { entry: InfoEntry }) {
  return (
    <article
      data-ocid={`jbbj.info.${entry.id}.card`}
      className="flex flex-col gap-3 rounded-3xl border border-primary/30 bg-card/80 p-5 text-left shadow-2xl backdrop-blur-sm"
    >
      <span
        aria-hidden="true"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-primary"
      >
        {entry.icon}
      </span>
      <h3 className="font-display text-lg leading-tight text-foreground">
        {entry.title}
      </h3>
      <p className="font-body text-sm leading-relaxed text-foreground/80">
        {entry.description}
      </p>
      {entry.status && (
        <span className="mt-auto inline-flex w-fit items-center rounded-full border border-primary/40 px-3 py-1 font-body text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">
          {entry.status}
        </span>
      )}
    </article>
  );
}

/**
 * The lower JBBJ information section: the slot one screen below the title in
 * the vertical world, reached by scrolling down from JBBJ. Mounted with no
 * props; extend it by appending to INFO_ENTRIES.
 */
export function JbbjInfoSection() {
  return (
    <section
      aria-labelledby="jbbj-info-heading"
      data-testid="jbbj-info-section"
      data-ocid="jbbj.info.section"
      className="flex h-full w-full items-center justify-center bg-gradient-to-b from-background/40 via-card/60 to-background/80 px-5 pb-10 pt-20 md:px-8 md:pt-24"
    >
      <div className="flex w-full max-w-5xl flex-col gap-6 md:gap-8">
        <div className="flex flex-col gap-2 text-center">
          <span className="font-body text-[11px] font-semibold uppercase tracking-[0.3em] text-primary">
            Beneath the surface
          </span>
          <h2
            id="jbbj-info-heading"
            className="font-display text-3xl leading-tight text-foreground md:text-5xl"
          >
            The JBBJ deep dive
          </h2>
          <p className="mx-auto max-w-xl font-body text-sm leading-relaxed text-foreground/80 md:text-base">
            Scroll back up to return to the title.
          </p>
        </div>
        <div
          data-ocid="jbbj.info.list"
          className="grid gap-4 md:grid-cols-3 md:gap-6"
        >
          {INFO_ENTRIES.map((entry) => (
            <InfoCard key={entry.id} entry={entry} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default JbbjInfoSection;
