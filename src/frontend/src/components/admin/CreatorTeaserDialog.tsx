import type { PledgeMedia, PledgeMediaView } from "@/backend";
import {
  ActionDialog,
  dialogPrimaryButton,
  dialogSecondaryButton,
} from "@/components/shared/ActionDialog";
import {
  fileToPledgeMedia,
  useSetPledgeTeaser,
  validateMediaFile,
} from "@/hooks/useChallengeFlows";
import { friendlyError } from "@/hooks/useQueries";
import { classifyUrl, getEmbedUrl, isHttpUrl } from "@/lib/media/embed";
import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  type EntryThumb,
  pledgeMediaThumb,
} from "../../lib/ascension/challenges";

interface Props {
  pledgeId: bigint;
  pledgeTitle: string;
  /** Teaser currently attached to the pledge, if any. */
  current?: PledgeMediaView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function linkThumb(link: string): EntryThumb | null {
  if (!isHttpUrl(link)) return null;
  const embed = getEmbedUrl(link);
  if (embed) return { kind: "embed", url: embed };
  const cls = classifyUrl(link);
  return cls === "other" ? null : { kind: cls, url: link };
}

function TeaserPreview({ thumb }: { thumb: EntryThumb }) {
  return (
    <div
      data-ocid="teaser.preview.panel"
      className="relative aspect-video w-full overflow-hidden rounded-sm border border-foreground/10 bg-card"
    >
      {thumb.kind === "video" ? (
        <video
          src={thumb.url}
          controls
          playsInline
          preload="metadata"
          className="h-full w-full bg-background object-contain"
        >
          <track kind="captions" />
        </video>
      ) : thumb.kind === "embed" ? (
        <iframe
          src={thumb.url}
          title="Teaser preview"
          loading="lazy"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          className="h-full w-full border-0 bg-background"
        />
      ) : (
        <img
          src={thumb.url}
          alt="Teaser preview"
          className="h-full w-full object-contain"
        />
      )}
    </div>
  );
}

function TeaserForm({
  pledgeId,
  current,
  onOpenChange,
}: Omit<Props, "open" | "pledgeTitle">) {
  const setTeaser = useSetPledgeTeaser();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [removed, setRemoved] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const objectUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );
  useEffect(
    () => () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
    [objectUrl],
  );

  const busy = setTeaser.isPending || progress !== null;
  const trimmedLink = link.trim();
  const currentThumb = pledgeMediaThumb(current);

  let preview: EntryThumb | null = null;
  if (file && objectUrl) {
    preview = {
      kind: file.type.startsWith("video/") ? "video" : "image",
      url: objectUrl,
    };
  } else if (trimmedLink) {
    preview = linkThumb(trimmedLink);
  } else if (!removed) {
    preview = currentThumb;
  }

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    const problem = validateMediaFile(f);
    if (problem) {
      setError(problem);
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    setError(null);
    setRemoved(false);
    setFile(f);
  };

  const clearFile = () => {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file && !trimmedLink && !removed) {
      setError("Choose a file or link, or remove the teaser.");
      return;
    }
    if (!file && trimmedLink && !isHttpUrl(trimmedLink)) {
      setError("Link must start with http:// or https://");
      return;
    }
    setError(null);
    try {
      let teaser: PledgeMedia | null = null;
      if (file) teaser = await fileToPledgeMedia(file, setProgress);
      else if (trimmedLink) teaser = { link: trimmedLink, mediaKind: "link" };
      await setTeaser.mutateAsync({ pledgeId, teaser });
      toast.success(teaser ? "Teaser saved" : "Teaser removed");
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setProgress(null);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      data-ocid="teaser.form"
      className="flex flex-col gap-5"
    >
      {preview ? (
        <TeaserPreview thumb={preview} />
      ) : (
        <p
          data-ocid="teaser.empty_state"
          className="text-sm text-muted-foreground"
        >
          {removed
            ? "The teaser will be removed when you save."
            : "No teaser yet. Add an image, GIF, video or link."}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <label
          htmlFor="teaser-file"
          className="label-cine text-[10px] text-muted-foreground"
        >
          {currentThumb || preview ? "Replace teaser" : "Add teaser"}
        </label>
        <input
          id="teaser-file"
          ref={fileInput}
          type="file"
          accept="image/*,video/*"
          disabled={busy}
          onChange={(e) => pickFile(e.target.files?.[0])}
          data-ocid="teaser.upload_button"
          className="glass-field w-full px-3 py-2 text-xs file:mr-3 file:rounded-sm file:border-0 file:bg-foreground/10 file:px-3 file:py-1 file:text-foreground"
        />
        <input
          type="url"
          aria-label="Teaser link"
          value={link}
          disabled={busy || !!file}
          onChange={(e) => {
            setLink(e.target.value);
            setRemoved(false);
          }}
          placeholder="…or paste a link (https://)"
          data-ocid="teaser.link.input"
          className="glass-field h-11 w-full px-3 text-sm disabled:opacity-50"
        />
        <div className="flex flex-wrap gap-4">
          {file && (
            <button
              type="button"
              disabled={busy}
              onClick={clearFile}
              data-ocid="teaser.remove_file.button"
              className="label-cine text-[10px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Remove {file.name}
            </button>
          )}
          {currentThumb && !file && !trimmedLink && (
            <button
              type="button"
              disabled={busy}
              aria-pressed={removed}
              onClick={() => setRemoved((v) => !v)}
              data-ocid="teaser.remove.button"
              className="label-cine text-[10px] text-destructive underline-offset-4 hover:underline"
            >
              {removed ? "Keep current teaser" : "Remove teaser"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          data-ocid="teaser.error_state"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        <button
          type="submit"
          disabled={busy}
          data-ocid="teaser.save.button"
          className={dialogPrimaryButton}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {progress !== null
            ? `Uploading ${Math.round(progress)}%`
            : busy
              ? "Saving…"
              : "Save teaser"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onOpenChange(false)}
          data-ocid="teaser.cancel.button"
          className={dialogSecondaryButton}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Lets a challenge's creator add, replace or remove the teaser shown on its card. */
export function CreatorTeaserDialog({
  pledgeId,
  pledgeTitle,
  current,
  open,
  onOpenChange,
}: Props) {
  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      ocid="teaser"
      eyebrow={<span>Creator</span>}
      title="Edit teaser."
      description={`Shown on “${pledgeTitle}” until the completion proof is approved.`}
    >
      <TeaserForm
        pledgeId={pledgeId}
        current={current}
        onOpenChange={onOpenChange}
      />
    </ActionDialog>
  );
}
