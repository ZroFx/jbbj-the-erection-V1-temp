import { type Notification, createActor } from "@/backend";
import { NOT_READY } from "@/lib/errors";
import { useActor } from "@caffeineai/core-infrastructure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallerPrincipal } from "./useIsAdmin";

const REFETCH_MS = 15_000;

export const notificationQueryKeys = {
  all: ["notifications"] as const,
  list: (principal: string | null) =>
    ["notifications", "list", principal] as const,
  unread: (principal: string | null) =>
    ["notifications", "unread", principal] as const,
};

/** Newest first. Signed-in only. */
export function useNotifications() {
  const { actor, isFetching } = useActor(createActor);
  const principal = useCallerPrincipal();
  return useQuery<Notification[]>({
    queryKey: notificationQueryKeys.list(principal),
    queryFn: async () => {
      if (!actor) return [];
      const list = await actor.listMyNotifications();
      return [...list].sort((a, b) =>
        a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0,
      );
    },
    enabled: !!actor && !isFetching && !!principal,
    refetchInterval: REFETCH_MS,
  });
}

export function useUnreadNotificationCount() {
  const { actor, isFetching } = useActor(createActor);
  const principal = useCallerPrincipal();
  return useQuery<bigint>({
    queryKey: notificationQueryKeys.unread(principal),
    queryFn: async () => {
      if (!actor) return 0n;
      return actor.getUnreadNotificationCount();
    },
    enabled: !!actor && !isFetching && !!principal,
    refetchInterval: REFETCH_MS,
  });
}

export function useMarkNotificationRead() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error(NOT_READY);
      return actor.markNotificationRead(id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!actor) throw new Error(NOT_READY);
      return actor.markAllNotificationsRead();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    },
  });
}
