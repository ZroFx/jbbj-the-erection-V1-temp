import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

const SECTION_IDS = Array.from({ length: 3 }, (_, i) => `profile-skel-${i}`);

/** Layout-matched loading skeleton for ProfileView. */
export function ProfileSkeleton({ ocid }: { ocid: string }) {
  return (
    <div data-ocid={`${ocid}.loading_state`} aria-busy="true">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
        <Skeleton className="h-24 w-24 rounded-full bg-foreground/10" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-3 w-40 bg-foreground/10" />
          <Skeleton className="h-14 w-72 max-w-full bg-foreground/10" />
        </div>
      </div>
      <Skeleton className="mt-8 h-5 w-full max-w-xl bg-foreground/10" />
      <Skeleton className="mt-12 h-24 w-full bg-foreground/[0.07]" />
      {SECTION_IDS.map((id) => (
        <div key={id} className="mt-10 border-t border-foreground/10 pt-10">
          <Skeleton className="h-7 w-52 bg-foreground/10" />
          <Skeleton className="mt-5 h-14 w-full bg-foreground/[0.06]" />
        </div>
      ))}
    </div>
  );
}

interface ProfileMessageProps {
  ocid: string;
  eyebrow: string;
  title: string;
  line: string;
  children?: ReactNode;
}

/** Centered cinematic message used for not-found / missing-profile states. */
export function ProfileMessage({
  ocid,
  eyebrow,
  title,
  line,
  children,
}: ProfileMessageProps) {
  return (
    <div
      data-ocid={ocid}
      className="animate-fade-up mx-auto flex max-w-xl flex-col items-center py-16 text-center"
    >
      <span className="label-cine text-muted-foreground">{eyebrow}</span>
      <h1 className="text-cine-title text-silver-fade mt-6 break-words pb-2 text-5xl md:text-6xl">
        {title}
      </h1>
      <div className="hairline-divider my-8 w-48" />
      <p className="text-base leading-relaxed text-muted-foreground">{line}</p>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        {children}
      </div>
    </div>
  );
}

export const profilePrimaryLink =
  "label-cine inline-flex h-11 items-center justify-center gap-2.5 rounded-sm bg-primary px-6 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.98]";

export const profileGhostLink =
  "label-cine inline-flex h-11 items-center justify-center gap-2.5 rounded-sm border border-foreground/20 px-6 text-[10px] text-foreground/80 outline-none transition-smooth hover:border-foreground/50 hover:bg-foreground/[0.04] hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]";

export function BackToClimbLink() {
  return (
    <Link to="/" data-ocid="profile.home.link" className={profileGhostLink}>
      Back to the climb
    </Link>
  );
}
