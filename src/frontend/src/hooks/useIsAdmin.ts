import { createActor } from "@/backend";
import { useActor, useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useQuery } from "@tanstack/react-query";

/** Principal text of the signed-in caller, or null when anonymous. */
export function useCallerPrincipal(): string | null {
  const { identity, isAuthenticated } = useInternetIdentity();
  return isAuthenticated ? (identity?.getPrincipal().toText() ?? null) : null;
}

export const adminQueryKeys = {
  isAdmin: (principal: string | null) => ["isAdmin", principal] as const,
};

/** True only when the backend confirms the caller is an admin. */
export function useIsAdmin() {
  const { actor, isFetching } = useActor(createActor);
  const principal = useCallerPrincipal();
  const query = useQuery<boolean>({
    queryKey: adminQueryKeys.isAdmin(principal),
    queryFn: async () => {
      if (!actor) return false;
      // isCallerAdmin traps for signed-in callers who are not registered yet
      // (the provider registers them right after sign-in, which can race this
      // query). Register (idempotent) and retry once; if it still fails the
      // query errors, which callers treat as "not an admin" without blocking
      // login, and the short retry below re-checks.
      try {
        return await actor.isCallerAdmin();
      } catch {
        await actor._initialize_access_control();
        return await actor.isCallerAdmin();
      }
    },
    enabled: !!actor && !isFetching && !!principal,
    staleTime: 60_000,
    retry: 1,
    retryDelay: 1500,
  });
  return {
    ...query,
    isAdmin: query.data === true,
    /** Still resolving (signed in, but no answer yet). */
    isPending: !!principal && query.data === undefined && !query.isError,
  };
}
