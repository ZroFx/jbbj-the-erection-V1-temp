import type { Profile } from "@/backend";
import { TeaserMediaField } from "@/components/create/TeaserMediaField";
import { Avatar } from "@/components/shared/Avatar";
import { DemoLabel } from "@/components/shared/DemoLabel";
import { SocialLinks } from "@/components/shared/SocialLinks";
import {
  fileToPledgeMedia,
  useCreatePledgeWithTeaser,
} from "@/hooks/useChallengeFlows";
import { friendlyError, useCreatePledge } from "@/hooks/useQueries";
import {
  dateToTimestamp,
  formatJbbj,
  formatMarketCap,
  formatMcTarget,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Loader2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

export const MC_PRESETS = [100_000n, 500_000n, 1_000_000n];
export const WINDOWS = [7, 30, 90];
const DAY_MS = 86_400_000;

type Errors = Partial<
  Record<"title" | "description" | "mc" | "deadline" | "proof", string>
>;

export const chip =
  "label-cine h-9 rounded-sm border px-4 text-[10px] outline-none transition-smooth hover:-translate-y-0.5 hover:border-foreground/40 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]";
export const chipOn = "border-accent/70 bg-accent/10 text-accent";
export const chipOff = "border-foreground/15 text-muted-foreground";

export const digitsOf = (v: string) => v.replace(/[^\d]/g, "");
const toDateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function Field({
  id,
  label,
  error,
  hint,
  ocidPrefix = "pledge_form",
  children,
}: {
  id: string;
  label: ReactNode;
  error?: string;
  hint?: string;
  ocidPrefix?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <label
        htmlFor={id}
        className="label-cine flex items-center gap-3 text-[10px] text-muted-foreground"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          data-ocid={`${ocidPrefix}.${id.replace(/^[a-z]+-/, "")}.field_error`}
          className="text-xs text-destructive"
        >
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground/80">{hint}</p>
      ) : null}
    </div>
  );
}

