import { type Notification, NotificationKind } from "@/backend";
import { formatRelativeTime } from "@/lib/format";
import { NOTIFICATION_KIND_LABELS } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import {
  Check,
  Droplets,
  Eye,
  Flame,
  Gavel,
  Hourglass,
  type LucideIcon,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";

const KIND_ICONS: Record<NotificationKind, LucideIcon> = {
  [NotificationKind.contributionReceived]: Droplets,
  [NotificationKind.bountyAccepted]: Flame,
  [NotificationKind.climaxReached]: Sparkles,
  [NotificationKind.deadlineSoon]: Hourglass,
  [NotificationKind.proofSubmitted]: Upload,
  [NotificationKind.inspectionOpened]: Eye,
  [NotificationKind.verificationResult]: ShieldCheck,
  [NotificationKind.disputeFiled]: Gavel,
  [NotificationKind.disputeResolved]: Scale,
  [NotificationKind.claimAvailable]: Droplets,
  [NotificationKind.moderationAction]: ShieldAlert,
};

/** Accent tone per kind — climactic moments glow, admin actions stay sober. */
const KIND_TONE: Partial<Record<NotificationKind, string>> = {
  [NotificationKind.climaxReached]: "text-accent",
  [NotificationKind.claimAvailable]: "text-accent",
  [NotificationKind.bountyAccepted]: "text-accent",
  [NotificationKind.deadlineSoon]: "text-destructive",
  [NotificationKind.moderationAction]: "text-destructive",
};

interface NotificationRowProps {
  notification: Notification;
  index: number;
  onMarkRead: (id: bigint) => void;
  markPending: boolean;
}

export function NotificationRow({
  notification: n,
  index,
  onMarkRead,
  markPending,
}: NotificationRowProps) {
  const Icon = KIND_ICONS[n.kind] ?? Sparkles;
  const tone = KIND_TONE[n.kind] ?? "text-foreground/70";

  const handleOpen = () => {
    if (!n.read) onMarkRead(n.id);
  };

  return (
    <li
      data-ocid={`notifications.item.${index}`}
      className={cn(
        "notif-row group items-start",
        !n.read && "notif-row-unread",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-foreground/10 bg-background/40",
          tone,
        )}
      >
        <Icon className="h-4 w-4" strokeWidth={1.5} />
      </span>

      <button
        type="button"
        onClick={handleOpen}
        data-ocid={`notifications.link.${index}`}
        className="min-w-0 flex-1 rounded-[2px] text-left outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className={cn("label-cine text-[10px]", tone)}>
            {NOTIFICATION_KIND_LABELS[n.kind]}
          </span>
          <span className="font-mono text-[11px] text-muted-foreground">
            {formatRelativeTime(n.createdAt)}
          </span>
          {!n.read && <span className="sr-only">Unread</span>}
        </div>
        <p
          className={cn(
            "mt-1.5 break-words text-sm leading-relaxed",
            n.read ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {n.message}
        </p>
      </button>

      {!n.read && (
        <button
          type="button"
          onClick={() => onMarkRead(n.id)}
          disabled={markPending}
          aria-label="Mark notification as read"
          data-ocid={`notifications.toggle.${index}`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-foreground/10 text-muted-foreground outline-none transition-smooth hover:border-foreground/30 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-95 disabled:opacity-40"
        >
          <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
      )}
    </li>
  );
}
