import { Injectable, signal } from "@angular/core";

/** How long the success modal stays open before it closes by itself. */
export const SUCCESS_MODAL_DURATION_MS = 5000;

/** UI feedback: success modal, confirmation modal and error toast. All three are rendered once in `App`. */
@Injectable({ providedIn: "root" })
export class ToastService {
  successMessage = signal("");
  errorMessage = signal("");
  infoMessage = signal("");
  confirmMessage = signal("");
  private successTimer?: ReturnType<typeof setTimeout>;
  private pendingConfirmAction: (() => void) | null = null;

  /** Opens the success modal; it closes automatically after five seconds. */
  notifySuccess(message: string) {
    this.successMessage.set(message);
    clearTimeout(this.successTimer);
    this.successTimer = setTimeout(
      () => this.dismissSuccess(),
      SUCCESS_MODAL_DURATION_MS,
    );
  }
  /** Shows a red toast that disappears after three seconds. */
  notifyError(message: string) {
    this.errorMessage.set(message);
    setTimeout(() => this.errorMessage.set(""), 3000);
  }
  /** Shows a dark info toast for four seconds (used for new-notification alerts). */
  notifyInfo(message: string) {
    this.infoMessage.set(message);
    setTimeout(() => this.infoMessage.set(""), 4000);
  }
  /** Opens the confirmation modal; `onConfirm` runs only if the user presses "Yes". */
  confirm(message: string, onConfirm: () => void) {
    this.pendingConfirmAction = onConfirm;
    this.confirmMessage.set(message);
  }
  acceptConfirm() {
    const action = this.pendingConfirmAction;
    this.confirmMessage.set("");
    action?.();
  }
  cancelConfirm() {
    this.confirmMessage.set("");
  }
  dismissSuccess() {
    clearTimeout(this.successTimer);
    this.successMessage.set("");
  }
}
