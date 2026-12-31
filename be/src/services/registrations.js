const { query, queryOne, withTransaction } = require("../db");
const { timezone } = require("../config");
const { HttpError, backgroundAll } = require("../http");
const { isAdmin } = require("../auth");
const {
  ACTIVE_REGISTRATION_SQL,
  fetchActivities,
  isOpenForRegistration,
  normalizeCheckInCode,
} = require("./activities");
const { notifyAdmins, notifyUser, sendNgoMessage } = require("./notifications");

const REGISTRATION_STATUSES = [
  "Pending",
  "Approved",
  "Rejected",
  "Attended",
  "Cancelled",
];
const isActiveStatus = (status) =>
  status !== "Cancelled" && status !== "Rejected";

/** Locks activity rows (in id order, to avoid deadlocks) so two people cannot take the last slot at the same time. */
const lockActivities = (tx, activityIds) =>
  tx.query(
    "select id from activities where id = any($1::int[]) order by id for update",
    [activityIds],
  );

/**
 * Use Case 3: registers the employee. The slot check and the insert run in ONE transaction while the
 * activity row is locked, which is what makes overbooking impossible.
 */
async function registerEmployee(user, activityId, notes = "") {
  const { registration, activity } = await withTransaction(async (tx) => {
    await lockActivities(tx, [activityId]);
    const [activity] = await fetchActivities(tx.query, { id: activityId });
    if (!activity) throw new HttpError(404, "Activity not found");
    if (!isOpenForRegistration(activity))
      throw new HttpError(
        409,
        "Registration is closed or the activity is full",
      );
    const [duplicate] = await tx.query(
      `select id from registrations where user_id = $1 and activity_id = $2 and ${ACTIVE_REGISTRATION_SQL}`,
      [user.id, activityId],
    );
    if (duplicate)
      throw new HttpError(409, "You are already registered for this activity");
    const [registration] = await tx.query(
      "insert into registrations (user_id, activity_id, notes) values ($1, $2, $3) returning *",
      [user.id, activityId, notes],
    );
    return { registration, activity };
  });
  backgroundAll([
    notifyAdmins(user, {
      icon: "fa-user-check",
      title: "New registration",
      action: `applied to "${activity.title}".`,
    }),
    notifyUser(user.id, {
      icon: "fa-circle-check",
      title: "Registration submitted",
      message: `You applied to "${activity.title}". Your registration is Pending.`,
    }),
    sendNgoMessage({
      ngoId: activity.ngoId,
      kind: "registration",
      subject: `New registration: ${activity.title}`,
      body: `${user.name} registered. Participants now: ${activity.participants + 1}/${activity.totalSlots}.`,
    }),
    alertAboutLastSlots(activityId),
  ]);
  return registration;
}

/** Use Case 5: when only a few slots remain, employees who have not registered get an urgent notification. */
async function alertAboutLastSlots(activityId) {
  const [activity] = await fetchActivities(query, { id: activityId });
  const schedule = await queryOne(
    "select is_enabled, last_slots_threshold from reminder_schedules where activity_id = $1 or activity_id is null order by activity_id nulls last limit 1",
    [activityId],
  );
  if (
    !activity ||
    !schedule?.isEnabled ||
    !isOpenForRegistration(activity) ||
    activity.availableSlots > schedule.lastSlotsThreshold
  )
    return;
  const notRegistered = await query(
    `select id from users where role = 'Employee' and id not in (select user_id from registrations where activity_id = $1 and ${ACTIVE_REGISTRATION_SQL})`,
    [activityId],
  );
  await Promise.all(
    notRegistered.map((employee) =>
      notifyUser(employee.id, {
        icon: "fa-fire",
        title: "Last slots available",
        message: `Only ${activity.availableSlots} slot(s) left for "${activity.title}". Register now!`,
        isUrgent: true,
      }),
    ),
  );
}

/**
 * Use Case 3: moves the employee to another available activity until the cut-off of the current one.
 * Both activities are locked; the slots of both update automatically because they are counted, not stored.
 */
