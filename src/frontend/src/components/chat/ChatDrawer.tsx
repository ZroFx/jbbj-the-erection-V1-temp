import { ChatPanel } from "@/components/chat/ChatPanel";
import { ProposalsCarousel } from "@/components/chat/ProposalsCarousel";
import { getOpenness, subscribeSceneOffset } from "@/lib/ascension/sceneOffset";
import { useChatDrawerStore } from "@/lib/chat/chatDrawerStore";
import { ChevronRight, MessageCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const DOCK_SELECTOR = '[data-ocid="radio.dock"]';
/** Gap between the drawer's bottom edge and the radio dock below it, in px. */
const DOCK_GAP = 8;
const FALLBACK_BOTTOM = 76;

/**
 * Right-side sidecar chat. Closed, only the vertical CHAT bookmark tab shows at
 * the right edge; opened, the panel (about 33% of a desktop viewport, full
 * width below md) slides in with the tab riding its left edge. The slide reads
 * the shared spring openness each frame, the same value that offsets the scene,
 * so the drawer and the aquarium move as one. It stacks above the background,
 * timeline and hero but below the foreground swimmer canvas and the radio dock.
 */
export function ChatDrawer() {
  const open = useChatDrawerStore((s) => s.open);
  const setOpen = useChatDrawerStore((s) => s.setOpen);
  const toggle = useChatDrawerStore((s) => s.toggle);
  const frameRef = useRef<HTMLElement>(null);
  const slideRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [bottom, setBottom] = useState(FALLBACK_BOTTOM);

  // Slide and panel visibility follow the shared spring each frame.
  useLayoutEffect(() => {
    const apply = () => {
      const o = getOpenness();
      if (slideRef.current) {
        slideRef.current.style.transform = `translate3d(${(1 - o) * 100}%, 0, 0)`;
      }
      if (panelRef.current) {
        panelRef.current.style.visibility = o <= 0.001 ? "hidden" : "visible";
      }
    };
    apply();
    return subscribeSceneOffset(apply);
  }, []);

  // Stay clear of the radio dock, tracking its collapsed/expanded size.
  useEffect(() => {
    const measure = () => {
      const rect = document
        .querySelector(DOCK_SELECTOR)
        ?.getBoundingClientRect();
      if (!rect || rect.height === 0) {
        setBottom(FALLBACK_BOTTOM);
        return;
      }
      setBottom(Math.round(window.innerHeight - rect.top + DOCK_GAP));
    };
    measure();
    window.addEventListener("resize", measure);
    const dock = document.querySelector(DOCK_SELECTOR);
    const observer =
      dock && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    if (dock) observer?.observe(dock);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, []);

  // Wheel / touch input over the drawer must never reach the timeline.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("touchmove", stop, { passive: true });
    return () => {
      el.removeEventListener("wheel", stop);
      el.removeEventListener("touchmove", stop);
    };
  }, []);

  return (
    <aside
      ref={frameRef}
      aria-label="Chat drawer"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) setOpen(false);
      }}
      data-ocid="chat_drawer.root"
      data-testid="chat-drawer"
      data-open={open}
      style={{ bottom }}
      className="pointer-events-none fixed right-0 top-24 z-[38] w-full md:top-[4.5rem] md:w-[max(20rem,33vw)]"
    >
      <div
        ref={slideRef}
        className="pointer-events-none absolute inset-0 will-change-transform"
      >
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="chat-drawer-panel"
          aria-label={open ? "Close chat" : "Open chat"}
          data-ocid="chat_drawer.toggle"
          data-testid="chat-drawer-tab"
          className="label-cine pointer-events-auto absolute right-full top-1/2 -mt-14 flex h-28 w-11 flex-col items-center justify-center gap-2 rounded-l-lg border border-r-0 border-foreground/20 bg-card/90 text-[10px] text-foreground shadow-lg outline-none backdrop-blur-xl transition-colors hover:bg-primary/25 focus-visible:ring-2 focus-visible:ring-ring md:w-9"
        >
          <MessageCircle
            className="h-3.5 w-3.5 text-accent"
            strokeWidth={1.5}
          />
          <span className="[writing-mode:vertical-rl]">CHAT</span>
        </button>
        <section
          ref={panelRef}
          id="chat-drawer-panel"
          aria-label="General chat"
          data-ocid="chat_drawer.panel"
          data-testid="chat-drawer-panel"
          className="pointer-events-auto absolute inset-0 flex flex-col overflow-hidden border-l border-foreground/15 bg-card/90 text-foreground shadow-2xl backdrop-blur-xl"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 px-4 pt-2">
            <span className="label-cine flex items-center gap-2 text-[10px] text-muted-foreground">
              <MessageCircle
                className="h-3.5 w-3.5 text-accent"
                strokeWidth={1.5}
              />
              General chat
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              data-ocid="chat_drawer.close_button"
              data-testid="chat-drawer-close"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground/80 outline-none transition-smooth hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-95 md:h-9 md:w-9"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </header>
          <div className="flex min-h-0 flex-1 flex-col p-3 pt-1">
            <ProposalsCarousel />
            <ChatPanel
              channelId="general"
              compact
              className="h-full min-h-0 flex-1 rounded-md border-0 bg-transparent shadow-none"
            />
          </div>
        </section>
      </div>
    </aside>
  );
}
