const router = require("express").Router();
const { query } = require("../db");
const { asyncHandler, requireFields, HttpError } = require("../http");
const { authenticate, requireRole, requireAdmin, isAdmin } = require("../auth");
const { ACTIVE_REGISTRATION_SQL } = require("../services/activities");
const {
  registerEmployee,
  changeRegistration,
  updateRegistrationStatus,
  checkIn,
  verifyAttendance,
} = require("../services/registrations");

router.use(authenticate);

/** Registrations with user and activity details. `canEdit` = may still be changed or withdrawn (before cut-off, not attended). */
const REGISTRATION_SELECT = `
  select r.id, r.user_id, u.name as user_name, u.email as user_email, u.department_id, d.name as department_name,
         r.activity_id, a.title as activity_title, a.activity_date, a.start_time, a.registration_deadline, a.registration_deadline_time,
         r.status, r.notes, r.registered_at, r.updated_at, r.checked_in_at, r.changed_from_activity_id,
         ((r.${ACTIVE_REGISTRATION_SQL}) and r.status <> 'Attended' and r.checked_in_at is null
           and now() <= ((a.registration_deadline + a.registration_deadline_time) at time zone '${require("../config").timezone}')) as can_edit
  from registrations r
  join users u on u.id = r.user_id
  join activities a on a.id = r.activity_id
  left join departments d on d.id = u.department_id`;

router.get(
  "/",
  asyncHandler(async (request, response) => {
    const conditions = [];
    const params = [];
    if (!isAdmin(request.user)) {
      params.push(request.user.id);
      conditions.push(`r.user_id = $${params.length}`);
    }
    if (request.query.activityId) {
      params.push(Number(request.query.activityId));
      conditions.push(`r.activity_id = $${params.length}`);
    }
    response.json(
      await query(
        `${REGISTRATION_SELECT} ${conditions.length ? "where " + conditions.join(" and ") : ""} order by r.registered_at desc`,
        params,
      ),
    );
  }),
);

router.post(
  "/",
  requireRole("Employee"),
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["activityId"]);
    response
      .status(201)
      .json(
        await registerEmployee(
          request.user,
          Number(request.body.activityId),
          request.body.notes ?? "",
        ),
      );
  }),
);

router.post(
  "/:id/change",
  requireRole("Employee"),
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["newActivityId"]);
    await changeRegistration(
      request.user,
      Number(request.params.id),
      Number(request.body.newActivityId),
    );
    response.json({ message: "Registration changed" });
  }),
);

router.patch(
  "/:id/status",
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["status"]);
    response.json(
      await updateRegistrationStatus(
        request.user,
        Number(request.params.id),
        request.body.status,
      ),
    );
  }),
);

router.post(
  "/:id/verify",
  requireAdmin,
  asyncHandler(async (request, response) =>
    response.json(
      await verifyAttendance(request.user, Number(request.params.id)),
    ),
  ),
);

// Use Case 6: the employee sends the code from the QR code.
router.post(
  "/check-in/code",
  requireRole("Employee"),
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["code"]);
    response.json(await checkIn(request.user, request.body.code));
  }),
);

module.exports = router;
