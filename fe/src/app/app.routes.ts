import { Routes } from "@angular/router";
import { authGuard, roleGuard } from "./core/guards/guards";

/**
 * Top-level routes. Every page is lazy-loaded with `loadComponent`.
 * `authGuard` requires a logged-in user; `roleGuard` limits each area to its roles.
 */
export const routes: Routes = [
  { path: "", pathMatch: "full", redirectTo: "login" },
  {
    path: "login",
    loadComponent: () => import("./pages/login/login").then((m) => m.Login),
  },
  {
    path: "unauthorized",
    loadComponent: () =>
      import("./pages/forbidden/forbidden").then((m) => m.Forbidden),
  },
  {
    path: "",
    loadComponent: () => import("./layout/shell/shell").then((m) => m.Shell),
    canActivate: [authGuard],
    children: [
      {
        path: "employee",
        canActivate: [roleGuard(["Employee"])],
        children: [
          { path: "", pathMatch: "full", redirectTo: "dashboard" },
          {
            path: "dashboard",
            loadComponent: () =>
              import("./pages/employee/dashboard/dashboard").then(
                (m) => m.Dashboard,
              ),
          },
          {
            path: "activities",
            loadComponent: () =>
              import("./pages/employee/activities/activities").then(
                (m) => m.Activities,
              ),
          },
          {
            path: "my-registrations",
            loadComponent: () =>
              import("./pages/employee/my-registrations/my-registrations").then(
                (m) => m.MyRegistrations,
              ),
          },
          {
            path: "check-in",
            loadComponent: () =>
              import("./pages/employee/check-in/check-in").then(
                (m) => m.CheckIn,
              ),
          },
          {
            path: "check-in/:token",
            loadComponent: () =>
              import("./pages/employee/check-in/check-in").then(
                (m) => m.CheckIn,
              ),
          },
          {
            path: "profile",
            loadComponent: () =>
              import("./pages/profile/profile").then((m) => m.Profile),
          },
        ],
      },
      {
        path: "admin",
        canActivate: [roleGuard(["Admin", "Super Admin"])],
        children: [
          { path: "", pathMatch: "full", redirectTo: "dashboard" },
          {
            path: "dashboard",
            loadComponent: () =>
              import("./pages/admin/dashboard/dashboard").then(
                (m) => m.Dashboard,
              ),
          },
          {
            path: "activities",
            loadComponent: () =>
              import("./pages/admin/activities/activities").then(
                (m) => m.Activities,
              ),
          },
          {
            path: "participants",
            loadComponent: () =>
              import("./pages/admin/participants/participants").then(
                (m) => m.Participants,
              ),
          },
          {
            path: "participants/:activityId",
            loadComponent: () =>
              import("./pages/admin/participants/participants").then(
                (m) => m.Participants,
              ),
          },
          {
            path: "ngos",
            loadComponent: () =>
              import("./pages/admin/ngos/ngos").then((m) => m.Ngos),
          },
          {
            path: "users",
            loadComponent: () =>
              import("./pages/admin/users/users").then((m) => m.Users),
          },
          {
            path: "others",
            loadComponent: () =>
              import("./pages/admin/others/others").then((m) => m.Others),
          },
          {
            path: "check-ins",
            loadComponent: () =>
              import("./pages/admin/check-ins/check-ins").then(
                (m) => m.CheckIns,
              ),
          },
          {
            path: "communication",
            loadComponent: () =>
              import("./pages/admin/communication/communication").then(
                (m) => m.Communication,
              ),
          },
          {
            path: "profile",
            loadComponent: () =>
              import("./pages/profile/profile").then((m) => m.Profile),
          },
        ],
      },
    ],
  },
  {
    path: "**",
    loadComponent: () =>
      import("./pages/not-found/not-found").then((m) => m.NotFound),
  },
];
