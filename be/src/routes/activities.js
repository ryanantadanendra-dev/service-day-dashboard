const router = require("express").Router();
const QRCode = require("qrcode");
const config = require("../config");
const { query, queryOne, withTransaction } = require("../db");
const {
  asyncHandler,
  requireFields,
  HttpError,
  backgroundAll,
} = require("../http");
const { authenticate, requireAdmin, isAdmin } = require("../auth");
const {
  ACTIVE_REGISTRATION_SQL,
  fetchActivities,
  generateCheckInCode,
} = require("../services/activities");
const {
  notifyAdmins,
  notifyEmployees,
  notifyUser,
  sendNgoMessage,
} = require("../services/notifications");
const {
  sendManualReminder,
  inviteNonParticipants,
} = require("../services/communication");

router.use(authenticate);

/** Activity fields whose change is worth telling registered employees about. */
const TRACKED_FIELDS = [
  ["title", "title"],
  ["activityDate", "date"],
  ["startTime", "start time"],
  ["endTime", "end time"],
  ["location", "location"],
  ["registrationDeadline", "registration cut-off date"],
  ["registrationDeadlineTime", "cut-off time"],
  ["totalSlots", "total slots"],
  ["status", "status"],
];
const STATUSES = ["Open", "Closed", "Cancelled", "Completed"];

/** Validates and cleans the request body (Use Case 1: date, time, location, description, max employees, cut-off date/time). */
function parseActivityBody(body) {
  requireFields(body, [
    "title",
    "ngoId",
    "categoryId",
    "location",
    "activityDate",
    "startTime",
    "endTime",
    "totalSlots",
    "registrationDeadline",
  ]);
  const totalSlots = Number(body.totalSlots);
  if (!Number.isInteger(totalSlots) || totalSlots < 1)
    throw new HttpError(
      400,
      "Total slots must be a whole number of at least 1",
    );
  if (body.registrationDeadline > body.activityDate)
    throw new HttpError(
      400,
      "Registration cut-off cannot be after the activity date",
    );
  const status = body.status ?? "Open";
  if (!STATUSES.includes(status)) throw new HttpError(400, "Unknown status");
  if (body.imageUrl && !/^(data:image\/|https?:\/\/)/.test(body.imageUrl))
    throw new HttpError(
      400,
      "Image must be an image data URL or an http(s) link",
    );
  return {
    title: String(body.title).trim(),
    description: body.description ?? "",
    ngoId: Number(body.ngoId),
    categoryId: Number(body.categoryId),
    location: String(body.location).trim(),
    activityDate: body.activityDate,
    startTime: body.startTime,
    endTime: body.endTime,
    durationHours: Number(body.durationHours) || 4,
    totalSlots,
    registrationDeadline: body.registrationDeadline,
    registrationDeadlineTime: body.registrationDeadlineTime || "23:59",
    status,
    imageUrl: body.imageUrl || null,
  };
}

async function assertNgoCanOfferOpenActivity(activity) {
  const ngo = await queryOne("select is_active from ngos where id = $1", [
    activity.ngoId,
  ]);
  if (!ngo) throw new HttpError(400, "NGO not found");
  if (activity.status === "Open" && !ngo.isActive)
    throw new HttpError(
      409,
      "This NGO is inactive. Only activities of active NGOs can be open for registration",
    );
}

const activeRegistrantIds = async (run, activityId) =>
  (
    await run(
      `select distinct user_id from registrations where activity_id = $1 and ${ACTIVE_REGISTRATION_SQL}`,
      [activityId],
    )
  ).map((row) => row.userId);

// Use Case 2: employees see only activities of verified (active) NGOs, and never the check-in code.
router.get(
  "/",
  asyncHandler(async (request, response) =>
    response.json(
      await fetchActivities(query, {
        onlyActiveNgos: !isAdmin(request.user),
        hideCheckInCode: !isAdmin(request.user),
      }),
    ),
  ),
);

router.get(
  "/:id",
  asyncHandler(async (request, response) => {
    const [activity] = await fetchActivities(query, {
      id: Number(request.params.id),
      onlyActiveNgos: !isAdmin(request.user),
      hideCheckInCode: !isAdmin(request.user),
    });
    if (!activity) throw new HttpError(404, "Activity not found");
    response.json(activity);
  }),
);

