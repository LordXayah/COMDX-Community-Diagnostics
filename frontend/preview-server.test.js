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
  vm.runInContext(script[1], context);
  return { context, window, dialog, title, body };
}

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

test("preview requires credentials and patient and staff can exchange messages", async t => {
  const server = createPreviewApp().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, cookie, options = {}) => fetch(`${base}${route}`, {
    ...options,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }
  });
  const previousEnvironment = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    assert.equal((await request("/api/auth/demo", null, {
      method: "POST", body: JSON.stringify({ profileType: "admin" })
    })).status, 403);
    assert.equal((await (await request("/api/bootstrap")).json()).demoAuthEnabled, false);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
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
