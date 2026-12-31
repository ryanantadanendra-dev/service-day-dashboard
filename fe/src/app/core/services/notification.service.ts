import { Injectable, computed, effect, inject, signal } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { environment } from "../../../environments/environment";
import { AuthService } from "./auth.service";
import { AppNotification } from "../../models/models";

type ServerNotification = AppNotification & { isRead: boolean };

/**
 * In-app notifications served by the backend (the server decides who sees what and creates them when events happen).
 * The list is refreshed by the shell every few seconds; read state is kept per user on the server.
 */
@Injectable({ providedIn: "root" })
export class NotificationService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private notifications = signal<ServerNotification[]>([]);
  /** False until the first response arrived, so the shell can show "You have N unread" once after login. */
  isLoaded = signal(false);

  visibleNotifications = this.notifications.asReadonly();
  unreadCount = computed(
    () =>
      this.notifications().filter((notification) => !notification.isRead)
        .length,
  );

  constructor() {
    effect(() => {
      if (!this.authService.user()) {
        this.notifications.set([]);
        this.isLoaded.set(false);
      }
    });
  }

  isUnread(notification: ServerNotification) {
    return !notification.isRead;
  }

  refresh() {
    if (!this.authService.user()) return;
    this.http
      .get<{
        notifications: ServerNotification[];
      }>(`${environment.apiUrl}/notifications`)
      .subscribe({
        next: (response) => {
          this.notifications.set(response.notifications);
          this.isLoaded.set(true);
        },
        error: () => undefined,
      });
  }

  markAsRead(notification: ServerNotification) {
    if (notification.isRead) return;
    this.notifications.update((list) =>
      list.map((item) =>
        item.id === notification.id ? { ...item, isRead: true } : item,
      ),
    ); // optimistic
    this.http
      .post(`${environment.apiUrl}/notifications/${notification.id}/read`, {})
      .subscribe({ error: () => this.refresh() });
  }

  markAllAsRead() {
    this.notifications.update((list) =>
      list.map((item) => ({ ...item, isRead: true })),
    );
    this.http
      .post(`${environment.apiUrl}/notifications/read-all`, {})
      .subscribe({ error: () => this.refresh() });
  }
}
