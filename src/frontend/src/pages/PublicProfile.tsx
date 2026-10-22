import {
  BackToClimbLink,
  ProfileMessage,
  ProfileSkeleton,
  profileGhostLink,
} from "@/components/profile/ProfileStates";
import { ProfileView } from "@/components/profile/ProfileView";
import { SubPage } from "@/components/shared/SubPage";
import { useCallerProfile, useProfileActivity } from "@/hooks/useQueries";
import { Link, useParams } from "@tanstack/react-router";
import { PenLine } from "lucide-react";

export default function PublicProfilePage() {
  const { username } = useParams({ from: "/u/$username" });
  const activity = useProfileActivity(username);
  const { data: me } = useCallerProfile();
  const isMine = !!me && me.username.toLowerCase() === username.toLowerCase();

  let content: React.ReactNode;
  if (activity.isError) {
    content = (
      <ProfileMessage
        ocid="public_profile.error_state"
        eyebrow="Profile"
        title="Lost the signal."
        line="This profile couldn't be loaded right now."
      >
        <button
          type="button"
          onClick={() => void activity.refetch()}
          data-ocid="public_profile.retry_button"
          className={profileGhostLink}
        >
          Try again
        </button>
        <BackToClimbLink />
      </ProfileMessage>
    );
  } else if (activity.isLoading || activity.data === undefined) {
    content = <ProfileSkeleton ocid="public_profile" />;
  } else if (activity.data === null) {
    content = (
      <ProfileMessage
        ocid="public_profile.empty_state"
        eyebrow="Not found"
        title={`@${username}`}
        line="No one has claimed this name. Yet. Everybody has a price. What's yours?"
      >
        <BackToClimbLink />
      </ProfileMessage>
    );
  } else {
    content = (
      <ProfileView
        activity={activity.data}
        ocid="public_profile"
        actions={
          isMine ? (
            <Link
              to="/profile/edit"
              data-ocid="public_profile.edit_button"
              className={profileGhostLink}
            >
              <PenLine className="h-3.5 w-3.5" strokeWidth={1.5} />
              Edit profile
            </Link>
          ) : undefined
        }
      />
    );
  }

  return <SubPage ocid="public_profile">{content}</SubPage>;
}
