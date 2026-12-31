import { Component, computed, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { DataService } from "../../../core/services/data.service";
import { AuthService } from "../../../core/services/auth.service";
import { ActivityService } from "../../../core/services/activity.service";
import { ToastService } from "../../../core/services/toast.service";

/** Use Case 1: activity (NGO availability) management with search/status filter and a modal form for create and edit. */
@Component({
  selector: "app-activities",
  imports: [FormsModule, DatePipe, RouterLink],
  templateUrl: "./activities.html",
  styleUrl: "./activities.css",
})
export class Activities {
  activityService = inject(ActivityService);
  private dataService = inject(DataService);
  private authService = inject(AuthService);
  private toastService = inject(ToastService);
  activities = this.dataService.collection("activities");
  ngos = this.dataService.collection("ngos");
  categories = this.dataService.collection("categories");
  searchText = signal("");
  statusFilter = signal("");
  activityForm: any = null;
  isSaving = false;

  filteredActivities = computed(() =>
    this.activities().filter(
      (activity) =>
        activity.title
          .toLowerCase()
          .includes(this.searchText().toLowerCase()) &&
        (!this.statusFilter() || activity.status === this.statusFilter()),
    ),
  );

  /** Opens the form: a copy of the activity for editing, or a blank template for a new one. */
  openActivityForm(activity?: any) {
    this.activityForm = activity
      ? {
          ...activity,
          registrationDeadlineTime:
            activity.registrationDeadlineTime || "23:59",
        }
      : {
          title: "",
          description: "",
          ngoId: this.ngos().find((ngo) => ngo.isActive)?.id,
          categoryId: this.categories()[0]?.id,
          location: "",
          activityDate: "",
          startTime: "08:00",
          endTime: "12:00",
          durationHours: 4,
          totalSlots: 20,
          registrationDeadline: "",
          registrationDeadlineTime: "17:00",
          status: "Open",
          imageUrl: "",
          createdBy: this.authService.user()!.id,
        };
  }

  /** Reads the chosen image, downscales it to max 800px wide and stores it as a JPEG data URL (keeps the request small). */
  onImageSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const fileReader = new FileReader();
    fileReader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 800 / image.width);
        const canvas = document.createElement("canvas");
        canvas.width = image.width * scale;
        canvas.height = image.height * scale;
        canvas
          .getContext("2d")!
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        this.activityForm.imageUrl = canvas.toDataURL("image/jpeg", 0.7);
      };
      image.src = fileReader.result as string;
    };
    fileReader.readAsDataURL(file);
  }

  /** Quick client-side check, then the server validates everything again (slots vs participants, NGO active, dates). */
  saveActivity() {
    if (this.activityForm.registrationDeadline > this.activityForm.activityDate)
      return this.toastService.notifyError(
        "Registration cut-off cannot be after the activity date",
      );
    this.isSaving = true;
    return this.activityService.saveActivity(this.activityForm).subscribe({
      next: () => {
        this.isSaving = false;
        this.activityForm = null;
        this.toastService.notifySuccess("Activity saved");
      },
      error: (error) => {
        this.isSaving = false;
        this.toastService.notifyError(error.message);
      },
    });
  }

  /** Asks for confirmation, then deletes the activity together with its registrations. */
  deleteActivity(activity: any) {
    this.toastService.confirm(
      `Delete "${activity.title}"? Its ${activity.participants} active registration(s) will be deleted too.`,
      () =>
        this.activityService.deleteActivity(activity.id).subscribe({
          next: () => this.toastService.notifySuccess("Activity deleted"),
          error: (error) => this.toastService.notifyError(error.message),
        }),
    );
  }
}
