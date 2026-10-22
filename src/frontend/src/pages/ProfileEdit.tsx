import { ProfileForm } from "@/components/profile/ProfileForm";
import { ProfileSkeleton } from "@/components/profile/ProfileStates";
import { SignInPrompt } from "@/components/shared/SignInPrompt";
import { SubPage, SubPageHeading } from "@/components/shared/SubPage";
import { useCallerProfile } from "@/hooks/useQueries";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";

export default function ProfileEditPage() {
  const { isAuthenticated, isInitializing } = useInternetIdentity();
  const { data: profile, isLoading, isFetched } = useCallerProfile();
  const ready = isAuthenticated && !isLoading && isFetched;
  const existing = profile ?? null;

  return (
    <SubPage ocid="profile_edit" className="max-w-3xl">
      <SubPageHeading
        eyebrow={<span>{existing ? "Edit profile" : "Your profile"}</span>}
        title={existing ? "Refine your mark." : "Who are you?"}
      >
        <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground">
          {existing
            ? "Your name, your face, your channels. Everything the climb will remember."
            : "Claim a name before you take part. HOW HARD R U?"}
        </p>
      </SubPageHeading>

      <div className="mt-12">
        {!isAuthenticated && !isInitializing ? (
          <div className="glass-panel rounded-sm p-8">
            <SignInPrompt
              message="Sign in with Internet Identity to set up your profile."
              ocid="profile_edit.signin"
            />
          </div>
        ) : !ready ? (
          <ProfileSkeleton ocid="profile_edit" />
        ) : (
          <ProfileForm key={existing?.username ?? "new"} initial={existing} />
        )}
      </div>
    </SubPage>
  );
}
