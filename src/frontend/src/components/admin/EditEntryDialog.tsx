import {
  ExternalBlob,
  type MilestoneUpdate,
  type PledgeUpdate,
  PostMediaKind,
  type PostUpdate,
} from "@/backend";
import {
  ActionDialog,
  dialogPrimaryButton,
  dialogSecondaryButton,
} from "@/components/shared/ActionDialog";
import {
  useSetPledgeTeaser,
  validateMediaFile,
} from "@/hooks/useChallengeFlows";
import {
  friendlyError,
  useUpdateMilestone,
  useUpdatePledge,
  useUpdatePost,
} from "@/hooks/useQueries";
import { formatJbbj, formatMarketCap } from "@/lib/format";
import { classifyUrl, getEmbedUrl, isHttpUrl } from "@/lib/media/embed";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import {
  type TimelineEntry,
  entryDescription,
} from "../../lib/ascension/challenges";

interface Props {
  entry: TimelineEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const MC_PRESETS = [100_000n, 500_000n, 1_000_000n];
const digitsOf = (v: string) => v.replace(/[^\d]/g, "");

const chip =
  "label-cine h-9 rounded-sm border px-4 text-[10px] outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]";
const chipOn = "border-accent/70 bg-accent/10 text-accent";
const chipOff = "border-foreground/15 text-muted-foreground";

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

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        className="label-cine text-[10px] text-muted-foreground"
      >
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground/80">{hint}</p>}
    </div>
  );
}

