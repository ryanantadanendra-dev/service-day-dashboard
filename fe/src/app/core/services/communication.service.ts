import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { tap } from "rxjs";
import { environment } from "../../../environments/environment";
import { DataService } from "./data.service";

export interface BroadcastForm {
  title: string;
  message: string;
  audience: "employees" | "participants" | "ngos";
  activityId: number | null;
  isUrgent: boolean;
}

/**
 * Use Case 4 and 5 (admin side). Scheduled reminders are sent by the server itself; here the admin manages the
 * schedules, sends broadcasts and triggers manual reminders / invitations.
 */
@Injectable({ providedIn: "root" })
export class CommunicationService {
  private http = inject(HttpClient);
  private dataService = inject(DataService);
  private api = environment.apiUrl;

  sendBroadcast(form: BroadcastForm) {
    return this.http
      .post<{ recipientCount: number }>(`${this.api}/broadcasts`, form)
      .pipe(tap(() => this.dataService.refreshLoaded()));
  }
  sendManualReminder(activityId: number) {
    return this.http
      .post<{
        recipientCount: number;
      }>(`${this.api}/activities/${activityId}/remind`, {})
      .pipe(tap(() => this.dataService.refreshLoaded()));
  }
  inviteNonParticipants(activityId: number) {
    return this.http
      .post<{
        recipientCount: number;
      }>(`${this.api}/activities/${activityId}/invite`, {})
      .pipe(tap(() => this.dataService.refreshLoaded()));
  }
}
