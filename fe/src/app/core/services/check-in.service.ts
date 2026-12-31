import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { tap } from "rxjs";
import { environment } from "../../../environments/environment";
import { DataService } from "./data.service";
import { NotificationService } from "./notification.service";

/** Use Case 6. The server generates the check-in code and the QR image, validates check-ins and builds the CSV reports. */
@Injectable({ providedIn: "root" })
export class CheckInService {
  private http = inject(HttpClient);
  private dataService = inject(DataService);
  private notificationService = inject(NotificationService);
  private api = environment.apiUrl;

  /** Employee: records the arrival. Accepts the code, or the whole link from the QR code. */
  checkIn(scannedCode: string) {
    return this.http
      .post<{
        activityTitle: string;
        checkedInAt: string;
      }>(`${this.api}/registrations/check-in/code`, { code: scannedCode })
      .pipe(
        tap(() => {
          this.dataService.refreshLoaded();
          this.notificationService.refresh();
        }),
      );
  }

  /** Admin: creates (or replaces) the unique check-in code. Regenerating invalidates the old QR code. */
  generateCode(activityId: number) {
    return this.http
      .post<{
        checkInCode: string;
      }>(`${this.api}/activities/${activityId}/check-in-code`, {})
      .pipe(tap(() => this.dataService.refreshLoaded()));
  }

  /** Admin: QR image (a PNG data URL made by the server) with the code and the link it contains. */
  getQr(activityId: number) {
    return this.http.get<{
      checkInCode: string;
      checkInUrl: string;
      qrDataUrl: string;
    }>(`${this.api}/activities/${activityId}/qr`);
  }

  /** Display format, e.g. "K7M2-9QXA". */
  formatCode(code: string) {
    const clean = code.replace(/[^a-z0-9]/gi, "").toUpperCase();
    return clean.length === 8
      ? `${clean.slice(0, 4)}-${clean.slice(4)}`
      : clean;
  }

  formatTime(isoDateTime: string) {
    return new Date(isoDateTime).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  /** Counts for one activity from the registrations list (admins receive all registrations). */
  summaryFor(activityId: number, registrations: any[]) {
    const active = registrations.filter(
      (registration) =>
        registration.activityId === activityId &&
        registration.status !== "Cancelled" &&
        registration.status !== "Rejected",
    );
    const checkedIn = active.filter(
      (registration) => registration.checkedInAt,
    ).length;
    const attended = active.filter(
      (registration) => registration.status === "Attended",
    ).length;
    return {
      registered: active.length,
      checkedIn,
      attended,
      notArrived: active.length - checkedIn,
      attendanceRate: active.length
        ? Math.round((attended / active.length) * 100)
        : 0,
    };
  }

  /** CSV reports need the login token, so they are fetched as a file and saved from the browser. */
  downloadAttendanceReport(activity: any) {
    this.download(
      `/reports/attendance/${activity.id}`,
      `attendance-${activity.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
    );
  }
  downloadSummaryReport() {
    this.download("/reports/summary", "service-day-summary.csv");
  }

  private download(path: string, fileName: string) {
    this.http
      .get(this.api + path, { responseType: "blob" })
      .subscribe((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
      });
  }
}
