// End-to-end checks: starts the real server against a throwaway schema and drives it over HTTP.
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";
import pg from "pg";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));
const password = `Test-${randomUUID()}`;
const png = extra => ({
  name: "receipt.png",
  dataUrl: `data:image/png;base64,${Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from(extra)]).toString("base64")}`
});

const freePort = () => new Promise(resolve => {
  const probe = net.createServer();
  probe.listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

test("manual payments, branch scope, and admin rules work end to end", {
  skip: !process.env.TEST_DATABASE_URL, timeout: 120_000
}, async t => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol) &&
    ["127.0.0.1", "[::1]"].includes(url.hostname) && url.pathname === "/comdx_reset_test" && !url.search && !url.hash,
    "Integration tests require a numeric loopback URL for comdx_reset_test without connection options.");
  const schema = `flow_test_${randomUUID().replaceAll("-", "")}`;
  const database = new pg.Pool({ connectionString: url.href });
  const port = await freePort();
  const env = {
    ...process.env,
    DOTENV_CONFIG_PATH: "none", NODE_ENV: "development", ENABLE_DEMO_AUTH: "false",
    DATABASE_URL: url.href, PGSSL: "false", PG_SCHEMA: schema, PORT: String(port),
    SESSION_SECRET: "test-only-session-secret-long-enough-000", SEED_DEMO_PASSWORD: password,
    MAIN_ADMIN_EMAIL: "owner@example.test", MAIN_ADMIN_NAME: "Owner", MAIN_ADMIN_USERNAME: "owner",
    MAIN_ADMIN_BRANCH: "baguio", SMTP_HOST: "", SMTP_FROM: "", BREVO_API_KEY: "", APP_BASE_URL: ""
  };
  let server;
  let output = "";
  t.after(async () => {
    if (server && server.exitCode === null) {
      const closed = new Promise(resolve => server.once("exit", resolve));
      server.kill();
      await closed;
    }
    await database.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await database.end();
  });
  await run(process.execPath, ["backend/db/migrate.js"], { cwd: root, env });
  await run(process.execPath, ["backend/db/seed.js"], { cwd: root, env });
  server = spawn(process.execPath, ["backend/server.js"], { cwd: root, env });
  server.stdout.on("data", chunk => { output += chunk; });
  server.stderr.on("data", chunk => { output += chunk; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; !output.includes("listening"); i++) {
    assert.ok(i < 100 && server.exitCode === null, `Server did not start: ${output}`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const client = () => {
    let cookie;
    const call = async (path, method = "GET", body) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
      return response;
    };
    call.json = async (...args) => (await call(...args)).json();
    call.status = async (...args) => (await call(...args)).status;
    return call;
  };
  const signIn = async (email, secret = password) => {
    const call = client();
    assert.equal(await call.status("/api/auth/login", "POST", { email, password: secret }), 200, `sign in ${email}`);
    return call;
  };
  const anonymous = client();

  // Pages, static files and headers
  const home = await anonymous("/");
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-security-policy"), /script-src 'self'/);
  const page = await home.text();
  for (const [, asset] of page.matchAll(/(?:src|href)="(\/(?:js|css)\/[^"]+)"/g)) {
    assert.equal(await anonymous.status(asset), 200, asset);
  }
  for (const path of ["/admin.html", "/staff.html", "/patients.html"]) {
    assert.equal(await anonymous.status(path), 200, path);
  }
  assert.equal(await anonymous.status("/preview-server.js"), 404);
  assert.equal(await anonymous.status("/api/payments"), 401);
  assert.equal(await anonymous.status("/api/subscriptions", "POST", {}), 404);

  const owner = await signIn("owner@example.test");
  const account = (name, role, branchId, extra = {}) => ({
    name, email: `${name.toLowerCase().replaceAll(" ", ".")}@example.test`,
    username: name.toLowerCase().replaceAll(" ", "."), password, role, branchId, ...extra
  });

  // Two Main Admins at most; Secondary Admins are limited to their branch
  assert.equal(await owner.status("/api/admin/users", "POST", account("Developer", "admin", "baguio", { adminLevel: "main" })), 201);
  assert.equal(await owner.status("/api/admin/users", "POST", account("Third Main", "admin", "baguio", { adminLevel: "main" })), 409);
  assert.equal(await owner.status("/api/admin/users", "POST", account("Cavite Admin", "admin", "cavite", { adminLevel: "secondary" })), 201);
  assert.equal(await owner.status("/api/admin/users", "POST", account("Cavite Staff", "staff", "cavite")), 201);
  const secondary = await signIn("cavite.admin@example.test");
  const caviteStaff = await signIn("cavite.staff@example.test");
  const staff = await signIn("clara.staff@comdx.ph");
  assert.equal(await secondary.status("/api/admin/users", "POST", account("Sneaky Main", "admin", "cavite", { adminLevel: "main" })), 403);
  assert.equal(await secondary.status("/api/admin/users", "POST", account("Other Branch", "staff", "baguio")), 403);

  // Registration
  const patient = client();
  const registration = {
    name: "Maria Santos", email: "maria@example.test", username: "maria", password, phone: "09171234567", branchId: "baguio", age: 30
  };
  assert.equal(await patient.status("/api/auth/register", "POST", registration), 400, "consent required");
  assert.equal(await patient.status("/api/auth/register", "POST", { ...registration, privacyConsent: true }), 400, "guidelines required");
  assert.equal(await patient.status("/api/auth/register", "POST", { ...registration, privacyConsent: true, guidelinesAccepted: true, name: "<img src=x>" }), 400);
  assert.equal(await patient.status("/api/auth/register", "POST", { ...registration, privacyConsent: true, guidelinesAccepted: true }), 201);
  const stranger = client();
  assert.equal(await stranger.status("/api/auth/register", "POST",
    { ...registration, privacyConsent: true, guidelinesAccepted: true, email: "other@example.test", username: "other" }), 201);
  // Two people whose email addresses start the same way can both have an account.
  const twin = await owner.json("/api/admin/users", "POST", account("Maria Twin", "user", "baguio", { username: "maria", age: 30 }));
  assert.equal(twin.user.username, "maria-2");
  for (const bad of [{ date: "2027-02-31" }, { date: "2027-03-01", startTime: "99:99" }]) {
    assert.equal(await owner.status("/api/calendar-events", "POST", { branchId: "baguio", title: "Free screening", ...bad }), 400, JSON.stringify(bad));
  }

  // Payment details are set by a Main Admin only
  const tomorrow = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const booking = {
    purpose: "booking", kind: "service", serviceId: "baguio-cbc", branchId: "baguio", date: tomorrow, time: "09:00",
    method: "GCash", proof: png("booking-1")
  };
  assert.equal(await patient.status("/api/payments", "POST", booking), 503, "no payment details yet");
  assert.equal(await secondary.status("/api/payment-settings", "PUT", { ewalletNumber: "0000" }), 403);
  assert.equal(await owner.status("/api/payment-settings", "PUT", {
    ewalletName: "Test Wallet", ewalletAccountName: "Test Clinic", ewalletNumber: "TEST-ONLY", qr: png("qr")
  }), 200);
  assert.ok((await patient.json("/api/payment-settings")).settings.qrImage.startsWith("data:image/png;base64,"));

  // Booking: pending, then verified by the right branch only
  assert.equal(await patient.status("/api/payments", "POST",
    { ...booking, proof: { name: "x.png", dataUrl: `data:image/png;base64,${Buffer.from("<script>").toString("base64")}` } }), 400);
  const submitted = await patient.json("/api/payments", "POST", { ...booking, amount: 1 });
  assert.equal(submitted.payment.amount, 20, "the server sets the price");
  assert.equal(submitted.payment.appointment.status, "Pending Verification");
  assert.equal(await patient.status("/api/payments", "POST", booking), 409, "same receipt twice");
  const id = submitted.payment.id;
  const scheduled = await database.query(
    `SELECT scheduled_at FROM "${schema}".appointments WHERE id = $1`, [submitted.payment.appointment.id]
  );
  assert.equal(scheduled.rows[0].scheduled_at.toISOString(), `${tomorrow}T01:00:00.000Z`, "9 AM Manila");
  const proof = await patient(`/api/payments/${id}/proof`);
  assert.equal(proof.status, 200);
  assert.equal(proof.headers.get("content-type"), "image/png");
  assert.equal(await stranger.status(`/api/payments/${id}/proof`), 404);
  assert.equal((await stranger.json("/api/payments")).payments.length, 0);
  assert.equal(await caviteStaff.status(`/api/payments/${id}/proof`), 404);
  assert.equal((await caviteStaff.json("/api/payments")).payments.length, 0);
  assert.equal((await secondary.json("/api/payments")).payments.length, 0);
  assert.equal(await secondary.status(`/api/payments/${id}/decision`, "POST", { decision: "Approved" }), 403);
  assert.equal(await patient.status(`/api/payments/${id}/decision`, "POST", { decision: "Approved" }), 403);
  assert.equal((await staff.json("/api/payments")).payments.length, 1);
  assert.equal(await owner.status(`/api/admin/appointments/${submitted.payment.appointment.id}`, "DELETE"), 409);
  assert.equal(await staff.status(`/api/payments/${id}/decision`, "POST", { decision: "Approved" }), 204);
  assert.equal(await owner.status(`/api/payments/${id}/decision`, "POST", { decision: "Approved" }), 409);
  let me = await patient.json("/api/bootstrap");
  assert.equal(me.userState.appointments[0].status, "Confirmed");
  assert.equal(me.userState.transactions[0].amount, "₱20");
  assert.ok(me.notifications.some(item => item.title.startsWith("Payment approved")));

  // Subscription: nothing is granted until a reviewer approves
  const subscription = {
    purpose: "subscription", packageId: "pkg-annual-999", branchId: "baguio", method: "GCash", proof: png("sub-1")
  };
  const first = await patient.json("/api/payments", "POST", subscription);
  assert.equal(first.payment.amount, 999);
  assert.equal(await patient.status("/api/payments", "POST", { ...subscription, proof: png("sub-2") }), 409);
  assert.equal((await patient.json("/api/bootstrap")).sessionUser.isSubscribed, false);
  const decision = `/api/payments/${first.payment.id}/decision`;
  assert.equal(await staff.status(decision, "POST", { decision: "Rejected" }), 400, "reason required");
  assert.equal(await staff.status(decision, "POST", { decision: "Rejected", reason: "Amount not received" }), 204);
  me = await patient.json("/api/bootstrap");
  assert.equal(me.sessionUser.isSubscribed, false);
  assert.equal(me.sessionUser.points, 0);
  const second = await patient.json("/api/payments", "POST", subscription);
  assert.equal(await owner.status(`/api/payments/${second.payment.id}/decision`, "POST", { decision: "Approved" }), 204);
  me = await patient.json("/api/bootstrap");
  assert.equal(me.sessionUser.isSubscribed, true);
  assert.equal(me.sessionUser.points, 0, "subscribing gives no bonus points");
  assert.equal(me.userState.subscription.totalCheckups, undefined);

  // Free check-ups are not part of either Health Pass
  assert.equal(await patient.status("/api/payments", "POST", {
    purpose: "booking", kind: "checkup", department: "General Medicine Check-up", date: tomorrow,
    method: "Clinic Over-the-Counter", proof: png("checkup-1")
  }), 400);

  // A patient under 18 cannot sign in until an admin approves the consent form
  const teen = client();
  const minor = { ...registration, name: "Teen Patient", email: "teen@example.test", username: "teen", age: 15, privacyConsent: true, guidelinesAccepted: true };
  assert.equal(await teen.status("/api/auth/register", "POST", minor), 400, "guardian required");
  const guardian = { name: "Ana Parent", relationship: "Mother", phone: "09170000000", consentForm: png("consent") };
  const applied = await teen.json("/api/auth/register", "POST", { ...minor, guardian });
  assert.equal(applied.pendingApproval, true);
  const credentials = { email: minor.email, password };
  assert.equal(await teen.status("/api/auth/login", "POST", credentials), 403);
  assert.equal((await teen.json("/api/bootstrap")).sessionUser, null);
  assert.equal(await patient.status("/api/admin/minor-consents"), 403);
  assert.equal(await staff.status("/api/admin/minor-consents"), 403);
  assert.equal((await secondary.json("/api/admin/minor-consents")).requests.length, 0, "other branch");
  let waiting = (await owner.json("/api/admin/minor-consents")).requests;
  assert.equal(waiting.length, 1);
  const review = `/api/admin/minor-consents/${waiting[0].id}`;
  assert.equal((await owner(`${review}/file`)).status, 200);
  assert.equal(await secondary.status(`${review}/file`), 404);
  assert.equal(await secondary.status(`${review}/decision`, "POST", { decision: "Approved" }), 404);
  assert.equal(await owner.status(`${review}/decision`, "POST", { decision: "Rejected" }), 400, "reason required");
  assert.equal(await owner.status(`/api/admin/users/${waiting[0].id}/reactivate`, "POST"), 404, "only a review activates");
  const rejected = await owner.json(`${review}/decision`, "POST", { decision: "Rejected", reason: "Form is not signed" });
  assert.deepEqual(rejected, { status: "Rejected", emailSent: false });
  const refused = await teen("/api/auth/login", "POST", credentials);
  assert.equal(refused.status, 403);
  // Registering again replaces the rejected request
  await teen.json("/api/auth/register", "POST", { ...minor, guardian });
  waiting = (await owner.json("/api/admin/minor-consents")).requests;
  assert.equal(waiting.length, 1);
  assert.equal(await owner.status(`/api/admin/minor-consents/${waiting[0].id}/decision`, "POST", { decision: "Approved" }), 200);
  assert.equal(await teen.status("/api/auth/login", "POST", credentials), 200);

  // Genealogy: subscribers see the codes below them; non-subscribers can neither list nor redeem
  const join = async (name, email, referralCode) => {
    const member = client();
    const result = await member.json("/api/auth/register", "POST", {
      ...registration, name, email, username: email.split("@")[0], referralCode, privacyConsent: true, guidelinesAccepted: true
    });
    return { member, code: result.user.referralCode };
  };
  const child = await join("Ana Child", "child@example.test", me.sessionUser.referralCode);
  const grandchild = await join("Ben Grandchild", "grandchild@example.test", child.code);
  const tree = await patient.json("/api/genealogy");
  assert.deepEqual(tree.direct.map(row => [row.name, row.code]), [["Ana Child", child.code]]);
  assert.deepEqual(tree.indirect, [{ code: grandchild.code, via: child.code, level: 2 }]);
  assert.equal(await child.member.status("/api/genealogy"), 403);
  assert.equal(await staff.status("/api/genealogy"), 403);
  assert.equal(await anonymous.status("/api/genealogy"), 403);
  assert.equal(await child.member.status("/api/rewards/service-claims", "POST", { serviceId: "bleeding-platelet", branchId: "baguio" }), 403);

  // Referral points arrive when the referred person's pass is activated, and only once
  const points = async who => (await who.json("/api/bootstrap")).sessionUser.points;
  const pass = (who, reference) => who("/api/payments", "POST", {
    purpose: "subscription", packageId: "pkg-premium-4999", branchId: "baguio", method: "GCash", proof: png(reference)
  });
  const before = await points(patient);
  assert.equal((await pass(child.member, "child-pass")).status, 201);
  const childPayment = (await owner.json("/api/payments")).payments.find(item => item.patientEmail === "child@example.test");
  assert.equal(await points(patient), before, "nothing is paid before the pass is approved");
  assert.equal(await owner.status(`/api/payments/${childPayment.id}/decision`, "POST", { decision: "Approved" }), 204);
  assert.equal(await points(patient), before + 600);

  // Upgrade: a Basic member may move to Premium at full price, keeping points, for a new 365 days
  await database.query(`UPDATE ${schema}.users SET points = 300, package_id = 'pkg-annual-999' WHERE email = 'child@example.test'`);
  const upgrade = await pass(child.member, "child-upgrade");
  assert.equal(upgrade.status, 201);
  assert.equal((await upgrade.json()).payment.amount, 4999);
  const upgradePayment = (await owner.json("/api/payments")).payments.find(item => item.patientEmail === "child@example.test" && item.status === "Pending");
  assert.equal(await owner.status(`/api/payments/${upgradePayment.id}/decision`, "POST", { decision: "Approved" }), 204);
  const upgraded = (await child.member.json("/api/bootstrap")).sessionUser;
  assert.deepEqual([upgraded.packageId, upgraded.points], ["pkg-premium-4999", 300]);

  // Products are paid first; verification sends the patient a message
  const order = { purpose: "product", productName: "Allopurinol 100mg", quantity: 10, branchId: "baguio", method: "GCash" };
  for (const bad of [{ quantity: 0 }, { quantity: 1.5 }, { productName: "Lactating Set" }]) {
    assert.equal(await child.member.status("/api/payments", "POST", { ...order, ...bad, proof: png(JSON.stringify(bad)) }), 400);
  }
  const bought = await child.member.json("/api/payments", "POST", { ...order, proof: png("product-1") });
  assert.equal(bought.payment.amount, 27.5);
  assert.equal(await staff.status(`/api/payments/${bought.payment.id}/decision`, "POST", { decision: "Approved" }), 204);
  const inbox = (await child.member.json("/api/messages?branchId=baguio")).messages;
  assert.match(inbox.at(-1).body, /Allopurinol 100mg × 10 is verified/);

  // Members are told once, 7 days before their pass ends
  await database.query(`UPDATE ${schema}.users SET subscription_expires_at = now() + interval '6 days' WHERE email = 'child@example.test'`);
  const reminders = async () => (await child.member.json("/api/bootstrap")).notifications.filter(item => /about to expire/.test(item.title));
  assert.equal((await reminders()).length, 1);
  assert.equal((await reminders()).length, 1, "each expiry is announced once");

  // 365-day lock-in: an active pass cannot be bought again
  const again = await pass(child.member, "child-again");
  assert.equal(again.status, 409);
  assert.match((await again.json()).error, /active until/);

  // Every service in the price list can be booked, at the subscriber price for subscribers
  const listed = await child.member.json("/api/payments", "POST", {
    purpose: "booking", kind: "service", serviceId: "catalog:routine:creatinine", branchId: "cavite",
    date: tomorrow, time: "09:00", method: "GCash", proof: png("listed-service")
  });
  assert.match(listed.payment.appointment.fee, /^₱82\.50 at clinic/);
  assert.equal(await child.member.status("/api/payments", "POST", {
    purpose: "booking", kind: "service", serviceId: "catalog:routine:not-real", branchId: "cavite",
    date: tomorrow, time: "09:00", method: "GCash", proof: png("unknown-service")
  }), 404);

  // Unredeemed points are forfeited when the pass expires
  await database.query(`UPDATE ${schema}.users SET points = 900, subscription_expires_at = now() - interval '1 day' WHERE email = 'child@example.test'`);
  assert.equal(await points(child.member), 0);

  // Profile: changing the email needs the current password
  const profile = { name: "Maria Santos", username: "maria", email: "maria.new@example.test", age: null };
  assert.equal(await patient.status("/api/state/me", "PUT", { user: profile }), 403);
  assert.equal(await patient.status("/api/state/me", "PUT", { user: { ...profile, currentPassword: password } }), 200);

  // Announcements are filtered by audience and concurrent admin edits are refused
  const adminState = (await owner.json("/api/bootstrap")).adminState;
  const announcement = (audience, extra = {}) => ({ id: `ann-${audience}`, title: audience, message: "Hello", audience, ...extra });
  adminState.announcements = [
    announcement("All Users", { attachment: { name: "info.txt", dataUrl: `data:text/plain;base64,${Buffer.from("info").toString("base64")}` } }),
    announcement("Clinic Staff")
  ];
  adminState.broadcastNotifications = adminState.announcements.map(item => ({ ...item, createdAt: new Date().toISOString() }));
  const version = adminState.version;
  const saved = await owner("/api/state/admin", "PUT", { state: adminState, version });
  assert.equal(saved.status, 200, output);
  assert.equal(await owner.status("/api/state/admin", "PUT", { state: adminState, version }), 409);
  assert.equal(await secondary.status("/api/state/admin", "PUT", { state: adminState, version }), 403);
  const publicState = (await anonymous.json("/api/bootstrap")).publicState;
  assert.deepEqual(publicState.announcements.map(item => item.audience), ["All Users"]);
  assert.equal((await staff.json("/api/bootstrap")).publicState.announcements.length, 2);
  const attachment = publicState.announcements[0].attachment;
  assert.equal(attachment.dataUrl, undefined);
  assert.equal(await anonymous.status(attachment.url), 401);
  const download = await patient(attachment.url);
  assert.match(download.headers.get("content-disposition"), /^attachment/);
  assert.equal(await download.text(), "info");

  // An admin save keeps each pass on sale, sent the way the website sends it: passes listed by branch
  const passLinks = async () => (await database.query(
    `SELECT branch_id || ':' || package_id AS link FROM "${schema}".branch_packages ORDER BY 1`)).rows.map(row => row.link);
  const linksBefore = await passLinks();
  assert.ok(linksBefore.some(link => link.endsWith(":pkg-annual-999")));
  const boot = await owner.json("/api/bootstrap");
  const packageBranches = {};
  for (const pkg of boot.catalog.packages) {
    for (const branchId of pkg.branchIds) (packageBranches[branchId] ||= []).push(pkg.id);
  }
  assert.equal(await owner.status("/api/state/admin", "PUT",
    { state: { ...boot.adminState, packages: boot.catalog.packages, packageBranches }, version: boot.adminState.version }), 200, output);
  assert.deepEqual(await passLinks(), linksBefore);

  // Deactivation signs the account out; reactivation restores it
  const users = (await owner.json("/api/bootstrap")).adminState.managedUsers;
  const staffId = users.find(user => user.email === "cavite.staff@example.test").id;
  assert.equal(await secondary.status(`/api/admin/users/${staffId}`, "DELETE"), 403);
  assert.equal(await owner.status(`/api/admin/users/${staffId}`, "DELETE"), 204);
  assert.equal(await caviteStaff.status("/api/payments"), 401);
  assert.equal(await client().status("/api/auth/login", "POST", { email: "cavite.staff@example.test", password }), 403);
  assert.equal(await owner.status(`/api/admin/users/${staffId}/reactivate`, "POST"), 204);
  await signIn("cavite.staff@example.test");

  const cavite = await signIn("cavite.staff@example.test");
  // Result forms and certificates: the clinic files them, only the patient and that branch can open them
  const patientId = (await patient.json("/api/bootstrap")).sessionUser.id;
  const document = { patientId, kind: "Medical certificate", title: "Fit to work", file: png("certificate") };
  assert.equal(await patient.status("/api/medical-documents", "POST", document), 403);
  assert.equal(await staff.status("/api/medical-documents", "POST", { ...document, kind: "Other" }), 400);
  assert.equal(await staff.status("/api/medical-documents", "POST", { ...document, title: "<b>x</b>" }), 400);
  assert.equal(await staff.status("/api/medical-documents", "POST",
    { ...document, file: { name: "x.pdf", dataUrl: `data:application/pdf;base64,${Buffer.from("<script>").toString("base64")}` } }), 400);
  assert.equal(await cavite.status("/api/medical-documents", "POST", document), 404, "not a Cavite patient");
  const filed = await staff.json("/api/medical-documents", "POST", document);
  const file = `/api/medical-documents/${filed.id}/file`;
  const certificate = await patient(file);
  assert.equal(certificate.status, 200);
  assert.match(certificate.headers.get("content-disposition"), /^attachment/);
  assert.equal((await patient.json("/api/medical-documents")).documents[0].title, "Fit to work");
  assert.equal((await stranger.json(`/api/medical-documents?patientId=${patientId}`)).documents.length, 0, "patients only see their own");
  assert.equal(await stranger.status(file), 404);
  assert.equal(await cavite.status(file), 404);
  assert.equal(await cavite.status(`/api/medical-documents?patientId=${patientId}`), 404);
  assert.equal(await anonymous.status(file), 401);
  assert.equal((await staff.json(`/api/medical-documents?patientId=${patientId}`)).documents.length, 1);
  assert.ok((await patient.json("/api/bootstrap")).notifications.some(item => item.title === "New medical certificate: Fit to work"));
  assert.equal(await patient.status(`/api/medical-documents/${filed.id}`, "DELETE"), 403);
  assert.equal(await cavite.status(`/api/medical-documents/${filed.id}`, "DELETE"), 404);
  assert.equal(await staff.status(`/api/medical-documents/${filed.id}`, "DELETE"), 204);
  assert.equal(await patient.status(file), 404);
  assert.equal((await patient.json("/api/medical-documents")).documents.length, 0);

  // More than one payment account
  const details = { ewalletName: "Test Wallet", ewalletAccountName: "Test Clinic", ewalletNumber: "TEST-ONLY" };
  const extra = { kind: "bank", name: "Test Bank", accountName: "Test Clinic", number: "TEST-BANK-2", accountType: "Savings" };
  assert.equal(await owner.status("/api/payment-settings", "PUT", { ...details, accounts: [{ name: "No number" }] }), 400);
  assert.equal(await owner.status("/api/payment-settings", "PUT", { ...details, accounts: Array(11).fill(extra) }), 400);
  assert.equal(await secondary.status("/api/payment-settings", "PUT", { ...details, accounts: [extra] }), 403);
  assert.equal(await owner.status("/api/payment-settings", "PUT", { ...details, accounts: [extra] }), 200);
  assert.deepEqual((await patient.json("/api/payment-settings")).settings.accounts, [extra]);
  assert.equal(await owner.status("/api/payment-settings", "PUT", details), 200);
  assert.equal((await patient.json("/api/payment-settings")).settings.accounts.length, 1, "left out means unchanged");

  // Deleted items are archived with who removed them; catalog saves are not mistaken for deletions
  const archive = async q => (await owner.json(`/api/records/archive?q=${q}`)).rows;
  assert.equal((await archive("services")).length, 0, "re-saved services are not deletions");
  assert.equal((await archive("packages")).length, 0);
  const latest = (await owner.json("/api/bootstrap")).adminState;
  const removedService = latest.branchServices.baguio.shift();
  latest.announcements = latest.announcements.filter(item => item.id !== "ann-Clinic Staff");
  latest.broadcastNotifications = latest.broadcastNotifications.filter(item => item.id !== "ann-Clinic Staff");
  assert.equal(await owner.status("/api/state/admin", "PUT", { state: latest, version: latest.version }), 200, output);
  const removed = await archive("");
  assert.deepEqual(removed.map(row => row.title).sort(),
    ["announcements: Clinic Staff", "notifications: Clinic Staff", `services: ${removedService.name}`, "users: Teen Patient"].sort());
  // The replaced registration was removed by the applicant signing up again, so no admin is named on it.
  assert.ok(removed.filter(row => row.title !== "users: Teen Patient").every(row => row.person.includes("owner@example.test")), "deleter is named");

  const event = await staff.json("/api/calendar-events", "POST", {
    title: "Archive me", date: "2027-03-01", startTime: "09:00", endTime: "10:00", audience: "All", location: "Lobby", topic: "Test", branchId: "baguio"
  });
  assert.equal(await staff.status(`/api/calendar-events/${event.event.id}`, "DELETE"), 204);
  const [eventRow] = await archive("Archive%20me");
  assert.match(eventRow.person, /clara\.staff@comdx\.ph/);
  assert.doesNotMatch(JSON.stringify(await archive("")), /password_hash|proof_data/);

  const history = (await owner.json("/api/records/history?q=calendar")).rows;
  assert.deepEqual(history.map(row => row.title), ["Deleted a calendar event", "Added a calendar event"]);
  assert.ok((await owner.json("/api/records/payments")).rows.length > 0);
  assert.ok((await owner.json("/api/records/transactions")).rows.length > 0);
  assert.doesNotMatch(JSON.stringify(await owner.json("/api/records/history")), new RegExp(password));
  for (const outsider of [secondary, staff, patient]) assert.equal(await outsider.status("/api/records/history"), 403);
  assert.equal(await anonymous.status("/api/records/archive"), 403);
  assert.equal(await owner.status("/api/records/nothing"), 404);

  // Repeated password guesses are blocked
  let last;
  for (let i = 0; i < 11; i++) {
    last = await client().status("/api/auth/login", "POST", { email: "victim@example.test", password: "guess-guess" });
  }
  assert.equal(last, 429);
});
