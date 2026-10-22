/** Notification labels and badge helpers. */
import { NotificationKind } from "@/backend";

export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  [NotificationKind.bountyAccepted]: "GET HARD",
  [NotificationKind.contributionReceived]: "ADD TO THE LOAD",
  [NotificationKind.climaxReached]: "CLIMAX REACHED",
  [NotificationKind.deadlineSoon]: "Deadline soon",
  [NotificationKind.proofSubmitted]: "Proof submitted",
  [NotificationKind.inspectionOpened]: "THE INSPECTION",
  [NotificationKind.verificationResult]: "Verification result",
  [NotificationKind.disputeFiled]: "THE JBBJ JURY",
  [NotificationKind.disputeResolved]: "Dispute resolved",
  [NotificationKind.claimAvailable]: "Claim available",
  [NotificationKind.moderationAction]: "Moderation",
};

/** Badge text: hidden at 0, capped at 9+. */
export function unreadBadgeText(count: bigint | number | undefined): string {
  const n = Number(count ?? 0);
  if (n <= 0) return "";
  return n > 9 ? "9+" : String(n);
}