/** Market-cap target presets with an Immediate toggle and exact amount input. */
export function McTargetField({
  immediate,
  onImmediateChange,
  mc,
  onMcChange,
  error,
  id = "pledge-mc",
  ocidPrefix = "pledge_form",
  immediateHint = "No target — the pledge is triggered the moment it's created.",
}: {
  immediate: boolean;
  onImmediateChange: (immediate: boolean) => void;
  mc: string;
  onMcChange: (value: string) => void;
  error?: string;
  id?: string;
  ocidPrefix?: string;
  immediateHint?: string;
}) {
  const mcValue = digitsOf(mc) ? BigInt(digitsOf(mc)) : 0n;
  return (
    <Field
      id={id}
      ocidPrefix={ocidPrefix}
      label={
        <>
          Market-cap target <DemoLabel />
        </>
      }
      error={error}
      hint={
        immediate
          ? immediateHint
          : "Triggered when JBBJ reaches this market cap (USD)."
      }
    >
      <div className="flex flex-wrap gap-2">
        {MC_PRESETS.map((p) => (
          <button
            key={p.toString()}
            type="button"
            aria-pressed={!immediate && mcValue === p}
            onClick={() => {
              onImmediateChange(false);
              onMcChange(p.toString());
            }}
            data-ocid={`${ocidPrefix}.mc_preset.${formatMarketCap(p).replace(/[^\w]/g, "").toLowerCase()}.toggle`}
            className={cn(chip, !immediate && mcValue === p ? chipOn : chipOff)}
          >
            {formatMarketCap(p)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={immediate}
          onClick={() => onImmediateChange(!immediate)}
          data-ocid={`${ocidPrefix}.immediate.toggle`}
          className={cn(chip, immediate ? chipOn : chipOff)}
        >
          Immediate
        </button>
      </div>
      {!immediate && (
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-lg text-muted-foreground">
            $
          </span>
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={digitsOf(mc) ? formatJbbj(mcValue) : ""}
            onChange={(e) => onMcChange(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            placeholder="1,000,000"
            data-ocid={`${ocidPrefix}.mc.input`}
            className="glass-field h-12 w-full pl-9 pr-4 font-mono text-lg tabular-nums"
          />
        </div>
      )}
    </Field>
  );
}

/** Preset duration chips (days) shared by the load and proposal forms. */
export function WindowPresetField({
  id,
  days,
  onDaysChange,
  ocidPrefix,
  label = "Duration",
  hint,
}: {
  id: string;
  days: number;
  onDaysChange: (days: number) => void;
  ocidPrefix: string;
  label?: string;
  hint?: string;
}) {
  return (
    <Field id={id} ocidPrefix={ocidPrefix} label={label} hint={hint}>
      <div className="flex flex-wrap gap-2">
        {WINDOWS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={days === d}
            onClick={() => onDaysChange(d)}
            data-ocid={`${ocidPrefix}.window_${d}.toggle`}
            className={cn(chip, days === d ? chipOn : chipOff)}
          >
            {d} days
          </button>
        ))}
      </div>
    </Field>
  );
}

/** Single-column create-pledge form with a live summary on large screens. */
export function PledgeForm({ profile }: { profile: Profile }) {
  const navigate = useNavigate();
  const create = useCreatePledge();
  const createWithTeaser = useCreatePledgeWithTeaser();
  const [teaser, setTeaser] = useState<File | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [immediate, setImmediate] = useState(false);
  const [mc, setMc] = useState("1000000");
  const [windowDays, setWindowDays] = useState<number | null>(30);
  const [customDate, setCustomDate] = useState("");
  const [proof, setProof] = useState("");
  const [pool, setPool] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mcValue = digitsOf(mc) ? BigInt(digitsOf(mc)) : 0n;
  const poolValue = digitsOf(pool) ? BigInt(digitsOf(pool)) : 0n;
  const deadline: Date | null =
    windowDays !== null
      ? new Date(Date.now() + windowDays * DAY_MS)
      : customDate
        ? new Date(`${customDate}T23:59:59`)
        : null;
  const minDate = toDateInput(new Date(Date.now() + DAY_MS));

  const clear = (key: keyof Errors) =>
    setErrors((prev) => ({ ...prev, [key]: undefined }));

  const busy = create.isPending || createWithTeaser.isPending || preparing;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next: Errors = {};
    if (title.trim().length < 3) next.title = "Give your pledge a title.";
    if (!description.trim()) next.description = "Describe what you'll do.";
    if (!immediate && mcValue <= 0n)
      next.mc = "Set a market-cap target, or choose Immediate.";
    if (!deadline || Number.isNaN(deadline.getTime()))
      next.deadline = "Pick a completion window or a date.";
    else if (deadline.getTime() <= Date.now())
      next.deadline = "The deadline must be in the future.";
    if (!proof.trim()) next.proof = "Say what counts as proof.";
    setErrors(next);
    setSubmitError(null);
    if (Object.values(next).some(Boolean) || !deadline) return;

    const input = {
      title: title.trim(),
      description: description.trim(),
      mcTarget: immediate ? undefined : mcValue,
      deadline: dateToTimestamp(deadline),
      proofRequirements: proof.trim(),
      initialPool: poolValue,
    };
    const callbacks = {
      onSuccess: (id: bigint) => {
        toast.success("Pledge is live on the line.", {
          description: "Everybody has a price. You just named yours.",
        });
        void navigate({
          to: "/challenge/$id",
          params: { id: id.toString() },
        });
      },
      onError: (err: unknown) => {
        setProgress(null);
        setSubmitError(friendlyError(err));
      },
    };

    if (!teaser) {
      create.mutate(input, callbacks);
      return;
    }
    setPreparing(true);
    try {
      const media = await fileToPledgeMedia(teaser, setProgress);
      createWithTeaser.mutate({ input, teaser: media }, callbacks);
    } catch {
      setProgress(null);
      setSubmitError("We couldn't read that teaser file. Try another one.");
    } finally {
      setPreparing(false);
    }
  };

  const fieldCls = "glass-field w-full px-4 text-sm";

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <form
        onSubmit={handleSubmit}
        noValidate
        data-ocid="pledge_form.panel"
        className="glass-panel shadow-elevated flex max-w-2xl flex-col gap-8 p-6 md:p-10"
      >
        <Field id="pledge-title" label="Title" error={errors.title}>
          <input
            id="pledge-title"
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value);
              clear("title");
            }}
            aria-invalid={!!errors.title}
            aria-describedby={errors.title ? "pledge-title-error" : undefined}
            placeholder="Shave my head live on stream"
            data-ocid="pledge_form.title.input"
            className={cn(fieldCls, "h-11")}
          />
        </Field>

        <Field
          id="pledge-description"
          label="Description"
          error={errors.description}
        >
          <textarea
            id="pledge-description"
            rows={4}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              clear("description");
            }}
            aria-invalid={!!errors.description}
            aria-describedby={
              errors.description ? "pledge-description-error" : undefined
            }
            placeholder="What exactly happens when the line crosses your mark?"
            data-ocid="pledge_form.description.textarea"
            className={cn(fieldCls, "resize-y py-3 leading-relaxed")}
          />
        </Field>

        <McTargetField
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
        />

        <Field
          id="pledge-deadline"
          label="Completion window"
          error={errors.deadline}
          hint="Preset window from now, or choose an exact date."
        >
          <div className="flex flex-wrap gap-2">
            {WINDOWS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={windowDays === d}
                onClick={() => {
                  setWindowDays(d);
                  setCustomDate("");
                  clear("deadline");
                }}
                data-ocid={`pledge_form.window_${d}.toggle`}
                className={cn(chip, windowDays === d ? chipOn : chipOff)}
              >
                {d} days
              </button>
            ))}
          </div>
          <input
            id="pledge-deadline"
            type="date"
            min={minDate}
            value={customDate}
            onChange={(e) => {
              setCustomDate(e.target.value);
              setWindowDays(e.target.value ? null : 30);
              clear("deadline");
            }}
            aria-invalid={!!errors.deadline}
            aria-describedby={
              errors.deadline ? "pledge-deadline-error" : undefined
            }
            data-ocid="pledge_form.deadline.input"
            className={cn(fieldCls, "h-11 font-mono [color-scheme:dark]")}
          />
        </Field>

        <Field
          id="pledge-proof"
          label="Proof requirements"
          error={errors.proof}
        >
          <textarea
            id="pledge-proof"
            rows={3}
            value={proof}
            onChange={(e) => {
              setProof(e.target.value);
              clear("proof");
            }}
            aria-invalid={!!errors.proof}
            aria-describedby={errors.proof ? "pledge-proof-error" : undefined}
            placeholder="Unedited video, posted publicly, linked from my X."
            data-ocid="pledge_form.proof.textarea"
            className={cn(fieldCls, "resize-y py-3 leading-relaxed")}
          />
        </Field>

        <TeaserMediaField
          file={teaser}
          onChange={setTeaser}
          progress={busy ? progress : null}
          disabled={busy}
        />

        <Field
          id="pledge-pool"
          label={
            <>
              Seed THE LOAD (optional) <DemoLabel />
            </>
          }
          hint="Starting JBBJ reward pool. Demo value — no real tokens move."
        >
          <div className="relative">
            <input
              id="pledge-pool"
              inputMode="numeric"
              autoComplete="off"
              value={digitsOf(pool) ? formatJbbj(poolValue) : ""}
              onChange={(e) => setPool(e.target.value)}
              placeholder="0"
              data-ocid="pledge_form.pool.input"
              className="glass-field h-12 w-full pl-4 pr-20 font-mono text-lg tabular-nums"
            />
            <span className="label-cine pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
              JBBJ
            </span>
          </div>
        </Field>

        <div className="hairline-divider" />

        {submitError && (
          <p
            role="alert"
            data-ocid="pledge_form.error_state"
            className="text-sm text-destructive"
          >
            {submitError}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          data-ocid="pledge_form.submit_button"
          className="label-cine group flex h-12 items-center justify-center gap-3 rounded-sm bg-primary px-8 text-[11px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-60 sm:self-start"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ArrowRight
              className="h-4 w-4 transition-transform duration-500 group-hover:translate-x-1"
              strokeWidth={1.5}
            />
          )}
          {busy ? "Placing on the line…" : "Put it on the line"}
        </button>
      </form>

      <aside
        data-ocid="pledge_form.summary.card"
        className="glass-panel shadow-elevated flex flex-col gap-6 p-6 lg:sticky lg:top-32"
      >
        <span className="label-cine text-[10px] text-muted-foreground">
          Signed by
        </span>
        <div className="flex min-w-0 items-center gap-4">
          <Avatar blob={profile.avatar} name={profile.username} size="lg" />
          <div className="min-w-0">
            <p className="truncate font-display text-2xl italic text-foreground">
              @{profile.username}
            </p>
            {profile.bio && (
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                {profile.bio}
              </p>
            )}
          </div>
        </div>
        <SocialLinks
          x={profile.x}
          youtube={profile.youtube}
          tiktok={profile.tiktok}
          instagram={profile.instagram}
          ocidPrefix="pledge_form.social"
          className="-ml-2"
        />
        <p className="text-xs leading-relaxed text-muted-foreground/80">
          Your profile and social links attach to this pledge automatically.
        </p>
        <div className="hairline-divider" />
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="label-cine text-[9px] text-muted-foreground">
              Target
            </dt>
            <dd className="mt-1 font-mono text-lg tabular-nums">
              {formatMcTarget(immediate ? undefined : mcValue)}
            </dd>
          </div>
          <div>
            <dt className="label-cine text-[9px] text-muted-foreground">
              Deadline
            </dt>
            <dd className="mt-1 font-mono text-lg tabular-nums">
              {deadline && !Number.isNaN(deadline.getTime())
                ? deadline.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })
                : "—"}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="label-cine flex items-center gap-2 text-[9px] text-muted-foreground">
              THE LOAD <DemoLabel />
            </dt>
            <dd className="mt-1 font-mono text-2xl tabular-nums">
              {formatJbbj(poolValue, true)}
            </dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}
