import type { ExternalBlob } from "@/backend";
import { Avatar } from "@/components/shared/Avatar";
import { ImagePlus, X } from "lucide-react";
import { useRef } from "react";

interface AvatarPickerProps {
  name: string;
  previewUrl?: string;
  existing?: ExternalBlob;
  progress: number | null;
  onPick: (file: File) => void;
  onClear: () => void;
  error?: string | null;
}

/** Avatar chooser with live preview and an upload progress ring. */
export function AvatarPicker({
  name,
  previewUrl,
  existing,
  progress,
  onPick,
  onClear,
  error,
}: AvatarPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasImage = !!previewUrl || !!existing;
  const uploading = progress !== null;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="relative">
        <Avatar
          src={previewUrl}
          blob={previewUrl ? undefined : existing}
          name={name || "you"}
          size="xl"
        />
        {uploading && (
          <span
            data-ocid="profile_edit.avatar.loading_state"
            className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70 font-mono text-sm tabular-nums text-foreground"
          >
            {Math.round(progress)}%
          </span>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            data-ocid="profile_edit.avatar.upload_button"
            className="label-cine inline-flex h-10 items-center gap-2 rounded-sm border border-foreground/20 px-4 text-[10px] text-foreground/85 outline-none transition-smooth hover:border-foreground/50 hover:bg-foreground/[0.04] focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-50"
          >
            <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
            {hasImage ? "Replace image" : "Upload image"}
          </button>
          {hasImage && !uploading && (
            <button
              type="button"
              onClick={onClear}
              data-ocid="profile_edit.avatar.delete_button"
              className="label-cine inline-flex h-10 items-center gap-2 rounded-sm px-3 text-[10px] text-muted-foreground outline-none transition-smooth hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              Remove
            </button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose avatar image"
          data-ocid="profile_edit.avatar.input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onPick(file);
            e.target.value = "";
          }}
        />
        {uploading ? (
          <div className="h-px w-48 overflow-hidden bg-foreground/15">
            <div
              className="h-full origin-left bg-accent transition-transform duration-300"
              style={{ transform: `scaleX(${(progress ?? 0) / 100})` }}
            />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            PNG, JPG, WEBP or GIF · up to 5 MB
          </p>
        )}
        {error && (
          <p
            role="alert"
            data-ocid="profile_edit.avatar.error_state"
            className="text-xs text-destructive"
          >
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
