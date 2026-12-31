const router = require("express").Router();
const { timezone } = require("../config");
const { query, queryOne } = require("../db");
const { asyncHandler, HttpError } = require("../http");
const { authenticate, requireAdmin } = require("../auth");
const { ACTIVE_REGISTRATION_SQL } = require("../services/activities");

// ---------- dashboards (Use Case 4) ----------

/** Metrics for the Analysis panel (used by both dashboards). */
async function loadAnalysis() {
  return queryOne(`
    select (select count(*)::int from activities where status = 'Open') as active_activities,
           (select count(*)::int from activities where date_trunc('month', activity_date) = date_trunc('month', (now() at time zone '${timezone}')::date)) as activities_this_month,
           (select count(distinct r.user_id)::int from registrations r join users u on u.id = r.user_id and u.role = 'Employee'
             where date_trunc('month', r.registered_at at time zone '${timezone}') = date_trunc('month', now() at time zone '${timezone}')) as applicants_this_month,
           (select count(*)::int from users where role = 'Employee') as employee_count,
           (select count(distinct r.user_id)::int from registrations r join users u on u.id = r.user_id and u.role = 'Employee' where r.${ACTIVE_REGISTRATION_SQL}) as participating_employees`).then(
    (row) => ({
      activeActivities: row.activeActivities,
      activitiesThisMonth: row.activitiesThisMonth,
      applicantsThisMonth: row.applicantsThisMonth,
      participationPercent: row.employeeCount
        ? Math.round((row.participatingEmployees / row.employeeCount) * 100)
        : 0,
    }),
  );
}

router.get(
  "/dashboard/analysis",
  authenticate,
  asyncHandler(async (request, response) =>
    response.json(await loadAnalysis()),
  ),
);

router.get(
  "/dashboard/admin",
  authenticate,
  requireAdmin,
  asyncHandler(async (request, response) => {
    const year = Number(request.query.year) || new Date().getFullYear();
    const summary = await queryOne(`
    select count(*)::int as total_activities,
           coalesce(sum(a.total_slots) filter (where a.status <> 'Cancelled'), 0)::int as slots_offered,
           coalesce(sum(p.participants) filter (where a.status <> 'Cancelled'), 0)::int as slots_taken
    from activities a
    left join (select activity_id, count(*)::int as participants from registrations where ${ACTIVE_REGISTRATION_SQL} group by activity_id) p on p.activity_id = a.id`);
    const ngoRows = await query(`
    with activity_stats as (
      select a.id, a.ngo_id, a.total_slots, (select count(*)::int from registrations r where r.activity_id = a.id and r.${ACTIVE_REGISTRATION_SQL}) as participants
      from activities a where a.status <> 'Cancelled')
    select n.id as ngo_id, n.name, count(s.id)::int as activity_count, coalesce(sum(s.total_slots), 0)::int as slots_offered, coalesce(sum(s.participants), 0)::int as participants
    from ngos n left join activity_stats s on s.ngo_id = n.id group by n.id, n.name order by n.name`);
    const monthly = await query(
      `
    with employees as (select count(*)::int as total from users where role = 'Employee')
    select m.month, case when e.total = 0 then 0 else round(100.0 * count(distinct u.id) / e.total)::int end as percent
    from generate_series(1, 12) as m(month)
    cross join employees e
    left join activities a on extract(year from a.activity_date) = $1 and extract(month from a.activity_date) = m.month
    left join registrations r on r.activity_id = a.id and r.${ACTIVE_REGISTRATION_SQL}
    left join users u on u.id = r.user_id and u.role = 'Employee'
    group by m.month, e.total order by m.month`,
      [year],
    );
    response.json({
      summary: {
        ...summary,
        slotsRemaining: summary.slotsOffered - summary.slotsTaken,
      },
      ngoDistribution: ngoRows.map((row) => ({
        ...row,
        slotsRemaining: row.slotsOffered - row.participants,
        sharePercent: summary.slotsTaken
          ? Math.round((row.participants / summary.slotsTaken) * 100)
          : 0,
      })),
      monthlyParticipationPercent: monthly.map((row) => row.percent),
      analysis: await loadAnalysis(),
    });
  }),
);

// ---------- Use Case 6: post-event reports (CSV) ----------
const toCsv = (rows) =>
  "\ufeff" +
  rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
        .join(","),
    )
    .join("\n");
const sendCsv = (response, fileName, rows) =>
  response
    .set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
    })
    .send(toCsv(rows));
const formatDateTime = (date) =>
  date
    ? new Date(date).toLocaleString("en-GB", { timeZone: timezone })
    : "Not checked in";

router.get(
  "/reports/attendance/:activityId",
  authenticate,
  requireAdmin,
  asyncHandler(async (request, response) => {
    const activity = await queryOne(
      "select id, title, duration_hours from activities where id = $1",
      [request.params.activityId],
    );
    if (!activity) throw new HttpError(404, "Activity not found");
    const registrations = await query(
      `select u.name, u.email, d.name as department_name, r.status, r.checked_in_at from registrations r join users u on u.id = r.user_id left join departments d on d.id = u.department_id
     where r.activity_id = $1 and r.${ACTIVE_REGISTRATION_SQL} order by u.name`,
      [activity.id],
    );
    sendCsv(
      response,
      `attendance-${activity.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
      [
        [
          "Employee",
          "Email",
          "Department",
          "Registration status",
          "Checked in at",
          "Attendance verified",
          "Volunteer hours credited",
        ],
        ...registrations.map((row) => [
          row.name,
          row.email,
          row.departmentName,
          row.status,
          formatDateTime(row.checkedInAt),
          row.status === "Attended" ? "Yes" : "No",
          row.status === "Attended" ? activity.durationHours : 0,
        ]),
      ],
    );
  }),
);

/** One row per activity: registered, checked in, verified, not arrived and the attendance rate, to track trends. */
router.get(
  "/reports/summary",
  authenticate,
  requireAdmin,
  asyncHandler(async (request, response) => {
    const rows = await query(`
    select a.title, a.activity_date, n.name as ngo_name, a.status,
           count(r.id) filter (where r.${ACTIVE_REGISTRATION_SQL})::int as registered,
           count(r.checked_in_at) filter (where r.${ACTIVE_REGISTRATION_SQL})::int as checked_in,
           count(r.id) filter (where r.status = 'Attended')::int as attended
    from activities a join ngos n on n.id = a.ngo_id left join registrations r on r.activity_id = a.id
    group by a.id, n.name order by a.activity_date`);
    sendCsv(response, "service-day-summary.csv", [
      [
        "Activity",
        "Date",
        "NGO",
        "Status",
        "Registered",
        "Checked in",
        "Verified attended",
        "Not arrived",
        "Attendance rate (%)",
      ],
      ...rows.map((row) => [
        row.title,
        row.activityDate,
        row.ngoName,
        row.status,
        row.registered,
        row.checkedIn,
        row.attended,
        row.registered - row.checkedIn,
        row.registered ? Math.round((row.attended / row.registered) * 100) : 0,
      ]),
    ]);
  }),
);

module.exports = router;
