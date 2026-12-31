require("dotenv").config();

const timezone = process.env.APP_TIMEZONE || "Asia/Jakarta";
// The time zone name is placed inside SQL text, so only accept a harmless character set.
if (!/^[A-Za-z0-9_\/+-]+$/.test(timezone))
  throw new Error("APP_TIMEZONE is not a valid time zone name");

module.exports = {
  port: Number(process.env.PORT) || 3000,
  isProduction: process.env.NODE_ENV === "production",
  databaseUrl: process.env.DATABASE_URL,
  databaseSsl: process.env.DATABASE_SSL !== "false",
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "8h",
  frontendOrigins: (process.env.FRONTEND_URL || "http://localhost:4200")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, "")),
  timezone,
  cronSecret: process.env.CRON_SECRET,
};
