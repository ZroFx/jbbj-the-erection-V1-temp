import { useUnreadNotificationCount } from "@/hooks/useNotifications";
import { unreadBadgeText } from "@/lib/notifications";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Link, useRouterState } from "@tanstack/react-router";
import { Bell } from "lucide-react";

/** Header bell with gold unread badge; signed-in only. Polls every 15s. */
export function NotificationBell() {
  const { isAuthenticated } = useInternetIdentity();
  const { data: unread } = useUnreadNotificationCount();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  if (!isAuthenticated) return null;

  const badge = unreadBadgeText(unread);
  const count = Number(unread ?? 0);
  const label =
    count > 0 ? `Notifications, ${count} unread` : "Notifications, none unread";

  return (
    <Link
      to="/notifications"
      aria-label={label}
      aria-current={pathname === "/notifications" ? "page" : undefined}
      data-ocid="nav.notifications.link"
      data-testid="nav-notifications"
      className="relative flex h-10 w-10 items-center justify-center rounded-full text-foreground/60 outline-none transition-smooth hover:bg-foreground/5 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.96] aria-[current=page]:text-accent"
    >
      <Bell className="h-4 w-4" strokeWidth={1.5} />
      {badge && (
        <span
          className="notif-badge"
          aria-hidden="true"
          data-ocid="nav.notifications.badge"
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
