import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { environment } from "../../../environments/environment";

export interface Analysis {
  activeActivities: number;
  activitiesThisMonth: number;
  applicantsThisMonth: number;
  participationPercent: number;
}
export interface AdminOverview {
  summary: {
    totalActivities: number;
    slotsOffered: number;
    slotsTaken: number;
    slotsRemaining: number;
  };
  ngoDistribution: {
    ngoId: number;
    name: string;
    activityCount: number;
    slotsOffered: number;
    participants: number;
    slotsRemaining: number;
    sharePercent: number;
  }[];
  monthlyParticipationPercent: number[];
  analysis: Analysis;
}

/** Dashboard numbers are aggregated by the database on the server. */
@Injectable({ providedIn: "root" })
export class DashboardService {
  private http = inject(HttpClient);
  getAnalysis() {
    return this.http.get<Analysis>(`${environment.apiUrl}/dashboard/analysis`);
  }
  getAdminOverview(year: number) {
    return this.http.get<AdminOverview>(
      `${environment.apiUrl}/dashboard/admin`,
      { params: { year } },
    );
  }
}
