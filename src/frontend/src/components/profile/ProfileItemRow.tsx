import type { PledgeStatus } from "@/backend";
import { StatusPill } from "@/components/shared/StatusPill";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

interface ProfileItemRowProps {
  ocid: string;
  pledgeId: bigint;
  title: string;
  meta: string;
  status?: PledgeStatus;
  value?: ReactNode;
}

/** A single linked row pointing at /challenge/$id. */
export function ProfileItemRow({
  ocid,
  pledgeId,
  title,
  meta,
  status,
  value,
}: ProfileItemRowProps) {
  return (
    <li>
      <Link
        to="/challenge/$id"
        params={{ id: pledgeId.toString() }}
        data-ocid={ocid}
        className="group flex items-center gap-4 border-b border-foreground/10 py-4 outline-none transition-smooth hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.04] focus-visible:ring-1 focus-visible:ring-ring md:px-3"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="truncate text-base text-foreground transition-smooth group-hover:text-line">
            {title}
          </span>
          <span className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {status !== undefined && <StatusPill status={status} />}
            <span className="font-mono tracking-wide">{meta}</span>
          </span>
        </div>
        {value !== undefined && (
          <span className="shrink-0 text-right font-mono text-sm tabular-nums text-foreground/85">
            {value}
          </span>
        )}
        <ArrowUpRight
          aria-hidden="true"
          strokeWidth={1.25}
          className="h-4 w-4 shrink-0 text-muted-foreground transition-smooth group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground"
        />
      </Link>
    </li>
  );
}
