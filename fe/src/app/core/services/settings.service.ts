import { Injectable, inject, signal } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { tap } from "rxjs";
import { environment } from "../../../environments/environment";

/** Global admin setting: whether employees may check in on days other than the activity day (testing). */
@Injectable({ providedIn: "root" })
export class SettingsService {
  private http = inject(HttpClient);
  current = signal({ allowCheckInAnyDay: false });
  private hasLoaded = false;

  /** Loads the settings once (call from an admin page). */
  load() {
    if (this.hasLoaded) return;
    this.hasLoaded = true;
    this.http
      .get<{ allowCheckInAnyDay: boolean }>(`${environment.apiUrl}/settings`)
      .subscribe({
        next: (settings) => this.current.set(settings),
        error: () => (this.hasLoaded = false),
      });
  }

  setAllowCheckInAnyDay(allowCheckInAnyDay: boolean) {
    return this.http
      .put<{
        allowCheckInAnyDay: boolean;
      }>(`${environment.apiUrl}/settings`, { allowCheckInAnyDay })
      .pipe(tap((settings) => this.current.set(settings)));
  }
}
