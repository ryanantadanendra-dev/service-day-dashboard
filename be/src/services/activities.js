const { query } = require("../db");
const { timezone } = require("../config");

/** Registrations in these statuses do not occupy a slot. */
const ACTIVE_REGISTRATION_SQL = `status not in ('Cancelled', 'Rejected')`;
const CUTOFF_SQL = `((a.registration_deadline + a.registration_deadline_time) at time zone '${timezone}')`;

/**
 * Activities with their NGO, category and LIVE slot numbers.
 * Participants and free slots are never stored: they are counted from the registrations table,
 * so they can never disagree with the real data.
 */
const ACTIVITY_SELECT = `
  select a.id, a.title, a.description, a.ngo_id, n.name as ngo_name, n.is_active as ngo_is_active,
         a.category_id, c.name as category_name, c.icon as category_icon, a.location,
         a.activity_date, a.start_time, a.end_time, a.duration_hours, a.total_slots,
         a.registration_deadline, a.registration_deadline_time, a.status, a.image_url, a.check_in_code,
         a.created_by, a.created_at,
         coalesce(p.participants, 0) as participants,
         greatest(a.total_slots - coalesce(p.participants, 0), 0) as available_slots,
         ${CUTOFF_SQL} as cutoff_at,
         (now() > ${CUTOFF_SQL}) as is_cutoff_passed
  from activities a
  join ngos n on n.id = a.ngo_id
  join categories c on c.id = a.category_id
  left join (select activity_id, count(*)::int as participants from registrations where ${ACTIVE_REGISTRATION_SQL} group by activity_id) p
         on p.activity_id = a.id`;

/** Badge shown to users: Open, Almost (under 20% of slots left), Full, Closed, Cancelled or Completed. */
function getStatusLabel(activity) {
  if (activity.status === "Cancelled" || activity.status === "Completed")
    return activity.status;
  if (
    activity.status === "Closed" ||
    !activity.ngoIsActive ||
    activity.isCutoffPassed
  )
    return "Closed";
  if (activity.availableSlots === 0) return "Full";
  return activity.availableSlots < activity.totalSlots * 0.2
    ? "Almost"
    : "Open";
}

/** Accepts registrations only when Open, the NGO is verified (active), slots remain and the cut-off has not passed. */
const isOpenForRegistration = (activity) =>
  activity.status === "Open" &&
  activity.ngoIsActive &&
  activity.availableSlots > 0 &&
  !activity.isCutoffPassed;

function decorate(activity, { hideCheckInCode = false } = {}) {
  const result = {
    ...activity,
    statusLabel: getStatusLabel(activity),
    isOpenForRegistration: isOpenForRegistration(activity),
  };
  if (hideCheckInCode) delete result.checkInCode;
  return result;
}

/** @param run query function (the pool's `query` or a transaction's `query`) */
async function fetchActivities(
  run = query,
  { id = null, onlyActiveNgos = false, hideCheckInCode = false } = {},
) {
  const conditions = [];
  const params = [];
  if (id !== null) {
    params.push(id);
    conditions.push(`a.id = $${params.length}`);
  }
  if (onlyActiveNgos) conditions.push("n.is_active");
  const rows = await run(
    `${ACTIVITY_SELECT} ${conditions.length ? "where " + conditions.join(" and ") : ""} order by a.activity_date, a.id`,
    params,
  );
  return rows.map((row) => decorate(row, { hideCheckInCode }));
}

/** 8 characters without look-alikes (no 0/O, 1/I), easy to read out and type. */
function generateCheckInCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const randomBytes = require("crypto").randomBytes(8);
  return Array.from(
    randomBytes,
    (byte) => alphabet[byte % alphabet.length],
  ).join("");
}

/** Compares codes ignoring case, spaces and hyphens; also accepts a pasted check-in link. */
const normalizeCheckInCode = (text) =>
  String(text)
    .trim()
    .split("/")
    .filter(Boolean)
    .pop()
    ?.replace(/[^a-z0-9]/gi, "")
    .toUpperCase() ?? "";

module.exports = {
  ACTIVE_REGISTRATION_SQL,
  fetchActivities,
  getStatusLabel,
  isOpenForRegistration,
  generateCheckInCode,
  normalizeCheckInCode,
};
