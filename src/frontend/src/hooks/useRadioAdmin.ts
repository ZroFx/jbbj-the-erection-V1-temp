import { RadioError, createActor } from "@/backend";
import type { Track } from "@/backend";
import { useActor } from "@caffeineai/core-infrastructure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const NOT_READY = "Backend is not ready yet";

export const radioAdminKeys = {
  pending: ["radio", "admin", "pending"] as const,
  all: ["radio", "admin", "all"] as const,
};

/** Friendly copy for each RadioError variant. */
export function radioErrorMessage(err: RadioError): string {
  switch (err) {
    case RadioError.notAdmin:
      return "Only admins can review radio submissions.";
    case RadioError.notFound:
      return "That song no longer exists. Refresh the list and try again.";
    case RadioError.anonymous:
      return "Sign in to continue.";
    case RadioError.profileRequired:
      return "Set up your profile before continuing.";
    default:
      return "Something went wrong. Please try again.";
  }
}

type RadioResult<T> =
  | { __kind__: "ok"; ok: T }
  | { __kind__: "err"; err: RadioError };

function unwrapRadio<T>(res: RadioResult<T>): T {
  if (res.__kind__ === "err") throw new Error(radioErrorMessage(res.err));
  return res.ok;
}

/** Admin: submissions waiting for review. */
export function useAdminPendingTracks() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<Track[]>({
    queryKey: radioAdminKeys.pending,
    queryFn: async () => {
      if (!actor) throw new Error(NOT_READY);
      return unwrapRadio(await actor.listPendingTracks());
    },
    enabled: !!actor && !isFetching,
  });
}

/** Admin: every track regardless of status. */
export function useAdminAllTracks() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<Track[]>({
    queryKey: radioAdminKeys.all,
    queryFn: async () => {
      if (!actor) throw new Error(NOT_READY);
      return unwrapRadio(await actor.listAllTracks());
    },
    enabled: !!actor && !isFetching,
  });
}

function useInvalidateRadio() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ["radio"] });
  };
}

export function useApproveTrack() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateRadio();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error(NOT_READY);
      return unwrapRadio(await actor.approveTrack(id));
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export function useRejectTrack() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateRadio();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error(NOT_READY);
      return unwrapRadio(await actor.rejectTrack(id));
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export function useRemoveTrack() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateRadio();
  return useMutation({
    mutationFn: async (id: bigint) => {
      if (!actor) throw new Error(NOT_READY);
      unwrapRadio(await actor.removeTrack(id));
    },
    onSuccess: () => {
      invalidate();
    },
  });
}