function EditForm({ entry, onOpenChange }: Omit<Props, "open">) {
  const updatePledge = useUpdatePledge();
  const updatePost = useUpdatePost();
  const updateMilestone = useUpdateMilestone();
  const setTeaser = useSetPledgeTeaser();
  const fileInput = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(entry.title);
  const [description, setDescription] = useState(entryDescription(entry));
  const [immediate, setImmediate] = useState(
    entry.kind === "pledge" && entry.pledge.mcTarget === undefined,
  );
  const [mc, setMc] = useState(() => {
    if (entry.kind === "post")
      return entry.post.mcOverride !== undefined
        ? entry.post.mcOverride.toString()
        : "";
    if (entry.kind === "pledge") return entry.pledge.mcTarget?.toString() ?? "";
    return String(entry.mc);
  });
  const [file, setFile] = useState<File | null>(null);
  const [removeTeaser, setRemoveTeaser] = useState(false);
  const [link, setLink] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy =
    updatePledge.isPending ||
    updatePost.isPending ||
    updateMilestone.isPending ||
    setTeaser.isPending ||
    progress !== null;
  const mcValue = digitsOf(mc) ? BigInt(digitsOf(mc)) : null;
  const hasMc =
    entry.kind !== "post" && !(entry.kind === "pledge" && immediate);

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    const problem = validateMediaFile(f);
    if (problem) {
      setError(problem);
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    setError(null);
    setRemoveTeaser(false);
    setFile(f);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLink = link.trim();
    if (!title.trim()) return setError("Add a title.");
    if (entry.kind !== "post" && !description.trim())
      return setError("Add a description.");
    if (entry.kind !== "post" && hasMc && (mcValue === null || mcValue <= 0n))
      return setError("Set a market-cap target above zero.");
    if (trimmedLink && !isHttpUrl(trimmedLink))
      return setError("Link must start with http:// or https://");
    setError(null);

    let blob: ExternalBlob | undefined;
    if (file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      setProgress(0);
      blob = ExternalBlob.fromBytes(
        bytes,
        file.type,
        file.name,
      ).withUploadProgress((pct) => setProgress(pct));
    }
    const callbacks = {
      onSuccess: () => {
        setProgress(null);
        toast.success("Changes saved", {
          description: `“${title.trim()}” is updated.`,
        });
        onOpenChange(false);
      },
      onError: (err: unknown) => {
        setProgress(null);
        setError(friendlyError(err));
      },
    };

    if (entry.kind === "pledge") {
      const update: PledgeUpdate = {
        title: title.trim(),
        description: description.trim(),
        mcTarget: immediate ? undefined : (mcValue ?? undefined),
        newMedia:
          blob && file
            ? { media: blob, mediaKind: fileKind(file) }
            : trimmedLink
              ? { link: trimmedLink, mediaKind: "link" }
              : undefined,
      };
      const dropTeaser = removeTeaser && !update.newMedia;
      updatePledge.mutate(
        { pledgeId: entry.pledge.id, update },
        dropTeaser
          ? {
              ...callbacks,
              onSuccess: () =>
                setTeaser.mutate(
                  { pledgeId: entry.pledge.id, teaser: null },
                  callbacks,
                ),
            }
          : callbacks,
      );
    } else if (entry.kind === "post") {
      const update: PostUpdate = {
        title: title.trim(),
        description: description.trim(),
        mcOverride: mcValue ?? undefined,
        newMedia:
          blob && file
            ? { media: blob, mediaKind: fileKind(file) }
            : trimmedLink
              ? { link: trimmedLink, mediaKind: linkKind(trimmedLink) }
              : undefined,
      };
      updatePost.mutate({ id: entry.post.id, update }, callbacks);
    } else {
      const update: MilestoneUpdate = {
        title: title.trim(),
        description: description.trim(),
        mcTarget: mcValue ?? undefined,
      };
      updateMilestone.mutate({ id: entry.challenge.id, update }, callbacks);
    }
  };

  const mediaEditable = entry.kind !== "milestone";

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      data-ocid="entry.edit.form"
      className="flex flex-col gap-5"
    >
      <Field id="entry-edit-title" label="Title">
        <input
          id="entry-edit-title"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          data-ocid="entry.edit.title.input"
          className="glass-field h-11 w-full px-3 text-sm"
        />
      </Field>
      <Field id="entry-edit-description" label="Description">
        <textarea
          id="entry-edit-description"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          data-ocid="entry.edit.description.textarea"
          className="glass-field w-full resize-y px-3 py-3 text-sm leading-relaxed"
        />
      </Field>

      {entry.kind === "pledge" && (
        <div className="flex flex-wrap gap-2">
          {MC_PRESETS.map((p) => (
            <button
              key={p.toString()}
              type="button"
              aria-pressed={!immediate && mcValue === p}
              onClick={() => {
                setImmediate(false);
                setMc(p.toString());
              }}
              data-ocid={`entry.edit.mc_preset.${p.toString()}.toggle`}
              className={cn(
                chip,
                !immediate && mcValue === p ? chipOn : chipOff,
              )}
            >
              {formatMarketCap(p)}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={immediate}
            onClick={() => setImmediate((v) => !v)}
            data-ocid="entry.edit.immediate.toggle"
            className={cn(chip, immediate ? chipOn : chipOff)}
          >
            Immediate
          </button>
        </div>
      )}
      {(hasMc || entry.kind === "post") && (
        <Field
          id="entry-edit-mc"
          label={
            entry.kind === "post"
              ? "Placement override (USD market cap)"
              : "Market-cap target (USD)"
          }
          hint={
            entry.kind === "post"
              ? "Leave empty to place the post at its original market cap."
              : undefined
          }
        >
          <input
            id="entry-edit-mc"
            inputMode="numeric"
            autoComplete="off"
            value={mcValue !== null ? formatJbbj(mcValue) : ""}
            onChange={(e) => setMc(e.target.value)}
            placeholder={entry.kind === "post" ? "No override" : "1,000,000"}
            data-ocid="entry.edit.mc.input"
            className="glass-field h-11 w-full px-3 font-mono text-sm tabular-nums"
          />
        </Field>
      )}

      {mediaEditable && (
        <Field
          id="entry-edit-link"
          label="Replace media (optional)"
          hint="Leave both empty to keep the current media."
        >
          <input
            ref={fileInput}
            type="file"
            accept="image/*,video/*"
            onChange={(e) => pickFile(e.target.files?.[0])}
            data-ocid="entry.edit.upload_button"
            className="glass-field w-full px-3 py-2 text-xs file:mr-3 file:rounded-sm file:border-0 file:bg-foreground/10 file:px-3 file:py-1 file:text-foreground"
          />
          <input
            id="entry-edit-link"
            type="url"
            value={link}
            disabled={!!file}
            onChange={(e) => setLink(e.target.value)}
            placeholder="…or paste a link (https://)"
            data-ocid="entry.edit.link.input"
            className="glass-field h-11 w-full px-3 text-sm disabled:opacity-50"
          />
          {entry.kind === "pledge" && entry.media && !file && !link.trim() && (
            <button
              type="button"
              aria-pressed={removeTeaser}
              onClick={() => setRemoveTeaser((v) => !v)}
              data-ocid="entry.edit.remove_teaser.button"
              className="label-cine self-start text-[10px] text-destructive underline-offset-4 hover:underline"
            >
              {removeTeaser ? "Keep current teaser" : "Remove current teaser"}
            </button>
          )}
          {file && (
            <button
              type="button"
              onClick={() => {
                setFile(null);
                if (fileInput.current) fileInput.current.value = "";
              }}
              data-ocid="entry.edit.remove_file.button"
              className="label-cine self-start text-[10px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Remove {file.name}
            </button>
          )}
        </Field>
      )}

      {error && (
        <p
          role="alert"
          data-ocid="entry.edit.error_state"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        <button
          type="submit"
          disabled={busy}
          data-ocid="entry.edit.save.button"
          className={dialogPrimaryButton}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {progress !== null
            ? `Uploading ${Math.round(progress)}%`
            : busy
              ? "Saving…"
              : "Save changes"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onOpenChange(false)}
          data-ocid="entry.edit.cancel.button"
          className={dialogSecondaryButton}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Admin dialog for editing a milestone, pledge or post. */
export function EditEntryDialog({ entry, open, onOpenChange }: Props) {
  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      ocid="entry.edit"
      eyebrow={<span>Admin</span>}
      title="Edit entry."
      description={`Update “${entry.title}”.`}
    >
      <EditForm entry={entry} onOpenChange={onOpenChange} />
    </ActionDialog>
  );
}
