import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import Chart from "chart.js/auto";
import { Analysis } from "../../../shared/analysis/analysis";
import { DataService } from "../../../core/services/data.service";
import {
  AdminOverview,
  DashboardService,
} from "../../../core/services/dashboard.service";

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Admin dashboard (Use Case 4): slot utilisation, employee distribution across NGOs, yearly participation chart and the
 * Analysis panel. All numbers are aggregated by the database on the server and re-fetched when the activities refresh.
 */
@Component({
  selector: "app-dashboard",
  imports: [FormsModule, Analysis],
  templateUrl: "./dashboard.html",
  styleUrl: "./dashboard.css",
})
export class Dashboard implements AfterViewInit, OnDestroy {
  @ViewChild("participationCanvas")
  participationCanvas!: ElementRef<HTMLCanvasElement>;
  private dashboardService = inject(DashboardService);
  private activities = inject(DataService).collection("activities");
  private participationChart?: Chart;
  overview = signal<AdminOverview | null>(null);
  selectedYear = signal(new Date().getFullYear());
  availableYears = Array.from(
    { length: 7 },
    (_, offset) => new Date().getFullYear() - 2 + offset,
  );

  constructor() {
    effect(() => {
      const year = this.selectedYear();
      this.activities(); // refresh together with the activities list
      untracked(() =>
        this.dashboardService.getAdminOverview(year).subscribe({
          next: (overview) => {
            this.overview.set(overview);
            this.updateChart();
          },
          error: () => undefined,
        }),
      );
    });
  }

  private updateChart() {
    const percentages = this.overview()?.monthlyParticipationPercent;
    if (this.participationChart && percentages) {
      this.participationChart.data.datasets[0].data = percentages;
      this.participationChart.update();
    }
  }

  /** Creates the chart once the canvas exists; later data is pushed by `updateChart`. */
  ngAfterViewInit() {
    this.participationChart = new Chart(
      this.participationCanvas.nativeElement,
      {
        type: "bar",
        data: {
          labels: MONTH_LABELS,
          datasets: [
            {
              label: "% employees",
              data:
                this.overview()?.monthlyParticipationPercent ??
                Array(12).fill(0),
              backgroundColor: "#F15419",
              borderRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: {
              min: 0,
              max: 100,
              ticks: { callback: (value) => value + "%" },
            },
          },
        },
      },
    );
  }

  ngOnDestroy() {
    this.participationChart?.destroy();
  }
}
