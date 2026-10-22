import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Int "mo:core/Int";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Types "../types/radio";
import ProfileTypes "../types/profiles";

module {
  let MAX_TEXT_CHARS : Nat = 100;
  let MAX_BYTES : Nat = 15_728_640; // 15 MB
  let MAX_PENDING_PER_USER : Nat = 5;
  let ALLOWED_TYPES : [Text] = [
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/aac",
    "audio/x-m4a",
    "audio/ogg",
    "audio/wav",
    "audio/x-wav",
    "audio/webm",
    "audio/flac",
  ];

  func clean(t : Text) : Text {
    t.trim(#predicate(func c = c == ' ' or c == '\t' or c == '\n' or c == '\r'));
  };

  func newestFirst(tracks : [Types.Track]) : [Types.Track] {
    tracks.sort(func(a, b) = Int.compare(b.createdAt, a.createdAt));
  };

  func collect(state : Types.RadioState, keep : Types.Track -> Bool) : [Types.Track] {
    newestFirst(state.tracks.values().filter(keep).toArray());
  };

  public func submit(
    state : Types.RadioState,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    caller : Principal,
    input : Types.TrackInput,
    now : Int,
  ) : Result.Result<Types.Track, Types.RadioError> {
    if (caller.isAnonymous()) return #err(#anonymous);
    let profile = switch (profiles.get(caller)) {
      case (?p) { p };
      case null { return #err(#profileRequired) };
    };
    let title = clean(input.title);
    let artist = clean(input.artist);
    if (title.size() == 0 or title.size() > MAX_TEXT_CHARS) return #err(#invalidTitle);
    if (artist.size() == 0 or artist.size() > MAX_TEXT_CHARS) return #err(#invalidArtist);
    if (not input.permissionConfirmed) return #err(#permissionRequired);
    if (not ALLOWED_TYPES.contains(input.mimeType.toLower())) return #err(#unsupportedType);
    if (input.sizeBytes > MAX_BYTES) return #err(#tooLarge);

    var pending = 0;
    for (t in state.tracks.values()) {
      if (t.uploader == caller and t.status == #pending) { pending += 1 };
    };
    if (pending >= MAX_PENDING_PER_USER) return #err(#tooManyPending);

    let id = state.nextId;
    state.nextId := id + 1;
    let track : Types.Track = {
      id;
      title;
      artist;
      audio = input.audio;
      mimeType = input.mimeType.toLower();
      sizeBytes = input.sizeBytes;
      uploader = caller;
      uploaderUsername = profile.username;
      status = #pending;
      permissionConfirmed = input.permissionConfirmed;
      createdAt = now;
      reviewedAt = null;
    };
    state.tracks.add(id, track);
    #ok(track);
  };

  public func listApproved(state : Types.RadioState) : [Types.Track] {
    collect(state, func t = t.status == #approved);
  };

  public func listByUploader(state : Types.RadioState, caller : Principal) : [Types.Track] {
    collect(state, func t = t.uploader == caller);
  };

  public func listPending(state : Types.RadioState) : [Types.Track] {
    collect(state, func t = t.status == #pending);
  };

  public func listAll(state : Types.RadioState) : [Types.Track] {
    collect(state, func _ = true);
  };

  func review(state : Types.RadioState, id : Nat, status : Types.TrackStatus, now : Int) : Result.Result<Types.Track, Types.RadioError> {
    switch (state.tracks.get(id)) {
      case (?t) {
        let updated : Types.Track = { t with status; reviewedAt = ?now };
        state.tracks.add(id, updated);
        #ok(updated);
      };
      case null { #err(#notFound) };
    };
  };

  // Admin checks are enforced by the mixin before these are called.
  public func approve(state : Types.RadioState, id : Nat, now : Int) : Result.Result<Types.Track, Types.RadioError> {
    review(state, id, #approved, now);
  };

  public func reject(state : Types.RadioState, id : Nat, now : Int) : Result.Result<Types.Track, Types.RadioError> {
    review(state, id, #rejected, now);
  };

  public func remove(state : Types.RadioState, id : Nat) : Result.Result<(), Types.RadioError> {
    if (state.tracks.containsKey(id)) {
      state.tracks.remove(id);
      #ok(());
    } else {
      #err(#notFound);
    };
  };
};
