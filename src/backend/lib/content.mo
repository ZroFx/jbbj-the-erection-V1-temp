import Map "mo:core/Map";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Principal "mo:core/Principal";
import Text "mo:core/Text";
import Result "mo:core/Result";
import PledgeTypes "../types/pledges";
import Types "../types/content";
import Common "../types/common";

module {
  let maxTitle : Nat = 120;
  let maxText : Nat = 2000;
  let maxMc : Nat = 1_000_000_000_000_000;

  func toView(p : Types.Post) : Types.PostView {
    {
      id = p.id;
      creator = p.creator;
      title = p.title;
      description = p.description;
      mediaKind = p.mediaKind;
      media = p.media;
      link = p.link;
      mcSnapshot = p.mcSnapshot;
      mcOverride = p.mcOverride;
      mc = p.mcOverride ?? p.mcSnapshot;
      createdAt = p.createdAt;
      updatedAt = p.updatedAt;
    };
  };

  func cleanLink(l : ?Text) : ?Text {
    switch (l) {
      case (?t) {
        let s = t.trim(#char ' ');
        if (s.size() == 0) { null } else { ?s };
      };
      case null { null };
    };
  };

  // Returns an error message, or null when title and description are valid.
  func checkTitleDescription(title : Text, description : Text) : ?Text {
    if (title.trim(#char ' ').size() == 0) return ?"Title is required";
    if (title.trim(#char ' ').size() > maxTitle) return ?"Title is too long (max 120 characters)";
    if (description.size() > maxText) return ?"Description is too long (max 2000 characters)";
    null;
  };

  func checkMc(label_ : Text, v : ?Nat) : ?Text {
    switch (v) {
      case (?n) { if (n > maxMc) { ?(label_ # " is out of range") } else { null } };
      case null { null };
    };
  };

  func checkLink(link : ?Text) : ?Text {
    switch (link) {
      case (?l) { if (l.size() > maxText) { ?"Link is too long (max 2000 characters)" } else { null } };
      case null { null };
    };
  };

  // Validates and normalizes challenge teaser media (shared by admin edit, creation and setPledgeTeaser).
  public func checkTeaser(m : Types.PledgeMedia) : Result.Result<Types.PledgeMedia, Text> {
    switch (checkLink(m.link)) {
      case (?msg) { return #err(msg) };
      case null {};
    };
    let link = cleanLink(m.link);
    if (m.media == null and link == null) return #err("Media or a link is required");
    if (m.mediaKind != "image" and m.mediaKind != "video" and m.mediaKind != "gif" and m.mediaKind != "embedLink" and m.mediaKind != "link") {
      return #err("Unknown media kind");
    };
    #ok({ media = m.media; mediaKind = m.mediaKind; link });
  };

  // Stores already-checked teaser media for a pledge (used right after creation).
  public func attachTeaser(state : Types.ContentState, pledgeId : Nat, teaser : Types.PledgeMedia) {
    state.pledgeMedia.add(pledgeId, teaser);
  };

  // Creator or admin sets, replaces (?media) or removes (null) the teaser of a pledge.
  public func setPledgeTeaser(
    state : Types.ContentState,
    pledges : Map.Map<Nat, PledgeTypes.Pledge>,
    caller : Principal,
    isAdmin : Bool,
    pledgeId : Nat,
    teaser : ?Types.PledgeMedia,
  ) : Result.Result<(), Types.ContentError> {
    if (caller.isAnonymous()) return #err(#unauthorized);
    let pledge = switch (pledges.get(pledgeId)) {
      case (?p) { p };
      case null { return #err(#notFound) };
    };
    if (pledge.creator != caller and not isAdmin) return #err(#unauthorized);
    switch (teaser) {
      case (?m) {
        switch (checkTeaser(m)) {
          case (#ok(checked)) { state.pledgeMedia.add(pledgeId, checked) };
          case (#err(msg)) { return #err(#invalid(msg)) };
        };
      };
      case null { state.pledgeMedia.remove(pledgeId) };
    };
    #ok(());
  };

  public func listPosts(state : Types.ContentState) : [Types.PostView] {
    state.posts.toArray().map(func((_, p)) = toView(p));
  };

  public func getPost(state : Types.ContentState, id : Nat) : ?Types.PostView {
    switch (state.posts.get(id)) {
      case (?p) { ?toView(p) };
      case null { null };
    };
  };

  public func listHiddenMilestones(state : Types.ContentState) : [Text] {
    state.hiddenMilestones.toArray();
  };

  public func listMilestoneOverrides(state : Types.ContentState) : [Types.MilestoneOverrideView] {
    state.milestoneOverrides.toArray().map(
      func((id, o)) = {
        id;
        title = o.title;
        description = o.description;
        mcTarget = o.mcTarget;
      }
    );
  };

  public func listPledgeMedia(state : Types.ContentState) : [Types.PledgeMediaView] {
    state.pledgeMedia.toArray().map(
      func((pledgeId, m)) = {
        pledgeId;
        media = m.media;
        mediaKind = m.mediaKind;
        link = m.link;
      }
    );
  };

  public func createPost(state : Types.ContentState, creator : Common.UserId, input : Types.PostInput, now : Common.Timestamp) : Result.Result<Types.PostView, Types.ContentError> {
    switch (checkTitleDescription(input.title, input.description)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    switch (checkLink(input.link)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    switch (checkMc("Market cap", ?input.mcSnapshot)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    switch (checkMc("Placement override", input.mcOverride)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    let link = cleanLink(input.link);
    if (input.media == null and link == null) return #err(#invalid("A post needs media or a link"));
    switch (input.mediaKind) {
      case (#embedLink or #link) {
        if (link == null) return #err(#invalid("A link is required for this post type"));
      };
      case (_) {};
    };
    let id = state.nextPostId;
    state.nextPostId := id + 1;
    let post : Types.Post = {
      id;
      creator;
      title = input.title.trim(#char ' ');
      description = input.description;
      mediaKind = input.mediaKind;
      media = input.media;
      link;
      mcSnapshot = input.mcSnapshot;
      mcOverride = input.mcOverride;
      createdAt = now;
      updatedAt = now;
    };
    state.posts.add(id, post);
    #ok(toView(post));
  };

  public func updatePost(state : Types.ContentState, id : Nat, update : Types.PostUpdate, now : Common.Timestamp) : Result.Result<Types.PostView, Types.ContentError> {
    let existing = switch (state.posts.get(id)) {
      case (?p) { p };
      case null { return #err(#notFound) };
    };
    switch (checkTitleDescription(update.title, update.description)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    switch (checkMc("Placement override", update.mcOverride)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    var mediaKind = existing.mediaKind;
    var media = existing.media;
    var link = existing.link;
    switch (update.newMedia) {
      case (?m) {
        switch (checkLink(m.link)) {
          case (?msg) { return #err(#invalid(msg)) };
          case null {};
        };
        let newLink = cleanLink(m.link);
        if (m.media == null and newLink == null) return #err(#invalid("A post needs media or a link"));
        switch (m.mediaKind) {
          case (#embedLink or #link) {
            if (newLink == null) return #err(#invalid("A link is required for this post type"));
          };
          case (_) {};
        };
        mediaKind := m.mediaKind;
        media := m.media;
        link := newLink;
      };
      case null {};
    };
    let post : Types.Post = {
      id = existing.id;
      creator = existing.creator;
      title = update.title.trim(#char ' ');
      description = update.description;
      mediaKind;
      media;
      link;
      mcSnapshot = existing.mcSnapshot;
      mcOverride = update.mcOverride;
      createdAt = existing.createdAt;
      updatedAt = now;
    };
    state.posts.add(id, post);
    #ok(toView(post));
  };

  public func deletePost(state : Types.ContentState, id : Nat) : Result.Result<(), Types.ContentError> {
    if (not state.posts.containsKey(id)) return #err(#notFound);
    state.posts.remove(id);
    #ok(());
  };

  public func updatePledge(state : Types.ContentState, pledges : Map.Map<Nat, PledgeTypes.Pledge>, pledgeId : Nat, update : Types.PledgeUpdate) : Result.Result<(), Types.ContentError> {
    let existing = switch (pledges.get(pledgeId)) {
      case (?p) { p };
      case null { return #err(#notFound) };
    };
    switch (checkTitleDescription(update.title, update.description)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    switch (checkMc("Market cap target", update.mcTarget)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    var newMedia : ?Types.PledgeMedia = null;
    switch (update.newMedia) {
      case (?m) {
        switch (checkTeaser(m)) {
          case (#ok(checked)) { newMedia := ?checked };
          case (#err(msg)) { return #err(#invalid(msg)) };
        };
      };
      case null {};
    };
    pledges.add(
      pledgeId,
      {
        existing with
        title = update.title.trim(#char ' ');
        description = update.description;
        mcTarget = update.mcTarget;
      },
    );
    switch (newMedia) {
      case (?m) { state.pledgeMedia.add(pledgeId, m) };
      case null {};
    };
    #ok(());
  };

  // Removes the pledge, its contributions, activity entries and pledge media. Never touches nextPledgeId.
  public func deletePledge(state : Types.ContentState, pledges : Map.Map<Nat, PledgeTypes.Pledge>, contributions : List.List<PledgeTypes.Contribution>, activity : List.List<PledgeTypes.ActivityEvent>, pledgeId : Nat) : Result.Result<(), Types.ContentError> {
    if (not pledges.containsKey(pledgeId)) return #err(#notFound);
    pledges.remove(pledgeId);
    contributions.retain(func c = c.pledgeId != pledgeId);
    activity.retain(func e = e.pledgeId != pledgeId);
    state.pledgeMedia.remove(pledgeId);
    #ok(());
  };

  public func hideMilestone(state : Types.ContentState, id : Text) : Result.Result<(), Types.ContentError> {
    let key = id.trim(#char ' ');
    if (key.size() == 0 or key.size() > 100) return #err(#invalid("Invalid milestone id"));
    state.hiddenMilestones.add(key);
    #ok(());
  };

  public func updateMilestone(state : Types.ContentState, id : Text, update : Types.MilestoneUpdate) : Result.Result<(), Types.ContentError> {
    let key = id.trim(#char ' ');
    if (key.size() == 0 or key.size() > 100) return #err(#invalid("Invalid milestone id"));
    switch (update.title) {
      case (?t) {
        if (t.trim(#char ' ').size() == 0) return #err(#invalid("Title cannot be empty"));
        if (t.trim(#char ' ').size() > maxTitle) return #err(#invalid("Title is too long (max 120 characters)"));
      };
      case null {};
    };
    switch (update.description) {
      case (?d) {
        if (d.size() > maxText) return #err(#invalid("Description is too long (max 2000 characters)"));
      };
      case null {};
    };
    switch (checkMc("Market cap target", update.mcTarget)) {
      case (?msg) { return #err(#invalid(msg)) };
      case null {};
    };
    let title = switch (update.title) {
      case (?t) { ?t.trim(#char ' ') };
      case null { null };
    };
    state.milestoneOverrides.add(key, { title; description = update.description; mcTarget = update.mcTarget });
    #ok(());
  };
};
