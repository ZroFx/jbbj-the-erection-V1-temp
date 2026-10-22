import { TrackStatus } from "@/backend";
import type { Track } from "@/backend";
import {
  ActionDialog,
  dialogPrimaryButton,
  dialogSecondaryButton,
} from "@/components/shared/ActionDialog";
import { AdminGate } from "@/components/shared/AdminGate";
import { SubPage, SubPageHeading } from "@/components/shared/SubPage";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAdminAllTracks,
  useAdminPendingTracks,
  useApproveTrack,
  useRejectTrack,
  useRemoveTrack,
} from "@/hooks/useRadioAdmin";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Check,
  Inbox,
  Loader2,
  Pause,
  Play,
  RotateCw,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
  X,
} from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

const btnBase =
  "label-cine inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-4 text-[10px] outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";
const btnPrimary = cn(
  btnBase,
  "bg-primary text-primary-foreground hover:opacity-90",
);
const btnOutline = cn(
  btnBase,
  "border border-foreground/25 text-foreground/85 hover:border-foreground/60 hover:bg-foreground/[0.05] hover:text-foreground",
);
const btnDanger = cn(
  btnBase,
  "border border-destructive/50 text-destructive hover:border-destructive hover:bg-destructive/10",
);

const STATUS_PILL: Record<TrackStatus, { label: string; className: string }> = {
  [TrackStatus.pending]: { label: "Pending", className: "status-awaiting" },
  [TrackStatus.approved]: { label: "Approved", className: "status-open" },
  [TrackStatus.rejected]: { label: "Rejected", className: "status-expired" },
};

function formatBytes(bytes: bigint): string {
  const n = Number(bytes);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** One shared audio element: loads a track only when Preview is clicked. */
function usePreviewPlayer(onFail: () => void) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedRef = useRef<bigint | null>(null);
  const [playingId, setPlayingId] = useState<bigint | null>(null);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "none";
    const clear = () => setPlayingId(null);
    const started = () => setPlayingId(loadedRef.current);
    audio.addEventListener("playing", started);
    audio.addEventListener("pause", clear);
    audio.addEventListener("ended", clear);
    audio.addEventListener("error", () => {
      clear();
      if (loadedRef.current !== null) onFail();
    });
    audioRef.current = audio;
    return () => {
      audio.removeEventListener("playing", started);
      audio.removeEventListener("pause", clear);
      audio.removeEventListener("ended", clear);
      audio.pause();
      audioRef.current = null;
    };
  }, [onFail]);

  const toggle = useCallback(
    (track: Track) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (loadedRef.current === track.id && !audio.paused) {
        audio.pause();
        return;
      }
      if (loadedRef.current !== track.id) {
        audio.src = track.audio.getDirectURL();
        loadedRef.current = track.id;
      }
      audio.play().catch(() => {
        setPlayingId(null);
        onFail();
      });
    },
    [onFail],
  );

  const stop = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  const loadedId = loadedRef;
  return { playingId, toggle, stop, loadedId };
}

function Section({
  id,
  eyebrow,
  title,
  count,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      data-ocid={`admin.radio.${id}.section`}
      className="glass-panel rounded-sm p-5 md:p-8"
    >
      <p className="label-cine text-[10px] text-muted-foreground">{eyebrow}</p>
      <div className="mt-3 flex items-baseline gap-3">
        <h2
          id={id}
          className="text-cine-title pb-1 text-3xl text-foreground md:text-4xl"
        >
          {title}
        </h2>
        {count !== undefined && (
          <span className="label-cine text-[10px] text-muted-foreground">
            {count}
          </span>
        )}
      </div>
      <div className="hairline-divider my-6" />
      {children}
    </section>
  );
}

function ListSkeleton({ ocid }: { ocid: string }) {
  const ids = ["a", "b", "c"].map((s) => `${ocid}-skeleton-${s}`);
  return (
    <div data-ocid={`${ocid}.loading_state`} className="flex flex-col gap-3">
      {ids.map((id) => (
        <Skeleton key={id} className="h-28 w-full bg-foreground/5" />
      ))}
    </div>
  );
}

