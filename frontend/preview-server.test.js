import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { createPreviewApp } from "./preview-server.js";
import { demoAuthEnabled } from "../backend/demo-auth.js";

function createCardDetailContext() {
  const html = readFileSync(new URL("./COMDX.html", import.meta.url), "utf8");
  const script = html.match(/<script>\s*(const CommunityCalendar = \[[\s\S]*?)<\/script>/);
  assert.ok(script, "application script must exist");
  const dialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  const title = { textContent: "" };
  const body = { innerHTML: "", children: [], appendChild(child) { this.children.push(child); } };
  const document = {
    getElementById(id) {
      return { cardDetailDialog: dialog, cardDetailTitle: title, cardDetailBody: body }[id];
    },
    createElement() {
      return { addEventListener(_type, listener) { this.click = listener; } };
    }
  };
  const window = { addEventListener() {} };
  const context = vm.createContext({ window, document, console });
  vm.runInContext(readFileSync(new URL("./js/service-provider-catalog.js", import.meta.url), "utf8"), context);
  vm.runInContext(script[1], context);
  return { context, window, dialog, title, body };
}

test("service provider pages show categorized prices and unavailable radiology", () => {
  const { context } = createCardDetailContext();
  const info = { innerHTML: "" };
  context.document.getElementById = id => id === "infoContent" ? info : null;
  for (const page of ["service", "partners"]) {
    vm.runInContext(`AppState.currentView = "${page}"; UIRenderer.renderInfo();`, context);
    assert.match(info.innerHTML, /Routine individual tests/);
    assert.match(info.innerHTML, /Special individual tests/);
    assert.match(info.innerHTML, /Creatinine<\/span>\s*<span[^>]*>Regular ₱165\.00 · Subscriber ₱82\.50/);
    assert.match(info.innerHTML, /Acid Phosphatase-Total<\/span>\s*<span[^>]*>Regular ₱300\.00 · Subscriber ₱210\.00/);
    assert.match(info.innerHTML, /Full package/i);
    assert.match(info.innerHTML, /Radiology procedures<\/h4><p[^>]*>Not yet available/);
    assert.match(info.innerHTML, /Service partner and provider categories/);
    assert.match(info.innerHTML, /Medical doctor/);
    assert.doesNotMatch(info.innerHTML, /<a\b/i);
  }
});

test("provider catalog renders item names safely", () => {
  const { context } = createCardDetailContext();
  const info = { innerHTML: "" };
  context.document.getElementById = () => info;
  vm.runInContext(`
    AppState.currentView = "partners";
    ServiceProviderCatalog.routine[0].name = "<script>unsafe</script>";
    UIRenderer.renderInfo();
  `, context);
  assert.match(info.innerHTML, /&lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.doesNotMatch(info.innerHTML, /<script>unsafe<\/script>/);
});

test("rewards show service redemptions first and products as unavailable", () => {
  const { context } = createCardDetailContext();
  const container = { innerHTML: "" };
  context.document.getElementById = id => id === "referralsContent" ? container : null;
  vm.runInContext(`
    AppState.session = { role: "user", user: { email: "patient@example.test", points: 200, referralCode: "COMDX-TEST" } };
    AppState.rewardServices = [{ id: "test", name: "Blood test", pointsCost: 150 }];
    AppState.rewardServicesLoaded = true;
    AppState.redemptionQueue = [{ patientEmail: "old@example.test", claimCode: "SVC-TEST", status: "Pending", itemName: "Blood test", pointsCost: 150, branchName: "Baguio", remarks: "Pending" }];
    UIRenderer.renderReferralsAndPharmacy();
  `, context);
  assert.match(container.innerHTML, /Blood test/);
  assert.match(container.innerHTML, /150 CD points/);
  assert.match(container.innerHTML, /SVC-TEST/);
  assert.doesNotMatch(container.innerHTML, /Simulate Direct Referral/);
  vm.runInContext(`UIRenderer.setRewardCategory("products");`, context);
  assert.match(container.innerHTML, /Product rewards are not available yet/);
  assert.doesNotMatch(container.innerHTML, /PharmacyController\.redeemService/);
  vm.runInContext(`AppState.rewardServicesLoaded = false; UIRenderer.setRewardCategory("services");`, context);
  assert.match(container.innerHTML, /Service rewards could not be loaded/);
});

test("service card details show the selected branch and retain the booking action", () => {
  const { context, window, dialog, title, body } = createCardDetailContext();
  vm.runInContext(`
    AppState.selectedBranch = "baguio";
    ServiceController.openBooking = id => { window.bookedService = id; };
    UIRenderer.openCardDetails("service", BranchData.baguio.services[0].id);
  `, context);
  assert.equal(dialog.open, true);
  assert.ok(title.textContent);
  assert.match(body.innerHTML, /Baguio City/);
  assert.match(body.innerHTML, /Sample price:/);
  body.children[0].click();
  assert.equal(dialog.open, false);
  assert.equal(window.bookedService, vm.runInContext("BranchData.baguio.services[0].id", context));
});

test("package details include every inclusion, pricing, and escaped catalog content", () => {
  const { context, body } = createCardDetailContext();
  vm.runInContext(`
    AppState.selectedBranch = "baguio";
    AppState.session = { role: "user", user: { isSubscribed: true } };
    const pkg = CatalogData.packages.find(item => item.id === "pkg-diag-2400");
    pkg.description = "<script>unsafe</script>";
    UIRenderer.openCardDetails("package", pkg.id);
  `, context);
  assert.match(body.innerHTML, /₱1,200/);
  assert.match(body.innerHTML, /₱2,400/);
  assert.match(body.innerHTML, /&lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.doesNotMatch(body.innerHTML, /<script>/);
  const inclusions = vm.runInContext("CatalogData.packages.find(item => item.id === 'pkg-diag-2400').inclusions", context);
  assert.equal((body.innerHTML.match(/<li>/g) || []).length, inclusions.length);
});

test("calendar details identify sample events and unavailable branch items show an error", () => {
  const { context, window, dialog, body } = createCardDetailContext();
  vm.runInContext(`
    AppState.selectedBranch = "baguio";
    UIRenderer.openCardDetails("event", "0");
  `, context);
  assert.match(body.innerHTML, /not a confirmed event/);
  assert.match(body.innerHTML, /Preventive care and basic diagnostics/);
  dialog.close();
  vm.runInContext(`
    UIRenderer.showToast = (message, type) => { window.notice = { message, type }; };
    UIRenderer.openCardDetails("service", "unavailable-service");
  `, context);
  assert.equal(dialog.open, false);
  assert.equal(window.notice.type, "error");
});

test("navigation requires a signed-in session", () => {
  const { context } = createCardDetailContext();
  vm.runInContext(`
    window.scrollTo = () => {};
    document.querySelector = () => null;
    UIRenderer.renderAll = () => {};
    UIRenderer.navigateTo("services");
  `, context);
  assert.equal(vm.runInContext("AppState.currentView", context), "auth");
  vm.runInContext(`
    AppState.session = { role: "user", user: { name: "Patient" } };
    UIRenderer.navigateTo("services");
  `, context);
  assert.equal(vm.runInContext("AppState.currentView", context), "services");
});

test("display zoom restores, adjusts, clamps, and saves the browser preference", () => {
  const { context } = createCardDetailContext();
  const values = new Map([["comdx_display_zoom", "75"]]);
  const buttons = Object.fromEntries(["out", "reset", "in"].map(name => [
    name, { disabled: false, textContent: "", setAttribute(_name, value) { this.label = value; } }
  ]));
  const group = { querySelector(selector) { return buttons[selector.match(/"(\w+)"/)[1]]; } };
  context.document.documentElement = {
    style: { zoom: "", setProperty(name, value) { this[name] = value; } }
  };
  context.document.querySelectorAll = () => [group];
  context.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };

  vm.runInContext("DisplayZoom.init()", context);
  assert.equal(context.document.documentElement.style.zoom, "0.75");
  assert.equal(buttons.reset.textContent, "75%");
  vm.runInContext("DisplayZoom.change('out')", context);
  assert.equal(values.get("comdx_display_zoom"), "70");
  vm.runInContext("DisplayZoom.change('reset')", context);
  assert.equal(context.document.documentElement.style.zoom, "1");
  vm.runInContext("DisplayZoom.change('in')", context);
  assert.equal(buttons.reset.textContent, "100%");
  assert.equal(buttons.in.disabled, true);
  vm.runInContext("for (let i = 0; i < 20; i++) DisplayZoom.change('out')", context);
  assert.equal(buttons.reset.textContent, "25%");
  assert.equal(buttons.out.disabled, true);
  assert.equal(context.document.documentElement.style["--zoom-control-scale"], "4");
});

test("display zoom migrates a previously saved value above the new maximum", () => {
  const { context } = createCardDetailContext();
  const values = new Map([["comdx_display_zoom", "150"]]);
  context.document.documentElement = { style: { zoom: "", setProperty() {} } };
  context.document.querySelectorAll = () => [];
  context.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  vm.runInContext("DisplayZoom.init()", context);
  assert.equal(context.document.documentElement.style.zoom, "1");
  assert.equal(values.get("comdx_display_zoom"), "100");
});

test("display zoom disables controls when the browser lacks zoom support", () => {
  const { context } = createCardDetailContext();
  const buttons = Object.fromEntries(["out", "reset", "in"].map(name => [
    name, { setAttribute() {} }
  ]));
  const group = { querySelector(selector) { return buttons[selector.match(/"(\w+)"/)[1]]; } };
  context.document.documentElement = { style: {} };
  context.document.querySelectorAll = () => [group];
  vm.runInContext("DisplayZoom.init()", context);
  assert.ok(Object.values(buttons).every(button => button.disabled));
  assert.equal(buttons.reset.textContent, "Browser zoom");
  assert.match(group.title, /browser's zoom controls/);
});

test("display zoom remains usable when browser storage is unavailable", () => {
  const { context } = createCardDetailContext();
  const warnings = [];
  context.console = { warn: message => warnings.push(message) };
  context.document.documentElement = {
    style: { zoom: "", setProperty() {} }
  };
  context.document.querySelectorAll = () => [];
  context.localStorage = {
    getItem() { throw new Error("Storage blocked"); },
    setItem() { throw new Error("Storage blocked"); }
  };
  vm.runInContext("DisplayZoom.init(); DisplayZoom.change('out')", context);
  assert.equal(context.document.documentElement.style.zoom, "0.95");
  assert.deepEqual(warnings, ["Could not load display zoom:", "Could not save display zoom:"]);
});

test("header retains account details and role-specific navigation", () => {
  const { context } = createCardDetailContext();
  const area = { innerHTML: "" };
  const badge = { classList: { add() {}, remove() {} } };
  const branch = { selectedOptions: [{ textContent: "Baguio City" }] };
  const branchName = { textContent: "" };
  context.document.getElementById = id => ({ headerUserArea: area, notifBadge: badge, branchSelector: branch, branchCurrentName: branchName })[id];
  vm.runInContext("UIRenderer.getVisibleBroadcastNotifications = () => []", context);

  for (const [role, label, destination] of [
    ["user", "12 pts", "profile"],
    ["staff", "STAFF", "staff-queue"],
    ["admin", "ADMIN", "admin-analytics"]
  ]) {
    context.role = role;
    vm.runInContext(`
      AppState.session = { role, user: { name: "Alex Patient", email: "patient@example.test", points: 12 } };
      AppState.notifications = [];
      AppState.directNotifications = [];
      UIRenderer.renderHeaderSession();
    `, context);
    assert.match(area.innerHTML, /class="header-user-details text-left"/);
    assert.match(area.innerHTML, /header-user-name[^>]*>Alex</);
    assert.ok(area.innerHTML.includes(label));
    assert.ok(area.innerHTML.includes(`navigateTo('${destination}')`));
    assert.equal(branchName.textContent, "Baguio City");
  }
});

test("staff and admin can view their account information in profile", () => {
  const { context } = createCardDetailContext();
  const profile = { innerHTML: "" };
  context.document.getElementById = id => id === "profileContent" ? profile : null;
  for (const [role, label] of [["staff", "Clinic Staff"], ["admin", "Admin"]]) {
    context.role = role;
    vm.runInContext(`
      AppState.session = { role, user: { name: "<Name>", email: "worker@example.test" } };
      UIRenderer.renderProfile();
    `, context);
    assert.match(profile.innerHTML, /&lt;Name&gt;/);
    assert.match(profile.innerHTML, /worker@example\.test/);
    assert.ok(profile.innerHTML.includes(label));
    assert.doesNotMatch(profile.innerHTML, /Patient account required/);
  }
});

test("saved language preferences do not change the English interface or show language choices", () => {
  const { context } = createCardDetailContext();
  const profile = { innerHTML: "" };
  const label = { textContent: "", getAttribute: () => "loginTab" };
  context.localStorage = { getItem: key => key === "comdx_branch" ? "cavite" : "tl" };
  context.document.getElementById = id => id === "profileContent"
    ? profile
    : { classList: { toggle() {} }, disabled: false, title: "", textContent: "" };
  context.document.querySelectorAll = () => [label];
  vm.runInContext(`
    AppState.init();
    AppState.applyServerBootstrap({
      preview: true,
      sessionUser: { id: "patient", role: "user", name: "Patient", email: "patient@example.test", preferredLanguage: "tl" },
      userState: { preferredLanguage: "ceb" }
    });
    i18nController.applyTranslations();
    UIRenderer.renderProfile();
  `, context);
  assert.equal(label.textContent, "Sign In");
  assert.equal(vm.runInContext("AppState.session.user.preferredLanguage", context), "en");
  assert.equal(vm.runInContext("AppState.selectedBranch", context), "cavite");
  assert.match(profile.innerHTML, /Selected branch/);
  assert.match(profile.innerHTML, /Imus City/);
  assert.doesNotMatch(profile.innerHTML, /langSelector|Language \/ Dialect|Tagalog|Cebuano/);
});

test("notification summaries show expandable details and preserve unread state on save failure", async () => {
  const { context, window } = createCardDetailContext();
  const container = { innerHTML: "", querySelectorAll: () => [] };
  context.container = container;
  context.console = { ...console, error: (_message, error) => { window.loggedError = error; } };
  vm.runInContext(`
    document.getElementById = () => container;
    AppState.session = { role: "user", user: { id: "patient", email: "patient@example.test" } };
    AppState.notifications = [{ id: "one", title: "<Update>", message: "Full message", date: "Today", read: false }];
    AppState.directNotifications = [{ id: "private", recipientEmail: "other@example.test", read: false }];
    AppState.broadcastNotifications = [];
    UIRenderer.renderNotifications();
  `, context);
  assert.match(container.innerHTML, /notification-summary/);
  assert.match(container.innerHTML, /aria-expanded="false"/);
  assert.match(container.innerHTML, /&lt;Update&gt;/);
  assert.match(container.innerHTML, /Full message/);
  assert.doesNotMatch(container.innerHTML, /private/);
  vm.runInContext(`
    window.ComdxApi = { markNotificationsRead: async () => { throw new Error("Save failed"); } };
    UIRenderer.showToast = (message, type) => { window.notice = { message, type }; };
  `, context);
  assert.equal(await vm.runInContext("UIRenderer.markNotificationsRead(AppState.notifications)", context), false);
  assert.equal(vm.runInContext("AppState.notifications[0].read", context), false);
  assert.equal(window.notice.message, "Save failed");
  assert.equal(window.loggedError.message, "Save failed");
});

test("notification read status is restored for the signed-in account", () => {
  const { context } = createCardDetailContext();
  vm.runInContext(`
    document.getElementById = () => ({ classList: { toggle() {} }, disabled: false, title: "", textContent: "" });
    const broadcast = { id: "broadcast", title: "Update", audience: "All Users", read: true };
    AppState.applyServerBootstrap({
      preview: true, sessionUser: { id: "patient", role: "user", name: "Patient", email: "patient@example.test" },
      readNotificationIds: ["broadcast"], publicState: { broadcastNotifications: [broadcast] }
    });
  `, context);
  assert.equal(vm.runInContext("AppState.broadcastNotifications[0].read", context), true);
  vm.runInContext(`
    AppState.applyServerBootstrap({
      preview: true, sessionUser: { id: "staff", role: "staff", name: "Staff" },
      readNotificationIds: [], publicState: { broadcastNotifications: [broadcast] }
    });
  `, context);
  assert.equal(vm.runInContext("AppState.broadcastNotifications[0].read", context), false);
  assert.equal(vm.runInContext("AppState.directNotifications.length", context), 0);
});

test("full-app role switching is opt-in and unavailable in production", () => {
  const previousEnvironment = process.env.NODE_ENV;
  const previousFlag = process.env.ENABLE_DEMO_AUTH;
  try {
    process.env.NODE_ENV = "development";
    delete process.env.ENABLE_DEMO_AUTH;
    assert.equal(demoAuthEnabled(), false);
    process.env.ENABLE_DEMO_AUTH = "true";
    assert.equal(demoAuthEnabled(), true);
    process.env.NODE_ENV = "production";
    assert.equal(demoAuthEnabled(), false);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousFlag === undefined) delete process.env.ENABLE_DEMO_AUTH;
    else process.env.ENABLE_DEMO_AUTH = previousFlag;
  }
});

test("preview reports password recovery as unavailable", async t => {
  const server = createPreviewApp().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  for (const path of ["forgot-password", "reset-password"]) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/${path}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}"
    });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /unavailable in the preview/);
  }
});

