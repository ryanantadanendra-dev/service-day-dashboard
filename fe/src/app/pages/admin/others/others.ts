import { Component, inject } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { DataService } from "../../../core/services/data.service";
import { ToastService } from "../../../core/services/toast.service";

/** Font Awesome (free, solid) icons offered in the category icon picker. */
const CATEGORY_ICON_OPTIONS = [
  "fa-leaf",
  "fa-tree",
  "fa-seedling",
  "fa-recycle",
  "fa-droplet",
  "fa-sun",
  "fa-cloud",
  "fa-fire",
  "fa-mountain",
  "fa-water",
  "fa-graduation-cap",
  "fa-book",
  "fa-book-open",
  "fa-pencil",
  "fa-school",
  "fa-lightbulb",
  "fa-laptop",
  "fa-music",
  "fa-palette",
  "fa-camera",
  "fa-heart",
  "fa-heart-pulse",
  "fa-hand-holding-heart",
  "fa-stethoscope",
  "fa-kit-medical",
  "fa-hospital",
  "fa-pills",
  "fa-syringe",
  "fa-shield-heart",
  "fa-wheelchair",
  "fa-people-group",
  "fa-users",
  "fa-handshake",
  "fa-house",
  "fa-child",
  "fa-person-walking",
  "fa-gift",
  "fa-cake-candles",
  "fa-flag",
  "fa-globe",
  "fa-utensils",
  "fa-apple-whole",
  "fa-bread-slice",
  "fa-paw",
  "fa-dog",
  "fa-cat",
  "fa-fish",
  "fa-dove",
  "fa-bicycle",
  "fa-bus",
  "fa-car",
  "fa-shirt",
  "fa-hammer",
  "fa-wrench",
  "fa-paintbrush",
  "fa-broom",
  "fa-trash",
  "fa-box",
  "fa-futbol",
  "fa-basketball",
  "fa-trophy",
  "fa-star",
  "fa-bell",
  "fa-envelope",
  "fa-phone",
  "fa-calendar-days",
  "fa-clock",
  "fa-map-location-dot",
  "fa-bolt",
  "fa-wifi",
];

/**
 * Lookup data: departments and activity categories.
 * Adding or editing opens a modal. Categories get an icon picker; items still in use cannot be deleted.
 */
@Component({
  selector: "app-others",
  imports: [FormsModule],
  templateUrl: "./others.html",
  styleUrl: "./others.css",
})
export class Others {
  private dataService = inject(DataService);
  private toastService = inject(ToastService);
  departments = this.dataService.collection("departments");
  categories = this.dataService.collection("categories");
  departmentForm: any = null;
  categoryForm: any = null;
  isIconPickerOpen = false;
  iconSearchText = "";

  /** Saves through the API; a duplicate name or a missing field comes back as a readable error from the server. */
  private save(
    collection: "departments" | "categories",
    form: any,
    successMessage: string,
    closeForm: () => void,
  ) {
    const request = form.id
      ? this.dataService.update(collection, form.id, form)
      : this.dataService.create(collection, form);
    request.subscribe({
      next: () => {
        closeForm();
        this.toastService.notifySuccess(successMessage);
      },
      error: (error) => this.toastService.notifyError(error.message),
    });
  }

  /** Asks for confirmation; the server refuses to delete an item that is still used. */
  private delete(
    collection: "departments" | "categories",
    label: string,
    item: any,
    successMessage: string,
  ) {
    this.toastService.confirm(`Delete ${label} "${item.name}"?`, () =>
      this.dataService.remove(collection, item.id).subscribe({
        next: () => this.toastService.notifySuccess(successMessage),
        error: (error) => this.toastService.notifyError(error.message),
      }),
    );
  }

  // ----- departments -----
  openDepartmentForm(department?: any) {
    this.departmentForm = department ? { ...department } : { name: "" };
  }
  saveDepartment() {
    if (!this.departmentForm.name.trim())
      return this.toastService.notifyError("Department name is required");
    return this.save(
      "departments",
      { ...this.departmentForm, name: this.departmentForm.name.trim() },
      "Department saved",
      () => (this.departmentForm = null),
    );
  }
  deleteDepartment(department: any) {
    this.delete("departments", "department", department, "Department deleted");
  }

  // ----- categories -----
  openCategoryForm(category?: any) {
    this.categoryForm = category ? { ...category } : { name: "", icon: "" };
    this.isIconPickerOpen = false;
    this.iconSearchText = "";
  }

  /** Icons matching the search text in the picker. */
  get visibleIcons() {
    return CATEGORY_ICON_OPTIONS.filter((icon) =>
      icon.includes(this.iconSearchText.trim().toLowerCase()),
    );
  }

  /** Stores the clicked icon as the value of the icon field and closes the picker. */
  selectIcon(icon: string) {
    this.categoryForm.icon = icon;
    this.isIconPickerOpen = false;
  }

  saveCategory() {
    if (!this.categoryForm.name.trim())
      return this.toastService.notifyError("Category name is required");
    if (!this.categoryForm.icon)
      return this.toastService.notifyError("Please choose an icon");
    return this.save(
      "categories",
      { ...this.categoryForm, name: this.categoryForm.name.trim() },
      "Category saved",
      () => (this.categoryForm = null),
    );
  }
  deleteCategory(category: any) {
    this.delete("categories", "category", category, "Category deleted");
  }
}
