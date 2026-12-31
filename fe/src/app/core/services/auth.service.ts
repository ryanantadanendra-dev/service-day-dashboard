import { Injectable, inject, signal } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Router } from "@angular/router";
import { map, tap } from "rxjs";
import { environment } from "../../../environments/environment";
import { DataService } from "./data.service";
import { User } from "../../models/models";

export const SESSION_TOKEN_KEY = "sd_token";
const SESSION_USER_KEY = "sd_user";

/**
 * Authentication against the backend. The JWT and the user are kept in sessionStorage (per browser tab),
 * so an admin and an employee can be logged in side by side in two tabs.
 */
@Injectable({ providedIn: "root" })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private dataService = inject(DataService);
  user = signal<User | null>(
    JSON.parse(sessionStorage.getItem(SESSION_USER_KEY) || "null"),
  );

  private storeUser(user: User) {
    sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
    this.user.set(user);
  }

  /** POST /auth/login. On success the token and user are stored. Errors carry the server's message. */
  login(email: string, password: string) {
    return this.http
      .post<{
        token: string;
        user: User;
      }>(`${environment.apiUrl}/auth/login`, { email, password })
      .pipe(
        tap((response) => {
          sessionStorage.setItem(SESSION_TOKEN_KEY, response.token);
          this.storeUser(response.user);
        }),
        map((response) => response.user),
      );
  }

  /** Reloads the current user (volunteer hours change when attendance is verified). */
  refreshUser() {
    if (this.user())
      this.http
        .get<User>(`${environment.apiUrl}/auth/me`)
        .subscribe({
          next: (user) => this.storeUser(user),
          error: () => undefined,
        });
  }

  /** Clears the session and every cached list, then returns to the login page. */
  logout() {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem(SESSION_USER_KEY);
    this.user.set(null);
    this.dataService.clear();
    this.router.navigate(["/login"]);
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.http.post<{ message: string }>(
      `${environment.apiUrl}/auth/change-password`,
      { currentPassword, newPassword },
    );
  }
}
