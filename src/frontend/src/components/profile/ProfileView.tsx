import type { PledgeView, ProfileActivity } from "@/backend";
import { Avatar } from "@/components/shared/Avatar";
import { DemoLabel } from "@/components/shared/DemoLabel";
import { SocialLinks } from "@/components/shared/SocialLinks";
import { formatDate, formatJbbj, formatMcTarget } from "@/lib/format";
import type { ReactNode } from "react";
import { ProfileItemRow } from "./ProfileItemRow";
import { ProfileSection } from "./ProfileSection";

interface ProfileViewProps {
  activity: ProfileActivity;
  /** Extra controls rendered beside the identity block (e.g. Edit profile). */
  actions?: ReactNode;
  ocid?: string;
}

interface PledgeSectionDef {
  key: string;
  title: string;
  count: number;
  content: ReactNode;
  emptyTitle: string;
  emptyLine: string;
}

function PledgeList({ items, ocid }: { items: PledgeView[]; ocid: string }) {
  return (
    <ul className="border-t border-foreground/10">
      {items.map((p, i) => (
        <ProfileItemRow
          key={p.id.toString()}
          ocid={`${ocid}.item.${i + 1}`}
          pledgeId={p.id}
          title={p.title}
          status={p.status}
          meta={`${formatMcTarget(p.mcTarget)} · ${formatDate(p.createdAt)}`}
          value={formatJbbj(p.poolTotal, true)}
        />
      ))}
    </ul>
  );
}

