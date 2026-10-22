import { PledgeStatus } from "@/backend";
import { cn } from "@/lib/utils";

const STATUS: Record<PledgeStatus, { label: string; className: string }> = {
  [PledgeStatus.open]: { label: "Open", className: "status-open" },
  [PledgeStatus.completed]: {
    label: "Completed",
    className: "status-completed",
  },
  [PledgeStatus.expired]: { label: "Expired", className: "status-expired" },
};

interface StatusPillProps {
  status: PledgeStatus;
  className?: string;
}

export function StatusPill({ status, className }: StatusPillProps) {
  const s = STATUS[status];
  return (
    <span
      className={cn("status-pill", s.className, className)}
      data-ocid="pledge.status.pill"
    >
      {s.label}
    </span>
  );
}
