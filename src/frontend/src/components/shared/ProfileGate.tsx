import { useCallerProfile } from "@/hooks/useQueries";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

/**
 * First sign-in: when a signed-in principal has no profile yet, send them
 * to /profile/edit exactly once per principal per session.
 */
export function ProfileGate() {
  const { isAuthenticated, identity } = useInternetIdentity();
  const { data: profile, isLoading, isFetched } = useCallerProfile();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const handled = useRef<string | null>(null);
  const principal = isAuthenticated
    ? (identity?.getPrincipal().toText() ?? null)
    : null;

  useEffect(() => {
    if (!principal || isLoading || !isFetched || profile !== null) return;
    if (handled.current === principal) return;
    handled.current = principal;
    if (pathname !== "/profile/edit") void navigate({ to: "/profile/edit" });
  }, [principal, isLoading, isFetched, profile, pathname, navigate]);

  return null;
}
