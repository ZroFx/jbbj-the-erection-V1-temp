import { ChatError, type ChatMessage, createActor } from "@/backend";
import { friendlyError } from "@/hooks/useQueries";
import { useActor } from "@caffeineai/core-infrastructure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

const PAGE_SIZE = 30;
const POLL_MS = 5000;
export const CHAT_MAX_LENGTH = 500;

export interface ChatState {
  messages: ChatMessage[];
  hasMore: boolean;
}

export const chatKeys = {
  channel: (channelId: string) => ["chat", channelId] as const,
};

/* ------------------------------------------------------------------ */
/* Friendly errors                                                     */
/* ------------------------------------------------------------------ */

export function chatErrorMessage(err: ChatError): string {
  switch (err) {
    case ChatError.anonymous:
      return "Sign in to join the chat.";
    case ChatError.profileRequired:
      return "Create your profile before chatting.";
    case ChatError.invalidChannel:
      return "This chat channel isn't available.";
    case ChatError.emptyMessage:
      return "Write something before sending.";
    case ChatError.messageTooLong:
      return `Messages can be up to ${CHAT_MAX_LENGTH} characters.`;
    case ChatError.tooFast:
      return "You're sending messages too fast. Wait a couple of seconds.";
    case ChatError.rateLimited:
      return "You've hit the chat rate limit. Take a short breather and try again.";
    case ChatError.duplicate:
      return "You just sent that exact message.";
    case ChatError.notFound:
      return "That message no longer exists.";
    case ChatError.notAdmin:
      return "Only admins can remove messages.";
  }
}

/** A backend ChatError carried through React Query's error channel. */
export class ChatActionError extends Error {
  readonly code: ChatError;
  constructor(code: ChatError) {
    super(chatErrorMessage(code));
    this.name = "ChatActionError";
    this.code = code;
  }
}

/** Readable text for any error thrown by chat hooks. */
export function chatFailureText(error: unknown): string {
  return error instanceof ChatActionError
    ? error.message
    : friendlyError(error);
}

/* ------------------------------------------------------------------ */
/* Cache helpers                                                       */
/* ------------------------------------------------------------------ */

/** Merge, drop deleted, de-duplicate by id and sort oldest-first. */
function mergeMessages(
  existing: ChatMessage[],
  incoming: ChatMessage[],
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of existing) byId.set(m.id.toString(), m);
  for (const m of incoming) byId.set(m.id.toString(), m);
  return [...byId.values()]
    .filter((m) => !m.deleted)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export function useChatMessages(channelId: string) {
  const { actor, isFetching } = useActor(createActor);
  const queryClient = useQueryClient();
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);

  const query = useQuery<ChatState>({
    queryKey: chatKeys.channel(channelId),
    queryFn: async () => {
      if (!actor) throw new Error("Backend is not ready yet");
      const page = await actor.listChatMessages(
        channelId,
        null,
        BigInt(PAGE_SIZE),
      );
      return {
        messages: mergeMessages([], page.messages),
        hasMore: page.hasMore,
      };
    },
    enabled: !!actor && !isFetching,
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const isReady = query.isSuccess;

  // Poll for new messages while the tab is visible.
  useEffect(() => {
    if (!actor || isFetching || !isReady) return;
    const key = chatKeys.channel(channelId);
    let busy = false;
    let active = true;

    const poll = async () => {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const current = queryClient.getQueryData<ChatState>(key);
        const last = current?.messages[current.messages.length - 1];
        const fresh = await actor.getChatLatest(channelId, last?.id ?? null);
        if (!active || fresh.length === 0) return;
        queryClient.setQueryData<ChatState>(key, (prev) =>
          prev
            ? { ...prev, messages: mergeMessages(prev.messages, fresh) }
            : prev,
        );
      } catch {
        // Transient polling failures are ignored; the next tick retries.
      } finally {
        busy = false;
      }
    };

    const timer = window.setInterval(() => void poll(), POLL_MS);
    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [actor, isFetching, isReady, channelId, queryClient]);

  /** Loads the page before the oldest cached message. Resolves true on success. */
  const loadOlder = useCallback(async (): Promise<boolean> => {
    const key = chatKeys.channel(channelId);
    const current = queryClient.getQueryData<ChatState>(key);
    if (!actor || !current || !current.hasMore) return false;
    const oldest = current.messages[0];
    if (!oldest) return false;
    setIsLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await actor.listChatMessages(
        channelId,
        oldest.id,
        BigInt(PAGE_SIZE),
      );
      queryClient.setQueryData<ChatState>(key, (prev) =>
        prev
          ? {
              messages: mergeMessages(page.messages, prev.messages),
              hasMore: page.hasMore,
            }
          : prev,
      );
      return true;
    } catch (error) {
      setOlderError(friendlyError(error));
      return false;
    } finally {
      setIsLoadingOlder(false);
    }
  }, [actor, channelId, queryClient]);

  return {
    messages: query.data?.messages ?? [],
    hasMore: query.data?.hasMore ?? false,
    isLoading: isFetching || query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    loadOlder,
    isLoadingOlder,
    olderError,
  };
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export function usePostChatMessage(channelId: string) {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (text: string) => {
      if (!actor) throw new Error("Backend is not ready yet");
      const result = await actor.postChatMessage(channelId, text);
      if (result.__kind__ === "err") throw new ChatActionError(result.err);
      return result.ok;
    },
    onSuccess: (message) => {
      queryClient.setQueryData<ChatState>(
        chatKeys.channel(channelId),
        (prev) =>
          prev
            ? { ...prev, messages: mergeMessages(prev.messages, [message]) }
            : prev,
      );
    },
  });
}

export function useDeleteChatMessage(channelId: string) {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (messageId: bigint) => {
      if (!actor) throw new Error("Backend is not ready yet");
      const result = await actor.deleteChatMessage(channelId, messageId);
      if (result.__kind__ === "err") throw new ChatActionError(result.err);
      return messageId;
    },
    onSuccess: (messageId) => {
      queryClient.setQueryData<ChatState>(
        chatKeys.channel(channelId),
        (prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.filter((m) => m.id !== messageId),
              }
            : prev,
      );
    },
  });
}
