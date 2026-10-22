/** Shared mapper for backend BountyError variants + Result unwrapping. */
import type { BountyError } from "@/backend";

export const NOT_READY = "Backend is not ready yet";

export function bountyErrorMessage(err: BountyError): string {
  switch (err.__kind__) {
    case "profileRequired":
      return "Set up your profile before taking part.";
    case "invalidState":
      return err.invalidState || "This bounty can't do that right now.";
    case "invalidInput":
      return err.invalidInput || "Some details are missing or invalid.";
    case "anonymous":
      return "Sign in to continue.";
    case "notFound":
      return "This could not be found.";
    case "unauthorized":
      return "You're not allowed to do that.";
    case "invalidAmount":
      return "Enter an amount greater than zero.";
    case "alreadyClaimed":
      return "This payout has already been claimed.";
    case "alreadyVoted":
      return "You already cast your vote in THE INSPECTION.";
    case "notEligible":
      return err.notEligible || "You're not eligible to vote on this one.";
    case "moderated":
      return "This content has been moderated and is unavailable.";
    default:
      return "Something went wrong. Please try again.";
  }
}

type BountyResult<T> =
  | { __kind__: "ok"; ok: T }
  | { __kind__: "err"; err: BountyError };

/** Returns `ok` or throws an Error with a friendly message. */
export function unwrapBounty<T>(res: BountyResult<T>): T {
  if (res.__kind__ === "err") throw new Error(bountyErrorMessage(res.err));
  return res.ok;
}
