import { validateMediaFile } from "@/hooks/useChallengeFlows";
import { Film, ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Props {
  file: File | null;
  onChange: (file: File | null) => void;
  /** Upload progress 0-100 while submitting, otherwise null. */
  progress: number | null;
  disabled?: boolean;
}

/** Optional teaser image/video picker with preview, progress and remove. */
export function TeaserMediaField({
  file,
  onChange,
  progress,
  disabled,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handlePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!picked) return;
    const problem = validateMediaFile(picked);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    onChange(picked);
  };

  const remove = () => {
    setError(null);
    onChange(null);
  };

  const isVideo = !!file && file.type.startsWith("video/");

  return (
    <div className="flex flex-col gap-2.5">
      <span
        id="teaser-label"
        className="label-cine text-[10px] text-muted-foreground"
      >
        Teaser image or video (optional)
      </span>
      <input
        ref={inputRef}
        id="teaser-file"
        type="file"
        accept="image/*,video/*"
        onChange={handlePick}
        disabled={disabled}
        aria-labelledby="teaser-label"
        aria-describedby={error ? "teaser-error" : undefined}
        data-ocid="pledge_form.teaser.upload_button"
        className="sr-only"
      />

      {file && previewUrl ? (
        <div
          data-ocid="pledge_form.teaser.card"
          className="flex flex-col gap-3 rounded-sm border border-foreground/15 p-3"
        >
          <div className="flex max-h-64 items-center justify-center overflow-hidden rounded-sm bg-background/40">
            {isVideo ? (
              <video
                src={previewUrl}
                controls
                muted
                playsInline
                preload="metadata"
                className="max-h-64 w-full object-contain"
              >
                <track kind="captions" />
              </video>
            ) : (
              <img
                src={previewUrl}
                alt="Teaser preview"
                className="max-h-64 w-full object-contain"
              />
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              {isVideo ? (
                <Film className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              ) : (
                <ImagePlus className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              )}
              <span className="truncate">{file.name}</span>
            </span>
            <button
              type="button"
              onClick={remove}
              disabled={disabled}
              data-ocid="pledge_form.teaser.delete_button"
              className="label-cine flex h-9 shrink-0 items-center gap-2 rounded-sm border border-foreground/20 px-3 text-[10px] text-muted-foreground outline-none transition-smooth hover:border-foreground/50 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              Remove
            </button>
          </div>
          {progress !== null && (
            <div
              data-ocid="pledge_form.teaser.loading_state"
              className="flex flex-col gap-1.5"
            >
              <progress
                aria-label="Teaser upload progress"
                max={100}
                value={Math.min(100, Math.max(0, progress))}
                className="h-1.5 w-full overflow-hidden rounded-full accent-primary"
              />
              <span className="font-mono text-[11px] text-muted-foreground">
                Uploading teaser… {Math.round(progress)}%
              </span>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
          data-ocid="pledge_form.teaser.dropzone"
          className="glass-field flex h-24 w-full flex-col items-center justify-center gap-2 border-dashed text-xs text-muted-foreground outline-none transition-smooth hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
        >
          <ImagePlus className="h-5 w-5" strokeWidth={1.5} />
          Choose an image, GIF or video
        </button>
      )}

      {error ? (
        <p
          id="teaser-error"
          role="alert"
          data-ocid="pledge_form.teaser.field_error"
          className="text-xs text-destructive"
        >
          {error}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground/80">
          Shown on your card as a preview. Up to 100 MB. Skip it and nothing is
          stored.
        </p>
      )}
    </div>
  );
}
