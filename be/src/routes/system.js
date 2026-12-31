const router = require("express").Router();
const config = require("../config");
const { query } = require("../db");
const { asyncHandler, HttpError } = require("../http");
const { authenticate, requireAdmin } = require("../auth");
const { runReminderJob } = require("../services/communication");

/** Health check. It also touches the database, so a free uptime pinger keeps both the server and Supabase awake. */
router.get(
  "/health",
  asyncHandler(async (request, response) => {
    await query("select 1");
    response.json({ status: "ok", time: new Date().toISOString() });
  }),
);

/** Global settings (currently: allow check-in outside the activity day, for testing). */
router.get(
  "/settings",
  authenticate,
  asyncHandler(async (request, response) =>
    response.json(
      (
        await query("select allow_check_in_any_day from settings where id = 1")
      )[0],
    ),
  ),
);
router.put(
  "/settings",
  authenticate,
  requireAdmin,
  asyncHandler(async (request, response) => {
    await query(
      "update settings set allow_check_in_any_day = $1 where id = 1",
      [Boolean(request.body.allowCheckInAnyDay)],
    );
    response.json({
      allowCheckInAnyDay: Boolean(request.body.allowCheckInAnyDay),
    });
  }),
);

/**
 * Triggers the reminder job from outside (free hosting may put the server to sleep, so the in-process scheduler
 * alone is not reliable). Call it every 15-60 minutes from a free scheduler with the header `x-cron-secret`.
 */
router.post(
  "/system/run-reminders",
  asyncHandler(async (request, response) => {
    if (
      !config.cronSecret ||
      request.headers["x-cron-secret"] !== config.cronSecret
    )
      throw new HttpError(401, "Invalid scheduler secret");
    response.json({ remindersSent: await runReminderJob() });
  }),
);

module.exports = router;
