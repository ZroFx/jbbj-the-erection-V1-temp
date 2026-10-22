import { Field, WindowPresetField } from "@/components/pledge/PledgeForm";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCreateLoadMeUp,
  useMyPendingLoads,
} from "@/hooks/useChallengeFlows";
import { friendlyError } from "@/hooks/useQueries";
import { formatDate, formatJbbj } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Hourglass, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const DAY_SECONDS = 86_400n;
const fieldCls = "glass-field w-full px-4 text-sm";

type Errors = Partial<
  Record<"title" | "description" | "load" | "proof", string>
>;

function PendingBadge() {
  return (
    <span
      data-ocid="load_form.pending.panel"
      className="label-cine inline-flex items-center gap-2 rounded-sm border border-accent/60 bg-accent/10 px-3 py-1.5 text-[10px] text-accent"
    >
      <Hourglass className="h-3.5 w-3.5" strokeWidth={1.5} />
      PENDING - awaiting verified funding
    </span>
  );
}

function PendingList() {
  const { data, isLoading, isError } = useMyPendingLoads();

  if (isLoading) {
    return (
      <div
        data-ocid="load_form.list.loading_state"
        className="flex flex-col gap-3"
      >
        {["a", "b"].map((k) => (
          <Skeleton key={k} className="h-20 w-full rounded-sm bg-muted/40" />
        ))}
      </div>
    );
  }
  if (isError) {
    return (
      <p
        role="alert"
        data-ocid="load_form.list.error_state"
        className="text-sm text-destructive"
      >
        We couldn't load your pending items. Refresh to try again.
      </p>
    );
  }
  if (!data || data.length === 0) {
    return (
      <p
        data-ocid="load_form.list.empty_state"
        className="text-sm text-muted-foreground"
      >
        Nothing pending yet. Submit the form above and it will show up here.
      </p>
    );
  }
  return (
    <ul data-ocid="load_form.list" className="flex flex-col gap-3">
      {data.map((item, i) => (
        <li
          key={item.id.toString()}
          data-ocid={`load_form.item.${i + 1}`}
          className="flex flex-col gap-3 rounded-sm border border-foreground/15 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="min-w-0 break-words font-display text-xl italic text-foreground">
              {item.title}
            </p>
            <PendingBadge />
          </div>
          <p className="line-clamp-2 break-words text-sm text-muted-foreground">
            {item.description}
          </p>
          <p className="font-mono text-xs tabular-nums text-muted-foreground">
            Minimum load {formatJbbj(item.minLoad, true)} · Requested{" "}
            {formatDate(item.createdAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** LOAD ME UP: request a minimum JBBJ load; stays pending until verified. */
export function LoadMeUpForm() {
  const create = useCreateLoadMeUp();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [load, setLoad] = useState("");
  const [proof, setProof] = useState("");
  const [days, setDays] = useState(30);
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const clear = (key: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [key]: undefined }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (create.isPending) return;
    const next: Errors = {};
    if (title.trim().length < 3) next.title = "Give your challenge a title.";
    if (!description.trim()) next.description = "Describe what you'll do.";
    if (!/^[1-9]\d{0,17}$/.test(load.trim()))
      next.load = "Enter a whole number of JBBJ greater than zero.";
    if (!proof.trim()) next.proof = "Say what counts as proof.";
    setErrors(next);
    setSubmitError(null);
    if (Object.values(next).some(Boolean)) return;

    create.mutate(
      {
        title: title.trim(),
        description: description.trim(),
        minLoad: BigInt(load.trim()),
        proofRequirements: proof.trim(),
        durationSeconds: BigInt(days) * DAY_SECONDS,
      },
      {
        onSuccess: () => {
          setTitle("");
          setDescription("");
          setLoad("");
          setProof("");
          toast.success("Request saved as pending.", {
            description: "It goes live only once verified funding exists.",
          });
        },
        onError: (err) => setSubmitError(friendlyError(err)),
      },
    );
  };

  return (
    <div className="flex max-w-2xl flex-col gap-10">
      <form
        onSubmit={handleSubmit}
        noValidate
        data-ocid="load_form.panel"
        className="glass-panel shadow-elevated flex flex-col gap-8 p-6 md:p-10"
      >
        <div
          data-ocid="load_form.notice.card"
          className="flex flex-col gap-3 rounded-sm border border-accent/40 bg-accent/5 p-4"
        >
          <PendingBadge />
          <p className="text-sm leading-relaxed text-muted-foreground">
            This will not go live until real, verified funding exists. Saving it
            only records your request — no tokens move.
          </p>
        </div>

        <Field
          id="load-title"
          ocidPrefix="load_form"
          label="Title"
          error={errors.title}
        >
          <input
            id="load-title"
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value);
              clear("title");
            }}
            aria-invalid={!!errors.title}
            aria-describedby={errors.title ? "load-title-error" : undefined}
            placeholder="Cold plunge for the whole timeline"
            data-ocid="load_form.title.input"
            className={cn(fieldCls, "h-11")}
          />
        </Field>

        <Field
          id="load-description"
          ocidPrefix="load_form"
          label="Description"
          error={errors.description}
        >
          <textarea
            id="load-description"
            rows={4}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              clear("description");
            }}
            aria-invalid={!!errors.description}
            aria-describedby={
              errors.description ? "load-description-error" : undefined
            }
            placeholder="What happens once the load is in?"
            data-ocid="load_form.description.textarea"
            className={cn(fieldCls, "resize-y py-3 leading-relaxed")}
          />
        </Field>

        <Field
          id="load-amount"
          ocidPrefix="load_form"
          label="Minimum JBBJ load"
          error={errors.load}
          hint="The smallest verified load you need before this goes live."
        >
          <div className="relative">
            <input
              id="load-amount"
              inputMode="numeric"
              autoComplete="off"
              value={load}
              onChange={(e) => {
                setLoad(e.target.value.replace(/[^\d]/g, ""));
                clear("load");
              }}
              aria-invalid={!!errors.load}
              aria-describedby={errors.load ? "load-amount-error" : undefined}
              placeholder="10000"
              data-ocid="load_form.amount.input"
              className="glass-field h-12 w-full pl-4 pr-20 font-mono text-lg tabular-nums"
            />
            <span className="label-cine pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
              JBBJ
            </span>
          </div>
        </Field>

        <WindowPresetField
          id="load-window"
          ocidPrefix="load_form"
          days={days}
          onDaysChange={setDays}
          label="Completion window"
          hint="How long you get to deliver once it goes live."
        />

        <Field
          id="load-proof"
          ocidPrefix="load_form"
          label="Proof requirements"
          error={errors.proof}
        >
          <textarea
            id="load-proof"
            rows={3}
            value={proof}
            onChange={(e) => {
              setProof(e.target.value);
              clear("proof");
            }}
            aria-invalid={!!errors.proof}
            aria-describedby={errors.proof ? "load-proof-error" : undefined}
            placeholder="Unedited video, posted publicly, linked from my X."
            data-ocid="load_form.proof.textarea"
            className={cn(fieldCls, "resize-y py-3 leading-relaxed")}
          />
        </Field>

        {submitError && (
          <p
            role="alert"
            data-ocid="load_form.error_state"
            className="text-sm text-destructive"
          >
            {submitError}
          </p>
        )}

        <button
          type="submit"
          disabled={create.isPending}
          data-ocid="load_form.submit_button"
          className="label-cine flex h-12 items-center justify-center gap-3 rounded-sm bg-primary px-8 text-[11px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-60 sm:self-start"
        >
          {create.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {create.isPending ? "Saving request…" : "Request a load"}
        </button>
      </form>

      <section
        aria-labelledby="load-pending-heading"
        className="flex flex-col gap-4"
      >
        <h2
          id="load-pending-heading"
          className="label-cine text-[11px] text-muted-foreground"
        >
          Your pending requests
        </h2>
        <PendingList />
      </section>
    </div>
  );
}
