const router = require("express").Router();
const { query, queryOne } = require("../db");
const { asyncHandler } = require("../http");
const { authenticate, isAdmin } = require("../auth");

router.use(authenticate);

/**
 * Notifications the logged-in user may see, newest first, with a per-user `isRead` flag.
 * Admins see `admins` notifications caused by somebody else; employees see `employees` + their own `user` notifications.
 */
router.get(
  "/",
  asyncHandler(async (request, response) => {
    const notifications = await query(
      `select n.id, n.audience, n.icon, n.title, n.message, n.is_urgent, n.created_at,
            exists (select 1 from notification_reads nr where nr.notification_id = n.id and nr.user_id = $1) as is_read
     from notifications n
     where ($2::boolean and n.audience = 'admins' and n.actor_user_id is distinct from $1)
        or (not $2::boolean and (n.audience = 'employees' or (n.audience = 'user' and n.target_user_id = $1)))
     order by n.created_at desc limit 100`,
      [request.user.id, isAdmin(request.user)],
    );
    response.json({
      unreadCount: notifications.filter((notification) => !notification.isRead)
        .length,
      notifications,
    });
  }),
);

router.post(
  "/read-all",
  asyncHandler(async (request, response) => {
    await query(
      `insert into notification_reads (notification_id, user_id)
     select n.id, $1 from notifications n
     where (($2::boolean and n.audience = 'admins' and n.actor_user_id is distinct from $1)
        or (not $2::boolean and (n.audience = 'employees' or (n.audience = 'user' and n.target_user_id = $1))))
     on conflict do nothing`,
      [request.user.id, isAdmin(request.user)],
    );
    response.json({ message: "All notifications marked as read" });
  }),
);

router.post(
  "/:id/read",
  asyncHandler(async (request, response) => {
    await queryOne(
      "insert into notification_reads (notification_id, user_id) values ($1, $2) on conflict do nothing",
      [request.params.id, request.user.id],
    );
    response.json({ message: "Marked as read" });
  }),
);

module.exports = router;
