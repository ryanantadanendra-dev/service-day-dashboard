const router = require("express").Router();
const bcrypt = require("bcryptjs");
const { query, queryOne } = require("../db");
const {
  asyncHandler,
  requireFields,
  HttpError,
  backgroundAll,
} = require("../http");
const { authenticate, requireAdmin } = require("../auth");
const {
  fetchUsers,
  fetchUser,
  canManageUser,
  assignableRoles,
} = require("../services/users");
const { notifyAdmins, notifyUser } = require("../services/notifications");

router.use(authenticate, requireAdmin);

router.get(
  "/",
  asyncHandler(async (request, response) => response.json(await fetchUsers())),
);

router.post(
  "/",
  asyncHandler(async (request, response) => {
    requireFields(request.body, [
      "name",
      "email",
      "password",
      "role",
      "departmentId",
    ]);
    const {
      name,
      email,
      password,
      role,
      departmentId,
      position = "",
      phone = "",
    } = request.body;
    if (!assignableRoles(request.user).includes(role))
      throw new HttpError(
        403,
        `You cannot create a user with the role ${role}`,
      );
    if (String(password).length < 6)
      throw new HttpError(400, "Password must be at least 6 characters");
    const [created] = await query(
      `insert into users (name, email, password_hash, role, department_id, position, phone) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [
        name.trim(),
        email.trim(),
        await bcrypt.hash(String(password), 10),
        role,
        departmentId,
        position,
        phone,
      ],
    );
    backgroundAll([
      notifyAdmins(request.user, {
        icon: "fa-user-plus",
        title: "User added",
        action: `added user "${name}" (${role}).`,
      }),
    ]);
    response.status(201).json(await fetchUser(created.id));
  }),
);

router.put(
  "/:id",
  asyncHandler(async (request, response) => {
    const target = await queryOne("select * from users where id = $1", [
      request.params.id,
    ]);
    if (!target) throw new HttpError(404, "User not found");
    if (!canManageUser(request.user, target.role))
      throw new HttpError(403, "You are not allowed to edit this user");
    const {
      name = target.name,
      email = target.email,
      role = target.role,
      departmentId = target.departmentId,
      position = target.position,
      phone = target.phone,
      password,
    } = request.body;
    if (!assignableRoles(request.user).includes(role))
      throw new HttpError(403, `You cannot assign the role ${role}`);
    if (password && String(password).length < 6)
      throw new HttpError(400, "Password must be at least 6 characters");
    const passwordHash = password
      ? await bcrypt.hash(String(password), 10)
      : target.passwordHash; // blank password = keep the current one
    await query(
      "update users set name = $1, email = $2, role = $3, department_id = $4, position = $5, phone = $6, password_hash = $7 where id = $8",
      [
        name.trim(),
        email.trim(),
        role,
        departmentId,
        position,
        phone,
        passwordHash,
        target.id,
      ],
    );
    backgroundAll([
      notifyUser(target.id, {
        icon: "fa-user-pen",
        title: "Your account was updated",
        message: "An administrator updated your account data.",
      }),
    ]);
    response.json(await fetchUser(target.id));
  }),
);

/** Deleting a user also removes their registrations (ON DELETE CASCADE), which frees their slots automatically. */
router.delete(
  "/:id",
  asyncHandler(async (request, response) => {
    const target = await queryOne("select id, role from users where id = $1", [
      request.params.id,
    ]);
    if (!target) throw new HttpError(404, "User not found");
    if (!canManageUser(request.user, target.role))
      throw new HttpError(403, "You are not allowed to delete this user");
    await query("delete from users where id = $1", [target.id]);
    response.status(204).end();
  }),
);

module.exports = router;