/** Public-facing profile: identity, socials, and the full record of the climb. */
export function ProfileView({
  activity,
  actions,
  ocid = "profile",
}: ProfileViewProps) {
  const { profile } = activity;
  const totalContributed = activity.contributions.reduce(
    (sum, c) => sum + c.amount,
    0n,
  );
  const rewarded = activity.completedChallenges.filter(
    (p) => (p.completion?.jbbjEarned ?? 0n) > 0n,
  );

  const pledgeSections: PledgeSectionDef[] = [
    {
      key: "created",
      title: "Created Pledges",
      count: activity.createdPledges.length,
      content: (
        <PledgeList items={activity.createdPledges} ocid={`${ocid}.created`} />
      ),
      emptyTitle: "No pledges yet.",
      emptyLine: "Everybody has a price. This one hasn't named theirs.",
    },
    {
      key: "accepted",
      title: "Accepted Challenges",
      count: activity.acceptedChallenges.length,
      content: (
        <PledgeList
          items={activity.acceptedChallenges}
          ocid={`${ocid}.accepted`}
        />
      ),
      emptyTitle: "Nothing accepted yet.",
      emptyLine: "Challenges taken on will be listed here, waiting for proof.",
    },
    {
      key: "completed",
      title: "Completed Challenges",
      count: activity.completedChallenges.length,
      content: (
        <PledgeList
          items={activity.completedChallenges}
          ocid={`${ocid}.completed`}
        />
      ),
      emptyTitle: "No summits reached.",
      emptyLine: "HOW HARD R U? Completed challenges are recorded here.",
    },
  ];

  const stats = [
    { label: "Pledges", value: activity.createdPledges.length.toString() },
    {
      label: "Completed",
      value: activity.completedChallenges.length.toString(),
    },
    { label: "Into THE LOAD", value: formatJbbj(totalContributed), demo: true },
    { label: "Earned", value: formatJbbj(activity.rewardsEarned), demo: true },
  ];

  return (
    <div data-ocid={`${ocid}.panel`}>
      <header className="animate-fade-up flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-6 sm:flex-row sm:items-end">
          <Avatar blob={profile.avatar} name={profile.username} size="xl" />
          <div className="flex min-w-0 flex-col gap-3">
            <div className="label-cine flex flex-wrap items-center gap-3 text-muted-foreground">
              <span>Profile</span>
              <span aria-hidden="true">·</span>
              <span>Since {formatDate(profile.createdAt)}</span>
              {profile.isDemo && <DemoLabel title="Demo profile" />}
            </div>
            <h1 className="text-cine-title text-silver-fade break-words pb-2 text-5xl md:text-7xl">
              @{profile.username}
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SocialLinks
            x={profile.x}
            youtube={profile.youtube}
            tiktok={profile.tiktok}
            instagram={profile.instagram}
            ocidPrefix={`${ocid}.social`}
          />
          {actions}
        </div>
      </header>

      <p className="animate-fade-up mt-8 max-w-2xl whitespace-pre-line break-words text-lg leading-relaxed text-foreground/75">
        {profile.bio.trim() || "No bio yet. The climb speaks for itself."}
      </p>

      <dl className="animate-fade-up mt-12 grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-foreground/10 bg-foreground/10 md:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="flex flex-col gap-2 bg-background/80 p-5"
          >
            <dt className="label-cine flex items-center gap-2 text-[10px] text-muted-foreground">
              {s.label}
              {s.demo && <DemoLabel />}
            </dt>
            <dd className="font-mono text-2xl tabular-nums text-foreground">
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-16">
        {pledgeSections.map((s, i) => (
          <ProfileSection
            key={s.key}
            ocid={`${ocid}.${s.key}`}
            index={String(i + 1).padStart(2, "0")}
            title={s.title}
            count={s.count}
            emptyTitle={s.emptyTitle}
            emptyLine={s.emptyLine}
            isEmpty={s.count === 0}
          >
            {s.content}
          </ProfileSection>
        ))}

        <ProfileSection
          ocid={`${ocid}.contributions`}
          index="04"
          title="Contributions to THE LOAD"
          count={activity.contributions.length}
          aside={<DemoLabel />}
          emptyTitle="THE LOAD awaits."
          emptyLine="JBBJ added to challenges will be recorded here."
          isEmpty={activity.contributions.length === 0}
        >
          <ul className="border-t border-foreground/10">
            {activity.contributions.map((c, i) => (
              <ProfileItemRow
                key={c.id.toString()}
                ocid={`${ocid}.contributions.item.${i + 1}`}
                pledgeId={c.pledgeId}
                title={c.pledgeTitle}
                meta={formatDate(c.timestamp)}
                value={`+${formatJbbj(c.amount, true)}`}
              />
            ))}
          </ul>
        </ProfileSection>

        <ProfileSection
          ocid={`${ocid}.rewards`}
          index="05"
          title="JBBJ Rewards earned"
          aside={<DemoLabel />}
          emptyTitle="No rewards claimed."
          emptyLine="Complete a challenge to take home its LOAD. Demo values only."
          isEmpty={activity.rewardsEarned === 0n}
        >
          <div className="flex flex-col gap-6">
            <div className="glass-panel flex flex-wrap items-end justify-between gap-4 rounded-sm p-6">
              <div className="flex flex-col gap-2">
                <span className="label-cine text-[10px] text-muted-foreground">
                  Total earned
                </span>
                <span
                  data-ocid={`${ocid}.rewards.total`}
                  className="font-mono text-4xl tabular-nums text-star md:text-5xl"
                >
                  {formatJbbj(activity.rewardsEarned)}
                  <span className="ml-3 text-sm tracking-widest text-muted-foreground">
                    JBBJ
                  </span>
                </span>
              </div>
              <DemoLabel />
            </div>
            {rewarded.length > 0 && (
              <ul className="border-t border-foreground/10">
                {rewarded.map((p, i) => (
                  <ProfileItemRow
                    key={p.id.toString()}
                    ocid={`${ocid}.rewards.item.${i + 1}`}
                    pledgeId={p.id}
                    title={p.title}
                    meta={
                      p.completion
                        ? `Completed ${formatDate(p.completion.completedAt)}`
                        : "Completed"
                    }
                    value={formatJbbj(p.completion?.jbbjEarned ?? 0n, true)}
                  />
                ))}
              </ul>
            )}
          </div>
        </ProfileSection>
      </div>
    </div>
  );
}
