# Service Day Dashboard - Backend (Node.js + Express + Supabase PostgreSQL)

REST API for the Service Day Dashboard (BIT210). It replaces the browser-only mock data of the Angular app.

| Use case                         | Where it is implemented                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UC1 Manage NGO availability      | `routes/ngos.js`, `routes/activities.js` (date, time, location, description, max employees, cut-off date + time, NGO must be active)                    |
| UC2 View opportunities           | `GET /api/activities` (employees only see activities of active NGOs, with live slots and cut-off)                                                       |
| UC3 Register / change / withdraw | `services/registrations.js` (transaction + row lock = no overbooking)                                                                                   |
| UC4 Monitor participation        | `GET /api/dashboard/admin`, `POST /api/activities/:id/remind`, `/invite`                                                                                |
| UC5 Notifications and reminders  | `services/notifications.js` + `mailer.js` (**Nodemailer**), `services/communication.js` (**node-cron** + schedules, broadcast)                          |
| UC6 QR check-in                  | `routes/activities.js` (QR generated on the server with the **qrcode** package), `services/registrations.js#checkIn`, `routes/reports.js` (CSV reports) |

## 1. What you need for the Supabase free plan

1. A Supabase account (free, https://supabase.com) and one project (free plan). Choose the region closest to your users (for Indonesia: Singapore).
2. The **database password** you set while creating the project. Write it down: Supabase cannot show it again (you can only reset it under Project Settings > Database).
3. The **connection string**: open your project and click **Connect** at the top, then copy the **Session pooler** string:
   `postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:5432/postgres`
   - Use the _Session pooler_ (port 5432): it works on normal IPv4 networks and on Render/most hosts. The _Direct connection_ needs IPv6 (or a paid IPv4 add-on).
   - URL-encode special characters in the password (`@` -> `%40`, `#` -> `%23`, `/` -> `%2F`, `:` -> `%3A`).
4. That is all. You do **not** need the `anon` / `service_role` API keys or `@supabase/supabase-js`: this server talks to PostgreSQL directly. (Keys are only needed if you later add Supabase Storage for images.)
5. Free-plan facts to remember (checked December 2026, verify before relying on them): 500 MB database, 2 active projects, a project is **paused after about one week of inactivity** (data is kept and can be restored). Keep it awake with a free uptime pinger on `GET /api/health` (it queries the database).

## 2. Setup

```bash
cd service-day-backend
npm install
cp .env.example .env        # then fill in DATABASE_URL, JWT_SECRET, CRON_SECRET (and SMTP_* for e-mail)
npm run db:schema           # creates all tables (or paste db/schema.sql into Supabase > SQL Editor)
npm run db:seed             # demo data; all demo accounts use the password 123456
npm run dev                 # http://localhost:3000   (check: http://localhost:3000/api/health)
```

Generate secrets with: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

Demo accounts: `budi@company.com` (Employee), `rina@company.com` (Admin), `dewa@company.com` (Super Admin).
Requires Node.js 20 or newer.

### Security notes

- `db/schema.sql` turns on **Row Level Security** for every table and removes the API roles' grants, so the tables are not reachable through Supabase's public Data API. Only this server (the `postgres` role) can read and write.
- Passwords are hashed with bcrypt; logins are rate limited; every query is parameterised.
- Never commit `.env`. Do not expose `DATABASE_URL` or `JWT_SECRET` to the Angular app.

## 3. E-mail (Nodemailer, free options)

- Leave `SMTP_HOST` empty: e-mails are only printed to the console (good for development). NGO messages are always stored in the `ngo_messages` table.
- Gmail: turn on 2-step verification, create an **App password**, then `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=<your gmail>`, `SMTP_PASS=<app password>`.
- Mailtrap (sandbox inbox for testing): use the SMTP host, port, user and password shown in your Mailtrap inbox.
- Check the sending limits of the provider you pick; they change.

## 4. Scheduled reminders on free hosting

The server runs the reminder job at start-up and every 15 minutes (node-cron). Free hosts can put the server to sleep, and a sleeping server runs nothing. So also call
`POST /api/system/run-reminders` with header `x-cron-secret: <CRON_SECRET>` from a free scheduler (GitHub Actions schedule, cron-job.org, ...). Duplicates are impossible: a unique index records every sent interval.

## 5. Deploy (free)

- Render (Web Service, free): Build `npm install`, Start `npm start`, set the environment variables from `.env.example`, set `FRONTEND_URL` to your Vercel URL. The free service sleeps after inactivity (first request is slow) and its disk is not persistent. Do not use Render's own free Postgres (it expires); keep using Supabase.
- Frontend (Vercel): build the Angular app and point its API base URL to the Render URL.

## 6. API overview (all JSON, `Authorization: Bearer <token>` except login/health)

| Area                  | Endpoints                                                                                                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth                  | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password`                                                                                                 |
| Users (admin)         | `GET/POST /api/users`, `PUT/DELETE /api/users/:id` (Super Admin manages Admin+Employee, Admin manages Employee)                                                              |
| Lookups               | `GET/POST/PUT/DELETE /api/departments`, `/api/categories` (cannot delete while in use)                                                                                       |
| NGOs (admin)          | `GET/POST /api/ngos`, `PUT/DELETE /api/ngos/:id`                                                                                                                             |
| Activities            | `GET /api/activities`, `GET /:id`, `POST`, `PUT /:id`, `DELETE /:id` (admin)                                                                                                 |
| Registrations         | `GET /api/registrations`, `POST` (employee), `POST /:id/change`, `PATCH /:id/status`, `POST /:id/verify` (admin)                                                             |
| Check-in              | `POST /api/activities/:id/check-in-code`, `GET /api/activities/:id/qr`, `GET /:id/qr.png`, `GET /:id/attendance` (admin); `POST /api/registrations/check-in/code` (employee) |
| Notifications         | `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`                                                                             |
| Communication (admin) | `/api/reminder-schedules`, `/api/reminder-logs`, `/api/broadcasts`, `/api/ngo-messages`, `POST /api/activities/:id/remind`, `POST /api/activities/:id/invite`                |
| Reports               | `GET /api/dashboard/admin?year=`, `GET /api/dashboard/analysis`, `GET /api/reports/attendance/:activityId` (CSV), `GET /api/reports/summary` (CSV)                           |
| System                | `GET /api/health`, `GET/PUT /api/settings`, `POST /api/system/run-reminders`                                                                                                 |

## 7. Tests

`npm run test:smoke` runs 60 end-to-end checks (login, permissions, overbooking race, check-in rules, reminders sent once, reports). Run it on a fresh development database only (see the comment at the top of `tests/smoke.js`).
