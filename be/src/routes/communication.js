const router = require("express").Router();
const { query, queryOne } = require("../db");
const { asyncHandler, requireFields, HttpError } = require("../http");
const { authenticate, requireAdmin } = require("../auth");
const { sendBroadcast } = require("../services/communication");

/** Applied per route on purpose: this router is mounted at /api, so a router-wide router.use() would also guard unrelated routes. */
const adminOnly = [authenticate, requireAdmin];

// ---------- Use Case 5: reminder schedules (activityId null = default for all activities) ----------
function parseScheduleBody(body) {
  const intervalDays = Array.isArray(body.intervalDays)
    ? body.intervalDays.map(Number)
    : [];
  if (
    !intervalDays.length ||
    intervalDays.some((days) => !Number.isInteger(days) || days < 0)
  )
    throw new HttpError(
      400,
      "Add at least one reminder interval (whole days, 0 or more)",
    );
  const lastSlotsThreshold = Number(body.lastSlotsThreshold ?? 3);
  if (!Number.isInteger(lastSlotsThreshold) || lastSlotsThreshold < 1)
    throw new HttpError(400, "The last-slots threshold must be at least 1");
  return {
    activityId: body.activityId ? Number(body.activityId) : null,
    intervalDays: [...new Set(intervalDays)].sort(
      (first, second) => second - first,
    ),
    lastSlotsThreshold,
    isEnabled: body.isEnabled !== false,
  };
}

const SCHEDULE_SELECT = `select s.id, s.activity_id, coalesce(a.title, 'All activities') as target_name, s.interval_days, s.last_slots_threshold, s.is_enabled from reminder_schedules s left join activities a on a.id = s.activity_id`;

router.get(
  "/reminder-schedules",
  adminOnly,
  asyncHandler(async (request, response) =>
    response.json(
      await query(
        `${SCHEDULE_SELECT} order by s.activity_id nulls first, a.title`,
      ),
    ),
  ),
);

router.post(
  "/reminder-schedules",
  adminOnly,
  asyncHandler(async (request, response) => {
    const data = parseScheduleBody(request.body);
    const [created] = await query(
      "insert into reminder_schedules (activity_id, interval_days, last_slots_threshold, is_enabled) values ($1, $2, $3, $4) returning id",
      [
        data.activityId,
        data.intervalDays,
        data.lastSlotsThreshold,
        data.isEnabled,
      ],
    ).catch((error) => {
      throw error.code === "23505"
        ? new HttpError(
            409,
            "This activity already has a schedule. Edit it instead",
          )
        : error;
    });
    response
      .status(201)
      .json(await queryOne(`${SCHEDULE_SELECT} where s.id = $1`, [created.id]));
  }),
);

router.put(
  "/reminder-schedules/:id",
  adminOnly,
  asyncHandler(async (request, response) => {
    const data = parseScheduleBody(request.body);
    const updated = await queryOne(
      "update reminder_schedules set activity_id = $1, interval_days = $2, last_slots_threshold = $3, is_enabled = $4 where id = $5 returning id",
      [
        data.activityId,
        data.intervalDays,
        data.lastSlotsThreshold,
        data.isEnabled,
        request.params.id,
      ],
    ).catch((error) => {
      throw error.code === "23505"
        ? new HttpError(
            409,
            "This activity already has a schedule. Edit it instead",
          )
        : error;
    });
    if (!updated) throw new HttpError(404, "Schedule not found");
    response.json(
      await queryOne(`${SCHEDULE_SELECT} where s.id = $1`, [updated.id]),
    );
  }),
);

router.delete(
  "/reminder-schedules/:id",
  adminOnly,
  asyncHandler(async (request, response) => {
    await query("delete from reminder_schedules where id = $1", [
      request.params.id,
    ]);
    response.status(204).end();
  }),
);

// ---------- history ----------
router.get(
  "/reminder-logs",
  adminOnly,
  asyncHandler(async (request, response) =>
    response.json(
      await query(
        "select * from reminder_logs order by sent_at desc limit 200",
      ),
    ),
  ),
);
router.get(
  "/broadcasts",
  adminOnly,
  asyncHandler(async (request, response) =>
    response.json(
      await query(
        "select * from broadcasts order by created_at desc limit 200",
      ),
    ),
  ),
);
router.get(
  "/ngo-messages",
  adminOnly,
  asyncHandler(async (request, response) =>
    response.json(
      await query(
        "select * from ngo_messages order by created_at desc limit 200",
      ),
    ),
  ),
);

router.post(
  "/broadcasts",
  adminOnly,
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["title", "message", "audience"]);
    response.status(201).json(await sendBroadcast(request.user, request.body));
  }),
);

module.exports = router;
