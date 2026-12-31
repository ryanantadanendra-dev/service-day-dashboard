import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { tap } from "rxjs";
import { environment } from "../../../environments/environment";
import { DataService } from "./data.service";
import { NotificationService } from "./notification.service";

const MILLISECONDS_PER_DAY = 86_400_000;

/**
 * Activities and registrations. The business rules (slots, overbooking, cut-off, permissions) now live on the server;
 * this service calls the API and refreshes the lists. Activities arrive with live numbers computed by the server:
 * `participants`, `availableSlots`, `statusLabel`, `isOpenForRegistration`, `isCutoffPassed`.
 */
@Injectable({ providedIn: "root" })
export class ActivityService {
  private http = inject(HttpClient);
  private dataService = inject(DataService);
  private notificationService = inject(NotificationService);
  private api = environment.apiUrl;

  /** After a change: reload the lists, and the notifications a moment later (the server creates them in the background). */
  private afterChange = () => {
    this.dataService.refreshLoaded();
    setTimeout(() => this.notificationService.refresh(), 800);
  };

  // ---------- pure helpers (formatting only; no rules) ----------

  /** A registration occupies a slot unless it was Cancelled or Rejected. */
  isRegistrationActive(registration: any) {
    return (
      registration.status !== "Cancelled" && registration.status !== "Rejected"
    );
  }

  /** Cut-off as shown to users, e.g. "28 Nov 2026, 17:00". Works for activities and for registrations (same field names). */
  getCutoffText(activity: any) {
    if (!activity) return "";
    const date = new Date(
      activity.registrationDeadline + "T00:00:00",
    ).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    return `${date}, ${activity.registrationDeadlineTime || "23:59"}`;
  }

  /** Whole days from today (midnight) to the given ISO date. 0 = today, negative = in the past. */
  daysUntil(isoDate: string) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return Math.round(
      (new Date(isoDate + "T00:00:00").getTime() - startOfToday.getTime()) /
        MILLISECONDS_PER_DAY,
    );
  }

  /** True when the logged-in employee already has an active registration (uses their own registrations). */
  hasUserRegistered(userId: number, activityId: number) {
    return this.dataService
      .collection("registrations")()
      .some(
        (registration) =>
          registration.userId === userId &&
          registration.activityId === activityId &&
          this.isRegistrationActive(registration),
      );
  }

  // ---------- registrations (Use Case 3) ----------
  register(activityId: number, notes: string) {
    return this.http
      .post(`${this.api}/registrations`, { activityId, notes })
      .pipe(tap(this.afterChange));
  }
  changeRegistration(registrationId: number, newActivityId: number) {
    return this.http
      .post(`${this.api}/registrations/${registrationId}/change`, {
        newActivityId,
      })
      .pipe(tap(this.afterChange));
  }
  updateRegistrationStatus(registrationId: number, status: string) {
    return this.http
      .patch(`${this.api}/registrations/${registrationId}/status`, { status })
      .pipe(tap(this.afterChange));
  }
  verifyAttendance(registrationId: number) {
    return this.http
      .post(`${this.api}/registrations/${registrationId}/verify`, {})
      .pipe(tap(this.afterChange));
  }

  // ---------- activities (Use Case 1) ----------
  saveActivity(activity: any) {
    const request = activity.id
      ? this.http.put(`${this.api}/activities/${activity.id}`, activity)
      : this.http.post(`${this.api}/activities`, activity);
    return request.pipe(tap(this.afterChange));
  }
  deleteActivity(activityId: number) {
    return this.http
      .delete(`${this.api}/activities/${activityId}`)
      .pipe(tap(this.afterChange));
  }
}
