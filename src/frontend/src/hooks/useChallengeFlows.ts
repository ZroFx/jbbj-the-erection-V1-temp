import {
  type BountyCard,
  type BountyError,
  ExternalBlob,
  type LoadMeUpInput,
  type PendingLoad,
  type PledgeInput,
  type PledgeMedia,
  PostMediaKind,
  type ProposalInput,
  createActor,
} from "@/backend";
import { useActor, useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { pledgeErrorMessage, queryKeys } from "./useQueries";

const NOT_READY = "Backend is not ready yet";

/* ------------------------------------------------------------------ */
/* Keys                                                                */
/* ------------------------------------------------------------------ */

export const challengeFlowKeys = {
  openProposals: ["open-proposals"] as const,
  myPendingLoads: (principal: string | null) =>
    ["my-pending-loads", principal] as const,
  myPendingLoadsAll: ["my-pending-loads"] as const,
};

/* ------------------------------------------------------------------ */
/* Media helper                                                        */
/* ------------------------------------------------------------------ */

export const MAX_MEDIA_BYTES = 100 * 1024 * 1024;

/** Map an uploaded file to a media kind (image/video/gif), not a MIME type. */
export function pledgeMediaKind(file: File): PostMediaKind {
  if (file.type === "image/gif") return PostMediaKind.gif;
  if (file.type.startsWith("video/")) return PostMediaKind.video;
  return PostMediaKind.image;
}

/** Returns a readable error for an unusable file, or null when it is fine. */
export function validateMediaFile(file: File): string | null {
  if (!/^(image|video)\//.test(file.type)) {
    return "Upload an image, GIF or video file.";
  }
  if (file.size > MAX_MEDIA_BYTES) return "That file is over 100 MB.";
  return null;
}

/** Convert an uploaded File into the PledgeMedia argument. */
export async function fileToPledgeMedia(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<PledgeMedia> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let media = ExternalBlob.fromBytes(bytes, file.type, file.name);
  if (onProgress) {
    onProgress(0);
    media = media.withUploadProgress(onProgress);
  }
  return { media, mediaKind: pledgeMediaKind(file) };
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export function bountyErrorMessage(err: BountyError): string {
  switch (err.__kind__) {
    case "anonymous":
      return "Sign in to continue.";
    case "profileRequired":
      return "Set up your profile before taking part.";
    case "unauthorized":
      return "You can't accept your own proposal.";
    case "invalidState":
      return /already.*accepted/i.test(err.invalidState)
        ? "Someone already accepted this proposal."
        : err.invalidState || "This proposal can't be accepted right now.";
    case "notFound":
      return "That proposal could not be found.";
    case "moderated":
      return "That proposal is no longer available.";
    case "invalidInput":
      return err.invalidInput || "Some details are missing or invalid.";
    case "invalidAmount":
      return "Enter an amount greater than zero.";
    case "notEligible":
      return err.notEligible || "You aren't eligible to do that yet.";
    case "alreadyVoted":
      return "You already voted on this.";
    case "alreadyClaimed":
      return "This was already claimed.";
  }
}

/* ------------------------------------------------------------------ */
/* Pledges with teaser                                                 */
/* ------------------------------------------------------------------ */

export interface CreatePledgeWithTeaserVars {
  input: PledgeInput;
  teaser: PledgeMedia | null;
}

export function useCreatePledgeWithTeaser() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      input,
      teaser,
    }: CreatePledgeWithTeaserVars): Promise<bigint> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.createPledgeWithTeaser(input, teaser);
      if (res.__kind__ === "err") throw new Error(pledgeErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.pledges });
      void queryClient.invalidateQueries({ queryKey: queryKeys.pledgeMedia });
      void queryClient.invalidateQueries({ queryKey: ["profileActivity"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.demoMarketCap });
    },
  });
}

export interface SetPledgeTeaserVars {
  pledgeId: bigint;
  teaser: PledgeMedia | null;
}

export function useSetPledgeTeaser() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      pledgeId,
      teaser,
    }: SetPledgeTeaserVars): Promise<void> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.setPledgeTeaser(pledgeId, teaser);
      if (res.__kind__ === "err") {
        const err = res.err;
        throw new Error(
          err.__kind__ === "unauthorized"
            ? "Only the creator can change this teaser."
            : err.__kind__ === "notFound"
              ? "That challenge could not be found."
              : err.invalid || "Some details are missing or invalid.",
        );
      }
    },
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.pledgeMedia });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.pledge(vars.pledgeId),
      });
    },
  });
}

/* ------------------------------------------------------------------ */
/* Proposals                                                           */
/* ------------------------------------------------------------------ */

export function useOpenProposals() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<BountyCard[]>({
    queryKey: challengeFlowKeys.openProposals,
    queryFn: async () => {
      if (!actor) return [];
      return actor.listOpenProposals();
    },
    enabled: !!actor && !isFetching,
    refetchInterval: 10_000,
    staleTime: 5_000,
  });
}

export function useCreateProposal() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProposalInput): Promise<bigint> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.createProposal(input);
      if (res.__kind__ === "err") throw new Error(bountyErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: challengeFlowKeys.openProposals,
      });
    },
  });
}

/** Resolves with the id of the new pledge created for the accepting user. */
export function useAcceptProposal() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (bountyId: bigint): Promise<bigint> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.acceptProposal(bountyId);
      if (res.__kind__ === "err") throw new Error(bountyErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: challengeFlowKeys.openProposals,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.pledges });
      void queryClient.invalidateQueries({ queryKey: queryKeys.pledgeMedia });
      void queryClient.invalidateQueries({ queryKey: ["profileActivity"] });
    },
    onError: () => {
      // A failed accept usually means the list is stale; refresh it.
      void queryClient.invalidateQueries({
        queryKey: challengeFlowKeys.openProposals,
      });
    },
  });
}

/* ------------------------------------------------------------------ */
/* LOAD ME UP                                                          */
/* ------------------------------------------------------------------ */

export function useMyPendingLoads() {
  const { actor, isFetching } = useActor(createActor);
  const { identity, isAuthenticated } = useInternetIdentity();
  const principal = isAuthenticated
    ? (identity?.getPrincipal().toText() ?? null)
    : null;
  return useQuery<PendingLoad[]>({
    queryKey: challengeFlowKeys.myPendingLoads(principal),
    queryFn: async () => {
      if (!actor) return [];
      return actor.listMyPendingLoads();
    },
    enabled: !!actor && !isFetching && !!principal,
  });
}

export function useCreateLoadMeUp() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LoadMeUpInput): Promise<bigint> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.createLoadMeUp(input);
      if (res.__kind__ === "err") throw new Error(bountyErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: challengeFlowKeys.myPendingLoadsAll,
      });
    },
  });
}