router.post(
  "/",
  requireAdmin,
  asyncHandler(async (request, response) => {
    const data = parseActivityBody(request.body);
    await assertNgoCanOfferOpenActivity(data);
    const [created] = await query(
      `insert into activities (title, description, ngo_id, category_id, location, activity_date, start_time, end_time, duration_hours, total_slots, registration_deadline, registration_deadline_time, status, image_url, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) returning id`,
      [
        data.title,
        data.description,
        data.ngoId,
        data.categoryId,
        data.location,
        data.activityDate,
        data.startTime,
        data.endTime,
        data.durationHours,
        data.totalSlots,
        data.registrationDeadline,
        data.registrationDeadlineTime,
        data.status,
        data.imageUrl,
        request.user.id,
      ],
    );
    backgroundAll([
      notifyEmployees({
        icon: "fa-calendar-plus",
        title: "New activity available",
        message: `"${data.title}" on ${data.activityDate} at ${data.location} is open for registration.`,
      }),
      notifyAdmins(request.user, {
        icon: "fa-calendar-plus",
        title: "Activity added",
        action: `added activity "${data.title}".`,
      }),
      sendNgoMessage({
        ngoId: data.ngoId,
        kind: "update",
        subject: `Activity scheduled: ${data.title}`,
        body: `Date: ${data.activityDate}, ${data.startTime}-${data.endTime} at ${data.location}. Total slots: ${data.totalSlots}.`,
      }),
    ]);
    response
      .status(201)
      .json((await fetchActivities(query, { id: created.id }))[0]);
  }),
);

router.put(
  "/:id",
  requireAdmin,
  asyncHandler(async (request, response) => {
    const data = parseActivityBody(request.body);
    await assertNgoCanOfferOpenActivity(data);
    const activityId = Number(request.params.id);
    const { previous, registrantIds } = await withTransaction(async (tx) => {
      await tx.query("select id from activities where id = $1 for update", [
        activityId,
      ]);
      const [previous] = await fetchActivities(tx.query, { id: activityId });
      if (!previous) throw new HttpError(404, "Activity not found");
      if (
        data.status !== "Cancelled" &&
        data.totalSlots < previous.participants
      )
        throw new HttpError(
          409,
          `Total slots cannot be lower than the ${previous.participants} current participants`,
        );
      const registrantIds = await activeRegistrantIds(tx.query, activityId);
      await tx.query(
        `update activities set title = $1, description = $2, ngo_id = $3, category_id = $4, location = $5, activity_date = $6, start_time = $7, end_time = $8, duration_hours = $9,
              total_slots = $10, registration_deadline = $11, registration_deadline_time = $12, status = $13, image_url = coalesce($14, image_url) where id = $15`,
        [
          data.title,
          data.description,
          data.ngoId,
          data.categoryId,
          data.location,
          data.activityDate,
          data.startTime,
          data.endTime,
          data.durationHours,
          data.totalSlots,
          data.registrationDeadline,
          data.registrationDeadlineTime,
          data.status,
          data.imageUrl,
          activityId,
        ],
      );
      if (data.status === "Cancelled" && previous.status !== "Cancelled") {
        await tx.query(
          `update registrations set status = 'Cancelled', updated_at = now(), updated_by = $2 where activity_id = $1 and ${ACTIVE_REGISTRATION_SQL}`,
          [activityId, request.user.id],
        );
      }
      return { previous, registrantIds };
    });
    const changedLabels = TRACKED_FIELDS.filter(
      ([key]) => String(previous[key]) !== String(data[key]),
    ).map(([, label]) => label);
    if (changedLabels.length) {
      const wasCancelled =
        data.status === "Cancelled" && previous.status !== "Cancelled";
      const employeeMessage = wasCancelled
        ? `"${data.title}" has been cancelled.`
        : `"${data.title}" was updated (${changedLabels.join(", ")}).`;
      backgroundAll([
        ...registrantIds.map((userId) =>
          notifyUser(userId, {
            icon: wasCancelled ? "fa-ban" : "fa-calendar-check",
            title: wasCancelled ? "Activity cancelled" : "Activity updated",
            message: employeeMessage,
          }),
        ),
        notifyAdmins(request.user, {
          icon: "fa-pen",
          title: "Activity updated",
          action: `updated activity "${data.title}" (${changedLabels.join(", ")}).`,
        }),
        sendNgoMessage({
          ngoId: data.ngoId,
          kind: wasCancelled ? "cancellation" : "update",
          subject: `${wasCancelled ? "Activity cancelled" : "Activity updated"}: ${data.title}`,
          body: employeeMessage,
        }),
      ]);
    }
    response.json((await fetchActivities(query, { id: activityId }))[0]);
  }),
);