test("production preview does not enable shortcuts without public demo opt-in", async t => {
  const previousEnvironment = process.env.NODE_ENV;
  const previousDemo = process.env.PUBLIC_DEMO;
  process.env.NODE_ENV = "production";
  delete process.env.PUBLIC_DEMO;
  const app = createPreviewApp();
  if (previousEnvironment === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previousEnvironment;
  if (previousDemo === undefined) delete process.env.PUBLIC_DEMO;
  else process.env.PUBLIC_DEMO = previousDemo;
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await (await fetch(`${base}/api/bootstrap`)).json()).demoAuthEnabled, false);
  assert.equal((await fetch(`${base}/api/auth/demo`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ profileType: "admin" })
  })).status, 403);
});

test("public demo message interface explains that sending is disabled", async () => {
  const clinic = readFileSync(new URL("./js/clinic.js", import.meta.url), "utf8");
  const container = { textContent: "", innerHTML: "" };
  const context = vm.createContext({
    document: { getElementById: () => container, addEventListener() {} },
    AppState: { publicDemo: true, currentView: "messages", session: { role: "user", user: { id: "patient" } } },
    ComdxApi: { messages: async () => ({ messages: [] }) },
    UIRenderer: { escapeHTML: value => value }
  });
  vm.runInContext(clinic, context);
  await vm.runInContext("ClinicController.loadMessages()", context);
  assert.match(container.innerHTML, /Sending messages is disabled/);
  assert.doesNotMatch(container.innerHTML, /clinicMessageForm/);
  vm.runInContext("AppState.publicDemo = false", context);
  await vm.runInContext("ClinicController.loadMessages()", context);
  assert.match(container.innerHTML, /clinicMessageForm/);
});

