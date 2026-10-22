import Storage "mo:caffeineai-object-storage/Storage";
import Common "common";

module {
  public type Profile = {
    owner : Common.UserId;
    username : Text;
    avatar : ?Storage.ExternalBlob;
    bio : Text;
    x : ?Text;
    youtube : ?Text;
    tiktok : ?Text;
    instagram : ?Text;
    createdAt : Common.Timestamp;
    isDemo : Bool;
  };

  public type ProfileInput = {
    username : Text;
    avatar : ?Storage.ExternalBlob;
    bio : Text;
    x : ?Text;
    youtube : ?Text;
    tiktok : ?Text;
    instagram : ?Text;
  };

  public type PublicProfile = {
    owner : Common.UserId;
    username : Text;
    avatar : ?Storage.ExternalBlob;
    x : ?Text;
    youtube : ?Text;
    tiktok : ?Text;
    instagram : ?Text;
    isDemo : Bool;
  };

  public type ProfileError = {
    #anonymous;
    #invalidUsername : Text;
    #usernameTaken;
  };
};
