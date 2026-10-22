import {
  ProfileMessage,
  ProfileSkeleton,
  profileGhostLink,
  profilePrimaryLink,
} from "@/components/profile/ProfileStates";
import { ProfileView } from "@/components/profile/ProfileView";
import { SignInPrompt } from "@/components/shared/SignInPrompt";
import { SubPage } from "@/components/shared/SubPage";
import { useCallerProfile, useProfileActivity } from "@/hooks/useQueries";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Link } from "@tanstack/react-router";
import { PenLine } from "lucide-react";

/** Profile body (sign-in prompt, profile view, edit link) without a page shell. */
export function ProfileContent() {
  const { isAuthenticated, isInitializing } = useInternetIdentity();
  const { data: profile, isLoading, isFetched } = useCallerProfile();
  const username = profile?.username ?? "";
  const activity = useProfileActivity(username);

  let content: React.ReactNode;
  if (!isAuthenticated && !isInitializing) {
    content = (
      <ProfileMessage
        ocid="profile.signin_state"
        eyebrow="Profile"
        title="Your altitude awaits."
        line="Sign in to see your pledges, challenges and everything you've added to THE LOAD."
      >
        <SignInPrompt
          message="Internet Identity keeps your record yours."
          ocid="profile.signin"
        />
      </ProfileMessage>
    );
  } else if (isInitializing || isLoading || !isFetched) {
    content = <ProfileSkeleton ocid="profile" />;
  } else if (!profile) {
    content = (
      <ProfileMessage
        ocid="profile.empty_state"
        eyebrow="Profile"
        title="No name yet."
        line="Claim a username, add a face and your channels. Then the climb begins."
      >
        <Link
          to="/profile/edit"
          data-ocid="profile.setup.primary_button"
          className={profilePrimaryLink}
        >
          Set up profile
        </Link>
      </ProfileMessage>
    );
  } else if (activity.isLoading || !activity.data) {
    content = activity.isError ? (
      <ProfileMessage
        ocid="profile.error_state"
        eyebrow="Profile"
        title="Lost the signal."
        line="We couldn't load your record. Try again in a moment."
      >
        <button
          type="button"
          onClick={() => void activity.refetch()}
          data-ocid="profile.retry_button"
          className={profileGhostLink}
        >
          Try again
        </button>
      </ProfileMessage>
    ) : (
      <ProfileSkeleton ocid="profile" />
    );
  } else {
    content = (
      <ProfileView
        activity={activity.data}
        ocid="profile"
        actions={
          <Link
            to="/profile/edit"
            data-ocid="profile.edit_button"
            className={profileGhostLink}
          >
            <PenLine className="h-3.5 w-3.5" strokeWidth={1.5} />
            Edit profile
          </Link>
        }
      />
    );
  }

  return <>{content}</>;
}

export default function ProfilePage() {
  return (
    <SubPage ocid="profile">
      <ProfileContent />
    </SubPage>
  );
}