test("public demo is isolated, permits role switching, and rejects message writes", async t => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    publicDemo: process.env.PUBLIC_DEMO,
    databaseUrl: process.env.DATABASE_URL
  };
  process.env.NODE_ENV = "production";
  process.env.PUBLIC_DEMO = "true";
  delete process.env.DATABASE_URL;
  t.after(() => {
    for (const [key, value] of Object.entries({
      NODE_ENV: previous.nodeEnv, PUBLIC_DEMO: previous.publicDemo, DATABASE_URL: previous.databaseUrl
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.DATABASE_URL = "postgresql://example.invalid/test";
  assert.throws(() => createPreviewApp(), /must not have a database connection/);
  delete process.env.DATABASE_URL;
  const server = createPreviewApp().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, options = {}) => fetch(`${base}${route}`, {
    ...options,
    headers: { "content-type": "application/json", "x-forwarded-proto": "https", ...options.headers }
  });
  const bootstrap = await (await request("/api/bootstrap")).json();
  assert.equal(bootstrap.publicDemo, true);
  assert.equal(bootstrap.demoAuthEnabled, true);
  let cookie;
  for (const [profileType, role] of [["subscriber", "user"], ["staff", "staff"], ["admin", "admin"]]) {
    const login = await request("/api/auth/demo", { method: "POST", body: JSON.stringify({ profileType }) });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).user.role, role);
    cookie = login.headers.get("set-cookie");
    assert.match(cookie, /;\s*Secure/i);
    const session = await (await request("/api/bootstrap", { headers: { cookie: cookie.split(";")[0] } })).json();
    assert.equal(session.sessionUser.role, role);
  }
  const response = await request("/api/messages", {
    method: "POST", headers: { cookie: cookie.split(";")[0] },
    body: JSON.stringify({ patientId: "11111111-1111-4111-8111-111111111111", body: "test message" })
  });
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /disabled/);
  assert.equal((await request("/api/appointments", {
    method: "POST", headers: { cookie: cookie.split(";")[0] }, body: "{}"
  })).status, 503);
});

