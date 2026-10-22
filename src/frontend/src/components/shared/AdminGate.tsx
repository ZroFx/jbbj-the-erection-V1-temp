import { Skeleton } from "@/components/ui/skeleton";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { SignInPrompt } from "./SignInPrompt";

interface AdminGateProps {
  children: ReactNode;
  /** Prefix for data-ocid markers. */
  ocid: string;
}

/** Renders children only for admins (isCallerAdmin); otherwise an 'Admins only' notice. */
export function AdminGate({ children, ocid }: AdminGateProps) {
  const { isAuthenticated, isInitializing } = useInternetIdentity();
  const { isAdmin, isPending } = useIsAdmin();

  if (isInitializing || (isAuthenticated && isPending)) {
    return (
      <div
        data-ocid={`${ocid}.loading_state`}
        className="mt-10 flex flex-col gap-3"
      >
        <Skeleton className="h-10 w-1/3 bg-foreground/5" />
        <Skeleton className="h-40 w-full bg-foreground/5" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="glass-panel mx-auto mt-10 max-w-md rounded-sm p-8">
        <SignInPrompt
          message="Admins only. Sign in with an admin account to continue."
          ocid={`${ocid}.signin`}
        />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div
        role="alert"
        data-ocid={`${ocid}.error_state`}
        className="glass-panel mx-auto mt-10 flex max-w-md flex-col items-center gap-5 rounded-sm p-8 text-center"
      >
        <ShieldAlert className="h-6 w-6 text-accent" strokeWidth={1.25} />
        <div>
          <p className="text-cine-title text-3xl text-foreground">
            Admins only
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            This area is reserved for JBBJ admins. Your account doesn't have
            access.
          </p>
        </div>
        <Link
          to="/"
          data-ocid={`${ocid}.back.link`}
          className="label-cine flex h-11 items-center rounded-sm border border-foreground/25 px-5 text-[10px] text-foreground/80 outline-none transition-smooth hover:border-foreground/60 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
        >
          Back to home
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
