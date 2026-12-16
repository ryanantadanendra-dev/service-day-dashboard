const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const cron = require("node-cron");
const config = require("./config");
const { pool } = require("./db");
const { HttpError } = require("./http");
const { runReminderJob } = require("./services/communication");
const lookups = require("./routes/lookups");
const cors = require("cors");

const corsOptions = {
  origin: [
    "http://localhost:4200",
    "https://service-day-dashboard.vercel.app", // Replace with your exact Angular Vercel URL (no trailing slash)
  ],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

if (!config.databaseUrl)
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env and fill it in.",
  );
if (!config.jwtSecret || config.jwtSecret.length < 32)
  throw new Error("JWT_SECRET must be set and at least 32 characters long.");

const app = express();
app.set("trust proxy", 1); // behind the hosting platform's proxy (needed for correct client IPs in rate limiting)
app.use(helmet());
app.use(cors({ origin: config.frontendOrigins }));
app.use(express.json({ limit: "2mb" })); // activity images are sent as small (resized) data URLs
app.use(
  "/api/auth/login",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many login attempts. Try again in 15 minutes." },
  }),
);

app.use("/api/auth", require("./routes/auth"));
app.use("/api/users", require("./routes/users"));
app.use("/api/departments", lookups.departments);
app.use("/api/categories", lookups.categories);
app.use("/api/ngos", require("./routes/ngos"));
app.use("/api/activities", require("./routes/activities"));
app.use("/api/registrations", require("./routes/registrations"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api", require("./routes/communication"));
app.use("/api", require("./routes/reports"));
app.use("/api", require("./routes/system"));

app.use((request, response) =>
  response.status(404).json({ message: "Route not found" }),
);

// Central error handler: HttpError -> its status; a few PostgreSQL errors -> friendly messages; the rest -> 500.
app.use((error, request, response, next) => {
  if (error instanceof HttpError)
    return response.status(error.status).json({ message: error.message });
  if (error.type === "entity.too.large")
    return response
      .status(413)
      .json({ message: "The request is too large (maximum 2 MB)" });
  if (error.code === "23505")
    return response
      .status(409)
      .json({ message: "This record already exists (duplicate value)" });
  if (error.code === "23503")
    return response
      .status(409)
      .json({ message: "This record is still referenced by other data" });
  if (
    error.code === "23514" ||
    error.code === "22P02" ||
    error.code === "22007"
  )
    return response
      .status(400)
      .json({ message: "Invalid value in the request" });
  console.error(error);
  response.status(500).json({
    message: config.isProduction ? "Internal server error" : error.message,
  });
});

app.listen(config.port, async () => {
  console.log(`Service Day API listening on port ${config.port}`);
  try {
    await pool.query("select 1");
    console.log("Database connection OK");
  } catch (error) {
    console.error("Database connection FAILED:", error.message);
  }
  // Scheduled reminders (Use Case 5): once at start-up, then every 15 minutes while the server is awake.
  const runJob = () =>
    runReminderJob()
      .then(
        (sent) => sent && console.log(`Reminder job: ${sent} reminder(s) sent`),
      )
      .catch((error) => console.error("Reminder job failed:", error.message));
  setTimeout(runJob, 5000);
  cron.schedule("*/15 * * * *", runJob, { timezone: config.timezone });
});
