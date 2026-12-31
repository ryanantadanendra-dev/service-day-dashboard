import { Component, computed, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { DataService } from "../../../core/services/data.service";
import { AuthService } from "../../../core/services/auth.service";
import { ActivityService } from "../../../core/services/activity.service";
import { ToastService } from "../../../core/services/toast.service";

/**
 * Use Case 3: registration history of the current employee. Until the cut-off date and time the employee can
 * withdraw, or change to another available activity (the server moves the registration and updates both activities' slots).
 */
@Component({
  selector: "app-my-registrations",
  imports: [DatePipe, FormsModule],
  templateUrl: "./my-registrations.html",
  styleUrl: "./my-registrations.css",
})
export class MyRegistrations {
  private dataService = inject(DataService);
  private authService = inject(AuthService);
  private toastService = inject(ToastService);
  activityService = inject(ActivityService);
  myRegistrations = this.dataService.collection("registrations"); // the API returns only the employee's own registrations
  activities = this.dataService.collection("activities");
  changingRegistration = signal<any>(null);
  newActivityId = 0;
  isChanging = false;

  /** Activities the employee could switch to: open, with free slots, and not registered yet. */
  availableActivitiesForChange = computed(() => {
    const currentUserId = this.authService.user()!.id!;
    return this.activities().filter(
      (activity) =>
        activity.id !== this.changingRegistration()?.activityId &&
        activity.isOpenForRegistration &&
        !this.activityService.hasUserRegistered(currentUserId, activity.id),
    );
  });

  openChangeForm(registration: any) {
    this.newActivityId = 0;
    this.changingRegistration.set(registration);
  }

  confirmChange() {
    const newActivity = this.activities().find(
      (activity) => activity.id === this.newActivityId,
    );
    if (!newActivity) return;
    this.isChanging = true;
    this.activityService
      .changeRegistration(this.changingRegistration().id, newActivity.id)
      .subscribe({
        next: () => {
          this.isChanging = false;
          this.changingRegistration.set(null);
          this.toastService.notifySuccess(`Moved to "${newActivity.title}"`);
        },
        error: (error) => {
          this.isChanging = false;
          this.toastService.notifyError(error.message);
        },
      });
  }

  /** Asks for confirmation before withdrawing; the freed slot is available to others again. */
  cancelRegistration(registration: any) {
    this.toastService.confirm("Cancel this registration?", () =>
      this.activityService
        .updateRegistrationStatus(registration.id, "Cancelled")
        .subscribe({
          next: () => this.toastService.notifySuccess("Registration cancelled"),
          error: (error) => this.toastService.notifyError(error.message),
        }),
    );
  }
}
