import { ExternalBlob } from "@/backend";
import {
  ActionDialog,
  dialogPrimaryButton,
} from "@/components/shared/ActionDialog";
import { SignInPrompt } from "@/components/shared/SignInPrompt";
import { Progress } from "@/components/ui/progress";
import { friendlyError, useCompletePledge } from "@/hooks/useQueries";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Film, ImageUp, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const MAX_BYTES = 100 * 1024 * 1024;

interface CompleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pledgeId: bigint;
  pledgeTitle: string;
  proofRequirements?: string;
}

/** Marks a pledge complete with uploaded image/video proof, link and note. */
export function CompleteDialog({
  open,
  onOpenChange,
  pledgeId,
  pledgeTitle,
  proofRequirements,
}: CompleteDialogProps) {
  const { isAuthenticated } = useInternetIdentity();
  const complete = useCompletePledge();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (!/^(image|video)\//.test(f.type)) {
      setError("Upload an image or video file.");
      return;
    }
    if (f.size > MAX_BYTES) {
      setError("That file is over 100 MB.");
      return;
    }
    setError(null);
    setFile(f);
  };

  const linkValid = !link.trim() || /^https?:\/\/\S+$/i.test(link.trim());
  const hasProof = !!file;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasProof) {
      setError("Attach a photo or video as proof.");
      return;
    }
    if (!linkValid) {
      setError("Proof link must start with http:// or https://");
      return;
    }
    setError(null);
    let proofMedia: ExternalBlob | undefined;
    if (file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      setProgress(0);
      proofMedia = ExternalBlob.fromBytes(
        bytes,
        file.type,
        file.name,
      ).withUploadProgress((pct) => setProgress(pct));
    }
    complete.mutate(
      {
        pledgeId,
        input: {
          proofMedia,
          proofMediaKind: file?.type,
          proofLink: link.trim() || undefined,
          note: note.trim(),
        },
      },
      {
        onSuccess: () => {
          toast.success("Challenge marked complete", {
            description: "Your proof is on the timeline.",
          });
          setFile(null);
          setLink("");
          setNote("");
          setProgress(null);
          onOpenChange(false);
        },
        onError: (err) => {
          setProgress(null);
          setError(friendlyError(err));
        },
      },
    );
  };

  const busy = complete.isPending;
  const isVideo = file?.type.startsWith("video/");

  return (
    <ActionDialog
      open={open}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      ocid="complete"
      eyebrow={<span>Mark complete</span>}
      title="Show the proof."
      description={`Close out “${pledgeTitle}” with evidence.`}
    >
      {!isAuthenticated ? (
        <SignInPrompt
          message="Sign in to submit proof."
          ocid="complete.signin"
        />
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-col gap-5"
          noValidate
        >
          {proofRequirements && (
            <div className="rounded-sm border border-foreground/10 px-4 py-3">
              <span className="label-cine text-[9px] text-muted-foreground">
                Required
              </span>
              <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed text-foreground/80">
                {proofRequirements}
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <span className="label-cine text-[10px] text-muted-foreground">
              Photo or video
            </span>
            <input
              ref={fileInput}
              type="file"
              accept="image/*,video/*"
              className="sr-only"
              id="complete-file"
              tabIndex={-1}
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {file && preview ? (
              <div className="relative overflow-hidden rounded-sm border border-foreground/15">
                {isVideo ? (
                  <video
                    src={preview}
                    className="max-h-56 w-full object-cover"
                    muted
                    controls
                  />
                ) : (
                  <img
                    src={preview}
                    alt="Proof preview"
                    className="max-h-56 w-full object-cover"
                  />
                )}
                <div className="flex items-center justify-between gap-3 bg-background/70 px-3 py-2 backdrop-blur">
                  <span className="min-w-0 truncate font-mono text-[11px] text-foreground/75">
                    {file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    disabled={busy}
                    aria-label="Remove file"
                    data-ocid="complete.remove_file.button"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-foreground/60 outline-none transition-smooth hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  pickFile(e.dataTransfer.files?.[0]);
                }}
                data-ocid="complete.dropzone"
                className="group flex h-32 flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-foreground/20 text-muted-foreground outline-none transition-smooth hover:border-foreground/50 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
              >
                <span className="flex items-center gap-3">
                  <ImageUp
                    className="h-5 w-5 transition-smooth group-hover:-translate-y-0.5"
                    strokeWidth={1.25}
                  />
                  <Film
                    className="h-5 w-5 transition-smooth group-hover:-translate-y-0.5"
                    strokeWidth={1.25}
                  />
                </span>
                <span className="label-cine text-[10px]">Upload proof</span>
                <span className="text-[11px] text-muted-foreground/70">
                  Image or video · up to 100 MB
                </span>
              </button>
            )}
            {progress !== null && (
              <div
                className="flex items-center gap-3"
                data-ocid="complete.loading_state"
              >
                <Progress
                  value={progress}
                  className="h-px flex-1 bg-foreground/10"
                />
                <span className="w-10 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                  {Math.round(progress)}%
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor="complete-link"
              className="label-cine text-[10px] text-muted-foreground"
            >
              Proof link{" "}
              <span className="normal-case tracking-normal text-muted-foreground/60">
                (optional)
              </span>
            </label>
            <input
              id="complete-link"
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://x.com/…"
              aria-invalid={!linkValid}
              data-ocid="complete.link.input"
              className="glass-field h-11 w-full px-3 text-sm"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor="complete-note"
              className="label-cine text-[10px] text-muted-foreground"
            >
              Note{" "}
              <span className="normal-case tracking-normal text-muted-foreground/60">
                (optional)
              </span>
            </label>
            <textarea
              id="complete-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="How it went down."
              data-ocid="complete.note.textarea"
              className="glass-field w-full resize-none px-3 py-2.5 text-sm leading-relaxed"
            />
          </div>

          {error && (
            <p
              role="alert"
              data-ocid="complete.error_state"
              className="text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !hasProof}
            data-ocid="complete.submit_button"
            className={dialogPrimaryButton}
          >
            {busy && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            )}
            {busy
              ? progress !== null && progress < 100
                ? "Uploading…"
                : "Submitting…"
              : "Submit proof"}
          </button>
          {!hasProof && (
            <p className="-mt-2 text-center text-[11px] text-muted-foreground/80">
              Attach a photo or video to submit.
            </p>
          )}
        </form>
      )}
    </ActionDialog>
  );
}
