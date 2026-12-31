import { Component, computed, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { DataService } from "../../../core/services/data.service";
import { CommunicationService } from "../../../core/services/communication.service";
import { ToastService } from "../../../core/services/toast.service";

type HistoryTab = "schedules" | "reminders" | "broadcasts";

/**
 * Use Case 5 (admin side). Two tiles open modals: one to create a reminder schedule for a chosen activity
 * (or all activities) and one to broadcast a message. Tables below show the schedules and what was sent.
 */
@Component({
  selector: "app-communication",
  imports: [FormsModule, DatePipe],
  templateUrl: "./communication.html",
  styleUrl: "./communication.css",
})
export class Communication {
  private dataService = inject(DataService);
  private communicationService = inject(CommunicationService);
  private toastService = inject(ToastService);
  activities = this.dataService.collection("activities");
  schedules = this.dataService.collection("reminderSchedules"); // `activityId` is null for the default "all activities" schedule
  reminderLogs = this.dataService.collection("reminderLogs");
  broadcasts = this.dataService.collection("broadcasts");
  activeTab = signal<HistoryTab>("schedules");
  latestReminderLogs = computed(() =>
    [...this.reminderLogs()].sort((first, second) =>
      second.sentAt.localeCompare(first.sentAt),
    ),
  );
  latestBroadcasts = computed(() =>
    [...this.broadcasts()].sort((first, second) =>
      second.createdAt.localeCompare(first.createdAt),
    ),
  );

  /** In the form, activityId 0 means "all activities"; it is sent to the server as null. */
  scheduleForm: any = null;
  newIntervalDays: number | null = null;
  broadcastForm: {
    title: string;
    message: string;
    audience: "employees" | "participants" | "ngos";
    activityId: number | null;
    isUrgent: boolean;
  } | null = null;
  isSending = false;

  // ----- reminder schedules -----
  openScheduleForm(schedule?: any) {
    this.scheduleForm = schedule
      ? {
          ...schedule,
          activityId: schedule.activityId ?? 0,
          intervalDays: [...schedule.intervalDays],
        }
      : {
          activityId: 0,
          intervalDays: [7, 3, 1],
          lastSlotsThreshold: 3,
          isEnabled: true,
        };
    this.newIntervalDays = null;
  }

  addInterval() {
    const days = Number(this.newIntervalDays);
    if (this.newIntervalDays === null || !Number.isInteger(days) || days < 0)
      return this.toastService.notifyError(
        "Enter a whole number of days (0 or more)",
      );
    if (this.scheduleForm.intervalDays.includes(days))
      return this.toastService.notifyError("This interval already exists");
    this.scheduleForm.intervalDays = [
      ...this.scheduleForm.intervalDays,
      days,
    ].sort((first: number, second: number) => second - first);
    this.newIntervalDays = null;
    return undefined;
  }

  removeInterval(days: number) {
    this.scheduleForm.intervalDays = this.scheduleForm.intervalDays.filter(
      (existing: number) => existing !== days,
    );
  }

  /** One schedule per activity: the server refuses a second schedule for the same target. */
  saveSchedule() {
    const form = this.scheduleForm;
    if (!form.intervalDays.length)
      return this.toastService.notifyError(
        "Add at least one reminder interval",
      );
    if (form.lastSlotsThreshold < 1)
      return this.toastService.notifyError(
        "The last-slots threshold must be at least 1",
      );
    if (
      this.schedules().some(
        (existing) =>
          (existing.activityId ?? 0) === form.activityId &&
          existing.id !== form.id,
      )
    )
      return this.toastService.notifyError(
        "This activity already has a schedule. Edit it instead",
      );
    const body = { ...form, activityId: form.activityId || null };
    const request = form.id
      ? this.dataService.update("reminderSchedules", form.id, body)
      : this.dataService.create("reminderSchedules", body);
    return request.subscribe({
      next: () => {
        this.scheduleForm = null;
        this.toastService.notifySuccess("Reminder schedule saved");
      },
      error: (error) => this.toastService.notifyError(error.message),
    });
  }

  deleteSchedule(schedule: any) {
    this.toastService.confirm(
      `Delete the reminder schedule for ${schedule.targetName}?`,
      () =>
        this.dataService.remove("reminderSchedules", schedule.id).subscribe({
          next: () =>
            this.toastService.notifySuccess("Reminder schedule deleted"),
          error: (error) => this.toastService.notifyError(error.message),
        }),
    );
  }

  // ----- broadcast -----
  openBroadcastForm() {
    this.broadcastForm = {
      title: "",
      message: "",
      audience: "employees",
      activityId: null,
      isUrgent: false,
    };
  }

  sendBroadcast() {
    const form = this.broadcastForm!;
    if (form.audience === "participants" && !form.activityId)
      return this.toastService.notifyError("Choose an activity");
    this.isSending = true;
    return this.communicationService.sendBroadcast(form).subscribe({
      next: (saved) => {
        this.isSending = false;
        this.broadcastForm = null;
        this.activeTab.set("broadcasts");
        this.toastService.notifySuccess(
          `Message sent to ${saved.recipientCount} recipient(s)`,
        );
      },
      error: (error) => {
        this.isSending = false;
        this.toastService.notifyError(error.message);
      },
    });
  }

  audienceLabel(audience: string) {
    return audience === "employees"
      ? "All employees"
      : audience === "participants"
        ? "Activity participants"
        : "NGO partners";
  }

  triggerLabel(log: any) {
    const trigger = log.trigger ?? "scheduled";
    return trigger === "scheduled"
      ? `Scheduled (${log.intervalDays} day(s) before)`
      : trigger === "manual"
        ? "Manual reminder"
        : "Invitation";
  }
}
