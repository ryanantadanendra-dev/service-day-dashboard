const router = require("express").Router();
const bcrypt = require("bcryptjs");
const { queryOne, query } = require("../db");
const { asyncHandler, requireFields, HttpError } = require("../http");
const { signToken, authenticate } = require("../auth");
const { fetchUser } = require("../services/users");

router.post(
  "/login",
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["email", "password"]);
    const account = await queryOne(
      "select id, password_hash from users where lower(email) = lower($1)",
      [String(request.body.email).trim()],
    );
    // Same message for "unknown e-mail" and "wrong password", so the API does not reveal which accounts exist.
    if (
      !account ||
      !(await bcrypt.compare(
        String(request.body.password),
        account.passwordHash,
      ))
    )
      throw new HttpError(401, "Invalid email or password");
    response.json({
      token: signToken(account),
      user: await fetchUser(account.id),
    });
  }),
);

router.get(
  "/me",
  authenticate,
  asyncHandler(async (request, response) =>
    response.json(await fetchUser(request.user.id)),
  ),
);

router.post(
  "/change-password",
  authenticate,
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["currentPassword", "newPassword"]);
    const { currentPassword, newPassword } = request.body;
    const account = await queryOne(
      "select password_hash from users where id = $1",
      [request.user.id],
    );
    if (!(await bcrypt.compare(String(currentPassword), account.passwordHash)))
      throw new HttpError(400, "Current password is incorrect");
    if (String(newPassword).length < 6)
      throw new HttpError(400, "New password must be at least 6 characters");
    if (newPassword === currentPassword)
      throw new HttpError(400, "New password must differ from the current one");
    await query("update users set password_hash = $1 where id = $2", [
      await bcrypt.hash(String(newPassword), 10),
      request.user.id,
    ]);
    response.json({ message: "Password changed" });
  }),
);

module.exports = router;
