import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCallerProfile } from "@/hooks/useQueries";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ChevronDown,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  UserRound,
  UserRoundPen,
} from "lucide-react";
import { Avatar } from "./Avatar";

const itemClass =
  "label-cine cursor-pointer gap-3 rounded-sm px-3 py-2.5 text-[10px] text-foreground/75 focus:bg-foreground/[0.06] focus:text-foreground";

/** Top-right profile icon: the user's avatar when signed in, else a generic user icon. */
export function ProfileIconButton({
  active,
  onToggle,
}: {
  active: boolean;
  onToggle: () => void;
}) {
  const { isAuthenticated } = useInternetIdentity();
  const { data: profile } = useCallerProfile();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={active ? "Close profile" : "Open profile"}
      aria-pressed={active}
      data-ocid="nav.profile.button"
      data-testid="nav-profile"
      className={`group inline-flex h-11 w-11 items-center justify-center rounded-full outline-none transition-transform duration-200 ease-out hover:scale-[1.08] focus-visible:ring-2 focus-visible:ring-primary motion-reduce:hover:scale-100 ${active ? "text-primary" : "text-foreground/70 hover:text-primary"}`}
    >
      {isAuthenticated && profile ? (
        <Avatar
          blob={profile.avatar}
          name={profile.username}
          size="sm"
          className={active ? "ring-2 ring-primary" : undefined}
        />
      ) : (
        <span
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors duration-200 ${active ? "border-primary bg-primary/15" : "border-foreground/30 group-hover:border-primary"}`}
        >
          <UserRound className="h-4 w-4" strokeWidth={1.75} />
        </span>
      )}
    </button>
  );
}

/** Header sign-in pill, or account menu when signed in. */
export function AuthControl({ onCreate }: { onCreate?: () => void }) {
  const {
    login,
    clear,
    isAuthenticated,
    isInitializing,
    isLoggingIn,
    isLoginError,
    loginError,
  } = useInternetIdentity();
  const queryClient = useQueryClient();
  const { data: profile } = useCallerProfile();

  if (!isAuthenticated) {
    const detail = loginError?.message;
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => login()}
          disabled={isInitializing || isLoggingIn}
          aria-label={isLoggingIn ? "Signing in" : "Sign in"}
          aria-busy={isLoggingIn}
          data-ocid="nav.signin.button"
          className="nav-item nav-item-pill inline-flex h-9 w-9 items-center justify-center gap-2 text-xs disabled:opacity-50 lg:w-auto lg:px-4"
        >
          {isLoggingIn ? (
            <Loader2
              className="h-3.5 w-3.5 animate-spin lg:hidden"
              strokeWidth={1.5}
            />
          ) : (
            <LogIn className="h-3.5 w-3.5 lg:hidden" strokeWidth={1.5} />
          )}
          <span className="hidden lg:inline">
            {isLoggingIn ? "Signing in" : "Sign in"}
          </span>
        </button>
        {isLoginError && !isLoggingIn && (
          <div
            role="alert"
            data-ocid="nav.signin.error_state"
            className="glass-panel absolute right-0 top-full z-50 mt-2 w-64 rounded-sm p-3 text-left"
          >
            <p className="font-body text-xs leading-snug text-foreground">
              Sign-in didn't complete. Please try again.
            </p>
            {detail && (
              <p className="mt-1 break-words font-body text-[11px] leading-snug text-muted-foreground">
                {detail}
              </p>
            )}
            <button
              type="button"
              onClick={() => login()}
              data-ocid="nav.signin.retry_button"
              className="label-cine mt-2 h-8 text-[10px] text-primary outline-none transition-smooth hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
            >
              Try again
            </button>
          </div>
        )}
      </div>
    );
  }

  const signOut = () => {
    clear();
    queryClient.clear();
  };

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label="Account menu"
        data-ocid="nav.account.dropdown_menu"
        className="nav-item nav-item-pill inline-flex h-9 w-9 items-center justify-center"
      >
        <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={10}
        onWheel={(e) => e.stopPropagation()}
        className="glass-panel w-56 rounded-sm border-0 p-1.5 text-foreground"
      >
        <DropdownMenuLabel className="px-3 py-2">
          <span className="block truncate font-body text-sm text-foreground">
            {profile ? `@${profile.username}` : "Signed in"}
          </span>
          <span className="label-cine mt-1 block text-[9px] text-muted-foreground">
            {profile ? "Your account" : "Profile not set up"}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-foreground/10" />
        {profile && (
          <DropdownMenuItem asChild className={itemClass}>
            <Link
              to="/u/$username"
              params={{ username: profile.username }}
              data-ocid="nav.account.public_profile.link"
            >
              <UserRound className="h-3.5 w-3.5" strokeWidth={1.5} />
              Public profile
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild className={itemClass}>
          <Link to="/profile/edit" data-ocid="nav.account.edit_profile.link">
            <UserRoundPen className="h-3.5 w-3.5" strokeWidth={1.5} />
            {profile ? "Edit profile" : "Set up profile"}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => onCreate?.()}
          className={itemClass}
          data-ocid="nav.account.create.link"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          CREATE
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-foreground/10" />
        <DropdownMenuItem
          onSelect={signOut}
          className={itemClass}
          data-ocid="nav.account.signout.button"
        >
          <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
