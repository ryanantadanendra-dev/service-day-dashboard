import { Component, HostListener, effect, inject } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { interval } from "rxjs";
import { RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import { AuthService } from "../../core/services/auth.service";
import { NotificationService } from "../../core/services/notification.service";
import { ToastService } from "../../core/services/toast.service";
import { DataService } from "../../core/services/data.service";

/** How often the lists, notifications and the user are re-fetched from the server (near real-time updates). */
const REFRESH_INTERVAL_MS = 15_000;

interface MenuItem {
  path: string;
  icon: string;
  label: string;
}

const EMPLOYEE_MENU: MenuItem[] = [
  { path: "/employee/dashboard", icon: "fa-house", label: "Dashboard" },
  {
    path: "/employee/activities",
    icon: "fa-calendar-days",
    label: "Activities",
  },
  {
    path: "/employee/my-registrations",
    icon: "fa-clipboard-list",
    label: "My Registrations",
  },
  { path: "/employee/check-in", icon: "fa-qrcode", label: "Check-in" },
  { path: "/employee/profile", icon: "fa-user", label: "Profile" },
];
const ADMIN_MENU: MenuItem[] = [
  { path: "/admin/dashboard", icon: "fa-chart-pie", label: "Dashboard" },
  { path: "/admin/activities", icon: "fa-calendar-days", label: "Activities" },
  {
    path: "/admin/participants",
    icon: "fa-users-viewfinder",
    label: "Participants",
  },
  { path: "/admin/check-ins", icon: "fa-qrcode", label: "Check-ins" },
  { path: "/admin/communication", icon: "fa-bullhorn", label: "Communication" },
  { path: "/admin/ngos", icon: "fa-building-ngo", label: "NGOs" },
  { path: "/admin/users", icon: "fa-users", label: "Users" },
  { path: "/admin/others", icon: "fa-ellipsis", label: "Others" },
  { path: "/admin/profile", icon: "fa-user", label: "Profile" },
];

/**
 * Authenticated layout: sidebar (menu depends on role), header and the routed page.
 * The backdrop closes the sidebar on mobile when the user taps outside it.
 */
@Component({
  selector: "app-shell",
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: "./shell.html",
  styleUrl: "./shell.css",
})
export class Shell {
  authService = inject(AuthService);
  notificationService = inject(NotificationService);
  private toastService = inject(ToastService);
  private dataService = inject(DataService);
  isSidebarOpen = false;
  isNotificationPanelOpen = false;
  menuItems =
    this.authService.user()?.role === "Employee" ? EMPLOYEE_MENU : ADMIN_MENU;
  private previousUnreadCount = -1;

  constructor() {
    // Load the notifications right away, then keep everything fresh while the app is open.
    this.notificationService.refresh();
    this.authService.refreshUser(); // the stored user can be stale after a page reload (e.g. volunteer hours)
    interval(REFRESH_INTERVAL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.dataService.refreshLoaded();
        this.notificationService.refresh();
        this.authService.refreshUser();
      });

    // First time the notifications arrive (right after login / opening the page): summarise what is unread.
    // Afterwards, every increase means a new notification just arrived. (-1 = nothing evaluated yet)
    effect(() => {
      if (!this.notificationService.isLoaded()) return;
      const unreadCount = this.notificationService.unreadCount();
      if (unreadCount > 0 && unreadCount > this.previousUnreadCount) {
        this.toastService.notifyInfo(
          this.previousUnreadCount === -1
            ? `You have ${unreadCount} unread notification(s)`
            : `New notification: ${this.notificationService.visibleNotifications()[0]?.title}`,
        );
      }
      this.previousUnreadCount = unreadCount;
    });
  }

  /** Closes the notification panel when the user clicks anywhere outside it. */
  @HostListener("document:click", ["$event"])
  closePanelOnOutsideClick(event: MouseEvent) {
    if (!(event.target as HTMLElement).closest(".notification-wrapper"))
      this.isNotificationPanelOpen = false;
  }

  @HostListener("document:keydown.escape")
  closePanelOnEscape() {
    this.isNotificationPanelOpen = false;
  }

  /** Human readable age of a notification, e.g. "5 min ago". */
  timeAgo(isoDate: string) {
    const minutes = Math.floor(
      (Date.now() - new Date(isoDate).getTime()) / 60000,
    );
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
  }
}
