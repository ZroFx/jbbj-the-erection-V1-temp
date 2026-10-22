import type { ContributionView, PledgeView } from "@/backend";
import { Avatar } from "@/components/shared/Avatar";
import { DemoLabel } from "@/components/shared/DemoLabel";
import { ShareActions } from "@/components/shared/ShareActions";
import { formatJbbj, formatRelativeTime } from "@/lib/format";
import { challengeShareText } from "@/lib/share";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

interface LoadPanelProps {
  pledge: PledgeView;
  contributions: ContributionView[];
  actions: ReactNode;
}

const STACK_MAX = 6;

/** Glass side panel: THE LOAD total, contributors, actions and sharing. */
export function LoadPanel({ pledge, contributions, actions }: LoadPanelProps) {
  const sorted = [...contributions].sort((a, b) =>
    a.timestamp === b.timestamp ? 0 : a.timestamp > b.timestamp ? -1 : 1,
  );
  const names = Array.from(
    new Set(sorted.map((c) => c.contributorUsername ?? "anon")),
  );
  const extra = names.length - STACK_MAX;

  return (
    <section
      className="glass-panel rounded-sm p-6"
      aria-label="THE LOAD"
      data-ocid="challenge.load.panel"
    >
      <span className="label-cine text-[10px] text-muted-foreground">
        The Load
      </span>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="font-mono text-4xl tabular-nums text-foreground md:text-5xl">
          {formatJbbj(pledge.poolTotal)}
        </span>
        <span className="font-mono text-xs tracking-widest text-muted-foreground">
          JBBJ
        </span>
        <DemoLabel />
      </div>
      <p className="mt-2 font-mono text-[11px] text-muted-foreground/80">
        Seeded {formatJbbj(pledge.initialPool)} ·{" "}
        {pledge.contributorCount.toString()} contributor
        {pledge.contributorCount === 1n ? "" : "s"}
      </p>

      <div className="hairline-divider my-6" />

      <span className="label-cine text-[10px] text-muted-foreground">
        Contributors
      </span>
      {names.length === 0 ? (
        <p
          className="mt-3 text-sm text-muted-foreground"
          data-ocid="challenge.contributors.empty_state"
        >
          No one has added to THE LOAD yet. Be the first.
        </p>
      ) : (
        <>
          <div className="mt-3 flex items-center -space-x-2">
            {names.slice(0, STACK_MAX).map((n) => (
              <Avatar key={n} name={n} size="md" quiet />
            ))}
            {extra > 0 && (
              <span className="avatar-ring-quiet relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-card font-mono text-xs text-foreground/80">
                +{extra}
              </span>
            )}
          </div>
          <ul
            className="mt-5 flex max-h-64 flex-col overflow-y-auto overscroll-contain pr-1"
            data-ocid="challenge.contributors.list"
          >
            {sorted.map((c, i) => (
              <li
                key={c.id.toString()}
                data-ocid={`challenge.contributors.item.${i + 1}`}
                className="flex items-center justify-between gap-3 border-b border-foreground/[0.07] py-2.5 last:border-0"
              >
                <div className="min-w-0">
                  {c.contributorUsername ? (
                    <Link
                      to="/u/$username"
                      params={{ username: c.contributorUsername }}
                      className="block truncate text-sm text-foreground/85 outline-none transition-smooth hover:text-foreground focus-visible:underline"
                    >
                      @{c.contributorUsername}
                    </Link>
                  ) : (
                    <span className="block truncate text-sm text-muted-foreground">
                      Anonymous
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-muted-foreground/70">
                    {formatRelativeTime(c.timestamp)}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-sm tabular-nums text-accent">
                  +{formatJbbj(c.amount)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-6 flex flex-col gap-3">{actions}</div>

      <div className="hairline-divider my-6" />

      <span className="label-cine text-[10px] text-muted-foreground">
        Share
      </span>
      <ShareActions
        className="mt-3"
        path={`/challenge/${pledge.id.toString()}`}
        title={pledge.title}
        text={challengeShareText(pledge.title)}
        ocidPrefix="challenge.share"
      />
    </section>
  );
}