/** Deletes the activity and (ON DELETE CASCADE) its registrations; registered employees and the NGO are told. */
router.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (request, response) => {
    const activityId = Number(request.params.id);
    const [activity] = await fetchActivities(query, { id: activityId });
    if (!activity) throw new HttpError(404, "Activity not found");
    const registrantIds = await activeRegistrantIds(query, activityId);
    await query("delete from activities where id = $1", [activityId]);
    backgroundAll([
      ...registrantIds.map((userId) =>
        notifyUser(userId, {
          icon: "fa-ban",
          title: "Activity removed",
          message: `"${activity.title}" was removed, so your registration is no longer valid.`,
        }),
      ),
      notifyAdmins(request.user, {
        icon: "fa-trash",
        title: "Activity deleted",
        action: `deleted activity "${activity.title}".`,
      }),
      sendNgoMessage({
        ngoId: activity.ngoId,
        kind: "cancellation",
        subject: `Activity removed: ${activity.title}`,
        body: "This activity was removed from the Service Day schedule.",
      }),
    ]);
    response.status(204).end();
  }),
);

// ---------- Use Case 6: QR code (generated here, on the server, with the "qrcode" package) ----------

/** Admin generates (or regenerates) the unique check-in code. Regenerating invalidates the old QR code. */
router.post(
  "/:id/check-in-code",
  requireAdmin,
  asyncHandler(async (request, response) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const updated = await queryOne(
          "update activities set check_in_code = $1 where id = $2 returning id, check_in_code",
          [generateCheckInCode(), request.params.id],
        );
        if (!updated) throw new HttpError(404, "Activity not found");
        return response.json({
          activityId: updated.id,
          checkInCode: updated.checkInCode,
        });
      } catch (error) {
        if (error.code !== "23505") throw error;
      } // code already used by another activity: try again
    }
    throw new HttpError(500, "Could not generate a unique code");
  }),
);

const checkInUrl = (code) =>
  `${config.frontendOrigins[0]}/employee/check-in/${code}`;
const QR_OPTIONS = { margin: 1, color: { dark: "#0C0C0A", light: "#FFFFFF" } };

router.get(
  "/:id/qr",
  requireAdmin,
  asyncHandler(async (request, response) => {
    const activity = await queryOne(
      "select id, title, check_in_code from activities where id = $1",
      [request.params.id],
    );
    if (!activity) throw new HttpError(404, "Activity not found");
    if (!activity.checkInCode)
      throw new HttpError(409, "Generate a check-in code first");
    response.json({
      activityId: activity.id,
      checkInCode: activity.checkInCode,
      checkInUrl: checkInUrl(activity.checkInCode),
      qrDataUrl: await QRCode.toDataURL(checkInUrl(activity.checkInCode), {
        ...QR_OPTIONS,
        width: 260,
      }),
    });
  }),
);

router.get(
  "/:id/qr.png",
  requireAdmin,
  asyncHandler(async (request, response) => {
    const activity = await queryOne(
      "select check_in_code from activities where id = $1",
      [request.params.id],
    );
    if (!activity?.checkInCode)
      throw new HttpError(404, "No check-in code for this activity");
    response
      .type("png")
      .send(
        await QRCode.toBuffer(checkInUrl(activity.checkInCode), {
          ...QR_OPTIONS,
          width: 600,
        }),
      );
  }),
);

/** Live attendance of one activity: who registered, who checked in and when. */
router.get(
  "/:id/attendance",
  requireAdmin,
  asyncHandler(async (request, response) => {
    const rows = await query(
      `select r.id, r.user_id, u.name as user_name, u.email as user_email, d.name as department_name, r.status, r.checked_in_at, r.registered_at
     from registrations r join users u on u.id = r.user_id left join departments d on d.id = u.department_id
     where r.activity_id = $1 and r.${ACTIVE_REGISTRATION_SQL} order by r.checked_in_at desc nulls last, u.name`,
      [request.params.id],
    );
    response.json({
      rows,
      summary: {
        registered: rows.length,
        checkedIn: rows.filter((row) => row.checkedInAt).length,
        attended: rows.filter((row) => row.status === "Attended").length,
        notArrived: rows.filter((row) => !row.checkedInAt).length,
        attendanceRate: rows.length
          ? Math.round(
              (rows.filter((row) => row.status === "Attended").length /
                rows.length) *
                100,
            )
          : 0,
      },
    });
  }),
);

// ---------- Use Case 4: corrective actions ----------
router.post(
  "/:id/remind",
  requireAdmin,
  asyncHandler(async (request, response) =>
    response.json({
      recipientCount: await sendManualReminder(Number(request.params.id)),
    }),
  ),
);
router.post(
  "/:id/invite",
  requireAdmin,
  asyncHandler(async (request, response) =>
    response.json({
      recipientCount: await inviteNonParticipants(Number(request.params.id)),
    }),
  ),
);

module.exports = router;
