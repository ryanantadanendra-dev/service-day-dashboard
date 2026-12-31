import { HttpErrorResponse, HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { catchError, throwError } from "rxjs";
import { environment } from "../../../environments/environment";
import { AuthService, SESSION_TOKEN_KEY } from "../services/auth.service";

/**
 * Talks to the real backend:
 * - adds the login token (`Authorization: Bearer ...`) to every request to the API,
 * - turns HTTP errors into a plain `Error` whose message comes from the server (`{ "message": "..." }`),
 *   so pages can keep showing `error.message`,
 * - logs the user out when the token is rejected (expired or account removed).
 */
export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  const authService = inject(AuthService);
  const token = sessionStorage.getItem(SESSION_TOKEN_KEY);
  const isApiRequest = request.url.startsWith(environment.apiUrl);
  const authorizedRequest =
    isApiRequest && token
      ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : request;

  return next(authorizedRequest).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401 && token && !request.url.endsWith("/auth/login"))
        authService.logout();
      const message =
        error.status === 0
          ? "Cannot reach the server. Check that the backend is running and the API address is correct."
          : (error.error?.message ?? "Something went wrong. Please try again.");
      return throwError(() => new Error(message));
    }),
  );
};
