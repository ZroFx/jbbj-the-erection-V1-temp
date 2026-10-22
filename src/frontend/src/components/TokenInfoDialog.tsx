import {
  glassCloseClass,
  glassDialogClass,
  useIsolateScrollInput,
} from "@/components/MissionDialog";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMarketCap, useMarketData } from "@/hooks/useMarketData";
import { POOL_ID, TOKEN_LEDGER_ID } from "@/lib/market/types";
import { useDialogStore } from "@/lib/ui/dialogStore";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import { useEffect, useState } from "react";

const BUY_LINKS = [
  {
    label: "ICPSwap",
    href: "https://app.icpswap.com/",
    hint: "Swap ICP for JBBJ",
  },
  {
    label: "GeckoTerminal",
    href: `https://www.geckoterminal.com/icp/pools/${POOL_ID}`,
    hint: "Live pool, price and chart",
  },
] as const;

const UNAVAILABLE = "Unavailable";

function formatPrice(price: number | null): string {
  if (price === null || !Number.isFinite(price) || price <= 0)
    return UNAVAILABLE;
  return `$${price.toLocaleString("en-US", {
    maximumSignificantDigits: 4,
    maximumFractionDigits: 12,
  })}`;
}

function formatSupply(supply: number | null): string {
  if (supply === null || !Number.isFinite(supply) || supply <= 0)
    return UNAVAILABLE;
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(supply);
}

function Metric({
  label,
  value,
  testId,
}: { label: string; value: string; testId: string }) {
  const unavailable = value === UNAVAILABLE;
  return (
    <div className="min-w-0 rounded-2xl border border-primary/20 bg-background/40 px-4 py-3">
      <dt className="font-body text-[10px] font-semibold uppercase tracking-[0.16em] text-foreground/60">
        {label}
      </dt>
      <dd
        data-testid={testId}
        className={`mt-1 break-words font-mono text-sm tabular-nums ${unavailable ? "text-foreground/50" : "text-foreground"}`}
      >
        {value}
      </dd>
    </div>
  );
}

function LiveMetrics() {
  const m = useMarketData();
  const loading = m.status === "loading";
  const show = (v: string) => (loading ? "…" : v);
  return (
    <section aria-label="Live market metrics" data-ocid="token.metrics.section">
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Metric
          label="Market cap"
          testId="token-info-mc"
          value={show(formatMarketCap(m.marketCapUsd) ?? UNAVAILABLE)}
        />
        <Metric
          label="Price"
          testId="token-info-price"
          value={show(formatPrice(m.priceUsd))}
        />
        <Metric
          label="Total supply"
          testId="token-info-supply"
          value={show(formatSupply(m.circulatingSupply))}
        />
      </dl>
      {(m.status === "unavailable" || m.status === "stale") && (
        <p
          data-ocid="token.metrics.error_state"
          className="mt-2 font-body text-xs text-foreground/60"
        >
          {m.status === "stale"
            ? "Showing the last known figures; live data is catching up."
            : "Live market data is unavailable right now."}
        </p>
      )}
    </section>
  );
}

function CopyLedgerId() {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(TOKEN_LEDGER_ID);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex items-center gap-2 rounded-2xl border border-primary/20 bg-background/40 py-2 pl-4 pr-2">
      <code
        data-testid="token-ledger-id"
        className="min-w-0 flex-1 break-all font-mono text-xs text-foreground"
      >
        {TOKEN_LEDGER_ID}
      </code>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={
          copied ? "Ledger canister ID copied" : "Copy ledger canister ID"
        }
        data-testid="token-ledger-copy"
        data-ocid="token.copy_button"
        className="nav-item inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3 text-[11px]"
      >
        {copied ? (
          <Check className="h-4 w-4" strokeWidth={2} />
        ) : (
          <Copy className="h-4 w-4" strokeWidth={2} />
        )}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h3 className="font-display text-lg font-extrabold leading-tight text-primary">
      {children}
    </h3>
  );
}

export function TokenInfoDialog() {
  const open = useDialogStore((s) => s.tokenOpen);
  const closeToken = useDialogStore((s) => s.closeToken);

  useIsolateScrollInput(open);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeToken()}>
      <DialogContent
        showCloseButton={false}
        data-testid="token-info-dialog"
        data-ocid="token.dialog"
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className={glassDialogClass}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 px-6 pt-4">
          <span className="font-body text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
            The token
          </span>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close token info"
              data-ocid="token.close_button"
              className={glassCloseClass}
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </DialogClose>
        </div>

        <div className="flex min-h-0 flex-1 touch-pan-y flex-col gap-6 overflow-y-auto overscroll-contain px-6 pb-8 pt-2">
          <div>
            <DialogTitle className="text-cine-title text-4xl text-primary md:text-5xl">
              $JBBJ
            </DialogTitle>
            <DialogDescription className="mt-3 font-body text-base leading-relaxed text-foreground/90">
              JBBJ is an ICRC-1 token on the Internet Computer: a standard,
              transparent ledger token you can hold in any ICRC-1 compatible
              wallet and trade on Internet Computer exchanges.
            </DialogDescription>
          </div>

          {open && <LiveMetrics />}

          <section
            aria-label="Ledger canister"
            data-ocid="token.ledger.section"
          >
            <SectionTitle>Ledger canister ID</SectionTitle>
            <div className="mt-2">
              <CopyLedgerId />
            </div>
          </section>

          <section aria-label="Lore" data-ocid="token.lore.section">
            <SectionTitle>The lore</SectionTitle>
            <p className="mt-2 font-body text-sm leading-relaxed text-foreground/80">
              It started as a joke nobody could stop. Now the market cap is the
              only thing standing between the community and a timeline full of
              ridiculous challenges. Every new high unlocks another one. The
              creator can't dodge them, and the crowd keeps score.
            </p>
          </section>

          <section aria-label="How to buy" data-ocid="token.buy.section">
            <SectionTitle>How to buy</SectionTitle>
            <ol className="mt-2 list-decimal space-y-1 pl-5 font-body text-sm leading-relaxed text-foreground/80">
              <li>Get ICP and a wallet that supports ICRC-1 tokens.</li>
              <li>Open a swap below and connect your wallet.</li>
              <li>Swap ICP for JBBJ and check the ledger ID above matches.</li>
            </ol>
            <ul className="mt-3 flex flex-col gap-2">
              {BUY_LINKS.map((l, i) => (
                <li key={l.label}>
                  <a
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-ocid={`token.buy.link.${i + 1}`}
                    className="nav-item flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-primary/30 px-4 py-2 text-[11px]"
                  >
                    <span className="flex min-w-0 flex-col items-start">
                      <span>{l.label}</span>
                      <span className="text-[10px] font-normal normal-case tracking-normal text-foreground/60">
                        {l.hint}
                      </span>
                    </span>
                    <ExternalLink
                      className="h-4 w-4 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
