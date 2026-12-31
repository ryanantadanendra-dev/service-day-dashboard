const { query, queryOne } = require("../db");
const { timezone } = require("../config");
const { HttpError } = require("../http");
const {
  ACTIVE_REGISTRATION_SQL,
  fetchActivities,
  isOpenForRegistration,
} = require("./activities");
const {
  notifyEmployees,
  notifyUser,
  sendNgoMessage,
} = require("./notifications");

const daysUntilSql = `(a.activity_date - (now() at time zone '${timezone}')::date)`;

/** Sends the reminder to everyone registered for the activity (+ the NGO). Returns the number of employees reminded. */
async function deliverReminder(
  activity,
  daysLeft,
  { skipWhenNobody = false } = {},
) {
  const recipients = await query(
    `select distinct user_id from registrations where activity_id = $1 and ${ACTIVE_REGISTRATION_SQL}`,
    [activity.id],
  );
  if (skipWhenNobody && !recipients.length) return 0;
  const isUrgent = daysLeft <= 1;
  const when =
    daysLeft <= 0
      ? "today"
      : daysLeft === 1
        ? "tomorrow"
        : `in ${daysLeft} days`;
  await Promise.all(
    recipients.map((recipient) =>
      notifyUser(recipient.userId, {
        icon: "fa-bell",
        title: isUrgent ? "Urgent reminder" : "Upcoming activity",
        isUrgent,
        message: `"${activity.title}" starts ${when} (${activity.activityDate}, ${activity.startTime}) at ${activity.location}.`,
      }),
    ),
  );
  await sendNgoMessage({
    ngoId: activity.ngoId,
    kind: "reminder",
    subject: `Reminder: ${activity.title} starts ${when}`,
    body: `${recipients.length} employee(s) are registered. Date: ${activity.activityDate}, ${activity.startTime} at ${activity.location}.`,
  });
  return recipients.length;
}

/**
 * The "system" part of Use Case 5. For every upcoming activity it uses the activity's own schedule (or the default
 * one), picks the smallest interval that has been reached (e.g. 7, 3, 1 days before) and sends ONE reminder per interval.
 * The unique index on reminder_logs "claims" the interval, so a reminder is never sent twice - even when the job runs
 * on several servers or is triggered repeatedly.
 */
async function runReminderJob() {
  const candidates = await query(`
    select a.id, ${daysUntilSql} as days_left, s.interval_days
    from activities a
    join lateral (select * from reminder_schedules rs where rs.activity_id = a.id or rs.activity_id is null order by rs.activity_id nulls last limit 1) s on true
    where s.is_enabled and a.status not in ('Cancelled', 'Completed') and a.activity_date >= (now() at time zone '${timezone}')::date`);
  let sent = 0;
  for (const candidate of candidates) {
    const applicableInterval = [...candidate.intervalDays]
      .sort((first, second) => first - second)
      .find((interval) => interval >= candidate.daysLeft);
    if (applicableInterval === undefined) continue;
    const [activity] = await fetchActivities(query, { id: candidate.id });
    const claimed = await queryOne(
      `insert into reminder_logs (activity_id, activity_title, activity_date, trigger, interval_days, days_left)
       values ($1, $2, $3, 'scheduled', $4, $5) on conflict do nothing returning id`,
      [
        activity.id,
        activity.title,
        activity.activityDate,
        applicableInterval,
        candidate.daysLeft,
      ],
    );
    if (!claimed) continue;
    const recipientCount = await deliverReminder(activity, candidate.daysLeft);
    await query("update reminder_logs set recipient_count = $1 where id = $2", [
      recipientCount,
      claimed.id,
    ]);
    sent += 1;
  }
  return sent;
}

async function daysLeftFor(activityId) {
  return (
    await queryOne(
      `select ${daysUntilSql} as days_left from activities a where a.id = $1`,
      [activityId],
    )
  ).daysLeft;
}

