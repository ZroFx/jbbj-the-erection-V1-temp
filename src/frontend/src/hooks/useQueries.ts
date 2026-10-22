import {
  type CompletionInput,
  type ContentError,
  type MilestoneOverrideView,
  type MilestoneUpdate,
  type PledgeDetail,
  type PledgeError,
  type PledgeInput,
  type PledgeMediaView,
  type PledgeUpdate,
  type PledgeView,
  type PostInput,
  type PostUpdate,
  type PostView,
  type Profile,
  type ProfileActivity,
  type ProfileError,
  type ProfileInput,
  createActor,
} from "@/backend";
import { useActor, useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/* ------------------------------------------------------------------ */
/* Friendly errors                                                     */
/* ------------------------------------------------------------------ */

export function profileErrorMessage(err: ProfileError): string {
  switch (err.__kind__) {
    case "invalidUsername":
      return err.invalidUsername || "That username isn't valid.";
    case "usernameTaken":
      return "That username is already claimed. Try another.";
    case "anonymous":
      return "Sign in to continue.";
  }
}

export function pledgeErrorMessage(err: PledgeError): string {
  switch (err.__kind__) {
    case "profileRequired":
      return "Set up your profile before taking part.";
    case "notOpen":
      return "This challenge is no longer open.";
    case "invalidInput":
      return err.invalidInput || "Some details are missing or invalid.";
    case "anonymous":
      return "Sign in to continue.";
    case "notFound":
      return "This challenge could not be found.";
    case "invalidAmount":
      return "Enter an amount greater than zero.";
    case "notCreator":
      return "Only the creator of this pledge can mark it complete.";
  }
}

export function contentErrorMessage(err: ContentError): string {
  switch (err.__kind__) {
    case "unauthorized":
      return "You don't have permission to do that.";
    case "notFound":
      return "That item could not be found. It may already be gone.";
    case "invalid":
      return err.invalid || "Some details are missing or invalid.";
  }
}

/** Normalize unknown errors (including canister traps) into readable text. */
export function friendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/unauthori[sz]ed/i.test(raw)) return "Sign in to continue.";
  if (/not ready|actor/i.test(raw))
    return "Still connecting. Try again in a moment.";
  if (raw.length > 160) return "Something went wrong. Please try again.";
  return raw || "Something went wrong. Please try again.";
}

const NOT_READY = "Backend is not ready yet";

/* ------------------------------------------------------------------ */
/* Keys                                                                */
/* ------------------------------------------------------------------ */

export const queryKeys = {
  callerProfile: (principal: string | null) =>
    ["callerProfile", principal] as const,
  profile: (username: string) => ["profile", username.toLowerCase()] as const,
  usernameAvailable: (username: string) =>
    ["usernameAvailable", username.toLowerCase()] as const,
  profileActivity: (username: string) =>
    ["profileActivity", username.toLowerCase()] as const,
  pledges: ["pledges"] as const,
  pledge: (id: bigint) => ["pledge", id.toString()] as const,
  demoMarketCap: ["demoMarketCap"] as const,
  posts: ["posts"] as const,
  hiddenMilestones: ["milestone", "hidden"] as const,
  milestoneOverrides: ["milestone", "overrides"] as const,
  pledgeMedia: ["pledge-media"] as const,
};

/* ------------------------------------------------------------------ */
/* Profiles                                                            */
/* ------------------------------------------------------------------ */

export function useCallerProfile() {
  const { actor, isFetching } = useActor(createActor);
  const { identity, isAuthenticated } = useInternetIdentity();
  const principal = isAuthenticated
    ? (identity?.getPrincipal().toText() ?? null)
    : null;

  const query = useQuery<Profile | null>({
    queryKey: queryKeys.callerProfile(principal),
    queryFn: async () => {
      if (!actor) throw new Error(NOT_READY);
      return actor.getCallerProfile();
    },
    enabled: !!actor && !isFetching && !!principal,
    retry: false,
  });

  return {
    ...query,
    isLoading: isFetching || query.isLoading,
    isFetched: !!actor && query.isFetched,
  };
}

export function useSaveCallerProfile() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProfileInput): Promise<Profile> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.saveCallerProfile(input);
      if (res.__kind__ === "err") throw new Error(profileErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["callerProfile"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: ["profileActivity"] });
      void queryClient.invalidateQueries({ queryKey: ["usernameAvailable"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.pledges });
      void queryClient.invalidateQueries({ queryKey: ["pledge"] });
    },
  });
}

export function useProfileByUsername(username: string) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<Profile | null>({
    queryKey: queryKeys.profile(username),
    queryFn: async () => {
      if (!actor) return null;
      return actor.getProfileByUsername(username);
    },
    enabled: !!actor && !isFetching && username.length > 0,
  });
}

/** Debounce in the caller; only checks once the username is 3+ chars. */
export function useIsUsernameAvailable(username: string) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<boolean>({
    queryKey: queryKeys.usernameAvailable(username),
    queryFn: async () => {
      if (!actor) return false;
      return actor.isUsernameAvailable(username);
    },
    enabled: !!actor && !isFetching && username.length >= 3,
    staleTime: 10_000,
  });
}

export function useProfileActivity(username: string) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<ProfileActivity | null>({
    queryKey: queryKeys.profileActivity(username),
    queryFn: async () => {
      if (!actor) return null;
      return actor.getProfileActivity(username);
    },
    enabled: !!actor && !isFetching && username.length > 0,
  });
}

/* ------------------------------------------------------------------ */
/* Pledges                                                             */
/* ------------------------------------------------------------------ */

