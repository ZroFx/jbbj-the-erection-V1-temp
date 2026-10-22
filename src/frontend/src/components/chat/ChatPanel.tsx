import type { ChatMessage } from "@/backend";
import { ChatError } from "@/backend";
import { Avatar } from "@/components/shared/Avatar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CHAT_MAX_LENGTH,
  ChatActionError,
  chatFailureText,
  useChatMessages,
  useDeleteChatMessage,
  usePostChatMessage,
} from "@/hooks/useChat";
import { useCallerPrincipal, useIsAdmin } from "@/hooks/useIsAdmin";
import { useCallerProfile } from "@/hooks/useQueries";
import { formatRelativeTime, timestampToDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Link } from "@tanstack/react-router";
import {
  Loader2,
  LogIn,
  MessageCircle,
  RotateCw,
  SendHorizonal,
  Trash2,
} from "lucide-react";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export interface ChatPanelProps {
  channelId: string;
  compact?: boolean;
  className?: string;
}

const NEAR_BOTTOM_PX = 96;
const SKELETON_IDS = Array.from({ length: 4 }, (_, i) => `chat-skeleton-${i}`);

const ghostButton =
  "label-cine inline-flex min-h-9 items-center gap-1.5 rounded-[2px] border border-foreground/20 px-3 text-[10px] text-foreground outline-none transition-smooth hover:border-foreground/50 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-50";

function absoluteTime(message: ChatMessage): string {
  const date = timestampToDate(message.createdAt);
  return date ? date.toLocaleString("en-US") : "Unknown time";
}

interface MessageRowProps {
  message: ChatMessage;
  index: number;
  compact: boolean;
  canDelete: boolean;
  confirming: boolean;
  deleting: boolean;
  onAskDelete: (id: bigint | null) => void;
  onConfirmDelete: (id: bigint) => void;
}

