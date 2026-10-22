import Types "../types/notifications";
import NotificationsLib "../lib/notifications";

mixin (notificationState : Types.NotificationState) {
  public query ({ caller }) func listMyNotifications() : async [Types.Notification] {
    NotificationsLib.listFor(notificationState, caller);
  };

  public query ({ caller }) func getUnreadNotificationCount() : async Nat {
    NotificationsLib.unreadCount(notificationState, caller);
  };

  public shared ({ caller }) func markNotificationRead(id : Nat) : async Bool {
    NotificationsLib.markRead(notificationState, caller, id);
  };

  public shared ({ caller }) func markAllNotificationsRead() : async Nat {
    NotificationsLib.markAllRead(notificationState, caller);
  };
};
