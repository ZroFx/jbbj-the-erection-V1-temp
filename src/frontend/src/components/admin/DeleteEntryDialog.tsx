import {
  ActionDialog,
  dialogPrimaryButton,
  dialogSecondaryButton,
} from "@/components/shared/ActionDialog";
import {
  friendlyError,
  useDeletePledge,
  useDeletePost,
  useHideMilestone,
} from "@/hooks/useQueries";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { TimelineEntry } from "../../lib/ascension/challenges";

interface Props {
  entry: TimelineEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Confirmation dialog for removing a timeline entry. Never runs automatically. */
export function DeleteEntryDialog({ entry, open, onOpenChange }: Props) {
  const deletePledge = useDeletePledge();
  const deletePost = useDeletePost();
  const hideMilestone = useHideMilestone();
  const [error, setError] = useState<string | null>(null);

  const busy =
    deletePledge.isPending || deletePost.isPending || hideMilestone.isPending;

  const handleOpenChange = (next: boolean) => {
    if (busy) return;
    if (!next) setError(null);
    onOpenChange(next);
  };

  const handleDelete = async () => {
    setError(null);
    try {
      if (entry.kind === "pledge") {
        await deletePledge.mutateAsync(entry.pledge.id);
      } else if (entry.kind === "post") {
        await deletePost.mutateAsync(entry.post.id);
      } else {
        await hideMilestone.mutateAsync(entry.challenge.id);
      }
      toast.success("Deleted", {
        description: `“${entry.title}” was removed.`,
      });
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  return (
    <ActionDialog
      open={open}
      onOpenChange={handleOpenChange}
      ocid="entry.delete"
      eyebrow={<span>Admin</span>}
      title="Delete this?"
      description={`Delete "${entry.title}"? This cannot be undone.`}
    >
      {error && (
        <p
          role="alert"
          data-ocid="entry.delete.error_state"
          className="mb-4 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDelete()}
          data-ocid="entry.delete.confirm.button"
          className={dialogPrimaryButton}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? "Deleting…" : "Delete"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => handleOpenChange(false)}
          data-ocid="entry.delete.cancel.button"
          className={dialogSecondaryButton}
        >
          Cancel
        </button>
      </div>
    </ActionDialog>
  );
}
