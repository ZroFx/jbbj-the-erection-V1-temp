import { ActivityKind } from "@/backend";
import type { ActivityView } from "@/backend";
import { DemoLabel } from "@/components/shared/DemoLabel";
import { formatClockTime, formatJbbj, formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";

interface ActivityHistoryProps {
  activity: ActivityView[];
}

const VERB: Record<ActivityKind, string> = {
  [ActivityKind.created]: "created the pledge",
  [ActivityKind.contributed]: "added to THE LOAD",
  [ActivityKind.completed]: "marked it complete",
};

/** Vertical hairline rail of pledge events; completion is the star node. */
export function ActivityHistory({ activity }: ActivityHistoryProps) {
  const events = [...activity].sort((a, b) =>
    a.timestamp === b.timestamp ? 0 : a.timestamp > b.timestamp ? -1 : 1,
  );

  return (
    <section aria-label="Activity" data-ocid="challenge.activity.section">
      <span className="label-cine text-[10px] text-muted-foreground">
        Activity
      </span>
      {events.length === 0 ? (
        <p
          className="mt-4 text-sm text-muted-foreground"
          data-ocid="challenge.activity.empty_state"
        >
          Nothing has happened yet.
        </p>
      ) : (
        <ol className="timeline-rail mt-5 flex flex-col gap-7">
          {events.map((e, i) => (
            <li
              key={`${e.kind}-${e.timestamp.toString()}-${e.actorId.toText()}`}
              className="relative"
              data-ocid={`challenge.activity.item.${i + 1}`}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "timeline-node",
                  e.kind === ActivityKind.completed && "timeline-node-star",
                )}
              />
              <time
                className={cn(
                  "block font-mono text-[11px] tabular-nums",
                  e.kind === ActivityKind.completed
                    ? "text-accent"
                    : "text-muted-foreground",
                )}
                title={formatRelativeTime(e.timestamp)}
              >
                {formatClockTime(e.timestamp)} ·{" "}
                {formatRelativeTime(e.timestamp)}
              </time>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-foreground/80">
                {e.actorUsername ? (
                  <Link
                    to="/u/$username"
                    params={{ username: e.actorUsername }}
                    className="text-foreground outline-none transition-smooth hover:text-accent focus-visible:underline"
                  >
                    @{e.actorUsername}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Someone</span>
                )}
                <span>{VERB[e.kind]}</span>
                {e.amount !== undefined && (
                  <>
                    <span className="font-mono tabular-nums text-accent">
                      {e.kind === ActivityKind.contributed ? "+" : ""}
                      {formatJbbj(e.amount, true)}
                    </span>
                    <DemoLabel />
                  </>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
