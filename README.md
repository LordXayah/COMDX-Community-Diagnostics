# COMDX Community Diagnostics

The main UI is `frontend/COMDX.html`. The Node.js/Express API persists accounts, clinic catalog data, appointments, subscriptions, pharmacy claims, notifications, and analytics in PostgreSQL.

## Project layout

- `frontend/COMDX.html` — the shared main UI
- `frontend/admin.html`, `frontend/staff.html`, `frontend/patients.html` — role-specific entry pages linking to the shared UI
- `frontend/js/` — the browser API client; `frontend/js/app/` holds the main UI scripts (data, state, controllers, rendering, payments)
- `frontend/css/app.css` — main UI styles
- `backend/` — Express server, authentication, API routes, and PostgreSQL services
- `database/migrations/` — versioned PostgreSQL schema migrations

The shared UI presents the COMDX-1774 Community Healthcare Network System branding, the five amendment branches, branch services, and separate navigation for Health Academy content, opportunities, media placeholders, FAQs, Customer Care, and a searchable calendar. Content marked as coming soon is intentionally shown as pending until the corresponding external assets or partner data are supplied.

Sign in or register before accessing the portal. The sidebar stays visible and fixed as the page scrolls, including on mobile screens. Choose Explore, My care, Community & learning, or Help & support to expand its compact tabs; opening another category closes the previous one. Cards and appointment forms adapt to the available content width. Select a home benefit, service, package, pharmacy item, or calendar card to see its available details; booking and redemption actions remain on the cards. The calendar currently contains illustrative events, not confirmed schedules; the genealogy view shows only direct referrals currently available to the patient account. No Discord server is connected.

The Health Pass and booking panels appear side by side when there is enough space and stack on narrower screens for readability.

Under **My care → Profile**, saving any change requires the current password. Patients can also change their password there by entering the current one; this signs out their other devices. Use the minus and plus buttons to adjust display zoom from 25% to 100%; select the percentage to reset to 100%. Zoom controls are also available on the sign-in screen. The setting is saved in this browser. If display zoom is unavailable, use your browser's zoom controls instead. The full selected clinic branch name wraps when needed, and the footer stays at the bottom of the screen.

The portal interface is available in English only. Previously saved language preferences no longer change the interface.

The home page summarizes the amendment's 365 Days of Care benefits under **See details**. **Service** and **Partners and Providers** contain an expandable reference catalog of the amendment's tests, procedures, prices and provider categories. Routine and special subscriber prices are calculated from their listed discounts; other subscriber prices are shown as supplied. Radiology is marked unavailable. These reference prices and benefits are also the prices used when a listed service is booked from **Health Services**; they do not change subscription logic, and the database-backed package catalog may differ. Confirm availability, fees and benefits with the branch. To maintain the reference catalog, update `frontend/js/service-provider-catalog.js`.

During registration, a patient may enter another patient's `COMDX-` referral code; it cannot be added or changed later. The code must exist. The referrer receives 600 CD points once, when the referred person first gets a Basic (₱999) or Premium (₱4,999) Health Care Pass approved; a referrer whose own pass is not active at that moment receives none. A pass cannot be bought again until its 365 days end, but a Basic member may upgrade to Premium at any time by paying the full ₱4,999, which starts a new 365 days and keeps their points. Unredeemed points are forfeited when a pass expires; members are told 7 days before, in the app and by email when email is set up. The rewards page shows the account's code and service rewards in three columns, including on mobile; text and controls follow the display zoom setting. Service requests reserve the published CD points and require staff approval; rejection refunds them. Staff must confirm availability and arrange the service with the patient. Products for cash purchase are listed in `frontend/js/product-catalog.js` (AVAIL NOW takes a quantity and proof of payment; staff verify it under Payments, and the patient then gets a message); North Juicery is kept in `backend/data/north-juicery.json` and is not shown. Product rewards with CD points are not available yet, but staff can still process older pending claims. Service reward names and point costs are maintained in `frontend/js/reward-services.json`. The messaging preview displays the catalog but registration and reward claims require the full database-backed app.

In Notifications, tap an update to expand it and double tap it to mark it as read. The expanded view also includes a Mark as read button. Read status is saved per account in the full app and per session in the preview.

## View the interface

To preview the interface without PostgreSQL, run:

```powershell
npm.cmd run preview
```

Then open `http://localhost:4173`. Use the **Test role switch** buttons on the sign-in screen or sidebar to switch among fictional Patient, Clinic Staff, and Admin accounts. Alternatively, sign in with `patient@example.test`, `staff@example.test`, or `admin@example.test` and the fictional preview password `preview-only`. Choose the patient in the staff inbox, and use **Refresh** to see messages sent from another session. The preview stores messages only in memory and erases them when stopped; never enter real patient information. Registration, real accounts, database-backed records, and administrative actions require the full app below.

## Local setup