function ListError({
  ocid,
  onRetry,
  retrying,
}: {
  ocid: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <div
      role="alert"
      data-ocid={`${ocid}.error_state`}
      className="flex flex-col items-center gap-4 rounded-sm border border-destructive/30 p-8 text-center"
    >
      <AlertTriangle className="h-6 w-6 text-destructive" strokeWidth={1.25} />
      <p className="text-sm text-muted-foreground">
        We couldn't load these songs. Check your connection and try again.
      </p>
      <button
        type="button"
        data-ocid={`${ocid}.retry_button`}
        onClick={onRetry}
        disabled={retrying}
        className={btnOutline}
      >
        <RotateCw className="h-3.5 w-3.5" /> Try again
      </button>
    </div>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="label-cine text-[9px] text-muted-foreground">{label}</dt>
      <dd className="mt-1 truncate text-sm text-foreground/90">{children}</dd>
    </div>
  );
}

function StatusBadge({ status }: { status: TrackStatus }) {
  const s = STATUS_PILL[status];
  return <span className={cn("status-pill", s.className)}>{s.label}</span>;
}

type Confirm = { kind: "reject" | "remove"; track: Track } | null;

export function RadioAdminPage() {
  return (
    <SubPage ocid="admin_radio">
      <SubPageHeading
        eyebrow={<span>Admin review</span>}
        title="Radio approvals"
      >
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Review community song submissions before they reach the radio, and
          take down anything that shouldn't be there.
        </p>
      </SubPageHeading>
      <AdminGate ocid="admin.radio">
        <RadioAdminContent />
      </AdminGate>
    </SubPage>
  );
}

