import { type SettlementConfig, createActor } from "@/backend";
import { NOT_READY, unwrapBounty } from "@/lib/errors";
import { useActor } from "@caffeineai/core-infrastructure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const settingsQueryKeys = {
  settlement: ["settlementConfig"] as const,
};

/** Token settlement config. Real settlement stays disabled + unverified. */
export function useSettlementConfig() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<SettlementConfig | null>({
    queryKey: settingsQueryKeys.settlement,
    queryFn: async () => {
      if (!actor) return null;
      return actor.getSettlementConfig();
    },
    enabled: !!actor && !isFetching,
  });
}

export interface SetSettlementConfigVars {
  ledgerCanisterId: string | null;
  standard: string | null;
}

export function useSetSettlementConfig() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      ledgerCanisterId,
      standard,
    }: SetSettlementConfigVars) => {
      if (!actor) throw new Error(NOT_READY);
      unwrapBounty(
        await actor.setSettlementConfig(
          ledgerCanisterId?.trim() || null,
          standard?.trim() || null,
        ),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: settingsQueryKeys.settlement,
      });
    },
  });
}
