import { PledgeStatus } from "@/backend";
import type { PledgeView } from "@/backend";
import { DemoLabel } from "@/components/shared/DemoLabel";
import { StatusPill } from "@/components/shared/StatusPill";
import { useMarketData } from "@/hooks/useMarketData";
import {
  formatDeadline,
  formatMcTarget,
  getCountdown,
  pad2,
} from "@/lib/format";
import { useEffect, useState } from "react";

interface ChallengeHeaderProps {
  pledge: PledgeView;
}

const UNITS = [
  { key: "days", suffix: "d" },
  { key: "hours", suffix: "h" },
  { key: "minutes", suffix: "m" },
  { key: "seconds", suffix: "s" },
] as const;

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

/** Eyebrow, cinematic title, description, pills and the live countdown. */
export function ChallengeHeader({ pledge }: ChallengeHeaderProps) {
  const isOpen = pledge.status === PledgeStatus.open;
  const immediate = pledge.mcTarget === undefined;
  const liveMc = useMarketData().marketCapUsd;
  // No deadline or countdown until the target market cap is verified reached.
  const locked =
    isOpen &&
    pledge.mcTarget !== undefined &&
    !(liveMc !== null && liveMc >= Number(pledge.mcTarget));
  const now = useNow(isOpen && !locked);
  const countdown = getCountdown(pledge.deadline, now);

  return (
    <header className="animate-fade-up" data-ocid="challenge.header.section">
      <div className="label-cine flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-muted-foreground">
        <span>Challenge · #{pledge.id.toString()}</span>
        <span aria-hidden="true" className="text-foreground/25">
          /
        </span>
        <span className="text-foreground/80">
          {immediate
            ? "Immediate"
            : `${formatMcTarget(pledge.mcTarget)} target`}
        </span>
        {!immediate && <DemoLabel title="Demo market-cap value" />}
      </div>

      <h1 className="text-cine-title text-silver-fade mt-6 break-words pb-2 text-5xl leading-[0.95] md:text-7xl lg:text-8xl">
        {pledge.title}
      </h1>

      {pledge.description && (
        <p className="mt-6 max-w-xl whitespace-pre-line break-words font-body text-base leading-relaxed text-muted-foreground md:text-lg">
          {pledge.description}
        </p>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-2.5">
        <StatusPill status={pledge.status} />
        <span className="status-pill">
          {immediate
            ? "Triggers immediately"
            : `MC ${formatMcTarget(pledge.mcTarget)}`}
        </span>
        {pledge.isDemo && <DemoLabel title="Seeded demo challenge" />}
      </div>

      <section
        className="mt-12"
        aria-label="Deadline countdown"
        data-ocid="challenge.countdown.section"
      >
        <span className="label-cine text-[10px] text-muted-foreground">
          {locked
            ? "Completion window"
            : isOpen
              ? countdown.expired
                ? "Deadline reached"
                : "Time remaining"
              : "Deadline"}
        </span>
        {locked ? (
          <p
            className="mt-3 font-mono text-2xl tabular-nums text-foreground/80 md:text-3xl"
            data-testid="challenge-unlocks-at"
          >
            Unlocks at $
            {Math.round(Number(pledge.mcTarget)).toLocaleString("en-US")} MC
          </p>
        ) : isOpen && !countdown.expired ? (
          <p
            className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-2 font-mono text-4xl tabular-nums text-foreground md:text-5xl"
            aria-live="off"
          >
            {UNITS.map((u) => (
              <span key={u.key} className="whitespace-nowrap">
                {pad2(countdown[u.key])}
                <span className="ml-0.5 text-xl text-muted-foreground md:text-2xl">
                  {u.suffix}
                </span>
              </span>
            ))}
          </p>
        ) : (
          <p className="mt-3 font-mono text-2xl tabular-nums text-foreground/80 md:text-3xl">
            {formatDeadline(pledge.deadline)}
          </p>
        )}
        {!locked && isOpen && !countdown.expired && (
          <p className="mt-2 font-mono text-[11px] text-muted-foreground/80">
            Closes {formatDeadline(pledge.deadline)}
          </p>
        )}
      </section>
    </header>
  );
}
