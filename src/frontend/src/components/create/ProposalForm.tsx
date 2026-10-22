import {
  Field,
  McTargetField,
  WindowPresetField,
  digitsOf,
} from "@/components/pledge/PledgeForm";
import { useCreateProposal } from "@/hooks/useChallengeFlows";
import { friendlyError } from "@/hooks/useQueries";
import { useChatDrawerStore } from "@/lib/chat/chatDrawerStore";
import { cn } from "@/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useState } from "react";

const DAY_SECONDS = 86_400n;
const fieldCls = "glass-field w-full px-4 text-sm";

type Errors = Partial<Record<"title" | "description" | "mc" | "proof", string>>;

/** WHO'S HARD ENOUGH?: post an open proposal for someone else to accept. */
export function ProposalForm() {
  const navigate = useNavigate();
  const create = useCreateProposal();
  const setDrawerOpen = useChatDrawerStore((s) => s.setOpen);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [immediate, setImmediate] = useState(false);
  const [mc, setMc] = useState("1000000");
  const [days, setDays] = useState(30);
  const [proof, setProof] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const mcValue = digitsOf(mc) ? BigInt(digitsOf(mc)) : 0n;
  const clear = (key: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [key]: undefined }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (create.isPending) return;
    const next: Errors = {};
    if (title.trim().length < 3) next.title = "Give your proposal a title.";
    if (!description.trim()) next.description = "Describe the challenge.";
    if (!immediate && mcValue <= 0n)
      next.mc = "Set a market-cap target, or choose Immediate.";
    if (!proof.trim()) next.proof = "Say what counts as proof.";
    setErrors(next);
    setSubmitError(null);
    if (Object.values(next).some(Boolean)) return;

    create.mutate(
      {
        title: title.trim(),
        description: description.trim(),
        mcTarget: immediate ? undefined : mcValue,
        proofRequirements: proof.trim(),
        durationSeconds: BigInt(days) * DAY_SECONDS,
      },
      {
        onSuccess: () => {
          setTitle("");
          setDescription("");
          setProof("");
          setSent(true);
        },
        onError: (err) => setSubmitError(friendlyError(err)),
      },
    );
  };

  if (sent) {
    return (
      <div
        data-ocid="proposal_form.success_state"
        className="glass-panel shadow-elevated flex max-w-xl flex-col items-start gap-5 p-8 md:p-10"
      >
        <CheckCircle2 className="h-8 w-8 text-accent" strokeWidth={1.5} />
        <p className="font-display text-3xl italic text-foreground">
          Proposal is open.
        </p>
        <p className="text-sm leading-relaxed text-muted-foreground">
          It's now open in the chat drawer for someone else to accept. When
          somebody does, the challenge is created for them.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(true);
              void navigate({ to: "/" });
            }}
            data-ocid="proposal_form.open_chat.primary_button"
            className="label-cine flex h-11 items-center rounded-sm bg-primary px-6 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]"
          >
            Open chat drawer
          </button>
          <button
            type="button"
            onClick={() => setSent(false)}
            data-ocid="proposal_form.another.secondary_button"
            className="label-cine flex h-11 items-center rounded-sm border border-foreground/25 px-6 text-[10px] text-foreground/85 outline-none transition-smooth hover:border-foreground/60 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]"
          >
            Make another
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      data-ocid="proposal_form.panel"
      className="glass-panel shadow-elevated flex max-w-2xl flex-col gap-8 p-6 md:p-10"
    >
      <Field
        id="proposal-title"
        ocidPrefix="proposal_form"
        label="Title"
        error={errors.title}
      >
        <input
          id="proposal-title"
          value={title}
          maxLength={120}
          onChange={(e) => {
            setTitle(e.target.value);
            clear("title");
          }}
          aria-invalid={!!errors.title}
          aria-describedby={errors.title ? "proposal-title-error" : undefined}
          placeholder="Eat a ghost pepper on camera"
          data-ocid="proposal_form.title.input"
          className={cn(fieldCls, "h-11")}
        />
      </Field>

      <Field
        id="proposal-description"
        ocidPrefix="proposal_form"
        label="Description"
        error={errors.description}
      >
        <textarea
          id="proposal-description"
          rows={4}
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
            clear("description");
          }}
          aria-invalid={!!errors.description}
          aria-describedby={
            errors.description ? "proposal-description-error" : undefined
          }
          placeholder="What does the person who accepts have to do?"
          data-ocid="proposal_form.description.textarea"
          className={cn(fieldCls, "resize-y py-3 leading-relaxed")}
        />
      </Field>

      <McTargetField
        id="proposal-mc"
        ocidPrefix="proposal_form"
        immediate={immediate}
        onImmediateChange={(v) => {
          setImmediate(v);
          clear("mc");
        }}
        mc={mc}
        onMcChange={(v) => {
          setMc(v);
          clear("mc");
        }}
        error={errors.mc}
        immediateHint="No target — the challenge triggers the moment someone accepts."
      />

      <WindowPresetField
        id="proposal-window"
        ocidPrefix="proposal_form"
        days={days}
        onDaysChange={setDays}
        label="Duration"
        hint="How long the person who accepts has to deliver."
      />

      <Field
        id="proposal-proof"
        ocidPrefix="proposal_form"
        label="Proof requirements"
        error={errors.proof}
      >
        <textarea
          id="proposal-proof"
          rows={3}
          value={proof}
          onChange={(e) => {
            setProof(e.target.value);
            clear("proof");
          }}
          aria-invalid={!!errors.proof}
          aria-describedby={errors.proof ? "proposal-proof-error" : undefined}
          placeholder="Unedited video, posted publicly, linked from their X."
          data-ocid="proposal_form.proof.textarea"
          className={cn(fieldCls, "resize-y py-3 leading-relaxed")}
        />
      </Field>

      {submitError && (
        <p
          role="alert"
          data-ocid="proposal_form.error_state"
          className="text-sm text-destructive"
        >
          {submitError}
        </p>
      )}

      <button
        type="submit"
        disabled={create.isPending}
        data-ocid="proposal_form.submit_button"
        className="label-cine flex h-12 items-center justify-center gap-3 rounded-sm bg-primary px-8 text-[11px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-60 sm:self-start"
      >
        {create.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {create.isPending ? "Posting proposal…" : "Ask who's hard enough"}
      </button>
    </form>
  );
}
