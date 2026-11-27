import {
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { Layout } from "./components/Layout";
import { parseChallengeMode } from "./components/create/ChallengeModeTabs";
import ChallengePage from "./pages/Challenge";
import CreatePledgePage from "./pages/CreatePledge";
import CreatePostPage from "./pages/CreatePost";
import NotificationsPage from "./pages/NotificationsPage";
import ProfileEditPage from "./pages/ProfileEdit";
import PublicProfilePage from "./pages/PublicProfile";
import { RadioAdminPage } from "./pages/admin/RadioAdminPage";
import SettingsPage from "./pages/admin/SettingsPage";

const rootRoute = createRootRoute({ component: Layout });

/** "/" (JBBJ), "/mission", "/erection" and "/profile" (overlay) are sections of one persistent scene that Layout renders. */
const SpatialRoute = () => null;

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: SpatialRoute,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/mission",
    component: SpatialRoute,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/erection",
    component: SpatialRoute,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/profile",
    component: SpatialRoute,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/profile/edit",
    component: ProfileEditPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/challenge/$id",
    component: ChallengePage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/u/$username",
    component: PublicProfilePage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/pledge/new",
    validateSearch: (search: Record<string, unknown>) => ({
      mode: parseChallengeMode(search.mode),
    }),
    component: CreatePledgePage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/post/new",
    component: CreatePostPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/notifications",
    component: NotificationsPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/settings",
    component: SettingsPage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/radio",
    component: RadioAdminPage,
  }),
]);

const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  return <RouterProvider router={router} />;
}