function RadioAdminContent() {
  const pending = useAdminPendingTracks();
  const all = useAdminAllTracks();
  const approve = useApproveTrack();
  const reject = useRejectTrack();
  const remove = useRemoveTrack();
  const [confirm, setConfirm] = useState<Confirm>(null);

  const onPreviewFail = useCallback(() => {
    toast.error("That song couldn't be played. Try again in a moment.");
  }, []);
  const player = usePreviewPlayer(onPreviewFail);
  const { stop, loadedId } = player;

  const busy = approve.isPending || reject.isPending || remove.isPending;
  const pendingList = pending.data ?? [];
  const allList = [...(all.data ?? [])].sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  );

  useEffect(() => {
    const current = loadedId.current;
    if (current === null) return;
    const stillPending = (pending.data ?? []).some((t) => t.id === current);
    if (!stillPending) stop();
  }, [pending.data, stop, loadedId]);

  const fail = (e: unknown) =>
    toast.error(e instanceof Error ? e.message : "Something went wrong.");

  const onApprove = (t: Track) => {
    stop();
    approve.mutate(t.id, {
      onSuccess: () => toast.success(`Approved "${t.title}"`),
      onError: fail,
    });
  };

  const onConfirm = () => {
    if (!confirm) return;
    const { kind, track } = confirm;
    stop();
    const done = () => setConfirm(null);
    if (kind === "reject") {
      reject.mutate(track.id, {
        onSuccess: () => toast.success(`Rejected "${track.title}"`),
        onError: fail,
        onSettled: done,
      });
    } else {
      remove.mutate(track.id, {
        onSuccess: () => toast.success(`Removed "${track.title}"`),
        onError: fail,
        onSettled: done,
      });
    }
  };

  return (
    <>
      <div className="mt-12 flex flex-col gap-8 animate-fade-up">
        <Section
          id="pending"
          eyebrow="Review queue"
          title="Waiting for review"
          count={pending.isSuccess ? pendingList.length : undefined}
        >
          {pending.isPending ? (
            <ListSkeleton ocid="admin.radio.pending" />
          ) : pending.isError ? (
            <ListError
              ocid="admin.radio.pending"
              onRetry={() => void pending.refetch()}
              retrying={pending.isFetching}
            />
          ) : pendingList.length === 0 ? (
            <div
              data-ocid="admin.radio.pending.empty_state"
              className="flex flex-col items-center gap-3 rounded-sm border border-dashed border-foreground/15 p-10 text-center"
            >
              <Inbox
                className="h-6 w-6 text-muted-foreground"
                strokeWidth={1.25}
              />
              <p className="text-cine-title text-2xl text-foreground">
                No songs waiting for review
              </p>
              <p className="text-sm text-muted-foreground">
                New submissions will show up here as soon as members send them.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-4">
              {pendingList.map((t, i) => {
                const playing = player.playingId === t.id;
                return (
                  <li
                    key={t.id.toString()}
                    data-ocid={`admin.radio.pending.item.${i + 1}`}
                    className="rounded-sm border border-foreground/10 bg-foreground/[0.03] p-4 md:p-5"
                  >
                    <div className="min-w-0">
                      <h3 className="break-words text-lg font-semibold text-foreground">
                        {t.title}
                      </h3>
                      <p className="break-words text-sm text-muted-foreground">
                        {t.artist}
                      </p>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-5">
                      <Meta label="Uploader">@{t.uploaderUsername}</Meta>
                      <Meta label="Size">{formatBytes(t.sizeBytes)}</Meta>
                      <Meta label="Type">{t.mimeType}</Meta>
                      <Meta label="Submitted">{formatDate(t.createdAt)}</Meta>
                      <Meta label="Permission">
                        <span
                          data-ocid={`admin.radio.pending.permission.${i + 1}`}
                          className={cn(
                            "inline-flex items-center gap-1.5",
                            t.permissionConfirmed
                              ? "text-foreground"
                              : "text-destructive",
                          )}
                        >
                          {t.permissionConfirmed ? (
                            <ShieldCheck className="h-4 w-4" />
                          ) : (
                            <ShieldQuestion className="h-4 w-4" />
                          )}
                          {t.permissionConfirmed
                            ? "Confirmed"
                            : "Not confirmed"}
                        </span>
                      </Meta>
                    </dl>
                    <div className="mt-5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        data-ocid={`admin.radio.pending.preview_button.${i + 1}`}
                        aria-label={`${playing ? "Pause" : "Preview"} ${t.title}`}
                        onClick={() => player.toggle(t)}
                        className={btnOutline}
                      >
                        {playing ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        {playing ? "Pause" : "Preview"}
                      </button>
                      <button
                        type="button"
                        data-ocid={`admin.radio.pending.approve_button.${i + 1}`}
                        aria-label={`Approve ${t.title}`}
                        onClick={() => onApprove(t)}
                        disabled={busy}
                        className={btnPrimary}
                      >
                        {approve.isPending && approve.variables === t.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        Approve
                      </button>
                      <button
                        type="button"
                        data-ocid={`admin.radio.pending.reject_button.${i + 1}`}
                        aria-label={`Reject ${t.title}`}
                        onClick={() => setConfirm({ kind: "reject", track: t })}
                        disabled={busy}
                        className={btnDanger}
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section
          id="library"
          eyebrow="Everything submitted"
          title="All tracks"
          count={all.isSuccess ? allList.length : undefined}
        >
          {all.isPending ? (
            <ListSkeleton ocid="admin.radio.library" />
          ) : all.isError ? (
            <ListError
              ocid="admin.radio.library"
              onRetry={() => void all.refetch()}
              retrying={all.isFetching}
            />
          ) : allList.length === 0 ? (
            <div
              data-ocid="admin.radio.library.empty_state"
              className="rounded-sm border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground"
            >
              No songs have been submitted yet.
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-foreground/10">
              {allList.map((t, i) => (
                <li
                  key={t.id.toString()}
                  data-ocid={`admin.radio.library.item.${i + 1}`}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-foreground">
                      {t.title}
                    </p>
                    <p className="break-words text-sm text-muted-foreground">
                      {t.artist} · @{t.uploaderUsername} ·{" "}
                      {formatDate(t.createdAt)} · {formatBytes(t.sizeBytes)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <StatusBadge status={t.status} />
                    <button
                      type="button"
                      data-ocid={`admin.radio.library.remove_button.${i + 1}`}
                      aria-label={`Remove ${t.title}`}
                      onClick={() => setConfirm({ kind: "remove", track: t })}
                      disabled={busy}
                      className={btnDanger}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <ActionDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirm(null);
        }}
        ocid="admin.radio.confirm"
        eyebrow={
          <span>{confirm?.kind === "reject" ? "Reject" : "Remove"}</span>
        }
        title={
          confirm?.kind === "reject" ? "Reject this song?" : "Remove this song?"
        }
        description={
          confirm
            ? confirm.kind === "reject"
              ? `"${confirm.track.title}" by ${confirm.track.artist} won't be played on the radio.`
              : `"${confirm.track.title}" by ${confirm.track.artist} will be permanently deleted${
                  confirm.track.status === TrackStatus.approved
                    ? " and removed from the live radio"
                    : ""
                }. This can't be undone.`
            : undefined
        }
      >
        <div className="flex flex-col gap-3">
          <button
            type="button"
            data-ocid="admin.radio.confirm.confirm_button"
            onClick={onConfirm}
            disabled={busy}
            className={dialogPrimaryButton}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {confirm?.kind === "reject" ? "Reject song" : "Remove song"}
          </button>
          <button
            type="button"
            data-ocid="admin.radio.confirm.cancel_button"
            onClick={() => setConfirm(null)}
            disabled={busy}
            className={dialogSecondaryButton}
          >
            Cancel
          </button>
        </div>
      </ActionDialog>
    </>
  );
}
