# COMDX Community Diagnostics

The main UI is `frontend/COMDX.html`. The Node.js/Express API persists accounts, clinic catalog data, appointments, subscriptions, pharmacy claims, notifications, and analytics in PostgreSQL.

## Project layout

- `frontend/COMDX.html` — the shared main UI
- `frontend/admin.html`, `frontend/staff.html`, `frontend/patients.html` — role-specific entry pages linking to the shared UI
- `frontend/js/` — the browser API client
- `backend/` — Express server, authentication, API routes, and PostgreSQL services
- `database/migrations/` — versioned PostgreSQL schema migrations

## View the interface

To preview the interface without PostgreSQL, run:

```powershell
npm.cmd run preview
```

Then open `http://localhost:4173`. This preview serves the UI only; sign-in, database-backed records, and actions require the full app below.

## Local setup

1. Install Node.js 20 or newer and PostgreSQL 14 or newer.
2. Create a PostgreSQL database named `comdx`.
3. Copy `.env.example` to `.env`. Set `DATABASE_URL`, replace `SESSION_SECRET` with a unique random value of at least 32 characters, and choose a private `SEED_DEMO_PASSWORD` of at least 8 characters.
4. Install dependencies and initialize the database:

   ```powershell
   npm.cmd install
   npm.cmd run db:migrate
   npm.cmd run db:seed
   ```

5. Start the app:

   ```powershell
   npm.cmd start
   ```

   Visit `http://localhost:3000`. Use this URL rather than opening an HTML file with `file://`.

The seed command creates demo patient, staff, and admin accounts using `SEED_DEMO_PASSWORD`. To use the demo sign-in buttons locally, explicitly set `ENABLE_DEMO_AUTH=true` in `.env`; keep it disabled in production.

Payment methods in the current UI are recorded as subscription transactions for demonstration only. No payment gateway or real charge is connected.

## Verification

Run the automated checks with `npm.cmd test`. The server also exposes `GET /api/health` to verify its PostgreSQL connection.
