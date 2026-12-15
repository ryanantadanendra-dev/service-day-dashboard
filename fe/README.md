# Service Day Dashboard - Frontend (Angular 20)

The app now talks to the real backend (`service-day-backend`: Express + PostgreSQL on Supabase). There is no mock data or localStorage database any more.

## Run it (development)
1. Start the backend first (see its README): `http://localhost:3000`, with `FRONTEND_URL=http://localhost:4200` in its `.env` (CORS).
2. Here: `npm install` then `npm start` -> http://localhost:4200. Requires Node.js 20.19+.
3. Log in with the demo accounts created by `npm run db:seed` in the backend (password `123456`): `budi@company.com` (Employee), `rina@company.com` (Admin), `dewa@company.com` (Super Admin).

## API address
- Development: `src/environments/environment.ts` (`http://localhost:3000/api`).
- Production (`ng build`, e.g. Vercel): **edit `src/environments/environment.production.ts`** and put the URL of your deployed backend there (keep `/api` at the end). The backend's `FRONTEND_URL` must contain your Vercel URL.

## How the frontend is organised now
- `core/interceptors/api.interceptor.ts`: adds the login token to every API call, turns server errors into readable messages, logs out when the token is rejected.
- `core/services/data.service.ts`: signal cache of the lists served by the API (activities, registrations, ...), re-fetched after every change and every 15 seconds (shell), so screens stay in sync.
- `core/services/*`: thin API clients (auth, activities/registrations, check-in, communication, notifications, dashboard, settings). The business rules (slots, overbooking, cut-off, permissions, reminders, e-mail, QR) are on the server.
- Sessions are kept per browser tab (sessionStorage), so an admin and an employee can be logged in side by side.

---

## Older notes (structure and conventions)
Requires Node 20.19+.
npm install && npm start  -> http://localhost:4200
Demo (password 123456): budi@company.com (Employee), rina@company.com (Admin), dewa@company.com (Super Admin)
Reset mock data: clear localStorage keys starting with "sd_".

## Folder structure (Angular 20 style)
Each component lives in its own folder with `.ts`, `.html`, `.css` and `.spec.ts`, exactly like `ng generate component`:
- `src/app/pages/...` routed pages (login, employee/*, admin/*, profile)
- `src/app/layout/shell` authenticated layout, `src/app/shared/analysis` reusable panel
- `src/app/core` services, guards, interceptor; `src/app/models` interfaces
New page: `ng g c pages/admin/reports` then add a `loadComponent` route in `app.routes.ts`.

## Code conventions
- Comments are TSDoc (`/** ... */`) in English and explain intent/business rules.
- Business rules live in `core/services`; components handle UI state only.
- Data flow: component -> ActivityService (rules) -> DataService (storage) -> localStorage.

## Use cases 5 and 6
- Use Case 5 (notifications and reminders): `core/services/communication.service.ts`, admin page `pages/admin/communication`.
- Use Case 6 (QR check-in): `core/services/check-in.service.ts`, admin page `pages/admin/check-ins`, employee page `pages/employee/check-in`.
- NGOs have no login: messages to them are stored in an outbox (simulated e-mail) shown on the Communication page.
