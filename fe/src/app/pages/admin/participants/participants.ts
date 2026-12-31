import { Component, computed, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import { DataService } from "../../../core/services/data.service";
import { ActivityService } from "../../../core/services/activity.service";
import { CommunicationService } from "../../../core/services/communication.service";
import { ToastService } from "../../../core/services/toast.service";

/** Use Case 4: participant monitoring per activity with a department filter, inline status updates and corrective actions. */
@Component({
  selector: "app-participants",
  imports: [FormsModule, DatePipe],
  templateUrl: "./participants.html",
  styleUrl: "./participants.css",
})
export class Participants {
  private dataService = inject(DataService);
  private activityService = inject(ActivityService);
  private communicationService = inject(CommunicationService);
  private toastService = inject(ToastService);
  private route = inject(ActivatedRoute);
  activities = this.dataService.collection("activities");
  registrations = this.dataService.collection("registrations"); // admins receive every registration, with user and department names
  departments = this.dataService.collection("departments");
  selectedActivityId = signal(
    +(this.route.snapshot.paramMap.get("activityId") ?? 0),
  );
  departmentFilterId = signal(0);

  /** The chosen activity, or the first activity when none was chosen yet. */
  currentActivityId = computed(
    () => this.selectedActivityId() || this.activities()[0]?.id,
  );
  currentActivity = computed(() =>
    this.activities().find(
      (activity) => activity.id === this.currentActivityId(),
    ),
  );

  /** Registrations of the current activity (every status), optionally limited to one department. */
  visibleRegistrations = computed(() =>
    this.registrations().filter(
      (registration) =>
        registration.activityId === this.currentActivityId() &&
        (!this.departmentFilterId() ||
          registration.departmentId === this.departmentFilterId()),
    ),
  );

  /** Real number of participants (active registrations) counted by the server; 0 when nobody applied. */
  participantCount = computed(() => this.currentActivity()?.participants ?? 0);

  changeStatus(registration: any, newStatus: string) {
    this.activityService
      .updateRegistrationStatus(registration.id, newStatus)
      .subscribe({
        next: () => this.toastService.notifySuccess("Status updated"),
        error: (error) => {
          this.dataService.refreshLoaded();
          this.toastService.notifyError(error.message);
        },
      });
  }

  /** Corrective action: remind the employees who are registered for the current activity. */
  remindParticipants() {
    const activity = this.currentActivity();
    if (!activity) return;
    this.communicationService.sendManualReminder(activity.id).subscribe({
      next: (result) =>
        this.toastService.notifySuccess(
          `Reminder sent to ${result.recipientCount} participant(s)`,
        ),
      error: (error) => this.toastService.notifyError(error.message),
    });
  }

  /** Corrective action: encourage participation by inviting employees who have not registered yet. */
  inviteOtherEmployees() {
    const activity = this.currentActivity();
    if (!activity) return;
    this.communicationService.inviteNonParticipants(activity.id).subscribe({
      next: (result) =>
        this.toastService.notifySuccess(
          `Invitation sent to ${result.recipientCount} employee(s)`,
        ),
      error: (error) => this.toastService.notifyError(error.message),
    });
  }
}