async function changeRegistration(user, registrationId, newActivityId) {
  const { currentActivity, newActivity } = await withTransaction(async (tx) => {
    const [registration] = await tx.query(
      "select * from registrations where id = $1 and user_id = $2 for update",
      [registrationId, user.id],
    );
    if (!registration) throw new HttpError(404, "Registration not found");
    if (registration.activityId === newActivityId)
      throw new HttpError(400, "Choose a different activity");
    await lockActivities(tx, [registration.activityId, newActivityId]);
    const [currentActivity] = await fetchActivities(tx.query, {
      id: registration.activityId,
    });
    const [newActivity] = await fetchActivities(tx.query, {
      id: newActivityId,
    });
    if (!newActivity)
      throw new HttpError(404, "The new activity does not exist");
    if (
      !isActiveStatus(registration.status) ||
      registration.status === "Attended" ||
      registration.checkedInAt
    )
      throw new HttpError(409, "This registration can no longer be changed");
    if (currentActivity.isCutoffPassed)
      throw new HttpError(
        409,
        "The cut-off of your current activity has passed, so it can no longer be changed",
      );
    if (!isOpenForRegistration(newActivity))
      throw new HttpError(409, "The new activity is closed or full");
    const [duplicate] = await tx.query(
      `select id from registrations where user_id = $1 and activity_id = $2 and ${ACTIVE_REGISTRATION_SQL}`,
      [user.id, newActivityId],
    );
    if (duplicate)
      throw new HttpError(
        409,
        "You are already registered for the new activity",
      );
    await tx.query(
      `update registrations set activity_id = $1, status = 'Pending', registered_at = now(), updated_at = now(), updated_by = $2, changed_from_activity_id = $3 where id = $4`,
      [newActivityId, user.id, currentActivity.id, registrationId],
    );
    return { currentActivity, newActivity };
  });
  backgroundAll([
    notifyAdmins(user, {
      icon: "fa-right-left",
      title: "Registration changed",
      action: `moved from "${currentActivity.title}" to "${newActivity.title}".`,
    }),
    notifyUser(user.id, {
      icon: "fa-right-left",
      title: "Registration changed",
      message: `You moved to "${newActivity.title}". Your registration is Pending.`,
    }),
    sendNgoMessage({
      ngoId: currentActivity.ngoId,
      kind: "cancellation",
      subject: `Registration cancelled: ${currentActivity.title}`,
      body: `${user.name} moved to another activity.`,
    }),
    sendNgoMessage({
      ngoId: newActivity.ngoId,
      kind: "registration",
      subject: `New registration: ${newActivity.title}`,
      body: `${user.name} registered. Participants now: ${newActivity.participants + 1}/${newActivity.totalSlots}.`,
    }),
    alertAboutLastSlots(newActivityId),
  ]);
}

/**
 * Changes a registration status.
 * Employees may only cancel their own registration before the cut-off (and not after attending);
 * admins may set any status, but cannot re-activate a registration of a full activity.
 */
