/**
 * User roles. Super Admin and Admin can manage data and add users; Employee can only register for activities.
 */
/** In-app notification. `audience` decides who sees it; `readByUserIds` tracks who already read it (per user). */
export interface AppNotification {
  id?: number;
  audience: "admins" | "employees" | "user";
  targetUserId?: number;
  actorUserId?: number;
  icon: string;
  title: string;
  message: string;
  createdAt: string;
  readByUserIds: number[];
  isUrgent?: boolean;
}
/** Reminder schedule. `activityId` 0 = applies to all activities without their own schedule. */
export interface ReminderSchedule {
  id?: number;
  activityId: number;
  intervalDays: number[];
  lastSlotsThreshold: number;
  isEnabled: boolean;
}
export type Role = "Super Admin" | "Admin" | "Employee";
export interface User {
  id?: number;
  departmentName?: string;
  volunteerHours?: number;
  createdAt?: string;
  name: string;
  email: string;
  password: string;
  role: Role;
  departmentId: number;
  position: string;
  phone: string;
}
export interface NGO {
  id?: number;
  name: string;
  description: string;
  focusArea: string;
  contactPerson: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  isActive: boolean;
}
export type ActivityStatus = "Open" | "Closed" | "Cancelled" | "Completed";
/**
 * Slots and participant counts are NOT stored: they are derived from the registrations collection
 * (see ActivityService), so they can never disagree with the real data.
 */
export interface Activity {
  id?: number;
  title: string;
  description: string;
  ngoId: number;
  categoryId: number;
  location: string;
  activityDate: string;
  startTime: string;
  endTime: string;
  durationHours: number;
  totalSlots: number;
  registrationDeadline: string;
  status: ActivityStatus;
  createdBy: number;
  createdAt: string;
  imageUrl?: string;
  checkInToken?: string;
  registrationDeadlineTime?: string;
}
export type RegistrationStatus =
  | "Pending"
  | "Approved"
  | "Rejected"
  | "Attended"
  | "Cancelled";
/**
 * One employee joining one activity. Only Pending/Approved/Attended registrations occupy a slot.
 */
export interface Registration {
  id?: number;
  userId: number;
  activityId: number;
  registeredAt: string;
  status: RegistrationStatus;
  notes?: string;
  updatedAt?: string;
  updatedBy?: number;
  checkedInAt?: string;
}
