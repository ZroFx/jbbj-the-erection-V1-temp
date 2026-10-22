import {
  CHALLENGE_MODES,
  type ChallengeMode,
} from "@/components/create/ChallengeModeTabs";
import {
  ActionDialog,
  dialogPrimaryButton,
  dialogSecondaryButton,
} from "@/components/shared/ActionDialog";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Chooser opened by the CREATE nav action: a post or a challenge mode. */
export function CreateChooserDialog({ open, onOpenChange }: Props) {
  const navigate = useNavigate();
  const { isAdmin } = useIsAdmin();
  const [step, setStep] = useState<"kind" | "mode">("kind");

  const handleOpenChange = (next: boolean) => {
    if (!next) setStep("kind");
    onOpenChange(next);
  };

  const goPost = () => {
    handleOpenChange(false);
    void navigate({ to: "/post/new" });
  };

  const goMode = (mode: ChallengeMode) => {
    handleOpenChange(false);
    void navigate({ to: "/pledge/new", search: { mode } });
  };

  return (
    <ActionDialog
      open={open}
      onOpenChange={handleOpenChange}
      eyebrow={<span>Create</span>}
      title={step === "kind" ? "What are you making?" : "How hard are you?"}
      description={
        step === "kind"
          ? "Put a challenge on the line, or drop a post on the timeline."
          : "Pick how your challenge gets started."
      }
      ocid="create"
    >
      {step === "kind" ? (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => setStep("mode")}
            data-ocid="create.challenge.button"
            className={dialogPrimaryButton}
          >
            CHALLENGE
          </button>
          <button
            type="button"
            onClick={goPost}
            disabled={!isAdmin}
            data-ocid="create.post.button"
            className={dialogSecondaryButton}
          >
            POST
          </button>
          {!isAdmin && (
            <p
              data-ocid="create.post.permission_note"
              className="text-xs leading-relaxed text-muted-foreground"
            >
              Posts can only be published by admins.
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {CHALLENGE_MODES.map((m, i) => (
            <button
              key={m.value}
              type="button"
              onClick={() => goMode(m.value)}
              data-ocid={`create.mode.button.${i + 1}`}
              className="flex w-full flex-col gap-1 rounded-sm border border-foreground/25 px-5 py-3 text-left outline-none transition-smooth hover:border-accent/70 hover:bg-foreground/[0.05] focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]"
            >
              <span className="label-cine text-[11px] text-foreground">
                {m.label}
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                {m.blurb}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setStep("kind")}
            data-ocid="create.back.button"
            className="label-cine mt-1 flex h-9 items-center gap-2 self-start text-[10px] text-muted-foreground outline-none transition-smooth hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Back
          </button>
        </div>
      )}
    </ActionDialog>
  );
}