export function useListPledges() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<PledgeView[]>({
    queryKey: queryKeys.pledges,
    queryFn: async () => {
      if (!actor) return [];
      return actor.listPledges();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetPledge(id: bigint | null) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<PledgeDetail | null>({
    queryKey: queryKeys.pledge(id ?? -1n),
    queryFn: async () => {
      if (!actor || id === null) return null;
      return actor.getPledge(id);
    },
    enabled: !!actor && !isFetching && id !== null,
  });
}

export function useDemoMarketCap() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<bigint>({
    queryKey: queryKeys.demoMarketCap,
    queryFn: async () => {
      if (!actor) return 0n;
      return actor.getDemoMarketCap();
    },
    enabled: !!actor && !isFetching,
  });
}

function useInvalidatePledgeData() {
  const queryClient = useQueryClient();
  return (pledgeId?: bigint) => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.pledges });
    void queryClient.invalidateQueries({ queryKey: ["profileActivity"] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.demoMarketCap });
    if (pledgeId !== undefined) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.pledge(pledgeId),
      });
    }
  };
}

export function useCreatePledge() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidatePledgeData();
  return useMutation({
    mutationFn: async (input: PledgeInput): Promise<bigint> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.createPledge(input);
      if (res.__kind__ === "err") throw new Error(pledgeErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export interface ContributeVars {
  pledgeId: bigint;
  amount: bigint;
}

export function useContributeToPledge() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidatePledgeData();
  return useMutation({
    mutationFn: async ({ pledgeId, amount }: ContributeVars): Promise<void> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.contributeToPledge(pledgeId, amount);
      if (res.__kind__ === "err") throw new Error(pledgeErrorMessage(res.err));
    },
    onSuccess: (_data, vars) => {
      invalidate(vars.pledgeId);
    },
  });
}

export interface CompleteVars {
  pledgeId: bigint;
  input: CompletionInput;
}

export function useCompletePledge() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidatePledgeData();
  return useMutation({
    mutationFn: async ({ pledgeId, input }: CompleteVars): Promise<void> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.completePledge(pledgeId, input);
      if (res.__kind__ === "err") throw new Error(pledgeErrorMessage(res.err));
    },
    onSuccess: (_data, vars) => {
      invalidate(vars.pledgeId);
    },
  });
}

/* ------------------------------------------------------------------ */
/* Posts, pledge media and milestone moderation                        */
/* ------------------------------------------------------------------ */

export function useListPosts() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<PostView[]>({
    queryKey: queryKeys.posts,
    queryFn: async () => {
      if (!actor) return [];
      return actor.listPosts();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useHiddenMilestones() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<string[]>({
    queryKey: queryKeys.hiddenMilestones,
    queryFn: async () => {
      if (!actor) return [];
      return actor.listHiddenMilestones();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useMilestoneOverrides() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<MilestoneOverrideView[]>({
    queryKey: queryKeys.milestoneOverrides,
    queryFn: async () => {
      if (!actor) return [];
      return actor.listMilestoneOverrides();
    },
    enabled: !!actor && !isFetching,
  });
}

export function usePledgeMedia() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<PledgeMediaView[]>({
    queryKey: queryKeys.pledgeMedia,
    queryFn: async () => {
      if (!actor) return [];
      return actor.listPledgeMedia();
    },
    enabled: !!actor && !isFetching,
  });
}

/** Alias: the pledge-media list is the "pledge pedia" feed of the timeline. */
export const usePledgePedia = usePledgeMedia;

function useInvalidateContent() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.posts });
    void queryClient.invalidateQueries({ queryKey: queryKeys.pledges });
    void queryClient.invalidateQueries({ queryKey: ["pledge"] });
    void queryClient.invalidateQueries({ queryKey: ["milestone"] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.pledgeMedia });
    void queryClient.invalidateQueries({ queryKey: ["profileActivity"] });
  };
}

export function useCreatePost() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async (input: PostInput): Promise<PostView> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.createPost(input);
      if (res.__kind__ === "err") throw new Error(contentErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export interface UpdatePostVars {
  id: bigint;
  update: PostUpdate;
}

export function useUpdatePost() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async ({ id, update }: UpdatePostVars): Promise<PostView> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.updatePost(id, update);
      if (res.__kind__ === "err") throw new Error(contentErrorMessage(res.err));
      return res.ok;
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export function useDeletePost() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async (id: bigint): Promise<void> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.deletePost(id);
      if (res.__kind__ === "err") throw new Error(contentErrorMessage(res.err));
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export interface UpdatePledgeVars {
  pledgeId: bigint;
  update: PledgeUpdate;
}

export function useUpdatePledge() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async ({
      pledgeId,
      update,
    }: UpdatePledgeVars): Promise<void> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.updatePledge(pledgeId, update);
      if (res.__kind__ === "err") throw new Error(contentErrorMessage(res.err));
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export function useDeletePledge() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async (pledgeId: bigint): Promise<void> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.deletePledge(pledgeId);
      if (res.__kind__ === "err") throw new Error(contentErrorMessage(res.err));
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export function useHideMilestone() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.hideMilestone(id);
      if (res.__kind__ === "err") throw new Error(contentErrorMessage(res.err));
    },
    onSuccess: () => {
      invalidate();
    },
  });
}

export interface UpdateMilestoneVars {
  id: string;
  update: MilestoneUpdate;
}

export function useUpdateMilestone() {
  const { actor } = useActor(createActor);
  const invalidate = useInvalidateContent();
  return useMutation({
    mutationFn: async ({ id, update }: UpdateMilestoneVars): Promise<void> => {
      if (!actor) throw new Error(NOT_READY);
      const res = await actor.updateMilestone(id, update);
      if (res.__kind__ === "err") throw new Error(contentErrorMessage(res.err));
    },
    onSuccess: () => {
      invalidate();
    },
  });
}