test("preview requires credentials and patient and staff can exchange messages", async t => {
  const server = createPreviewApp().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, cookie, options = {}) => fetch(`${base}${route}`, {
    ...options,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }
  });
  const login = async email => {
    const response = await request("/api/auth/login", null, {
      method: "POST", body: JSON.stringify({ email, password: "preview-only" })
    });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  };
  assert.equal((await request("/api/messages")).status, 403);
  assert.equal((await request("/api/auth/login", null, {
    method: "POST", body: JSON.stringify({ email: "patient@example.test", password: "incorrect" })
  })).status, 401);
  assert.equal((await request("/api/auth/demo", null, {
    method: "POST", body: JSON.stringify({ profileType: "invalid" })
  })).status, 400);
  const patient = await login("patient@example.test");
  const staff = await login("staff@example.test");
  assert.equal((await request("/api/notifications/read", patient, {
    method: "POST", body: JSON.stringify({ ids: ["notif-1"] })
  })).status, 204);
  assert.equal((await request("/api/notifications/read", patient, {
    method: "POST", body: JSON.stringify({ ids: ["x".repeat(201)] })
  })).status, 400);
  assert.deepEqual((await (await request("/api/bootstrap", patient)).json()).readNotificationIds, ["notif-1"]);
  assert.deepEqual((await (await request("/api/bootstrap", staff)).json()).readNotificationIds, []);
  const switchResponse = await request("/api/auth/demo", patient, {
    method: "POST", body: JSON.stringify({ profileType: "admin" })
  });
  assert.equal(switchResponse.status, 200);
  const admin = switchResponse.headers.get("set-cookie").split(";")[0];
  assert.equal((await switchResponse.json()).user.role, "admin");
  assert.equal((await request("/api/messages", patient)).status, 403);
  assert.equal((await request("/api/staff/patients", admin)).status, 200);
  const newPatient = await login("patient@example.test");
  const patientId = "11111111-1111-4111-8111-111111111111";
  assert.equal((await request("/api/staff/patients", newPatient)).status, 403);
  assert.equal((await request("/api/messages", newPatient, {
    method: "POST", body: JSON.stringify({ body: "Hello from the patient" })
  })).status, 201);
  let response = await request(`/api/messages?patientId=${patientId}`, staff);
  let thread = await response.json();
  assert.equal(thread.messages.at(-1).body, "Hello from the patient");
  assert.equal((await request("/api/messages", staff, {
    method: "POST", body: JSON.stringify({ patientId, body: "Hello from staff" })
  })).status, 201);
  response = await request("/api/messages", newPatient);
  thread = await response.json();
  assert.equal(thread.messages.at(-1).body, "Hello from staff");
  assert.equal(thread.messages.at(-1).senderRole, "staff");
  assert.equal((await request("/api/messages?patientId=other", staff)).status, 404);
  assert.equal((await request("/api/appointments", newPatient, { method: "POST", body: "{}" })).status, 503);
  assert.equal((await request("/api/auth/logout", newPatient, { method: "POST" })).status, 204);
  assert.equal((await request("/api/messages", newPatient)).status, 403);
  const signedOut = await (await request("/api/bootstrap", newPatient)).json();
  assert.equal(signedOut.sessionUser, null);
});
