import { Component, inject } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { AuthService } from "../../core/services/auth.service";
import { ToastService } from "../../core/services/toast.service";

/** Account page for every role: shows the user's details and lets them change their password. */
@Component({
  selector: "app-profile",
  imports: [FormsModule],
  templateUrl: "./profile.html",
  styleUrl: "./profile.css",
})
export class Profile {
  private authService = inject(AuthService);
  private toastService = inject(ToastService);
  currentUser = this.authService.user;
  currentPassword = "";
  newPassword = "";
  confirmPassword = "";
  isSaving = false;
  isPasswordFormOpen = false;
  isPasswordVisible = { current: false, new: false, confirm: false };

  /** Opens the update-password form with empty, hidden fields. */
  openPasswordForm() {
    this.currentPassword = this.newPassword = this.confirmPassword = "";
    this.isPasswordVisible = { current: false, new: false, confirm: false };
    this.isPasswordFormOpen = true;
  }

  /** Validates the form and delegates to AuthService.changePassword. */
  submitPasswordChange() {
    if (this.newPassword !== this.confirmPassword)
      return this.toastService.notifyError(
        "New password and confirmation do not match",
      );
    this.isSaving = true;
    return this.authService
      .changePassword(this.currentPassword, this.newPassword)
      .subscribe({
        next: () => {
          this.isSaving = false;
          this.isPasswordFormOpen = false;
          this.currentPassword = this.newPassword = this.confirmPassword = "";
          this.toastService.notifySuccess("Password changed successfully");
        },
        error: (error) => {
          this.isSaving = false;
          this.toastService.notifyError(error.message);
        },
      });
  }
}
