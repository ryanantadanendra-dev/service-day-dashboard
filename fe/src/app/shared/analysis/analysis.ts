import {
  Component,
  Input,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { DataService } from "../../core/services/data.service";
import {
  Analysis as AnalysisMetrics,
  DashboardService,
} from "../../core/services/dashboard.service";

/**
 * Shared "Analysis" panel. `mode` swaps the second metric:
 * admin = employees who applied this month, employee = activities held this month.
 * The numbers are aggregated by the database on the server and re-fetched whenever the activities list refreshes.
 */
@Component({
  selector: "app-analysis",
  templateUrl: "./analysis.html",
  styleUrl: "./analysis.css",
})
export class Analysis {
  @Input() mode: "admin" | "employee" = "admin";
  private dashboardService = inject(DashboardService);
  private activities = inject(DataService).collection("activities");
  metrics = signal<AnalysisMetrics>({
    activeActivities: 0,
    activitiesThisMonth: 0,
    applicantsThisMonth: 0,
    participationPercent: 0,
  });

  constructor() {
    effect(() => {
      this.activities(); // re-fetch when activities change (registrations change their participant counts)
      untracked(() =>
        this.dashboardService
          .getAnalysis()
          .subscribe({
            next: (metrics) => this.metrics.set(metrics),
            error: () => undefined,
          }),
      );
    });
  }
}
