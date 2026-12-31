const jwt = require("jsonwebtoken");
const config = require("./config");
const { queryOne } = require("./db");
const { HttpError, asyncHandler } = require("./http");

const ADMIN_ROLES = ["Admin", "Super Admin"];

const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });

/** Reads the Bearer token, loads the user from the database (so role changes apply immediately) and sets `request.user`. */
const authenticate = asyncHandler(async (request, response, next) => {
  const header = request.headers.authorization || "";
  if (!header.startsWith("Bearer "))
    throw new HttpError(401, "Missing authentication token");
  let payload;
  try {
    payload = jwt.verify(header.slice(7), config.jwtSecret);
  } catch {
    throw new HttpError(401, "Invalid or expired token");
  }
  const user = await queryOne(
    "select id, name, email, role, department_id, position, phone from users where id = $1",
    [payload.sub],
  );
  if (!user) throw new HttpError(401, "This account no longer exists");
  request.user = user;
  next();
});

/** Allows only the listed roles; everybody else gets 403. */
const requireRole =
  (...roles) =>
  (request, response, next) =>
    roles.includes(request.user.role)
      ? next()
      : next(new HttpError(403, "You do not have permission to do this"));

const requireAdmin = requireRole(...ADMIN_ROLES);
const isAdmin = (user) => ADMIN_ROLES.includes(user.role);

module.exports = {
  ADMIN_ROLES,
  signToken,
  authenticate,
  requireRole,
  requireAdmin,
  isAdmin,
};