async function updateRegistrationStatus(actor, registrationId, newStatus) {
  if (!REGISTRATION_STATUSES.includes(newStatus))
    throw new HttpError(400, "Unknown status");
  const { registration, activity } = await withTransaction(async (tx) => {
    const [existing] = await tx.query(
      "select * from registrations where id = $1 for update",
      [registrationId],
    );
    if (!existing || (!isAdmin(actor) && existing.userId !== actor.id))
      throw new HttpError(404, "Registration not found");
    await lockActivities(tx, [existing.activityId]);
    const [activity] = await fetchActivities(tx.query, {
      id: existing.activityId,
    });
    if (!isAdmin(actor)) {
      if (newStatus !== "Cancelled")
        throw new HttpError(
          403,
          "Employees can only cancel their registration",
        );
      if (existing.status === "Attended" || existing.checkedInAt)
        throw new HttpError(
          409,
          "You already attended, so this registration cannot be cancelled",
        );
      if (activity.isCutoffPassed)
        throw new HttpError(
          409,
          "Cut-off has passed, cancellation is not allowed",
        );
    }
    if (
      !isActiveStatus(existing.status) &&
      isActiveStatus(newStatus) &&
      activity.availableSlots === 0
    )
      throw new HttpError(409, "This activity is already full");
    const [registration] = await tx.query(
      "update registrations set status = $1, updated_at = now(), updated_by = $2 where id = $3 returning *",
      [newStatus, actor.id, registrationId],
    );
    return { registration, activity };
  });
  if (registration.userId === actor.id) {
    if (newStatus === "Cancelled")
      backgroundAll([
        notifyAdmins(actor, {
          icon: "fa-user-xmark",
          title: "Registration cancelled",
          action: `cancelled the registration for "${activity.title}".`,
        }),
        sendNgoMessage({
          ngoId: activity.ngoId,
          kind: "cancellation",
          subject: `Registration cancelled: ${activity.title}`,
          body: `An employee cancelled. Participants now: ${Math.max(activity.participants - 1, 0)}/${activity.totalSlots}.`,
        }),
      ]);
  } else {
    backgroundAll([
      notifyUser(registration.userId, {
        icon: "fa-clipboard-check",
        title: "Registration status changed",
        message: `Your registration for "${activity.title}" is now ${newStatus}.`,
      }),
    ]);
  }
  return registration;
}

/**
 * Use Case 6: the employee checks in with the code from the QR code (a pasted link also works).
 * Rules: valid code, active registration, no double check-in, and only on the activity day
 * (unless the admin switched on "allow check-in any day" for testing).
 */
async function checkIn(user, scannedCode) {
  const code = normalizeCheckInCode(scannedCode);
  const activityRow =
    code &&
    (await queryOne("select id from activities where check_in_code = $1", [
      code,
    ]));
  if (!activityRow)
    throw new HttpError(404, "Invalid QR code or check-in code");
  const [activity] = await fetchActivities(query, { id: activityRow.id });
  const registration = await queryOne(
    `select * from registrations where user_id = $1 and activity_id = $2 and ${ACTIVE_REGISTRATION_SQL}`,
    [user.id, activity.id],
  );
  if (!registration)
    throw new HttpError(403, `You are not registered for "${activity.title}"`);
  const formatTime = (date) =>
    new Date(date).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: timezone,
    });
  if (registration.checkedInAt)
    throw new HttpError(
      409,
      `You already checked in at ${formatTime(registration.checkedInAt)}`,
    );
  const settings = await queryOne(
    "select allow_check_in_any_day from settings where id = 1",
  );
  const { today } = await queryOne(
    `select (now() at time zone '${timezone}')::date as today`,
  );
  if (!settings?.allowCheckInAnyDay && today !== activity.activityDate)
    throw new HttpError(
      409,
      `Check-in is only available on the day of the activity (${activity.activityDate})`,
    );
  const [updated] = await query(
    "update registrations set checked_in_at = now() where id = $1 returning checked_in_at",
    [registration.id],
  );
  backgroundAll([
    notifyAdmins(user, {
      icon: "fa-qrcode",
      title: "Employee checked in",
      action: `checked in to "${activity.title}".`,
    }),
    notifyUser(user.id, {
      icon: "fa-circle-check",
      title: "Check-in recorded",
      message: `Your arrival at "${activity.title}" was recorded at ${formatTime(updated.checkedInAt)}.`,
      sendEmail: false,
    }),
  ]);
  return { activityTitle: activity.title, checkedInAt: updated.checkedInAt };
}

/** Admin verifies attendance. Only employees who actually checked in can be verified. */
async function verifyAttendance(actor, registrationId) {
  const registration = await queryOne(
    "select * from registrations where id = $1",
    [registrationId],
  );
  if (!registration) throw new HttpError(404, "Registration not found");
  if (!registration.checkedInAt)
    throw new HttpError(409, "This employee has not checked in yet");
  return updateRegistrationStatus(actor, registrationId, "Attended");
}

module.exports = {
  REGISTRATION_STATUSES,
  registerEmployee,
  changeRegistration,
  updateRegistrationStatus,
  checkIn,
  verifyAttendance,
  alertAboutLastSlots,
};
