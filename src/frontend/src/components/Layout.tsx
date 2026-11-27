import {
  SECTION_PATH,
  type Section,
  glideToSection,
  isMainSection,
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
import { AuthControl, ProfileIconButton } from "./shared/AuthControl";
import { NotificationBell } from "./shared/NotificationBell";
import { ProfileGate } from "./shared/ProfileGate";

export const navLinkClass =
  "nav-item inline-flex h-11 items-center px-1.5 text-[11px] md:px-2 md:text-xs";
export const navLinkActiveClass = navLinkClass;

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
  const mainSection = useSpatialNavStore((s) => s.mainSection);
  // The active tab is the one shown beneath the profile overlay.
  const activeTab =
    section === null ? null : isMainSection(section) ? section : mainSection;
  const profileOpen = section === "profile";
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
  const toggleProfile = () => goTo(profileOpen ? mainSection : "profile");
  const year = new Date().getFullYear();
  const host = encodeURIComponent(window.location.hostname);

  return (
    <div className="relative h-dvh overflow-hidden bg-background">
      <header className="fixed inset-x-0 top-0 z-50 bg-gradient-to-b from-background/80 to-transparent">
        <div className="absolute right-3 top-0 flex h-14 items-center md:right-6 md:h-16">
          <ProfileIconButton active={profileOpen} onToggle={toggleProfile} />
        </div>
        <div className="absolute right-3 top-full mt-1 flex items-center gap-3 md:right-[4.75rem] md:top-0 md:mt-0 md:h-16 lg:gap-5">
          {/* CREATE belongs to the ERECTION tab only. */}
          {activeTab === "erection" && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              aria-haspopup="dialog"
              aria-label="Create"
              data-ocid="nav.create.link"
              className="nav-item inline-flex h-11 items-center gap-2 px-1.5 text-xs"
            >
              <Plus className="h-4 w-4 lg:h-3 lg:w-3" strokeWidth={1.5} />
              <span className="hidden lg:inline">CREATE</span>
            </button>
          )}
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
            onClick={() => glideToSection("mission")}
            aria-current={activeTab === "mission" ? "page" : undefined}
            className={navLinkClass}
          >
            MISSION
          </Link>
          <NavDot />
          <Link
            to="/erection"
            data-ocid="nav.erection.link"
            data-testid="nav-erection"
            onClick={() => glideToSection("erection")}
            aria-current={activeTab === "erection" ? "page" : undefined}
            className={navLinkClass}
          >
            ERECTION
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
