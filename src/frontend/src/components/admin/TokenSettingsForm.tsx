import { type SettlementConfig, VerificationStatus } from "@/backend";
import { dialogPrimaryButton } from "@/components/shared/ActionDialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useSetSettlementConfig,
  useSettlementConfig,
} from "@/hooks/useSettings";
import { cn } from "@/lib/utils";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  [VerificationStatus.unverified]: "Unverified",
};

function TokenFields({ initial }: { initial: SettlementConfig | null }) {
  const [ledger, setLedger] = useState(initial?.ledgerCanisterId ?? "");
  const [standard, setStandard] = useState(initial?.standard ?? "");
  const save = useSetSettlementConfig();
  const status = initial?.verificationStatus ?? VerificationStatus.unverified;
  const realOn = initial?.realSettlementEnabled ?? false;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate(
      { ledgerCanisterId: ledger, standard },
      {
        onSuccess: () =>
          toast.success("Token settings saved — still unverified"),
        onError: (err) => toast.error(err.message),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div
        className="flex flex-wrap items-center gap-2"
        data-ocid="settings.token.status"
      >
        <span className="chip-unverified">{VERIFICATION_LABELS[status]}</span>
        <span className="chip-settlement-off">
          Real settlement: {realOn ? "On" : "Off"}
        </span>
        <span className="label-simulated">Simulated funds</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="label-cine text-[9px] text-muted-foreground">
            Candidate JBBJ ledger canister ID
          </span>
          <input
            type="text"
            value={ledger}
            onChange={(e) => setLedger(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste the canister ID to verify"
            className="glass-field h-11 w-full px-3 font-mono text-sm"
            data-ocid="settings.token.ledger.input"
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="label-cine text-[9px] text-muted-foreground">
            Token standard
          </span>
          <input
            type="text"
            value={standard}
            onChange={(e) => setStandard(e.target.value)}
            autoComplete="off"
            placeholder="e.g. ICRC-1"
            className="glass-field h-11 w-full px-3 font-mono text-sm"
            data-ocid="settings.token.standard.input"
          />
        </label>
      </div>

      <div className="flex gap-3 rounded-sm border border-dashed border-foreground/15 p-4">
        <ShieldAlert
          className="mt-0.5 h-4 w-4 shrink-0 text-accent"
          strokeWidth={1.25}
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          All JBBJ amounts are simulated until this ledger is verified and
          settlement is tested. Saving a candidate stores it for review only —
          no real tokens move and real settlement stays off.
        </p>
      </div>

      <button
        type="submit"
        disabled={save.isPending}
        className={cn(dialogPrimaryButton, "sm:w-auto sm:self-start")}
        data-ocid="settings.token.save_button"
      >
        {save.isPending ? "Saving…" : "Save candidate ledger"}
      </button>
    </form>
  );
}

/** Candidate JBBJ ledger details. Settlement stays simulated. */
export function TokenSettingsForm() {
  const config = useSettlementConfig();
  if (config.data === undefined) {
    return (
      <Skeleton
        data-ocid="settings.token.loading_state"
        className="h-48 w-full bg-foreground/5"
      />
    );
  }
  return <TokenFields initial={config.data} />;
}
