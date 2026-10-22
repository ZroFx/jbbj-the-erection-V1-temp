import { cn } from "@/lib/utils";
import { useNavigate } from "@tanstack/react-router";

export type ChallengeMode = "in" | "load" | "hard";

export const CHALLENGE_MODES: {
  value: ChallengeMode;
  label: string;
  blurb: string;
}[] = [
  {
    value: "in",
    label: "I'M IN",
    blurb: "Put your own pledge on the line at a market cap you pick.",
  },
  {
    value: "load",
    label: "LOAD ME UP",
    blurb:
      "Set the minimum JBBJ load that must be verified before you go live.",
  },
  {
    value: "hard",
    label: "WHO'S HARD ENOUGH?",
    blurb: "Dare someone else to accept your terms from the chat drawer.",
  },
];

/** Validates the `mode` search param; anything unknown falls back to I'M IN. */
export function parseChallengeMode(value: unknown): ChallengeMode {
  return value === "load" || value === "hard" ? value : "in";
}

/** Mode switcher shown on the challenge create page. */
export function ChallengeModeTabs({ mode }: { mode: ChallengeMode }) {
  const navigate = useNavigate();
  return (
    <div
      role="tablist"
      aria-label="Challenge mode"
      data-ocid="create_pledge.mode.tab"
      className="flex flex-wrap gap-2"
    >
      {CHALLENGE_MODES.map((m) => {
        const active = m.value === mode;
        return (
          <button
            key={m.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() =>
              void navigate({
                to: "/pledge/new",
                search: { mode: m.value },
                replace: true,
              })
            }
            data-ocid={`create_pledge.mode_${m.value}.tab`}
            className={cn(
              "label-cine h-10 rounded-sm border px-4 text-[10px] outline-none transition-smooth hover:-translate-y-0.5 hover:border-foreground/40 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]",
              active
                ? "border-accent/70 bg-accent/10 text-accent"
                : "border-foreground/15 text-muted-foreground",
            )}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}
