import {
  Injectable,
  Signal,
  WritableSignal,
  inject,
  signal,
} from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { tap } from "rxjs";
import { environment } from "../../../environments/environment";

export type CollectionName =
  | "users"
  | "departments"
  | "categories"
  | "ngos"
  | "activities"
  | "registrations"
  | "reminderSchedules"
  | "reminderLogs"
  | "broadcasts";

const ENDPOINTS: Record<CollectionName, string> = {
  users: "/users",
  departments: "/departments",
  categories: "/categories",
  ngos: "/ngos",
  activities: "/activities",
  registrations: "/registrations",
  reminderSchedules: "/reminder-schedules",
  reminderLogs: "/reminder-logs",
  broadcasts: "/broadcasts",
};

/**
 * Client-side cache of the lists served by the backend API.
 *
 * A collection is loaded the first time a page asks for it (`collection('activities')`), is exposed as a signal, and is
 * re-fetched after every change and by the periodic refresh in the shell, so every screen stays in sync with the database.
 * Only ask for collections the logged-in role may read (e.g. `users` and `ngos` are admin-only).
 */
@Injectable({ providedIn: "root" })
export class DataService {
  private http = inject(HttpClient);
  private signals = new Map<CollectionName, WritableSignal<any[]>>();
  private loaded = new Set<CollectionName>();

  /** Reactive list of a collection. The first call starts loading it from the API. */
  collection(name: CollectionName): Signal<any[]> {
    let collectionSignal = this.signals.get(name);
    if (!collectionSignal) {
      collectionSignal = signal<any[]>([]);
      this.signals.set(name, collectionSignal);
    }
    if (!this.loaded.has(name)) {
      this.loaded.add(name);
      this.load(name);
    }
    return collectionSignal.asReadonly();
  }

  /** Finds one record of a loaded collection by id (reads the signal, so templates update when the data arrives). */
  byId(name: CollectionName, recordId: number) {
    return this.collection(name)().find((record) => record.id === recordId);
  }

  private load(name: CollectionName) {
    this.http.get<any[]>(environment.apiUrl + ENDPOINTS[name]).subscribe({
      next: (rows) => this.signals.get(name)!.set(rows),
      error: (error) => console.error(`Could not load ${name}:`, error.message),
    });
  }

  /** Re-fetches every collection that has been loaded so far (after a change, and on the periodic refresh). */
  refreshLoaded() {
    this.loaded.forEach((name) => this.load(name));
  }

  create(name: CollectionName, body: unknown) {
    return this.http
      .post<any>(environment.apiUrl + ENDPOINTS[name], body)
      .pipe(tap(() => this.refreshLoaded()));
  }
  update(name: CollectionName, recordId: number, body: unknown) {
    return this.http
      .put<any>(`${environment.apiUrl}${ENDPOINTS[name]}/${recordId}`, body)
      .pipe(tap(() => this.refreshLoaded()));
  }
  remove(name: CollectionName, recordId: number) {
    return this.http
      .delete<void>(`${environment.apiUrl}${ENDPOINTS[name]}/${recordId}`)
      .pipe(tap(() => this.refreshLoaded()));
  }

  /** Forgets everything (used on logout, so the next user never sees the previous user's data). */
  clear() {
    this.signals.forEach((collectionSignal) => collectionSignal.set([]));
    this.loaded.clear();
  }
}
