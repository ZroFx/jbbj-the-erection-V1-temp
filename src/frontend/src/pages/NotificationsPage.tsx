import { NotificationRow } from "@/components/notifications/NotificationRow";
import { SignInPrompt } from "@/components/shared/SignInPrompt";
import { SubPage, SubPageHeading } from "@/components/shared/SubPage";
import { Skeleton } from "@/components/ui/skeleton";
import { useCallerPrincipal } from "@/hooks/useIsAdmin";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from "@/hooks/useNotifications";
import { Link } from "@tanstack/react-router";
import { BellOff, CheckCheck, RotateCw } from "lucide-react";

const SKELETON_IDS = Array.from({ length: 5 }, (_, i) => `notif-skeleton-${i}`);

const panelClass =
  "overflow-hidden rounded-[2px] border border-foreground/10 bg-card/60 backdrop-blur-sm";

export default function NotificationsPage() {
  const principal = useCallerPrincipal();
  const { data, isError, refetch } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();

  const unread = data?.filter((n) => !n.read).length ?? 0;

  return (
    <SubPage ocid="notifications">
      <SubPageHeading eyebrow={<span>Inbox</span>} title="Notifications">
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
            Updates on the pledges and challenges you created, joined or added
            to THE LOAD.
          </p>
          {principal && data && data.length > 0 && (
            <div className="flex items-center gap-4">
              <span
                className="label-cine text-[10px] text-muted-foreground"
                aria-live="polite"
              >
                {unread > 0 ? `${unread} unread` : "All caught up"}
              </span>
              <button
                type="button"
                onClick={() => markAll.mutate()}
                disabled={unread === 0 || markAll.isPending}
                title={unread === 0 ? "Nothing unread" : undefined}
                data-ocid="notifications.mark_all.primary_button"
                className="label-cine flex h-10 items-center gap-2 rounded-[2px] border border-foreground/20 px-4 text-[10px] text-foreground outline-none transition-smooth hover:border-foreground/50 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-40"
              >
                <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                {markAll.isPending ? "Marking…" : "Mark all read"}
              </button>
            </div>
          )}
        </div>
      </SubPageHeading>

      <section className="mt-10 animate-fade-up" aria-label="Notifications">
        {!principal ? (
          <div className={`${panelClass} px-6 py-10`}>
            <SignInPrompt
              message="Sign in to see who ADDED TO THE LOAD, who decided to GET HARD, and when THE INSPECTION opens."
              ocid="notifications.signin"
            />
          </div>
        ) : isError ? (
          <div
            data-ocid="notifications.error_state"
            className={`${panelClass} flex flex-col items-center gap-4 px-6 py-12 text-center`}
          >
            <p className="text-sm text-muted-foreground">
              Couldn't load your notifications.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              data-ocid="notifications.retry_button"
              className="label-cine flex h-10 items-center gap-2 rounded-[2px] border border-foreground/20 px-4 text-[10px] outline-none transition-smooth hover:border-foreground/50 focus-visible:ring-1 focus-visible:ring-ring"
            >
              <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              Try again
            </button>
          </div>
        ) : data === undefined ? (
          <div
            data-ocid="notifications.loading_state"
            className={panelClass}
            aria-busy="true"
          >
            {SKELETON_IDS.map((id) => (
              <div key={id} className="notif-row">
                <Skeleton className="h-9 w-9 rounded-[2px]" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-32 rounded-[2px]" />
                  <Skeleton className="h-4 w-3/4 rounded-[2px]" />
                </div>
              </div>
            ))}
          </div>
        ) : data.length === 0 ? (
          <div
            data-ocid="notifications.empty_state"
            className={`${panelClass} flex flex-col items-center gap-5 px-6 py-16 text-center`}
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-[2px] border border-foreground/10 text-muted-foreground">
              <BellOff className="h-5 w-5" strokeWidth={1.25} />
            </span>
            <div>
              <h2 className="text-cine-title text-3xl">Nothing's stirring.</h2>
              <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
                Back a pledge or GET HARD on a challenge — every move on THE
                LOAD lands here.
              </p>
            </div>
            <Link
              to="/"
              data-ocid="notifications.empty_state.primary_button"
              className="label-cine flex h-11 items-center rounded-[2px] bg-primary px-6 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]"
            >
              Climb the ascent
            </Link>
          </div>
        ) : (
          <ul data-ocid="notifications.list" className={panelClass}>
            {data.map((n, i) => (
              <NotificationRow
                key={n.id.toString()}
                notification={n}
                index={i + 1}
                onMarkRead={(id) => markRead.mutate(id)}
                markPending={markRead.isPending && markRead.variables === n.id}
              />
            ))}
          </ul>
        )}
      </section>
    </SubPage>
  );
}
