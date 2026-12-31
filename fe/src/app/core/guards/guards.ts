import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { AuthService } from "../services/auth.service";
/**
 * Blocks routes for anonymous visitors and redirects them to /login.
 */
export const authGuard: CanActivateFn = (route, state) =>
  inject(AuthService).user()
    ? true
    : inject(Router).createUrlTree(["/login"], {
        queryParams: { returnUrl: state.url },
      });
/**
 * Factory for role-based guards. Users whose role is not listed are sent to the 403 page.
 *
 * @example canActivate: [roleGuard(['Admin', 'Super Admin'])]
 */
export const roleGuard =
  (roles: string[]): CanActivateFn =>
  () =>
    roles.includes(inject(AuthService).user()!.role)
      ? true
      : inject(Router).createUrlTree(["/unauthorized"]);
