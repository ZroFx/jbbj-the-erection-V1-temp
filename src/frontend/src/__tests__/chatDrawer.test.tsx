import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useRef } from "react";
import {
  type MockInstance,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ChatDrawer } from "../components/chat/ChatDrawer";
import { useAscensionController } from "../hooks/useAscensionController";
import {
  CAMERA_ANCHORS,
  getCameraTarget,
  getCameraY,
} from "../lib/ascension/cameraController";
import {
  SCENE_DEPTH,
  drawerWidthPx,
  getOpenness,
  sceneOffsetPx,
  sceneShiftPx,
  useSceneOffset,
} from "../lib/ascension/sceneOffset";
import { useAscensionStore } from "../lib/ascension/store";
import { useChatDrawerStore } from "../lib/chat/chatDrawerStore";
import {
  enterErectionNav,
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

vi.mock("@/components/chat/ProposalsCarousel", () => ({
  ProposalsCarousel: () => null,
}));

vi.mock("@/components/chat/ChatPanel", () => ({
  ChatPanel: ({ channelId }: { channelId: string }) => (
    <div data-testid="chat-panel-stub">{channelId}</div>
  ),
}));

/**
 * Component/integration coverage of the right-side ChatDrawer: the CHAT tab,
 * open/close through the store, the shared spring that slides the drawer and
 * offsets the scene, wheel/touch isolation from the scroll controller, the
 * mobile (full-width, scene not shifted) rule and stacking above the radio
 * dock. ChatPanel is stubbed here (its guest/member behaviour is covered with
 * the in-memory backend in appShellNavDialogsChat and chat tests); the layout
 * is driven through a fake dock rect because jsdom has no layout engine.
 */

type ObserverCallback = () => void;

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;
  constructor(public callback: ObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(el: Element) {
    this.observed.push(el);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
}

const FALLBACK_BOTTOM = 76;
const DOCK_GAP = 8;
const SETTLE_MS = 2_000;

let dock: HTMLDivElement | null = null;
let dockTop = 0;
let dockHeight = 0;
let originalRO: typeof ResizeObserver | undefined;
let originalWidth = 1024;

function addDock(top: number, height: number) {
  dockTop = top;
  dockHeight = height;
  dock = document.createElement("div");
  dock.setAttribute("data-ocid", "radio.dock");
  dock.getBoundingClientRect = () =>
    ({
      top: dockTop,
      bottom: dockTop + dockHeight,
      height: dockHeight,
      left: 0,
      right: 0,
      width: 100,
      x: 0,
      y: dockTop,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(dock);
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
}

/** Advances the fake clock (rAF + performance) so the shared spring runs. */
function settle(ms = SETTLE_MS) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

const bottomOf = () => screen.getByTestId("chat-drawer").style.bottom;
const slidePercent = () => {
  const slide = screen.getByTestId("chat-drawer-panel").parentElement;
  const match = /translate3d\((-?[\d.e+-]+)%/.exec(
    slide?.style.transform ?? "",
  );
  if (!match) throw new Error(`no slide transform: ${slide?.style.transform}`);
  return Number(match[1]);
};

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "Date",
      "performance",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
  installMatchMedia(false);
  resetAscensionStore();
  originalWidth = window.innerWidth;
  FakeResizeObserver.instances = [];
  originalRO = globalThis.ResizeObserver;
  globalThis.ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    writable: true,
    value: 800,
  });
  // Start every test fully closed and settled.
  useChatDrawerStore.getState().setOpen(false);
  settle();
});

afterEach(() => {
  cleanup();
  resetSpatialNav();
  useChatDrawerStore.getState().setOpen(false);
  settle();
  vi.useRealTimers();
  dock?.remove();
  dock = null;
  setViewportWidth(originalWidth);
  if (originalRO) globalThis.ResizeObserver = originalRO;
  else (globalThis as { ResizeObserver?: unknown }).ResizeObserver = undefined;
});

describe("ChatDrawer open / close", () => {
  it("shows only the CHAT tab while closed, with the general panel hidden", () => {
    render(<ChatDrawer />);
    const drawer = screen.getByTestId("chat-drawer");
    const tab = screen.getByTestId("chat-drawer-tab");
    expect(drawer).toHaveAttribute("data-open", "false");
    expect(tab).toHaveTextContent("CHAT");
    expect(tab).toHaveAttribute("aria-expanded", "false");
    expect(tab).toHaveAccessibleName("Open chat");
    expect(screen.getByTestId("chat-drawer-panel").style.visibility).toBe(
      "hidden",
    );
    expect(slidePercent()).toBe(100);
    expect(screen.getByTestId("chat-panel-stub")).toHaveTextContent("general");
  });

  it("opens from the tab, slides in on the shared spring, and closes from the in-panel button", () => {
    render(<ChatDrawer />);
    fireEvent.click(screen.getByTestId("chat-drawer-tab"));
    expect(useChatDrawerStore.getState().open).toBe(true);
    expect(screen.getByTestId("chat-drawer")).toHaveAttribute(
      "data-open",
      "true",
    );
    expect(screen.getByTestId("chat-drawer-tab")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByTestId("chat-drawer-tab")).toHaveAccessibleName(
      "Close chat",
    );

    settle();
    expect(getOpenness()).toBe(1);
    expect(slidePercent()).toBeCloseTo(0, 6);
    expect(screen.getByTestId("chat-drawer-panel").style.visibility).toBe(
      "visible",
    );
    expect(screen.getByTestId("chat-panel-stub")).toHaveTextContent("general");

    fireEvent.click(screen.getByTestId("chat-drawer-close"));
    expect(useChatDrawerStore.getState().open).toBe(false);
    settle();
    expect(getOpenness()).toBe(0);
    expect(slidePercent()).toBeCloseTo(100, 6);
    expect(screen.getByTestId("chat-drawer-panel").style.visibility).toBe(
      "hidden",
    );
  });

  it("toggles from the tab (open then closed) and closes on Escape from inside the drawer", () => {
    render(<ChatDrawer />);
    const tab = screen.getByTestId("chat-drawer-tab");
    fireEvent.click(tab);
    expect(useChatDrawerStore.getState().open).toBe(true);
    fireEvent.click(tab);
    expect(useChatDrawerStore.getState().open).toBe(false);

    fireEvent.click(tab);
    expect(useChatDrawerStore.getState().open).toBe(true);
    fireEvent.keyDown(screen.getByTestId("chat-drawer-close"), {
      key: "Escape",
    });
    expect(useChatDrawerStore.getState().open).toBe(false);
  });

  it("ignores Escape while already closed", () => {
    render(<ChatDrawer />);
    fireEvent.keyDown(screen.getByTestId("chat-drawer-tab"), {
      key: "Escape",
    });
    expect(useChatDrawerStore.getState().open).toBe(false);
    expect(screen.getByTestId("chat-drawer")).toHaveAttribute(
      "data-open",
      "false",
    );
  });

  it("the store drives the shared scene spring in both directions", () => {
    const { setOpen, toggle } = useChatDrawerStore.getState();
    act(() => setOpen(true));
    settle();
    expect(getOpenness()).toBe(1);
    act(() => toggle());
    expect(useChatDrawerStore.getState().open).toBe(false);
    settle();
    expect(getOpenness()).toBe(0);
  });
});

describe("scene offset follows the drawer", () => {
  function Shifted({ depth }: { depth: number }) {
    const ref = useRef<HTMLDivElement>(null);
    useSceneOffset(ref, depth);
    return <div data-testid="probe" ref={ref} />;
  }

  it("shifts a layer left by openness x half the drawer width x its depth on desktop", () => {
    setViewportWidth(1200);
    render(<Shifted depth={SCENE_DEPTH.hero} />);
    const probe = screen.getByTestId("probe");
    expect(probe.style.transform).toContain("translate3d(0px");

    act(() => useChatDrawerStore.getState().setOpen(true));
    settle();
    const half = drawerWidthPx(1200) / 2;
    expect(sceneOffsetPx(SCENE_DEPTH.hero)).toBeCloseTo(-half, 6);
    expect(sceneOffsetPx(SCENE_DEPTH.background)).toBeCloseTo(
      -half * SCENE_DEPTH.background,
      6,
    );
    expect(probe.style.transform).toBe(`translate3d(${-half}px, 0, 0)`);

    act(() => useChatDrawerStore.getState().setOpen(false));
    settle();
    expect(sceneOffsetPx(SCENE_DEPTH.hero) === 0).toBe(true);
  });

  it("is 33% of the viewport (min 320px) on desktop and full width below md", () => {
    expect(drawerWidthPx(1600)).toBe(528);
    expect(drawerWidthPx(1000)).toBe(330);
    expect(drawerWidthPx(800)).toBe(320);
    expect(drawerWidthPx(768)).toBe(320);
    expect(drawerWidthPx(767)).toBe(767);
    expect(drawerWidthPx(390)).toBe(390);
  });

  it("does not shift the scene on mobile: the drawer is an overlay", () => {
    expect(sceneShiftPx(767)).toBe(0);
    expect(sceneShiftPx(390)).toBe(0);
    expect(sceneShiftPx(768)).toBe(160);
    setViewportWidth(390);
    act(() => useChatDrawerStore.getState().setOpen(true));
    settle();
    expect(getOpenness()).toBe(1);
    expect(sceneOffsetPx(SCENE_DEPTH.mid) === 0).toBe(true);
  });

  it("is full width below md and a third of the viewport from md up", () => {
    render(<ChatDrawer />);
    const cls = screen.getByTestId("chat-drawer").className;
    expect(cls).toContain("w-full");
    expect(cls).toContain("md:w-[max(20rem,33vw)]");
    expect(cls).toMatch(/(^|\s)right-0(\s|$)/);
  });
});

describe("wheel and touch over the drawer never reach the scroll controller", () => {
  it("stops wheel and touchmove at the drawer but lets the same events through elsewhere", () => {
    render(<ChatDrawer />);
    const seen: string[] = [];
    const onWheel = () => seen.push("wheel");
    const onTouch = () => seen.push("touchmove");
    window.addEventListener("wheel", onWheel);
    window.addEventListener("touchmove", onTouch);
    try {
      fireEvent.wheel(screen.getByTestId("chat-drawer-panel"), { deltaY: 120 });
      fireEvent.touchMove(screen.getByTestId("chat-drawer-panel"));
      expect(seen).toEqual([]);

      fireEvent.wheel(document.body, { deltaY: 120 });
      fireEvent.touchMove(document.body);
      expect(seen).toEqual(["wheel", "touchmove"]);
    } finally {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchmove", onTouch);
    }
  });

  it("leaves the shared scroll target untouched when scrolling the open drawer, while page wheel still scrolls", () => {
    function Harness() {
      useAscensionController();
      return <ChatDrawer />;
    }
    // The timeline scroll target only follows the wheel on the ERECTION tab.
    enterErectionNav();
    render(<Harness />);
    act(() => useChatDrawerStore.getState().setOpen(true));
    settle();
    useAscensionStore.setState({ target: 0.5, progress: 0.5 });

    fireEvent.wheel(screen.getByTestId("chat-drawer-panel"), { deltaY: -200 });
    fireEvent.touchStart(screen.getByTestId("chat-drawer-panel"), {
      touches: [{ clientY: 400 }],
    });
    fireEvent.touchMove(screen.getByTestId("chat-drawer-panel"), {
      touches: [{ clientY: 100 }],
    });
    settle(1_000);
    expect(useAscensionStore.getState().target).toBe(0.5);
    expect(useAscensionStore.getState().progress).toBe(0.5);

    fireEvent.wheel(document.body, { deltaY: -200 });
    settle(1_000);
    expect(useAscensionStore.getState().target).toBeGreaterThan(0.5);
  });

  it("on JBBJ the open drawer does not move the camera, while page wheel glides it to the information section", () => {
    function Harness() {
      useAscensionController();
      return <ChatDrawer />;
    }
    resetSpatialNav();
    render(<Harness />);
    act(() => useChatDrawerStore.getState().setOpen(true));
    settle();
    expect(getCameraTarget()).toBe(CAMERA_ANCHORS.jbbj);

    fireEvent.wheel(screen.getByTestId("chat-drawer-panel"), { deltaY: 200 });
    settle(1_000);
    expect(getCameraTarget()).toBe(CAMERA_ANCHORS.jbbj);
    expect(getCameraY()).toBe(0);

    fireEvent.wheel(document.body, { deltaY: 200 });
    settle(3_000);
    expect(getCameraTarget()).toBe(CAMERA_ANCHORS.info);
    expect(getCameraY()).toBeGreaterThan(0);
  });
});

describe("ChatDrawer stacking above the radio dock", () => {
  it("uses a fallback offset when there is no radio dock", () => {
    render(<ChatDrawer />);
    expect(bottomOf()).toBe(`${FALLBACK_BOTTOM}px`);
  });

  it("anchors to the right edge and stacks directly above the dock with a gap", () => {
    addDock(700, 100);
    render(<ChatDrawer />);
    expect(bottomOf()).toBe(`${800 - 700 + DOCK_GAP}px`);
    expect(screen.getByTestId("chat-drawer").className).not.toMatch(
      /(^|\s)left-/,
    );
  });

  it("re-stacks when the dock resizes (ResizeObserver) and on window resize", () => {
    addDock(700, 100);
    render(<ChatDrawer />);
    expect(bottomOf()).toBe("108px");
    const observer = FakeResizeObserver.instances.at(-1);
    expect(observer?.observed).toContain(dock);

    dockTop = 560;
    dockHeight = 240;
    act(() => observer?.callback());
    expect(bottomOf()).toBe(`${800 - 560 + DOCK_GAP}px`);

    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      writable: true,
      value: 900,
    });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(bottomOf()).toBe(`${900 - 560 + DOCK_GAP}px`);
  });

  it("falls back when the dock is collapsed to zero height", () => {
    addDock(800, 0);
    render(<ChatDrawer />);
    expect(bottomOf()).toBe(`${FALLBACK_BOTTOM}px`);
  });

  it("works when ResizeObserver is unavailable", () => {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = undefined;
    addDock(700, 100);
    render(<ChatDrawer />);
    expect(bottomOf()).toBe("108px");
  });

  it("disconnects its observer and listeners on unmount", () => {
    addDock(700, 100);
    const { unmount } = render(<ChatDrawer />);
    const observer = FakeResizeObserver.instances.at(-1);
    const remove: MockInstance = vi.spyOn(window, "removeEventListener");
    unmount();
    expect(observer?.disconnected).toBe(true);
    expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
    remove.mockRestore();
  });
});
