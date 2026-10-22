import { TrackStatus } from "@/backend";
import {
  ActionDialog,
  dialogPrimaryButton,
} from "@/components/shared/ActionDialog";
import { SignInPrompt } from "@/components/shared/SignInPrompt";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { friendlyError } from "@/hooks/useQueries";
import {
  MAX_TEXT,
  useMyTracks,
  useSubmitTrack,
  validateAudioFile,
  validateText,
} from "@/hooks/useRadio";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { CheckCircle2, FileAudio, Loader2, Music2 } from "lucide-react";
import { useRef, useState } from "react";

export interface UploadTrackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STATUS_BADGE: Record<TrackStatus, { label: string; className: string }> =
  {
    [TrackStatus.pending]: { label: "Pending", className: "status-awaiting" },
    [TrackStatus.approved]: {
      label: "Approved",
      className: "status-completed",
    },
    [TrackStatus.rejected]: {
      label: "Rejected",
      className: "border-destructive/50 text-destructive",
    },
  };

interface FieldErrors {
  file?: string;
  title?: string;
  artist?: string;
  permission?: string;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      data-ocid={`${id.replace(/^radio-/, "radio.").replace(/-error$/, "")}.error_state`}
      className="text-xs text-destructive"
    >
      {message}
    </p>
  );
}

