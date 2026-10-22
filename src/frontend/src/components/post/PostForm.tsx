import { ExternalBlob, PostMediaKind } from "@/backend";
import { dialogPrimaryButton } from "@/components/shared/ActionDialog";
import { Progress } from "@/components/ui/progress";
import { useMarketData } from "@/hooks/useMarketData";
import { friendlyError, useCreatePost } from "@/hooks/useQueries";
import { classifyUrl, getEmbedUrl, isHttpUrl } from "@/lib/media/embed";
import { useNavigate } from "@tanstack/react-router";
import { Film, ImageUp, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const MAX_BYTES = 100 * 1024 * 1024;

function linkKind(link: string): PostMediaKind {
  if (getEmbedUrl(link)) return PostMediaKind.embedLink;
  const cls = classifyUrl(link);
  if (cls === "image") return PostMediaKind.image;
  if (cls === "video") return PostMediaKind.video;
  return PostMediaKind.link;
}

function fileKind(file: File): PostMediaKind {
  if (file.type === "image/gif") return PostMediaKind.gif;
  if (file.type.startsWith("video/")) return PostMediaKind.video;
  return PostMediaKind.image;
}

/** Admin form for publishing a timeline post with an uploaded file or a link. */
export function PostForm() {
  const navigate = useNavigate();
  const createPost = useCreatePost();
  const { marketCapUsd } = useMarketData();
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [override, setOverride] = useState("");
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
      setError("Upload an image, GIF or video file.");
      return;
    }
    if (f.size > MAX_BYTES) {
      setError("That file is over 100 MB.");
      return;
    }
    setError(null);
    setFile(f);
  };

  const trimmedLink = link.trim();
  const linkValid = !trimmedLink || isHttpUrl(trimmedLink);
  const overrideTrim = override.trim();
  const overrideValid = !overrideTrim || /^\d+$/.test(overrideTrim);
  const liveMc =
    marketCapUsd !== null && Number.isFinite(marketCapUsd)
      ? Math.round(marketCapUsd)
      : null;
  const hasOverride = overrideTrim !== "" && overrideValid;
  const placementMissing = liveMc === null && !hasOverride;
  const hasMedia = !!file || !!trimmedLink;
  const busy = createPost.isPending;
  const isVideo = file?.type.startsWith("video/");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Add a title.");
      return;
    }
    if (!hasMedia) {
      setError("Upload a file or paste a link.");
      return;
    }
    if (!linkValid) {
      setError("Link must start with http:// or https://");
      return;
    }
    if (!overrideValid) {
      setError("Placement override must be a whole number of USD.");
      return;
    }
    if (placementMissing) {
      setError("Live market cap is unavailable. Enter a placement override.");
      return;
    }
    setError(null);

    let media: ExternalBlob | undefined;
    let mediaKind: PostMediaKind;
    let postLink: string | undefined;
    if (file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      setProgress(0);
      media = ExternalBlob.fromBytes(
        bytes,
        file.type,
        file.name,
      ).withUploadProgress((pct) => setProgress(pct));
      mediaKind = fileKind(file);
    } else {
      mediaKind = linkKind(trimmedLink);
      postLink = trimmedLink;
    }

    const snapshot = BigInt(liveMc ?? Number(overrideTrim));
    createPost.mutate(
      {
        title: title.trim(),
        description: description.trim(),
        mediaKind,
        media,
        link: postLink,
        mcSnapshot: snapshot,
        mcOverride: hasOverride ? BigInt(overrideTrim) : undefined,
      },
      {
        onSuccess: () => {
          toast.success("Post published", {
            description: "It is now on the timeline.",
          });
          void navigate({ to: "/" });
        },
        onError: (err) => {
          setProgress(null);
          setError(friendlyError(err));
        },
      },
    );
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      data-ocid="post.form"
      className="glass-panel mt-10 flex max-w-2xl flex-col gap-6 rounded-sm p-6 md:p-8"
    >
      <div className="flex flex-col gap-2">
        <label
          htmlFor="post-title"
          className="label-cine text-[10px] text-muted-foreground"
        >
          Title
        </label>
        <input
          id="post-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          placeholder="Give it a name"
          data-ocid="post.title.input"
          className="glass-field h-11 w-full px-3 text-sm"
        />
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="post-description"
          className="label-cine text-[10px] text-muted-foreground"
        >
          Description{" "}
          <span className="normal-case tracking-normal text-muted-foreground/60">
            (optional)
          </span>
        </label>
        <textarea
          id="post-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="Say a little more."
          data-ocid="post.description.input"
          className="glass-field w-full resize-none px-3 py-2.5 text-sm leading-relaxed"
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="label-cine text-[10px] text-muted-foreground">
          Meme, image, GIF or video
        </span>
        <input
          ref={fileInput}
          type="file"
          accept="image/*,video/*"
          className="sr-only"
          id="post-file"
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
                className="max-h-64 w-full object-cover"
                muted
                controls
              />
            ) : (
              <img
                src={preview}
                alt="Upload preview"
                className="max-h-64 w-full object-cover"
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
                data-ocid="post.remove_file.button"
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
            data-ocid="post.upload.dropzone"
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
            <span className="label-cine text-[10px]">
              Drop a file or browse
            </span>
            <span className="text-[11px] text-muted-foreground/70">
              Image, GIF or video · up to 100 MB
            </span>
          </button>
        )}
        {progress !== null && (
          <div
            className="flex items-center gap-3"
            data-ocid="post.loading_state"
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
          htmlFor="post-link"
          className="label-cine text-[10px] text-muted-foreground"
        >
          Or paste a link
        </label>
        <input
          id="post-link"
          type="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          disabled={!!file}
          placeholder="https://youtube.com/watch?v=…"
          aria-invalid={!linkValid}
          data-ocid="post.link.input"
          className="glass-field h-11 w-full px-3 text-sm disabled:opacity-50"
        />
        <p className="text-[11px] text-muted-foreground/70">
          {file
            ? "Remove the uploaded file to use a link instead."
            : "YouTube, Vimeo, direct image or video URLs, or any other page."}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="post-mc-override"
          className="label-cine text-[10px] text-muted-foreground"
        >
          Placement override (MC in USD){" "}
          <span className="normal-case tracking-normal text-muted-foreground/60">
            (optional)
          </span>
        </label>
        <input
          id="post-mc-override"
          type="text"
          inputMode="numeric"
          value={override}
          onChange={(e) => setOverride(e.target.value.replace(/[,$\s]/g, ""))}
          placeholder="e.g. 250000"
          aria-invalid={!overrideValid}
          data-ocid="post.mc_override.input"
          className="glass-field h-11 w-full px-3 font-mono text-sm"
        />
        <p
          data-ocid="post.placement.panel"
          className="font-mono text-[12px] text-foreground/80"
        >
          {hasOverride
            ? `Will be placed at $${Number(overrideTrim).toLocaleString("en-US")} MC (override)`
            : liveMc !== null
              ? `Will be placed at $${liveMc.toLocaleString("en-US")} MC`
              : "Live market cap unavailable."}
        </p>
      </div>

      {error && (
        <p
          role="alert"
          data-ocid="post.error_state"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || placementMissing}
        data-ocid="post.submit.button"
        className={dialogPrimaryButton}
      >
        {busy && (
          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
        )}
        {busy
          ? progress !== null && progress < 100
            ? "Uploading…"
            : "Publishing…"
          : "Publish post"}
      </button>
      {placementMissing && (
        <p className="-mt-3 text-center text-[11px] text-muted-foreground/80">
          Live market cap is unavailable. Enter a placement override to publish.
        </p>
      )}
    </form>
  );
}