function MessageRow({
  message,
  index,
  compact,
  canDelete,
  confirming,
  deleting,
  onAskDelete,
  onConfirmDelete,
}: MessageRowProps) {
  const n = index + 1;
  return (
    <li
      data-ocid={`chat.item.${n}`}
      className={cn(
        "group flex gap-3 rounded-[2px] px-2 transition-smooth hover:bg-foreground/5",
        compact ? "py-1.5" : "py-2.5",
      )}
    >
      <Avatar
        name={message.authorUsername}
        size={compact ? "xs" : "sm"}
        quiet
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <Link
            to="/u/$username"
            params={{ username: message.authorUsername }}
            data-ocid={`chat.author_link.${n}`}
            className="max-w-full truncate font-body text-sm font-semibold text-foreground outline-none transition-smooth hover:text-primary focus-visible:ring-1 focus-visible:ring-ring"
          >
            {message.authorUsername}
          </Link>
          <time
            dateTime={timestampToDate(message.createdAt)?.toISOString()}
            title={absoluteTime(message)}
            className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
          >
            {formatRelativeTime(message.createdAt)}
          </time>
        </div>
        <p className="mt-0.5 whitespace-pre-wrap break-words font-body text-sm leading-relaxed text-foreground/90">
          {message.text}
        </p>
      </div>
      {canDelete && (
        <div className="flex shrink-0 items-start gap-1.5">
          {confirming ? (
            <>
              <button
                type="button"
                disabled={deleting}
                onClick={() => onConfirmDelete(message.id)}
                data-ocid={`chat.confirm_button.${n}`}
                className={cn(
                  ghostButton,
                  "border-destructive/60 text-destructive",
                )}
              >
                {deleting ? (
                  <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                ) : null}
                Confirm
              </button>
              <button
                type="button"
                onClick={() => onAskDelete(null)}
                data-ocid={`chat.cancel_button.${n}`}
                className={ghostButton}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onAskDelete(message.id)}
              aria-label={`Delete message from ${message.authorUsername}`}
              data-ocid={`chat.delete_button.${n}`}
              className="flex h-9 w-9 items-center justify-center rounded-[2px] text-muted-foreground outline-none transition-smooth hover:text-destructive focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** Guest composer: looks like the input, but sending requires signing in. */
function GuestComposer() {
  const { login, isInitializing, isLoggingIn, isLoginError, loginError } =
    useInternetIdentity();
  const failed = isLoginError && !isLoggingIn;
  return (
    <div className="flex flex-col gap-2" data-ocid="chat.guest_composer">
      <button
        type="button"
        onClick={() => login()}
        disabled={isInitializing || isLoggingIn}
        aria-busy={isLoggingIn}
        data-ocid="chat.login_button"
        data-testid="chat-login-to-chat"
        className="glass-field flex min-h-11 w-full items-center justify-center gap-2.5 px-3 py-2.5 text-center outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.99] disabled:opacity-60"
      >
        {isLoggingIn ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
        ) : (
          <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
        )}
        <span className="label-cine text-[10px]">
          {isLoggingIn ? "SIGNING IN…" : "LOGIN TO CHAT"}
        </span>
      </button>
      {failed && (
        <p
          role="alert"
          data-ocid="chat.signin.error_state"
          className="break-words text-xs text-destructive"
        >
          Sign-in didn't complete. Please try again.
          {loginError?.message ? ` ${loginError.message}` : ""}
        </p>
      )}
    </div>
  );
}

interface ComposerProps {
  channelId: string;
  compact: boolean;
  onSent: () => void;
}

function Composer({ channelId, compact, onSent }: ComposerProps) {
  const post = usePostChatMessage(channelId);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<{ text: string; code?: ChatError } | null>(
    null,
  );
  const over = draft.length > CHAT_MAX_LENGTH;

  const submit = () => {
    if (post.isPending) return;
    const text = draft.trim();
    if (!text) {
      setError({ text: "Write something before sending." });
      return;
    }
    if (text.length > CHAT_MAX_LENGTH) {
      setError({
        text: `Messages can be up to ${CHAT_MAX_LENGTH} characters.`,
      });
      return;
    }
    setError(null);
    setDraft("");
    onSent();
    post.mutate(text, {
      onError: (e) => {
        setError({
          text: chatFailureText(e),
          code: e instanceof ChatActionError ? e.code : undefined,
        });
        setDraft((current) => (current === "" ? text : current));
      },
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col gap-2"
    >
      <label htmlFor={`chat-input-${channelId}`} className="sr-only">
        Message
      </label>
      <textarea
        id={`chat-input-${channelId}`}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={onKeyDown}
        rows={compact ? 2 : 3}
        placeholder="Say something to the school… (Enter to send, Shift+Enter for a new line)"
        aria-invalid={over || !!error}
        aria-describedby={`chat-hint-${channelId}`}
        data-ocid="chat.textarea"
        className="glass-field w-full resize-none px-3 py-2.5 font-body text-sm leading-relaxed"
      />
      <div className="flex items-start justify-between gap-3">
        <div
          id={`chat-hint-${channelId}`}
          className="min-w-0 flex-1 text-xs leading-snug"
        >
          {error ? (
            <p
              role="alert"
              data-ocid="chat.error_state"
              className="break-words text-destructive"
            >
              {error.text}{" "}
              {error.code === ChatError.profileRequired && (
                <Link
                  to="/profile/edit"
                  data-ocid="chat.profile_link"
                  className="underline underline-offset-2 hover:text-primary"
                >
                  Set up your profile
                </Link>
              )}
            </p>
          ) : (
            <span className="sr-only">
              Maximum {CHAT_MAX_LENGTH} characters
            </span>
          )}
        </div>
        <span
          data-ocid="chat.char_counter"
          className={cn(
            "shrink-0 font-mono text-[10px] tabular-nums tracking-wider",
            over ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {draft.length}/{CHAT_MAX_LENGTH}
        </span>
        <button
          type="submit"
          disabled={post.isPending || over || draft.trim() === ""}
          title={
            over
              ? "Message is too long"
              : draft.trim() === ""
                ? "Type a message to send"
                : undefined
          }
          data-ocid="chat.submit_button"
          className="label-cine flex h-11 shrink-0 items-center gap-2 rounded-sm bg-primary px-5 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-50"
        >
          {post.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
          ) : (
            <SendHorizonal className="h-3.5 w-3.5" strokeWidth={1.5} />
          )}
          {post.isPending ? "Sending…" : "Send"}
        </button>
      </div>
    </form>
  );
}

/** Reusable glass chat for any channel (general and challenge channels). */
export function ChatPanel({
  channelId,
  compact = false,
  className,
}: ChatPanelProps) {
  const principal = useCallerPrincipal();
  const { isAdmin } = useIsAdmin();
  const profileQuery = useCallerProfile();
  const chat = useChatMessages(channelId);
  const del = useDeleteChatMessage(channelId);

  const rootRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const nearBottom = useRef(true);
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const [confirmId, setConfirmId] = useState<bigint | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [, setTick] = useState(0);

  // Keep wheel / touch input inside the panel so the timeline behind it stays put.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("touchmove", stop, { passive: true });
    return () => {
      el.removeEventListener("wheel", stop);
      el.removeEventListener("touchmove", stop);
    };
  }, []);

  // Refresh relative timestamps.
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Start every channel pinned to the newest message.
  // biome-ignore lint/correctness/useExhaustiveDependencies: channelId change is the trigger
  useEffect(() => {
    nearBottom.current = true;
    anchor.current = null;
  }, [channelId]);

  const count = chat.messages.length;
  const newestId = chat.messages[count - 1]?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on list changes only
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (anchor.current) {
      el.scrollTop =
        anchor.current.top + (el.scrollHeight - anchor.current.height);
      anchor.current = null;
    } else if (nearBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [count, newestId, chat.isLoading]);

  const onScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    nearBottom.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  }, []);

  const loadOlder = async () => {
    const el = listRef.current;
    if (el) anchor.current = { height: el.scrollHeight, top: el.scrollTop };
    const ok = await chat.loadOlder();
    if (!ok) anchor.current = null;
  };

  const confirmDelete = (id: bigint) => {
    setDeleteError(null);
    del.mutate(id, {
      onSuccess: () => setConfirmId(null),
      onError: (e) => setDeleteError(chatFailureText(e)),
    });
  };

  const profile = profileQuery.data;

  return (
    <section
      ref={rootRef}
      data-ocid="chat.panel"
      data-channel={channelId}
      aria-label="Chat"
      className={cn(
        "glass-panel flex min-h-0 flex-col overflow-hidden rounded-sm",
        compact ? "h-[min(62dvh,30rem)]" : "h-[min(72dvh,46rem)] min-h-[26rem]",
        className,
      )}
    >
      <div
        ref={listRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-label="Chat messages"
        data-ocid="chat.list"
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain",
          compact ? "px-2 py-2" : "px-3 py-3 md:px-4",
        )}
      >
        {chat.isLoading ? (
          <div
            data-ocid="chat.loading_state"
            className="flex flex-col gap-4 p-2"
          >
            {SKELETON_IDS.map((id) => (
              <div key={id} className="flex gap-3">
                <Skeleton className="h-8 w-8 rounded-full bg-foreground/10" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-3 w-1/4 bg-foreground/10" />
                  <Skeleton className="h-4 w-3/4 bg-foreground/5" />
                </div>
              </div>
            ))}
          </div>
        ) : chat.isError ? (
          <div
            role="alert"
            data-ocid="chat.error_state"
            className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center"
          >
            <p className="text-sm text-muted-foreground">
              Couldn't load the chat. Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => void chat.refetch()}
              data-ocid="chat.retry_button"
              className={ghostButton}
            >
              <RotateCw className="h-3 w-3" strokeWidth={1.5} />
              Retry
            </button>
          </div>
        ) : count === 0 ? (
          <div
            data-ocid="chat.empty_state"
            className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
          >
            <MessageCircle
              className="h-8 w-8 text-muted-foreground"
              strokeWidth={1.25}
            />
            <p className="font-display text-lg text-foreground">
              No messages yet
            </p>
            <p className="max-w-xs text-sm text-muted-foreground">
              Be the first to say something in this channel.
            </p>
          </div>
        ) : (
          <>
            {chat.hasMore && (
              <div className="flex flex-col items-center gap-2 pb-3">
                <button
                  type="button"
                  onClick={() => void loadOlder()}
                  disabled={chat.isLoadingOlder}
                  data-ocid="chat.load_older_button"
                  className={ghostButton}
                >
                  {chat.isLoadingOlder && (
                    <Loader2
                      className="h-3 w-3 animate-spin"
                      strokeWidth={1.5}
                    />
                  )}
                  {chat.isLoadingOlder ? "Loading…" : "Load older messages"}
                </button>
                {chat.olderError && (
                  <p role="alert" className="text-xs text-destructive">
                    {chat.olderError}
                  </p>
                )}
              </div>
            )}
            <ul className="flex flex-col">
              {chat.messages.map((m, i) => (
                <MessageRow
                  key={m.id.toString()}
                  message={m}
                  index={i}
                  compact={compact}
                  canDelete={isAdmin}
                  confirming={confirmId === m.id}
                  deleting={del.isPending && confirmId === m.id}
                  onAskDelete={(id) => {
                    setDeleteError(null);
                    setConfirmId(id);
                  }}
                  onConfirmDelete={confirmDelete}
                />
              ))}
            </ul>
          </>
        )}
      </div>

      {deleteError && (
        <p
          role="alert"
          data-ocid="chat.delete_error_state"
          className="border-t border-destructive/40 px-4 py-2 text-xs text-destructive"
        >
          {deleteError}
        </p>
      )}

      <div
        className={cn(
          "border-t border-foreground/10 bg-background/30",
          compact ? "p-2.5" : "p-3 md:p-4",
        )}
      >
        {!principal ? (
          <GuestComposer />
        ) : profileQuery.isLoading ? (
          <Skeleton
            data-ocid="chat.composer_loading_state"
            className="h-20 w-full bg-foreground/5"
          />
        ) : profile ? (
          <Composer
            channelId={channelId}
            compact={compact}
            onSent={() => {
              nearBottom.current = true;
            }}
          />
        ) : (
          <div
            data-ocid="chat.profile_required"
            className="flex flex-col items-center gap-3 py-2 text-center"
          >
            <p className="text-sm text-muted-foreground">
              Create your profile to start chatting.
            </p>
            <Link
              to="/profile/edit"
              data-ocid="chat.profile_link"
              className="label-cine flex h-11 items-center rounded-sm bg-primary px-6 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring"
            >
              Set up profile
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
