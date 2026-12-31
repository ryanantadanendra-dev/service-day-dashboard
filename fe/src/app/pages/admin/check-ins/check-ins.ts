import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { DataService } from "../../../core/services/data.service";
import { ActivityService } from "../../../core/services/activity.service";
import { CheckInService } from "../../../core/services/check-in.service";
import { SettingsService } from "../../../core/services/settings.service";
import { ToastService } from "../../../core/services/toast.service";

/**
 * Use Case 6 (admin side): generate the check-in code / QR code of an activity (made by the server), watch arrivals,
 * verify attendance and download post-event reports. The lists refresh automatically, so arrivals show up live.
 */
@Component({
  selector: "app-check-ins",
  imports: [FormsModule, DatePipe],
  templateUrl: "./check-ins.html",
  styleUrl: "./check-ins.css",
})
export class CheckIns {
  checkInService = inject(CheckInService);
  settingsService = inject(SettingsService);
  private dataService = inject(DataService);
  private activityService = inject(ActivityService);
  private toastService = inject(ToastService);
  activities = this.dataService.collection("activities");
  registrations = this.dataService.collection("registrations"); // admins receive every registration
  selectedActivityId = signal(0);
  qrImageUrl = signal("");
  qrLink = signal("");

  /** The chosen activity, or the first one when none was chosen yet. */
  currentActivity = computed(
    () =>
      this.activities().find(
        (activity) => activity.id === this.selectedActivityId(),
      ) ?? this.activities()[0],
  );

  /** Live attendance table: the employees with an active registration, most recent arrival first. */
  attendanceRows = computed(() => {
    const activity = this.currentActivity();
    if (!activity) return [];
    return this.registrations()
      .filter(
        (registration) =>
          registration.activityId === activity.id &&
          this.activityService.isRegistrationActive(registration),
      )
      .map((registration) => ({
        registration,
        user: { name: registration.userName },
      }))
      .sort((first, second) =>
        (second.registration.checkedInAt ?? "").localeCompare(
          first.registration.checkedInAt ?? "",
        ),
      );
  });

  summary = computed(() => {
    const activity = this.currentActivity();
    return activity
      ? this.checkInService.summaryFor(activity.id, this.registrations())
      : null;
  });

  /** One summary row per activity for the post-event overview. */
  overviewRows = computed(() =>
    this.activities().map((activity) => ({
      activity,
      summary: this.checkInService.summaryFor(
        activity.id,
        this.registrations(),
      ),
    })),
  );

  /** Check-in codes of all activities: the "code holder" admins can read out or copy for manual check-in. */
  codeRows = computed(() =>
    this.activities().map((activity) => ({
      activity,
      code: activity.checkInCode
        ? this.checkInService.formatCode(activity.checkInCode)
        : "",
    })),
  );

  constructor() {
    this.settingsService.load();
    // Fetch the QR image from the server whenever the current activity (or its code) changes.
    effect(() => {
      const activity = this.currentActivity();
      const code = activity?.checkInCode;
      untracked(() => {
        if (!activity || !code) {
          this.qrImageUrl.set("");
          this.qrLink.set("");
          return;
        }
        this.checkInService.getQr(activity.id).subscribe({
          next: (qr) => {
            this.qrImageUrl.set(qr.qrDataUrl);
            this.qrLink.set(qr.checkInUrl);
          },
          error: () => {
            this.qrImageUrl.set("");
            this.qrLink.set("");
          },
        });
      });
    });
  }

  generateQrCode(activity: any) {
    this.checkInService.generateCode(activity.id).subscribe({
      next: () =>
        this.toastService.notifySuccess(
          "Check-in code generated. Old QR codes of this activity are no longer valid.",
        ),
      error: (error) => this.toastService.notifyError(error.message),
    });
  }

  /** Verifies attendance: only employees who actually checked in can be marked as Attended (the server checks this too). */
  verifyAttendance(registration: any) {
    if (!registration.checkedInAt)
      return this.toastService.notifyError(
        "This employee has not checked in yet",
      );
    return this.activityService.verifyAttendance(registration.id).subscribe({
      next: () => this.toastService.notifySuccess("Attendance verified"),
      error: (error) => this.toastService.notifyError(error.message),
    });
  }

  /** Copies a check-in code so it can be pasted into a message. */
  copyCode(code: string) {
    navigator.clipboard
      .writeText(code)
      .then(() => this.toastService.notifyInfo(`Code ${code} copied`));
  }

  setAllowCheckInAnyDay(isAllowed: boolean) {
    this.settingsService.setAllowCheckInAnyDay(isAllowed).subscribe({
      error: (error) => this.toastService.notifyError(error.message),
    });
  }
}
