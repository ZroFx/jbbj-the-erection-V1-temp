import Map "mo:core/Map";
import List "mo:core/List";
import Result "mo:core/Result";
import Time "mo:core/Time";
import AccessControl "mo:caffeineai-authorization/access-control";
import PledgeTypes "../types/pledges";
import Types "../types/content";
import Content "../lib/content";
import Eligibility "../lib/eligibility";

mixin (
  accessControlState : AccessControl.AccessControlState,
  pledges : Map.Map<Nat, PledgeTypes.Pledge>,
  contributions : List.List<PledgeTypes.Contribution>,
  activity : List.List<PledgeTypes.ActivityEvent>,
  contentState : Types.ContentState,
) {
  public query func listPosts() : async [Types.PostView] {
    Content.listPosts(contentState);
  };

  public query func getPost(id : Nat) : async ?Types.PostView {
    Content.getPost(contentState, id);
  };

  public query func listHiddenMilestones() : async [Text] {
    Content.listHiddenMilestones(contentState);
  };

  public query func listMilestoneOverrides() : async [Types.MilestoneOverrideView] {
    Content.listMilestoneOverrides(contentState);
  };

  public query func listPledgeMedia() : async [Types.PledgeMediaView] {
    Content.listPledgeMedia(contentState);
  };

  public shared ({ caller }) func createPost(input : Types.PostInput) : async Result.Result<Types.PostView, Types.ContentError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Content.createPost(contentState, caller, input, Time.now());
  };

  public shared ({ caller }) func updatePost(id : Nat, update : Types.PostUpdate) : async Result.Result<Types.PostView, Types.ContentError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Content.updatePost(contentState, id, update, Time.now());
  };

  public shared ({ caller }) func deletePost(id : Nat) : async Result.Result<(), Types.ContentError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Content.deletePost(contentState, id);
  };

  public shared ({ caller }) func updatePledge(pledgeId : Nat, update : Types.PledgeUpdate) : async Result.Result<(), Types.ContentError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Content.updatePledge(contentState, pledges, pledgeId, update);
  };

  public shared ({ caller }) func deletePledge(pledgeId : Nat) : async Result.Result<(), Types.ContentError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Content.deletePledge(contentState, pledges, contributions, activity, pledgeId);
  };

  // Pledge creator or admin: set/replace (?media) or remove (null) the teaser media.
  public shared ({ caller }) func setPledgeTeaser(pledgeId : Nat, teaser : ?Types.PledgeMedia) : async Result.Result<(), Types.ContentError> {
    Content.setPledgeTeaser(contentState, pledges, caller, Eligibility.isAdmin(accessControlState, caller), pledgeId, teaser);
  };

  public shared ({ caller }) func hideMilestone(id : Text) : async Result.Result<(), Types.ContentError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Content.hideMilestone(contentState, id);
  };

  public shared ({ caller }) func updateMilestone(id : Text, update : Types.MilestoneUpdate) : async Result.Result<(), Types.ContentError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Content.updateMilestone(contentState, id, update);
  };
};
