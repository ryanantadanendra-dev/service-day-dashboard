import { Component, computed, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { DataService } from "../../../core/services/data.service";
import { AuthService } from "../../../core/services/auth.service";
import { ToastService } from "../../../core/services/toast.service";

/**
 * User management: list, create, edit and delete.
 * Only Admin and Super Admin can reach this page. `canManage` mirrors the server's permission rules (the server enforces them).
 */
@Component({
  selector: "app-users",
  imports: [FormsModule],
  templateUrl: "./users.html",
  styleUrl: "./users.css",
})
export class Users {
  private dataService = inject(DataService);
  private toastService = inject(ToastService);
  private authService = inject(AuthService);
  users = this.dataService.collection("users"); // includes departmentName and volunteerHours
  departments = this.dataService.collection("departments");
  searchText = signal("");
  roleFilter = signal("");
  userForm: any = null;
  filteredUsers = computed(() =>
    this.users().filter(
      (user) =>
        (user.name + user.email)
          .toLowerCase()
          .includes(this.searchText().toLowerCase()) &&
        (!this.roleFilter() || user.role === this.roleFilter()),
    ),
  );

  /** Roles the current user may assign: Super Admin any role, Admin only Employee. */
  assignableRoles = () =>
    this.authService.user()!.role === "Super Admin"
      ? ["Employee", "Admin", "Super Admin"]
      : ["Employee"];

  /** Super Admin manages Admin and Employee accounts; Admin manages Employee accounts only. Super Admin accounts are never editable here. */
  canManage(user: any) {
    return this.authService.user()!.role === "Super Admin"
      ? user.role !== "Super Admin"
      : user.role === "Employee";
  }

  openCreateForm() {
    this.userForm = {
      name: "",
      email: "",
      password: "",
      role: "Employee",
      departmentId: this.departments()[0]?.id,
      position: "",
      phone: "",
    };
  }

  /** Opens the form with a copy of the user. The password stays blank: leaving it blank keeps the current one. */
  openEditForm(user: any) {
    this.userForm = { ...user, password: "" };
  }

  saveUser() {
    const isEdit = !!this.userForm.id;
    const request = isEdit
      ? this.dataService.update("users", this.userForm.id, this.userForm)
      : this.dataService.create("users", this.userForm);
    request.subscribe({
      next: () => {
        this.userForm = null;
        this.toastService.notifySuccess(isEdit ? "User updated" : "User added");
      },
      error: (error) => this.toastService.notifyError(error.message),
    });
  }

  /** The server also removes the user's registrations, which frees their slots. */
  deleteUser(user: any) {
    this.toastService.confirm(
      `Delete "${user.name}"? Their registrations will be removed and their slots freed.`,
      () =>
        this.dataService.remove("users", user.id).subscribe({
          next: () => this.toastService.notifySuccess("User deleted"),
          error: (error) => this.toastService.notifyError(error.message),
        }),
    );
  }
}
