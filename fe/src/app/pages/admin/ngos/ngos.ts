import { Component, computed, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { DataService } from "../../../core/services/data.service";
import { ToastService } from "../../../core/services/toast.service";

/** NGO partner management (Use Case 1). An NGO that still has activities cannot be deleted (the server refuses). */
@Component({
  selector: "app-ngos",
  imports: [FormsModule],
  templateUrl: "./ngos.html",
  styleUrl: "./ngos.css",
})
export class Ngos {
  private dataService = inject(DataService);
  private toastService = inject(ToastService);
  ngos = this.dataService.collection("ngos"); // each NGO includes its `activityCount`
  searchText = signal("");
  ngoForm: any = null;
  filteredNgos = computed(() =>
    this.ngos().filter((ngo) =>
      ngo.name.toLowerCase().includes(this.searchText().toLowerCase()),
    ),
  );

  createEmptyNgoForm() {
    return {
      name: "",
      description: "",
      focusArea: "",
      contactPerson: "",
      contactEmail: "",
      contactPhone: "",
      address: "",
      isActive: true,
    };
  }
  cloneNgo(ngo: any) {
    return { ...ngo };
  }

  saveNgo() {
    const request = this.ngoForm.id
      ? this.dataService.update("ngos", this.ngoForm.id, this.ngoForm)
      : this.dataService.create("ngos", this.ngoForm);
    request.subscribe({
      next: () => {
        this.ngoForm = null;
        this.toastService.notifySuccess("NGO saved");
      },
      error: (error) => this.toastService.notifyError(error.message),
    });
  }

  deleteNgo(ngo: any) {
    if (ngo.activityCount)
      return this.toastService.notifyError(
        `"${ngo.name}" still has ${ngo.activityCount} activity(ies) and cannot be deleted`,
      );
    return this.toastService.confirm(`Delete "${ngo.name}"?`, () =>
      this.dataService.remove("ngos", ngo.id).subscribe({
        next: () => this.toastService.notifySuccess("NGO deleted"),
        error: (error) => this.toastService.notifyError(error.message),
      }),
    );
  }
}
