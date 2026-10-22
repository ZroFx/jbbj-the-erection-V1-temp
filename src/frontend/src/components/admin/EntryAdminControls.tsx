import { useIsAdmin } from "@/hooks/useIsAdmin";
import { cn } from "@/lib/utils";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import type { TimelineEntry } from "../../lib/ascension/challenges";
import { DeleteEntryDialog } from "./DeleteEntryDialog";
import { EditEntryDialog } from "./EditEntryDialog";

interface Props {
  entry: TimelineEntry;
  variant: "card" | "modal";
}

const base =
  "label-cine flex items-center justify-center gap-2 rounded-sm text-[10px] outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.97]";

/** Admin edit and delete controls for a timeline entry. Renders nothing for non-admins. */
export function EntryAdminControls({ entry, variant }: Props) {
  const { isAdmin, isPending } = useIsAdmin();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (isPending || !isAdmin) return null;

  const compact = variant === "card";
  const size = compact
    ? "h-8 w-8 bg-background/70 backdrop-blur-sm"
    : "h-9 border border-foreground/20 px-3";

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: wrapper only stops propagation to the card / modal
    <div
      className="flex items-center gap-2"
      data-ocid="entry.admin.panel"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-label={`Edit ${entry.title}`}
        onClick={(e) => {
          e.stopPropagation();
          setEditOpen(true);
        }}
        data-ocid="entry.edit.button"
        className={cn(
          base,
          size,
          "text-foreground/80 hover:bg-foreground/10 hover:text-foreground",
        )}
      >
        <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
        {!compact && "Edit"}
      </button>
      <button
        type="button"
        aria-label={`Delete ${entry.title}`}
        onClick={(e) => {
          e.stopPropagation();
          setDeleteOpen(true);
        }}
        data-ocid="entry.delete.button"
        className={cn(
          base,
          size,
          "text-destructive hover:bg-destructive/15",
          !compact && "border-destructive/40",
        )}
      >
        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
        {!compact && "Delete"}
      </button>
      <EditEntryDialog
        entry={entry}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <DeleteEntryDialog
        entry={entry}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
      />
    </div>
  );
}
