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

Then open `http://localhost:4173`. Use the **Patient** and **Clinic Staff** quick role buttons to try their shared fictional conversation. Choose the patient in the staff inbox, and use **Refresh** to see messages sent from another session. The preview stores messages only in memory and erases them when stopped; never enter real patient information. Other sign-in, database-backed records, and actions require the full app below.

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

## Staff operations and messages

Staff and administrators can search patients by name and see only their name and current subscription in the patient directory. They can view appointments for all branches. Administrators can change an appointment's date, time, or status, or delete it; these changes also update the patient's appointment list. Deleting or cancelling an appointment does not automatically refund a free check-up credit or alter existing medical records.

Patients can message the clinic through **Messages**. Staff and administrators share the inbox and can start a conversation from the patient search; conversations show the most recent 200 messages and can be refreshed manually. Messages are not intended for emergencies or sensitive medical information. Run `npm.cmd run db:migrate` after updating to create the message table.

## Use Supabase alongside local PostgreSQL

Keep the local `.env` pointed at your local database. For Supabase, create `.env.supabase` from `.env.example`; `.env.supabase` is ignored by Git. Set `DATABASE_URL` to Supabase's PostgreSQL session-pooler URI, `PGSSL=true`, and `PG_SCHEMA=comdx`. The schema setting isolates COMDX tables from existing tables in `public`; migrations create the schema if it does not exist and do not alter existing public tables. Download the database root certificate from Supabase's Database settings, save it in the project root as `supabase-ca.crt`, and set `PGSSL_CA=supabase-ca.crt`. The certificate is ignored by Git. Use demo data only.

From the project root, run these with Node.js 20.6 or newer:

```powershell
node --env-file=.env.supabase backend/db/migrate.js
node --env-file=.env.supabase backend/db/seed.js
```

To run the local web app against Supabase, use `node --env-file=.env.supabase backend/server.js`. Keep `ENABLE_DEMO_AUTH=false` on any publicly reachable deployment; the demo sign-in endpoint lets anyone choose a role.

## Deploy the app on Render

The root `render.yaml` defines a free Node web service in Singapore. Push this repository to GitHub, then create a Blueprint in the Render Dashboard and select the repository. When prompted, provide `DATABASE_URL` using the Supabase PostgreSQL session-pooler URI.

After the service is created, open **Environment → Secret Files**, add a file named `supabase-ca.crt`, and paste in the contents of the Supabase root certificate. The service reads it from `/etc/secrets/supabase-ca.crt`. Save the change and redeploy. The start command applies pending migrations in the isolated `comdx` schema before starting the app; it does not seed additional demo records.

Render generates `SESSION_SECRET`; `ENABLE_DEMO_AUTH` remains disabled. Share the Render service URL, not a GitHub Pages URL, to let people use the full app. This demo contains health-related features: use synthetic data only until privacy, security, and regulatory requirements for real patient data have been addressed.

## Verification

Run the automated checks with `npm.cmd test`. The server also exposes `GET /api/health` to verify its PostgreSQL connection.
