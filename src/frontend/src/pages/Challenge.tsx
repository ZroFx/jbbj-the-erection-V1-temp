import { PledgeStatus } from "@/backend";
import { ActivityHistory } from "@/components/challenge/ActivityHistory";
import { ChallengeHeader } from "@/components/challenge/ChallengeHeader";
import { CompleteDialog } from "@/components/challenge/CompleteDialog";
import { ContributeDialog } from "@/components/challenge/ContributeDialog";
import { LoadPanel } from "@/components/challenge/LoadPanel";
import { ProofView } from "@/components/challenge/ProofView";
import {
  dialogPrimaryButton,
  dialogSecondaryButton,
} from "@/components/shared/ActionDialog";
import { Avatar } from "@/components/shared/Avatar";
import { SocialLinks } from "@/components/shared/SocialLinks";
import { SubPage } from "@/components/shared/SubPage";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetPledge } from "@/hooks/useQueries";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Link, useParams } from "@tanstack/react-router";
import { ArrowLeft, LogIn } from "lucide-react";
import { useState } from "react";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

const backLink =
  "label-cine inline-flex h-10 items-center gap-2 text-[10px] text-muted-foreground outline-none transition-smooth hover:text-foreground focus-visible:text-foreground";

function ChallengeSkeleton() {
  return (
    <div
      className="grid gap-12 lg:grid-cols-12"
      data-ocid="challenge.loading_state"
    >
      <div className="flex flex-col gap-5 lg:col-span-7">
        <Skeleton className="h-3 w-48 bg-foreground/10" />
        <Skeleton className="h-20 w-4/5 bg-foreground/10" />
        <Skeleton className="h-4 w-3/5 bg-foreground/10" />
        <Skeleton className="mt-6 h-12 w-72 bg-foreground/10" />
        {["a", "b", "c"].map((k) => (
          <Skeleton key={k} className="h-5 w-full bg-foreground/[0.07]" />
        ))}
      </div>
      <div className="lg:col-span-5">
        <Skeleton className="h-96 w-full rounded-sm bg-foreground/[0.07]" />
      </div>
    </div>
  );
}

