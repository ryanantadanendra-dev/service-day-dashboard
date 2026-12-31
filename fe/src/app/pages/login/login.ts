import { Component, inject } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { AuthService } from "../../core/services/auth.service";
import { ToastService } from "../../core/services/toast.service";

/** Login page. Redirects by role: employees to /employee, admins and super admins to /admin. */
@Component({
  selector: "app-login",
  imports: [FormsModule],
  templateUrl: "./login.html",
  styleUrl: "./login.css",
})
export class Login {
  private authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toastService = inject(ToastService);
  email = "";
  password = "";
  isSubmitting = false;
  isPasswordVisible = false;

  submitLogin() {
    this.isSubmitting = true;
    this.authService.login(this.email, this.password).subscribe({
      next: (user) => {
        // After scanning a check-in QR code while logged out, return to the page the user came from.
        const areaPrefix = user.role === "Employee" ? "/employee" : "/admin";
        const returnUrl = this.route.snapshot.queryParamMap.get("returnUrl");
        this.router.navigateByUrl(
          returnUrl && returnUrl.startsWith(areaPrefix)
            ? returnUrl
            : areaPrefix + "/dashboard",
        );
      },
      error: (error) => {
        this.isSubmitting = false;
        this.toastService.notifyError(error.message);
      },
    });
  }
}