1. Install Node.js 20.6 or newer and PostgreSQL 14 or newer.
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

## Manual payments

No payment gateway is connected. Patients pay by e-wallet, bank transfer or over the counter, then upload proof (PNG, JPG or PDF, up to 2 MB).

- **Booking:** every booking, including a free check-up, carries a ₱20 booking fee (`BOOKING_FEE` in `backend/routes/payments.js`). The appointment shows **Pending Verification** until staff approve it. A free check-up credit is used only on approval.
- **Subscription:** the plan starts only after approval. Renewing early adds a year to the current expiry and keeps unused check-ups.
- **Who verifies:** staff and Secondary Admins for their own branch, Main Admins for all branches, under **Verify payments**. Rejection needs a reason, which the patient sees.
- **Payment details:** a Main Admin enters the QR code and account details at the bottom of **Verify payments**. Until then only over-the-counter payment is offered.

Always confirm the money arrived in your own e-wallet or bank records before approving. A screenshot alone can be faked.

## Administrators

- **Main Admin:** all branches. At most two active accounts (developer and owner).
- **Secondary Admin:** one branch only.

Main Admins can deactivate and reactivate any other account. To create a Main Admin on a real database without demo data, set `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` and optionally `ADMIN_BRANCH` in the environment, run `npm run admin:create`, then clear the password variable. `npm run db:seed` is for development only and refuses to run with `NODE_ENV=production`.

## Password recovery

Select **Forgot password?** on the sign-in screen, and enter the email used to sign up. A 6-digit code is emailed to it. Enter the code with a new password. A code expires after 10 minutes, works once, allows 5 wrong guesses, and is replaced by any newer code. A successful reset signs out existing sessions. Requests are rate-limited and give the same response for existing and nonexistent accounts.

## Patients under 18

When email is configured, sign-up first emails a 6-digit code to the address entered, and the account is created only after that code is typed in. A code expires after 10 minutes and allows 5 wrong guesses. Without email settings, sign-up works without a code. Changing the email address later in the profile is not verified.

Sign-up asks for the patient's age. Under 18, it also asks for a parent or guardian's name, relationship, phone number and signed consent form (PNG, JPG or PDF, up to 2 MB). The account cannot sign in until an admin approves it under **Minor approvals** (Main Admins see all branches; Secondary Admins see their own). The patient is emailed the decision. A rejection needs a reason, and the patient can register again.

## Email setup

Password reset and decision emails work only when configured. Keep keys in the ignored `.env` file locally or in Render's Environment settings; never commit them.

- **Sender:** set `SMTP_FROM` to a sender address your provider approved, plus either `BREVO_API_KEY` (sends over HTTPS) or `SMTP_HOST`, `SMTP_PORT` (`465` or `587`), `SMTP_USER` and `SMTP_PASSWORD`. Render's free plan blocks SMTP ports, so use Brevo or a paid instance there.
- **Sign-in link in decision emails:** set `APP_BASE_URL` to the app's public address.

Run `npm.cmd run db:migrate` before using this version (migrations 011 and 012). Render's start command does this automatically. The isolated preview cannot send codes.

## Staff operations and messages

Staff and administrators can search patients by name and see only their name and current subscription in the patient directory. Staff and Secondary Admins see appointments for their own branch; Main Admins see all branches. Administrators can change an appointment's date, time, or status, or delete it; these changes also update the patient's appointment list. Deleting or cancelling an appointment does not automatically refund a free check-up credit or alter existing medical records.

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

## Styling

The pages use a prebuilt Tailwind stylesheet, `frontend/css/tailwind.css`, with settings in `tailwind.config.js`. After adding or changing class names, run `npm run css` and commit the result; a test fails if it is out of date.

## Verification

Run the automated checks with `npm.cmd test`. PostgreSQL integration tests are skipped unless `TEST_DATABASE_URL` points to a dedicated database named `comdx_reset_test` using a numeric loopback address (`127.0.0.1` or `::1`) and no connection options; they create and remove temporary schemas in that database. Never point `TEST_DATABASE_URL` at real data. The server also exposes `GET /api/health` to verify its PostgreSQL connection.

## Backups, history and archive

Run `npm run db:backup` to save a copy of the database to `backups/`. It uses `DATABASE_URL` from `.env` and needs `pg_dump` (same or newer version than the server; set `PG_DUMP` if it is not found). The file holds personal and health data: keep it private and never commit it. Back up before every deployment.

To read the data, run `npm run db:excel` instead: it makes a backup and an Excel copy of it (one sheet per table, without passwords or uploaded files). The Excel file also holds personal and health data.

To restore into an empty database:

```
pg_restore --no-owner --no-privileges -d "postgresql://USER@HOST:5432/DATABASE" backups/FILE.dump
```

Main Admins have a **History & archive** page with account activity, payment requests, transactions and deleted records. Deleted records are captured by database triggers (migration 009), from the date that migration is applied.
