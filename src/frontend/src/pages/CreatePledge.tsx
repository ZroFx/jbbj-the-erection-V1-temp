import {
  CHALLENGE_MODES,
  ChallengeModeTabs,
} from "@/components/create/ChallengeModeTabs";
import { LoadMeUpForm } from "@/components/create/LoadMeUpForm";
import { ProposalForm } from "@/components/create/ProposalForm";
import { PledgeForm } from "@/components/pledge/PledgeForm";
import { SignInPrompt } from "@/components/shared/SignInPrompt";
import { SubPage, SubPageHeading } from "@/components/shared/SubPage";
import { Skeleton } from "@/components/ui/skeleton";
import { useCallerProfile } from "@/hooks/useQueries";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Link, useSearch } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

export default function CreatePledgePage() {
  const { isAuthenticated, isInitializing } = useInternetIdentity();
  const { data: profile, isLoading } = useCallerProfile();
  const { mode } = useSearch({ from: "/pledge/new" });
  const current = CHALLENGE_MODES.find((m) => m.value === mode);

  let body: React.ReactNode;
  if (isInitializing || (isAuthenticated && isLoading)) {
    body = (
      <div
        data-ocid="create_pledge.loading_state"
        className="glass-panel flex max-w-2xl flex-col gap-6 p-10"
      >
        {["a", "b", "c", "d"].map((k) => (
          <Skeleton key={k} className="h-11 w-full rounded-sm bg-muted/40" />
        ))}
      </div>
    );
  } else if (!isAuthenticated) {
    body = (
      <div
        data-ocid="create_pledge.signin.panel"
        className="glass-panel shadow-elevated mx-auto max-w-xl p-10"
      >
        <SignInPrompt
          message="Sign in to start a challenge."
          ocid="create_pledge.signin"
        />
      </div>
    );
  } else if (!profile) {
    body = (
      <div
        data-ocid="create_pledge.empty_state"
        className="glass-panel shadow-elevated mx-auto flex max-w-xl flex-col items-center gap-5 p-10 text-center"
      >
        <p className="font-display text-3xl italic text-foreground">
          Who's making the promise?
        </p>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Challenges carry your name and socials. Set up your profile first.
        </p>
        <Link
          to="/profile/edit"
          data-ocid="create_pledge.profile.link"
          className="label-cine group flex h-11 items-center gap-2.5 rounded-sm bg-primary px-6 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]"
        >
          Create profile
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform duration-500 group-hover:translate-x-1"
            strokeWidth={1.5}
          />
        </Link>
      </div>
    );
  } else {
    body =
      mode === "load" ? (
        <LoadMeUpForm />
      ) : mode === "hard" ? (
        <ProposalForm />
      ) : (
        <PledgeForm profile={profile} />
      );
  }

  return (
    <SubPage ocid="create_pledge">
      <SubPageHeading
        eyebrow={<span>New challenge</span>}
        title="Set the terms."
      >
        <p className="mt-6 max-w-xl text-sm leading-relaxed text-muted-foreground md:text-base">
          {current?.blurb}
        </p>
      </SubPageHeading>
      <div className="mt-8">
        <ChallengeModeTabs mode={mode} />
      </div>
      <div className="hairline-divider my-10" />
      {body}
    </SubPage>
  );
}
