import { Component, computed, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { Analysis } from "../../../shared/analysis/analysis";
import { DataService } from "../../../core/services/data.service";
import { AuthService } from "../../../core/services/auth.service";
import { ActivityService } from "../../../core/services/activity.service";

interface Announcement {
  icon: string;
  text: string;
}

/** Employee dashboard: service day introduction, announcements/reminders and the shared Analysis panel. */
@Component({
  selector: "app-dashboard",
  imports: [RouterLink, Analysis],
  templateUrl: "./dashboard.html",
  styleUrl: "./dashboard.css",
})
export class Dashboard {
  authService = inject(AuthService);
  activityService = inject(ActivityService);
  private dataService = inject(DataService);
  activities = this.dataService.collection("activities");
  registrations = this.dataService.collection("registrations"); // the employee's own registrations

  /**
   * Announcements built from live data, most important first:
   * 1. reminders for activities the employee registered for (with the number of days left),
   * 2. cancelled activities the employee had registered for,
   * 3. cut-off within 14 days and almost-full activities the employee has not joined yet.
   */
  announcements = computed(() => {
    const currentUserId = this.authService.user()!.id!;
    const activities = this.activities();
    const reminders: Announcement[] = [];
    const cancellations: Announcement[] = [];
    const openings: Announcement[] = [];
    const myRegistrations = this.registrations().filter(
      (registration) =>
        registration.userId === currentUserId &&
        this.activityService.isRegistrationActive(registration),
    );

    myRegistrations.forEach((registration) => {
      const activity = activities.find(
        (candidate) => candidate.id === registration.activityId,
      );
      if (!activity || activity.status === "Completed") return;
      if (activity.status === "Cancelled") {
        cancellations.push({
          icon: "fa-ban",
          text: `"${activity.title}" has been cancelled.`,
        });
        return;
      }
      const daysLeft = this.activityService.daysUntil(activity.activityDate);
      if (daysLeft < 0) return;
      const when =
        daysLeft === 0
          ? "is today"
          : daysLeft === 1
            ? "is tomorrow (1 day left)"
            : `is in ${daysLeft} days`;
      const formattedDate = new Date(activity.activityDate).toLocaleDateString(
        "en-GB",
        { day: "2-digit", month: "short", year: "numeric" },
      );
      reminders.push({
        icon: "fa-bell",
        text: `Reminder: "${activity.title}" ${when} - ${formattedDate}, ${activity.startTime} at ${activity.location}. Your registration is ${registration.status}.`,
      });
    });

    activities
      .filter(
        (activity) =>
          activity.isOpenForRegistration &&
          !this.activityService.hasUserRegistered(currentUserId, activity.id),
      )
      .forEach((activity) => {
        const daysToDeadline = this.activityService.daysUntil(
          activity.registrationDeadline,
        );
        if (daysToDeadline <= 14)
          openings.push({
            icon: "fa-clock",
            text: `Registration for "${activity.title}" closes in ${daysToDeadline} day(s).`,
          });
        if (activity.statusLabel === "Almost")
          openings.push({
            icon: "fa-fire",
            text: `"${activity.title}" is almost full, only ${activity.availableSlots} slots left.`,
          });
      });
    return [...reminders, ...cancellations, ...openings];
  });
}