export default function ChallengePage() {
  const { id } = useParams({ from: "/challenge/$id" });
  const pledgeId = parseId(id);
  const { data, isLoading, isError, refetch } = useGetPledge(pledgeId);
  const { identity, isAuthenticated, login, isLoggingIn } =
    useInternetIdentity();
  const [contributeOpen, setContributeOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);

  const loading =
    pledgeId !== null && (isLoading || data === undefined) && !isError;

  if (loading) {
    return (
      <SubPage ocid="challenge">
        <ChallengeSkeleton />
      </SubPage>
    );
  }

  if (isError) {
    return (
      <SubPage ocid="challenge">
        <div className="max-w-lg" data-ocid="challenge.error_state">
          <span className="label-cine text-[10px] text-muted-foreground">
            Signal lost
          </span>
          <h1 className="text-cine-title text-silver-fade mt-5 text-5xl">
            Couldn't load this challenge.
          </h1>
          <button
            type="button"
            onClick={() => void refetch()}
            data-ocid="challenge.retry_button"
            className={`${dialogSecondaryButton} mt-8 w-auto`}
          >
            Try again
          </button>
        </div>
      </SubPage>
    );
  }

  if (!data) {
    return (
      <SubPage ocid="challenge">
        <div className="max-w-lg" data-ocid="challenge.empty_state">
          <span className="label-cine text-[10px] text-muted-foreground">
            Challenge · #{id}
          </span>
          <h1 className="text-cine-title text-silver-fade mt-5 pb-2 text-5xl md:text-7xl">
            Not on the timeline.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            This challenge doesn't exist, or the link is broken. Head back to
            the ascension and find one worth backing.
          </p>
          <Link
            to="/"
            data-ocid="challenge.home.link"
            className={`${dialogPrimaryButton} mt-8 w-auto`}
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Back to the timeline
          </Link>
        </div>
      </SubPage>
    );
  }

  const { pledge, contributions, activity } = data;
  const isOpen = pledge.status === PledgeStatus.open;
  const me = isAuthenticated ? identity?.getPrincipal().toText() : undefined;
  const isCreator = !!me && me === pledge.creator.toText();
  const creator = pledge.creatorProfile;

  const actions = !isOpen ? (
    <p className="text-center text-[11px] text-muted-foreground">
      {pledge.status === PledgeStatus.completed
        ? "This challenge is complete. THE LOAD is closed."
        : "The deadline passed. THE LOAD is closed."}
    </p>
  ) : !isAuthenticated ? (
    <div
      className="flex flex-col gap-3 rounded-sm border border-foreground/10 px-4 py-4 text-center"
      data-ocid="challenge.signin_prompt.panel"
    >
      <p className="text-sm text-muted-foreground">
        Sign in to add JBBJ to THE LOAD.
      </p>
      <button
        type="button"
        onClick={() => login()}
        disabled={isLoggingIn}
        data-ocid="challenge.signin.primary_button"
        className={dialogPrimaryButton}
      >
        <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
        {isLoggingIn ? "Signing in…" : "Sign in"}
      </button>
    </div>
  ) : (
    <>
      <button
        type="button"
        onClick={() => setContributeOpen(true)}
        data-ocid="challenge.contribute.open_modal_button"
        className={dialogPrimaryButton}
      >
        Contribute
      </button>
      {isCreator && (
        <button
          type="button"
          onClick={() => setCompleteOpen(true)}
          data-ocid="challenge.complete.open_modal_button"
          className={dialogSecondaryButton}
        >
          Mark complete
        </button>
      )}
    </>
  );

  return (
    <SubPage ocid="challenge">
      <Link
        to="/"
        className={`${backLink} -mt-4 mb-6`}
        data-ocid="challenge.back.link"
      >
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
        Timeline
      </Link>

      <div className="grid gap-14 lg:grid-cols-12 lg:gap-12">
        <div className="flex min-w-0 flex-col gap-14 lg:col-span-7">
          <ChallengeHeader pledge={pledge} />

          {pledge.completion && <ProofView completion={pledge.completion} />}

          <section
            aria-label="Proof requirements"
            data-ocid="challenge.requirements.section"
          >
            <span className="label-cine text-[10px] text-muted-foreground">
              Proof required
            </span>
            <ul className="mt-4 border-t border-foreground/10">
              {pledge.proofRequirements
                .split(/\n+/)
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line) => (
                  <li
                    key={line}
                    className="break-words border-b border-foreground/10 py-4 text-base leading-relaxed text-foreground/80"
                  >
                    {line}
                  </li>
                ))}
            </ul>
          </section>

          <section aria-label="Creator" data-ocid="challenge.creator.section">
            <span className="label-cine text-[10px] text-muted-foreground">
              Creator · Participant
            </span>
            <div className="mt-5 flex items-center gap-5">
              <Avatar
                blob={creator?.avatar}
                name={creator?.username ?? "Unknown"}
                size="lg"
              />
              <div className="min-w-0">
                {creator ? (
                  <Link
                    to="/u/$username"
                    params={{ username: creator.username }}
                    data-ocid="challenge.creator.link"
                    className="block truncate font-body text-lg text-foreground outline-none transition-smooth hover:text-accent focus-visible:underline"
                  >
                    @{creator.username}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Unknown creator</span>
                )}
                {creator && (
                  <SocialLinks
                    className="-ml-2 mt-1"
                    x={creator.x}
                    youtube={creator.youtube}
                    tiktok={creator.tiktok}
                    instagram={creator.instagram}
                    ocidPrefix="challenge.creator.social"
                  />
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-12 lg:col-span-5">
          <div className="flex flex-col gap-12">
            <LoadPanel
              pledge={pledge}
              contributions={contributions}
              actions={actions}
            />
            <div className="px-1">
              <ActivityHistory activity={activity} />
            </div>
          </div>
        </aside>
      </div>

      <ContributeDialog
        open={contributeOpen}
        onOpenChange={setContributeOpen}
        pledgeId={pledge.id}
        pledgeTitle={pledge.title}
        poolTotal={pledge.poolTotal}
      />
      {isCreator && (
        <CompleteDialog
          open={completeOpen}
          onOpenChange={setCompleteOpen}
          pledgeId={pledge.id}
          pledgeTitle={pledge.title}
          proofRequirements={pledge.proofRequirements}
        />
      )}
    </SubPage>
  );
}