function MySubmissions() {
  const { data, isLoading } = useMyTracks(true);
  return (
    <div className="mt-6" data-ocid="radio.submissions.section">
      <span className="label-cine text-[10px] text-muted-foreground">
        My submissions
      </span>
      {isLoading ? (
        <p
          className="mt-3 text-xs text-muted-foreground"
          data-ocid="radio.submissions.loading_state"
        >
          Loading your songs…
        </p>
      ) : !data || data.length === 0 ? (
        <p
          className="mt-3 text-xs text-muted-foreground"
          data-ocid="radio.submissions.empty_state"
        >
          You haven't shared a song yet.
        </p>
      ) : (
        <ul
          className="mt-3 flex flex-col gap-2"
          data-ocid="radio.submissions.list"
        >
          {data.map((t, i) => {
            const badge = STATUS_BADGE[t.status];
            return (
              <li
                key={t.id.toString()}
                data-ocid={`radio.submissions.item.${i + 1}`}
                className="flex items-center justify-between gap-3 rounded-sm border border-foreground/10 px-3 py-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm">{t.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {t.artist} · {formatDate(t.createdAt)}
                  </span>
                </span>
                <span
                  className={cn("status-pill shrink-0", badge.className)}
                  data-ocid={`radio.submissions.status.${i + 1}`}
                >
                  {badge.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Lets signed-in users submit a song for admin approval. */
export function UploadTrackDialog({
  open,
  onOpenChange,
}: UploadTrackDialogProps) {
  const { isAuthenticated } = useInternetIdentity();
  const submit = useSubmitTrack();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [permission, setPermission] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState<string | null>(null);

  const busy = submit.isPending;

  const validate = (): FieldErrors => ({
    file: validateAudioFile(file) ?? undefined,
    title: validateText(title, "title") ?? undefined,
    artist: validateText(artist, "artist") ?? undefined,
    permission: permission
      ? undefined
      : "Confirm you have permission to share this audio.",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (found.file || found.title || found.artist || found.permission) return;
    if (!file) return;
    const sentTitle = title.trim();
    setSubmitted(null);
    setProgress(0);
    submit.mutate(
      { title, artist, file, onProgress: (pct) => setProgress(pct) },
      {
        onSuccess: () => {
          setSubmitted(sentTitle);
          setFile(null);
          setTitle("");
          setArtist("");
          setPermission(false);
          setErrors({});
          setProgress(null);
        },
        onError: (err) => {
          setProgress(null);
          setFormError(friendlyError(err));
        },
      },
    );
  };

  const patchError = (key: keyof FieldErrors) =>
    setErrors((prev) => ({ ...prev, [key]: undefined }));

  return (
    <ActionDialog
      open={open}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      ocid="radio.upload"
      eyebrow={
        <>
          <Music2 className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
          <span>Heavenly Radio</span>
        </>
      }
      title="Share a song."
      description="Songs are reviewed by an admin before they join the radio."
    >
      {!isAuthenticated ? (
        <SignInPrompt
          message="Sign in to share a song with the radio."
          ocid="radio.upload.signin"
        />
      ) : (
        <>
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-col gap-4"
            data-ocid="radio.upload.form"
          >
            <div className="flex flex-col gap-2">
              <span className="label-cine text-[10px] text-muted-foreground">
                Audio file
              </span>
              <input
                ref={fileInput}
                type="file"
                accept="audio/*,.mp3,.m4a,.aac,.ogg,.oga,.wav,.webm,.flac"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                data-ocid="radio.upload.input"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  if (!f) return;
                  setFile(f);
                  setSubmitted(null);
                  setErrors((prev) => ({
                    ...prev,
                    file: validateAudioFile(f) ?? undefined,
                  }));
                }}
              />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={busy}
                aria-describedby="radio-file-error"
                data-ocid="radio.upload.dropzone"
                className="group flex min-h-16 items-center gap-3 rounded-sm border border-dashed border-foreground/20 px-4 py-3 text-left text-muted-foreground outline-none transition-smooth hover:border-foreground/50 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
              >
                <FileAudio className="h-5 w-5 shrink-0" strokeWidth={1.25} />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-foreground/90">
                    {file ? file.name : "Choose an audio file"}
                  </span>
                  <span className="block text-[11px] text-muted-foreground/80">
                    {file
                      ? `${(file.size / (1024 * 1024)).toFixed(1)} MB · click to change`
                      : "MP3, M4A, AAC, OGG, WAV, WebM or FLAC · up to 15 MB"}
                  </span>
                </span>
              </button>
              <FieldError id="radio-file-error" message={errors.file} />
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="radio-title"
                className="label-cine text-[10px] text-muted-foreground"
              >
                Title
              </label>
              <input
                id="radio-title"
                value={title}
                maxLength={MAX_TEXT + 20}
                disabled={busy}
                onChange={(e) => {
                  setTitle(e.target.value);
                  patchError("title");
                }}
                aria-invalid={!!errors.title}
                aria-describedby="radio-title-error"
                data-ocid="radio.upload.title.input"
                className="glass-field h-11 w-full px-3 text-sm"
              />
              <FieldError id="radio-title-error" message={errors.title} />
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="radio-artist"
                className="label-cine text-[10px] text-muted-foreground"
              >
                Artist
              </label>
              <input
                id="radio-artist"
                value={artist}
                maxLength={MAX_TEXT + 20}
                disabled={busy}
                onChange={(e) => {
                  setArtist(e.target.value);
                  patchError("artist");
                }}
                aria-invalid={!!errors.artist}
                aria-describedby="radio-artist-error"
                data-ocid="radio.upload.artist.input"
                className="glass-field h-11 w-full px-3 text-sm"
              />
              <FieldError id="radio-artist-error" message={errors.artist} />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-start gap-3">
                <Checkbox
                  id="radio-permission"
                  checked={permission}
                  disabled={busy}
                  onCheckedChange={(v) => {
                    setPermission(v === true);
                    patchError("permission");
                  }}
                  aria-invalid={!!errors.permission}
                  aria-describedby="radio-permission-error"
                  data-ocid="radio.upload.permission.checkbox"
                  className="mt-0.5"
                />
                <label
                  htmlFor="radio-permission"
                  className="text-sm leading-snug text-foreground/90"
                >
                  I confirm I have permission to share this audio
                </label>
              </div>
              <FieldError
                id="radio-permission-error"
                message={errors.permission}
              />
            </div>

            {progress !== null && (
              <div
                className="flex items-center gap-3"
                data-ocid="radio.upload.loading_state"
              >
                <Progress
                  value={progress}
                  aria-label="Upload progress"
                  className="h-px flex-1 bg-foreground/10"
                />
                <span className="w-10 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                  {Math.round(progress)}%
                </span>
              </div>
            )}

            {formError && (
              <p
                role="alert"
                data-ocid="radio.upload.error_state"
                className="text-sm text-destructive"
              >
                {formError}
              </p>
            )}

            {submitted && (
              <output
                data-ocid="radio.upload.success_state"
                className="flex items-start gap-2 rounded-sm border border-foreground/15 px-3 py-2.5 text-sm text-foreground/90"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                  strokeWidth={1.5}
                />
                <span>
                  “{submitted}” was submitted and is pending admin approval. It
                  will join the radio once approved.
                </span>
              </output>
            )}

            <button
              type="submit"
              disabled={busy}
              data-ocid="radio.upload.submit_button"
              className={dialogPrimaryButton}
            >
              {busy && (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  strokeWidth={1.5}
                />
              )}
              {busy
                ? progress !== null && progress < 100
                  ? "Uploading…"
                  : "Submitting…"
                : "Submit for approval"}
            </button>
          </form>
          <MySubmissions />
        </>
      )}
    </ActionDialog>
  );
}
