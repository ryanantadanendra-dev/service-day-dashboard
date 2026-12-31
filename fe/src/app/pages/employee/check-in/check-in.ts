import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
} from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import jsQR from "jsqr";
import { DataService } from "../../../core/services/data.service";
import { ActivityService } from "../../../core/services/activity.service";
import { CheckInService } from "../../../core/services/check-in.service";
import { ToastService } from "../../../core/services/toast.service";

/**
 * Use Case 6 (employee side): check in by scanning the activity QR code with the device camera,
 * by opening the scanned link, or by pasting the code. The arrival time is recorded by CheckInService.
 */
@Component({
  selector: "app-check-in",
  imports: [FormsModule, DatePipe],
  templateUrl: "./check-in.html",
  styleUrl: "./check-in.css",
})
export class CheckIn implements OnInit, OnDestroy {
  @ViewChild("cameraPreview") cameraPreview!: ElementRef<HTMLVideoElement>;
  private dataService = inject(DataService);
  private activityService = inject(ActivityService);
  private checkInService = inject(CheckInService);
  private toastService = inject(ToastService);
  private route = inject(ActivatedRoute);
  private cameraStream?: MediaStream;
  private animationFrameId = 0;
  private scanCanvas = document.createElement("canvas");
  registrations = this.dataService.collection("registrations"); // the API returns only the employee's own registrations
  manualCode = "";
  isScanning = false;
  isSubmitting = false;

  /** Activities the employee is registered for, with the recorded check-in time (if any). */
  myCheckInRows = computed(() =>
    this.registrations()
      .filter((registration) =>
        this.activityService.isRegistrationActive(registration),
      )
      .map((registration) => ({
        registration,
        activity: {
          title: registration.activityTitle,
          activityDate: registration.activityDate,
        },
      })),
  );

  /** Opened through a scanned QR link (/employee/check-in/:token): check in right away. */
  ngOnInit() {
    const tokenFromLink = this.route.snapshot.paramMap.get("token");
    if (tokenFromLink) this.submitCheckIn(tokenFromLink);
  }

  ngOnDestroy() {
    this.stopScanner();
  }

  async startScanner() {
    try {
      this.cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      const video = this.cameraPreview.nativeElement;
      video.srcObject = this.cameraStream;
      await video.play();
      this.isScanning = true;
      this.animationFrameId = requestAnimationFrame(this.scanFrame);
    } catch {
      this.toastService.notifyError(
        "The camera is not available. Paste the check-in link or code instead.",
      );
    }
  }

  stopScanner() {
    this.isScanning = false;
    cancelAnimationFrame(this.animationFrameId);
    this.cameraStream?.getTracks().forEach((track) => track.stop());
  }

  /** Reads one camera frame and looks for a QR code in it; repeats until a code is found. */
  private scanFrame = () => {
    if (!this.isScanning) return;
    const video = this.cameraPreview.nativeElement;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      this.scanCanvas.width = video.videoWidth;
      this.scanCanvas.height = video.videoHeight;
      const context = this.scanCanvas.getContext("2d", {
        willReadFrequently: true,
      })!;
      context.drawImage(
        video,
        0,
        0,
        this.scanCanvas.width,
        this.scanCanvas.height,
      );
      const frame = context.getImageData(
        0,
        0,
        this.scanCanvas.width,
        this.scanCanvas.height,
      );
      const qrCode = jsQR(frame.data, frame.width, frame.height);
      if (qrCode?.data) {
        this.stopScanner();
        this.submitCheckIn(qrCode.data);
        return;
      }
    }
    this.animationFrameId = requestAnimationFrame(this.scanFrame);
  };

  submitCheckIn(code: string) {
    this.isSubmitting = true;
    this.checkInService.checkIn(code).subscribe({
      next: (result) => {
        this.isSubmitting = false;
        this.manualCode = "";
        this.toastService.notifySuccess(
          `Checked in to "${result.activityTitle}" at ${this.checkInService.formatTime(result.checkedInAt)}`,
        );
      },
      error: (error) => {
        this.isSubmitting = false;
        this.toastService.notifyError(error.message);
      },
    });
  }
}
