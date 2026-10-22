/**
 * Test-only replacement for `@caffeineai/core-infrastructure`.
 *
 * Use in a test file with:
 *   vi.mock("@caffeineai/core-infrastructure", async () =>
 *     (await import("./mockInfra")).infraModule);
 *
 * Internet Identity is simulated by a tiny store (`signIn`/`signOut`), and
 * `useActor` hands every hook the shared in-memory `FakeBackend`, whose
 * `caller` follows the signed-in principal. No network, no real identities.
 */
import type { Principal } from "@icp-sdk/core/principal";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { type ReactNode, useMemo, useSyncExternalStore } from "react";
import { vi } from "vitest";
import { ALICE, FakeBackend } from "./fakeBackend";

interface AuthState {
  principal: Principal | null;
  nextLogin: Principal;
  listeners: Set<() => void>;
}

const auth: AuthState = {
  principal: null,
  nextLogin: ALICE,
  listeners: new Set(),
};

export let backend = new FakeBackend();

function notify() {
  for (const l of auth.listeners) l();
}

export function signIn(principal: Principal): void {
  auth.principal = principal;
  backend.caller = principal;
  notify();
}

export function signOut(): void {
  auth.principal = null;
  backend.caller = null;
  notify();
}

/** Sets which principal the next simulated II `login()` signs in as. */
export function setNextLogin(principal: Principal): void {
  auth.nextLogin = principal;
}

/** Fresh backend + signed-out state; call in `beforeEach`. */
export function resetInfra(): FakeBackend {
  backend = new FakeBackend();
  auth.principal = null;
  auth.nextLogin = ALICE;
  infraModule.login.mockClear();
  infraModule.clear.mockClear();
  notify();
  return backend;
}

function subscribe(listener: () => void) {
  auth.listeners.add(listener);
  return () => auth.listeners.delete(listener);
}

function useInternetIdentity() {
  const principal = useSyncExternalStore(subscribe, () => auth.principal);
  const identity = useMemo(
    () => (principal ? { getPrincipal: () => principal } : undefined),
    [principal],
  );
  return {
    login: infraModule.login,
    clear: infraModule.clear,
    identity,
    isAuthenticated: !!principal,
    isInitializing: false,
    isLoggingIn: false,
    isLoginSuccess: !!principal,
    isLoginError: false,
    loginStatus: principal ? "success" : "idle",
  };
}

function useActor(_createActor: unknown) {
  useSyncExternalStore(subscribe, () => auth.principal);
  return { actor: backend, isFetching: false };
}

function InternetIdentityProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export const infraModule = {
  useInternetIdentity,
  useActor,
  InternetIdentityProvider,
  login: vi.fn(() => signIn(auth.nextLogin)),
  clear: vi.fn(() => signOut()),
};

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
}

/**
 * `render` wrapper for components that now read react-query hooks (the timeline
 * cards carry admin Edit/Delete controls that call `useIsAdmin`). Pair it with
 * the `@caffeineai/core-infrastructure` mock above.
 */
export function QueryWrapper({ children }: { children: ReactNode }) {
  const client = useMemo(() => makeQueryClient(), []);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/**
 * Renders one page component inside a memory router (so `Link` works) and a
 * fresh QueryClient. `routes` adds extra paths so navigations have a target.
 */
export function renderWithRouter(
  page: () => ReactNode,
  opts: {
    path?: string;
    url?: string;
    routes?: Array<{ path: string; component: () => ReactNode }>;
  } = {},
) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const extra = (opts.routes ?? []).map((r) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: r.path,
      component: r.component,
    }),
  );
  const main = createRoute({
    getParentRoute: () => rootRoute,
    path: opts.path ?? "/",
    component: page,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([main, ...extra]),
    history: createMemoryHistory({
      initialEntries: [opts.url ?? opts.path ?? "/"],
    }),
  });
  const queryClient = makeQueryClient();
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router as any} />
    </QueryClientProvider>,
  );
  return { ...utils, router, queryClient };
}

/** jsdom gaps that Radix dialogs/selects and media previews rely on. */
export function installDomShims(): void {
  if (!("ResizeObserver" in window)) {
    class RO {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    Object.defineProperty(window, "ResizeObserver", {
      configurable: true,
      writable: true,
      value: RO,
    });
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      writable: true,
      value: RO,
    });
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.releasePointerCapture = () => {};
  }
  if (!URL.createObjectURL) {
    URL.createObjectURL = () => "blob:test";
    URL.revokeObjectURL = () => {};
  }
  if (!Blob.prototype.arrayBuffer) {
    Blob.prototype.arrayBuffer = function arrayBuffer(this: Blob) {
      return new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(this);
      });
    };
  }
}
