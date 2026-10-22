import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Loader2, LogIn } from "lucide-react";

interface SignInPromptProps {
  message?: string;
  ocid?: string;
}

/** Inline sign-in call to action used inside gated dialogs and pages. */
export function SignInPrompt({
  message = "Sign in with Internet Identity to take part.",
  ocid = "signin_prompt",
}: SignInPromptProps) {
  const { login, isInitializing, isLoggingIn, isLoginError, loginError } =
    useInternetIdentity();
  const failed = isLoginError && !isLoggingIn;
  return (
    <div className="flex flex-col items-center gap-5 py-4 text-center">
      <p className="text-sm leading-relaxed text-muted-foreground">{message}</p>
      {failed && (
        <div
          role="alert"
          data-ocid={`${ocid}.error_state`}
          className="max-w-sm rounded-sm border border-destructive/40 px-4 py-3"
        >
          <p className="font-body text-sm leading-snug text-foreground">
            Sign-in didn't complete. Please try again.
          </p>
          {loginError?.message && (
            <p className="mt-1 break-words font-body text-xs leading-snug text-muted-foreground">
              {loginError.message}
            </p>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => login()}
        aria-busy={isLoggingIn}
        disabled={isInitializing || isLoggingIn}
        data-ocid={`${ocid}.primary_button`}
        className="label-cine flex h-11 items-center gap-2.5 rounded-sm bg-primary px-6 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-50"
      >
        {isLoggingIn ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
        ) : (
          <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
        )}
        {isLoggingIn ? "Signing in…" : failed ? "Try again" : "Sign in"}
      </button>
    </div>
  );
}
