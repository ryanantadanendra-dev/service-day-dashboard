import { Component, computed, inject, signal } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { DataService } from "../../../core/services/data.service";
import { AuthService } from "../../../core/services/auth.service";
import { ActivityService } from "../../../core/services/activity.service";
import { ToastService } from "../../../core/services/toast.service";

/** Activity catalogue with search, category filter, sorting and a detail modal for registering. */
@Component({
  selector: "app-activities",
  imports: [FormsModule, DatePipe],
  templateUrl: "./activities.html",
  styleUrl: "./activities.css",
})
export class Activities {
  dataService = inject(DataService);
  authService = inject(AuthService);
  activityService = inject(ActivityService);
  private toastService = inject(ToastService);
  activities = this.dataService.collection("activities");
  categories = this.dataService.collection("categories");
  registrations = this.dataService.collection("registrations"); // the employee's own registrations
  searchText = signal("");
  selectedCategoryId = signal(0);
  sortBy = signal("date");
  selectedActivityId = signal(0);
  registrationNotes = "";
  isRegistering = false;

  selectedActivity = computed(() =>
    this.activities().find(
      (activity) => activity.id === this.selectedActivityId(),
    ),
  );

  /** Applies search, category filter and sorting; also re-runs when registrations change because slots are derived from them. */
  filteredActivities = computed(() => {
    this.registrations();
    return this.activities()
      .filter(
        (activity) =>
          activity.title
            .toLowerCase()
            .includes(this.searchText().toLowerCase()) &&
          (!this.selectedCategoryId() ||
            activity.categoryId === this.selectedCategoryId()),
      )
      .sort((first, second) =>
        this.sortBy() === "date"
          ? first.activityDate.localeCompare(second.activityDate)
          : second.availableSlots - first.availableSlots,
      );
  });

  /** Registers via ActivityService and reports the result through the success modal or an error toast. */
  register(activity: any) {
    this.isRegistering = true;
    this.activityService
      .register(activity.id, this.registrationNotes)
      .subscribe({
        next: () => {
          this.isRegistering = false;
          this.registrationNotes = "";
          this.selectedActivityId.set(0);
          this.toastService.notifySuccess("Registration successful!");
        },
        error: (error) => {
          this.isRegistering = false;
          this.toastService.notifyError(error.message);
        },
      });
  }
}
