# COMDX Community Diagnostics

The main UI is `frontend/COMDX.html`. The Node.js/Express API persists accounts, clinic catalog data, appointments, subscriptions, pharmacy claims, notifications, and analytics in PostgreSQL.

## Project layout

- `frontend/COMDX.html` — the shared main UI
- `frontend/admin.html`, `frontend/staff.html`, `frontend/patients.html` — role-specific entry pages linking to the shared UI
- `frontend/js/` — the browser API client
- `backend/` — Express server, authentication, API routes, and PostgreSQL services
- `database/migrations/` — versioned PostgreSQL schema migrations

The shared UI presents the COMDX-1774 Community Healthcare Network System branding, the five amendment branches, branch services, and separate navigation for Health Academy content, opportunities, media placeholders, FAQs, Customer Care, and a searchable calendar. Content marked as coming soon is intentionally shown as pending until the corresponding external assets or partner data are supplied.

Sign in or register before accessing the portal. The sidebar stays visible and fixed as the page scrolls, including on mobile screens. Choose Explore, My care, Community & learning, or Help & support to expand its compact tabs; opening another category closes the previous one. Cards and appointment forms adapt to the available content width. Select a home benefit, service, package, pharmacy item, or calendar card to see its available details; booking and redemption actions remain on the cards. The calendar currently contains illustrative events, not confirmed schedules; the genealogy view shows only direct referrals currently available to the patient account. No Discord server is connected.

## View the interface

To preview the interface without PostgreSQL, run:

```powershell
npm.cmd run preview
```

Then open `http://localhost:4173`. Use the **Test role switch** buttons on the sign-in screen or sidebar to switch among fictional Patient, Clinic Staff, and Admin accounts. Alternatively, sign in with `patient@example.test`, `staff@example.test`, or `admin@example.test` and the fictional preview password `preview-only`. Choose the patient in the staff inbox, and use **Refresh** to see messages sent from another session. The preview stores messages only in memory and erases them when stopped; never enter real patient information. Registration, real accounts, database-backed records, and administrative actions require the full app below.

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

The seed command creates demo patient, staff, and admin accounts using `SEED_DEMO_PASSWORD`. Sign in with the seeded account's email and that password.

For local testing only, set `ENABLE_DEMO_AUTH=true` in `.env` to show the role-switch buttons for seeded accounts. This allows anyone with access to the server to switch roles without a password; never expose it publicly. The shortcuts and endpoint are disabled when `NODE_ENV=production` regardless of this setting.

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

To run the local web app against Supabase, use `node --env-file=.env.supabase backend/server.js`.

## Deploy a separate public demo on Render

The public demo is a separate preview server with fictional data and password-free Patient, Clinic Staff, and Admin switches. It does not use PostgreSQL, cannot perform database-backed actions, and disables message sending. Sessions disappear on restart. Never enter real personal or patient information.

To deploy only the public demo, push the code to GitHub, create a **Web Service** in the Render Dashboard, and connect this repository. Choose Node, set the build command to `npm ci` and the start command to `npm run preview`. Set `NODE_ENV=production` and `PUBLIC_DEMO=true` in the service's environment. Do **not** add `DATABASE_URL` or connect the service to a database. Render supplies `PORT` and HTTPS; the public demo requires HTTPS for session cookies. Deploy and share this service's Render URL.

Alternatively, the root `render.yaml` includes `comdx-public-demo` alongside the database-backed service for a Render Blueprint. Review Blueprint changes before applying them: it also defines the full service described below. The preview refuses to start if `DATABASE_URL` is present. The database-backed application's role-switch endpoint remains disabled in production, even when `PUBLIC_DEMO` is set.

## Deploy the full app on Render

The root `render.yaml` also defines a free database-backed Node web service in Singapore. When using a Blueprint, provide `DATABASE_URL` using the Supabase PostgreSQL session-pooler URI for `comdx-community-diagnostics` only.

After the service is created, open **Environment → Secret Files**, add a file named `supabase-ca.crt`, and paste in the contents of the Supabase root certificate. The service reads it from `/etc/secrets/supabase-ca.crt`. Save the change and redeploy. The start command applies pending migrations in the isolated `comdx` schema before starting the app; it does not seed additional demo records.

Render generates `SESSION_SECRET`. Share the Render service URL, not a GitHub Pages URL, to let people use the full app. This demo contains health-related features: use synthetic data only until privacy, security, and regulatory requirements for real patient data have been addressed.

## Verification

Run the automated checks with `npm.cmd test`. The server also exposes `GET /api/health` to verify its PostgreSQL connection.
