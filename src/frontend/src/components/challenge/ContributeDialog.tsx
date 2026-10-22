import {
  ActionDialog,
  dialogPrimaryButton,
} from "@/components/shared/ActionDialog";
import { DemoLabel } from "@/components/shared/DemoLabel";
import { SignInPrompt } from "@/components/shared/SignInPrompt";
import { friendlyError, useContributeToPledge } from "@/hooks/useQueries";
import { formatJbbj } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const PRESETS = [1_000n, 10_000n, 50_000n, 100_000n];

interface ContributeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pledgeId: bigint;
  pledgeTitle: string;
  poolTotal?: bigint;
}

/** Adds a demo JBBJ amount to THE LOAD of a pledge. */
export function ContributeDialog({
  open,
  onOpenChange,
  pledgeId,
  pledgeTitle,
  poolTotal,
}: ContributeDialogProps) {
  const { isAuthenticated } = useInternetIdentity();
  const contribute = useContributeToPledge();
  const [amount, setAmount] = useState("10000");
  const [error, setError] = useState<string | null>(null);

  const digits = amount.replace(/[^\d]/g, "");
  const parsed = digits ? BigInt(digits) : 0n;
  const valid = parsed > 0n;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) {
      setError("Enter an amount greater than zero.");
      return;
    }
    setError(null);
    contribute.mutate(
      { pledgeId, amount: parsed },
      {
        onSuccess: () => {
          toast.success(`${formatJbbj(parsed, true)} added to THE LOAD`, {
            description: "Demo value — no real tokens moved.",
          });
          onOpenChange(false);
        },
        onError: (err) => setError(friendlyError(err)),
      },
    );
  };

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      ocid="contribute"
      eyebrow={
        <>
          <span>Add to THE LOAD</span>
          <DemoLabel />
        </>
      }
      title="Raise the stakes."
      description={`Back “${pledgeTitle}” with JBBJ. Everybody has a price. What's yours?`}
    >
      {!isAuthenticated ? (
        <SignInPrompt
          message="Sign in to add JBBJ to THE LOAD."
          ocid="contribute.signin"
        />
      ) : (
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-5"
          noValidate
        >
          {poolTotal !== undefined && (
            <div className="flex items-baseline justify-between">
              <span className="label-cine text-[10px] text-muted-foreground">
                Current load
              </span>
              <span className="font-mono text-lg tabular-nums text-foreground">
                {formatJbbj(poolTotal)}
              </span>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <label
              htmlFor="contribute-amount"
              className="label-cine text-[10px] text-muted-foreground"
            >
              Amount (JBBJ)
            </label>
            <div className="relative">
              <input
                id="contribute-amount"
                inputMode="numeric"
                autoComplete="off"
                value={digits ? formatJbbj(BigInt(digits)) : ""}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(null);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? "contribute-error" : undefined}
                placeholder="10,000"
                data-ocid="contribute.amount.input"
                className="glass-field h-14 w-full px-4 pr-20 font-mono text-2xl tabular-nums"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs tracking-widest text-muted-foreground">
                JBBJ
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {PRESETS.map((p) => {
                const active = parsed === p;
                return (
                  <button
                    key={p.toString()}
                    type="button"
                    onClick={() => {
                      setAmount(p.toString());
                      setError(null);
                    }}
                    data-ocid={`contribute.preset.${p.toString()}.button`}
                    className={cn(
                      "h-9 rounded-sm border font-mono text-[11px] tabular-nums outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.97]",
                      active
                        ? "border-accent/70 text-accent"
                        : "border-foreground/15 text-foreground/70 hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    {Intl.NumberFormat("en-US", { notation: "compact" }).format(
                      Number(p),
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p
              id="contribute-error"
              role="alert"
              data-ocid="contribute.error_state"
              className="text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={contribute.isPending || !valid}
            data-ocid="contribute.submit_button"
            className={dialogPrimaryButton}
          >
            {contribute.isPending && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            )}
            {contribute.isPending ? "Adding…" : "Contribute"}
          </button>
          <p className="text-center text-[11px] leading-relaxed text-muted-foreground/80">
            Demo mode — amounts are recorded, no tokens are transferred.
          </p>
        </form>
      )}
    </ActionDialog>
  );
}
