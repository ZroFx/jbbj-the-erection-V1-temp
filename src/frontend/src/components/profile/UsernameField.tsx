import { useIsUsernameAvailable } from "@/hooks/useQueries";
import { cn } from "@/lib/utils";
import { Check, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";

export const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

export type UsernameState =
  | "empty"
  | "invalid"
  | "checking"
  | "available"
  | "taken"
  | "yours";

/** Debounced live availability for a username draft. */
export function useUsernameState(value: string, current?: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), 350);
    return () => window.clearTimeout(t);
  }, [value]);

  const valid = USERNAME_PATTERN.test(value);
  const isCurrent = !!current && value.toLowerCase() === current.toLowerCase();
  const query = useIsUsernameAvailable(
    valid && !isCurrent && debounced === value ? debounced : "",
  );

  let state: UsernameState;
  if (!value) state = "empty";
  else if (!valid) state = "invalid";
  else if (isCurrent) state = "yours";
  else if (debounced !== value || query.isLoading || query.data === undefined)
    state = "checking";
  else state = query.data ? "available" : "taken";
  return state;
}

const COPY: Record<UsernameState, string> = {
  empty: "3–20 letters, digits or underscores.",
  invalid: "Use 3–20 letters, digits or underscores only.",
  checking: "Checking availability…",
  available: "Available. It's yours to claim.",
  taken: "Already claimed. Try another.",
  yours: "This is your current username.",
};

export function UsernameHint({
  state,
  id,
}: {
  state: UsernameState;
  id: string;
}) {
  const bad = state === "invalid" || state === "taken";
  const good = state === "available" || state === "yours";
  return (
    <p
      id={id}
      aria-live="polite"
      data-ocid={
        bad ? "profile_edit.username.error_state" : "profile_edit.username.hint"
      }
      className={cn(
        "flex items-center gap-2 text-xs transition-smooth",
        bad && "text-destructive",
        good && "text-line",
        !bad && !good && "text-muted-foreground",
      )}
    >
      {state === "checking" && (
        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
      )}
      {good && <Check className="h-3 w-3" strokeWidth={1.75} />}
      {bad && <X className="h-3 w-3" strokeWidth={1.75} />}
      {COPY[state]}
    </p>
  );
}