/** Use Case 4: admin manually reminds the employees registered for an activity. */
async function sendManualReminder(activityId) {
  const [activity] = await fetchActivities(query, { id: activityId });
  if (!activity) throw new HttpError(404, "Activity not found");
  const daysLeft = await daysLeftFor(activityId);
  const recipientCount = await deliverReminder(activity, daysLeft, {
    skipWhenNobody: true,
  });
  if (!recipientCount)
    throw new HttpError(409, "This activity has no participants to remind");
  await query(
    `insert into reminder_logs (activity_id, activity_title, activity_date, trigger, days_left, recipient_count) values ($1, $2, $3, 'manual', $4, $5)`,
    [
      activityId,
      activity.title,
      activity.activityDate,
      daysLeft,
      recipientCount,
    ],
  );
  return recipientCount;
}

/** Use Case 4: admin encourages participation by inviting employees who have not registered yet. */
async function inviteNonParticipants(activityId) {
  const [activity] = await fetchActivities(query, { id: activityId });
  if (!activity) throw new HttpError(404, "Activity not found");
  if (!isOpenForRegistration(activity))
    throw new HttpError(409, "This activity is not open for registration");
  const employees = await query(
    `select id from users where role = 'Employee' and id not in (select user_id from registrations where activity_id = $1 and ${ACTIVE_REGISTRATION_SQL})`,
    [activityId],
  );
  if (!employees.length)
    throw new HttpError(409, "All employees are already registered");
  await Promise.all(
    employees.map((employee) =>
      notifyUser(employee.id, {
        icon: "fa-hand-holding-heart",
        title: "Join a Service Day activity",
        message: `"${activity.title}" still has ${activity.availableSlots} slot(s) left. Register before ${activity.registrationDeadline} ${activity.registrationDeadlineTime}.`,
      }),
    ),
  );
  await query(
    `insert into reminder_logs (activity_id, activity_title, activity_date, trigger, days_left, recipient_count) values ($1, $2, $3, 'invitation', $4, $5)`,
    [
      activityId,
      activity.title,
      activity.activityDate,
      await daysLeftFor(activityId),
      employees.length,
    ],
  );
  return employees.length;
}

/** Use Case 5: admin broadcast to all employees, to the participants of one activity, or to all active NGO partners. */
async function sendBroadcast(
  sender,
  { title, message, audience, activityId = null, isUrgent = false },
) {
  let recipientCount = 0;
  if (audience === "employees") {
    recipientCount = (
      await queryOne(
        `select count(*)::int as total from users where role = 'Employee'`,
      )
    ).total;
    await notifyEmployees({ icon: "fa-bullhorn", title, message, isUrgent });
  } else if (audience === "participants") {
    if (!activityId) throw new HttpError(400, "Choose an activity");
    const participants = await query(
      `select distinct user_id from registrations where activity_id = $1 and ${ACTIVE_REGISTRATION_SQL}`,
      [activityId],
    );
    recipientCount = participants.length;
    await Promise.all(
      participants.map((participant) =>
        notifyUser(participant.userId, {
          icon: "fa-bullhorn",
          title,
          message,
          isUrgent,
        }),
      ),
    );
  } else if (audience === "ngos") {
    const ngos = await query("select id from ngos where is_active");
    recipientCount = ngos.length;
    await Promise.all(
      ngos.map((ngo) =>
        sendNgoMessage({
          ngoId: ngo.id,
          kind: "broadcast",
          subject: title,
          body: message,
        }),
      ),
    );
  } else throw new HttpError(400, "Unknown audience");
  return queryOne(
    `insert into broadcasts (title, message, audience, activity_id, is_urgent, sent_by, sent_by_user_id, recipient_count) values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
    [
      title,
      message,
      audience,
      activityId,
      isUrgent,
      sender.name,
      sender.id,
      recipientCount,
    ],
  );
}

module.exports = {
  runReminderJob,
  sendManualReminder,
  inviteNonParticipants,
  sendBroadcast,
};
