import {
  SECTION_PATH,
  type Section,
  sectionForPath,
  useSpatialNavStore,
} from "@/lib/ui/spatialNavStore";
import {
  Link,
  Outlet,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Toaster } from "sonner";
import AscensionPage from "../pages/Ascension";
import { TokenInfoDialog } from "./TokenInfoDialog";
import { ChatDrawer } from "./chat/ChatDrawer";
import { CreateChooserDialog } from "./create/CreateChooserDialog";
import { RadioPlayer } from "./radio/RadioPlayer";
import { AdminMenu } from "./shared/AdminMenu";
import { AuthControl } from "./shared/AuthControl";
import { NotificationBell } from "./shared/NotificationBell";
import { ProfileGate } from "./shared/ProfileGate";

export const navLinkClass =
  "nav-item inline-flex h-11 items-center px-1.5 text-[11px] md:px-2 md:text-xs";
export const navLinkActiveClass = navLinkClass;
/** Center tab: about 1.4x the size of the side tabs. */
const navLinkCenterClass =
  "nav-item inline-flex h-11 items-center px-1.5 text-[15px] font-bold md:px-2 md:text-[17px]";

function NavDot() {
  return (
    <span aria-hidden="true" className="px-1 text-foreground/25 md:px-2">
      ·
    </span>
  );
}

export function Layout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const section = sectionForPath(pathname);
  const setSection = useSpatialNavStore((s) => s.setSection);
  const setNavigator = useSpatialNavStore((s) => s.setNavigator);
  const [createOpen, setCreateOpen] = useState(false);
  // The URL decides the section; the scene stays mounted across all three.
  const goTo = useCallback(
    (next: Section) => void navigate({ to: SECTION_PATH[next] }),
    [navigate],
  );
  useEffect(() => {
    setNavigator(goTo);
    return () => setNavigator(null);
  }, [goTo, setNavigator]);
  useEffect(() => {
    if (section !== null) setSection(section);
  }, [section, setSection]);
  const year = new Date().getFullYear();
  const host = encodeURIComponent(window.location.hostname);

  return (
    <div className="relative h-dvh overflow-hidden bg-background">
      <header className="fixed inset-x-0 top-0 z-50 bg-gradient-to-b from-background/80 to-transparent">
        <div className="absolute right-3 top-full mt-1 flex items-center gap-5 md:right-6 md:top-0 md:mt-0 md:h-16">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            aria-haspopup="dialog"
            data-ocid="nav.create.link"
            className="nav-item inline-flex h-11 items-center gap-2 px-1.5 text-xs"
          >
            <Plus className="h-3 w-3" strokeWidth={1.5} />
            CREATE
          </button>
          <NotificationBell />
          <AuthControl onCreate={() => setCreateOpen(true)} />
        </div>
        <nav
          aria-label="Primary"
          className="mx-auto flex h-14 max-w-5xl items-center justify-center gap-1 px-4 md:h-16"
        >
          <Link
            to="/mission"
            data-ocid="nav.mission.link"
            data-testid="nav-mission"
            aria-current={section === "mission" ? "page" : undefined}
            className={navLinkClass}
          >
            MISSION
          </Link>
          <NavDot />
          <Link
            to="/"
            data-ocid="nav.home.link"
            data-testid="nav-home"
            aria-current={section === "erection" ? "page" : undefined}
            className={navLinkCenterClass}
          >
            THE ERECTION
          </Link>
          <NavDot />
          <Link
            to="/profile"
            data-ocid="nav.profile.link"
            data-testid="nav-profile"
            aria-current={section === "profile" ? "page" : undefined}
            className={navLinkClass}
          >
            PROFILE
          </Link>
          <AdminMenu
            separator={<NavDot />}
            active={pathname.startsWith("/admin")}
            triggerClass={navLinkClass}
            activeTriggerClass={navLinkActiveClass}
          />
        </nav>
      </header>

      {section !== null ? (
        <main className="h-full">
          <AscensionPage />
        </main>
      ) : (
        <motion.main
          key={pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="h-full"
        >
          <Outlet />
        </motion.main>
      )}

      <footer className="pointer-events-none fixed bottom-0 left-0 z-50 px-4 pb-2.5 md:px-6">
        <a
          href={`https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${host}`}
          target="_blank"
          rel="noreferrer"
          className="pointer-events-auto font-body text-[10px] tracking-wider text-muted-foreground/60 transition-smooth hover:text-foreground"
        >
          © {year}. Built with love using caffeine.ai
        </a>
      </footer>

      {/* Mounted once, outside the Outlet, so playback persists across routes. */}
      <div
        data-ocid="radio.dock"
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="pointer-events-none fixed bottom-3 right-3 z-40 max-w-[calc(100vw-1.5rem)] md:bottom-4 md:right-6 [&>*]:pointer-events-auto"
      >
        <RadioPlayer />
      </div>

      {section !== null && <ChatDrawer />}
      <TokenInfoDialog />
      <CreateChooserDialog open={createOpen} onOpenChange={setCreateOpen} />

      <ProfileGate />
      <Toaster
        theme="dark"
        position="top-center"
        offset={72}
        mobileOffset={64}
        toastOptions={{
          classNames: {
            toast:
              "!rounded-sm !border !border-foreground/15 !bg-card/90 !text-foreground !backdrop-blur-xl !font-body",
            description: "!text-muted-foreground",
          },
        }}
      />
    </div>
  );
}
