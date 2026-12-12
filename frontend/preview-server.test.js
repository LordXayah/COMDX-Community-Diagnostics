import assert from "node:assert/strict";
import test from "node:test";
import { createPreviewApp } from "./preview-server.js";

test("preview patient and staff exchange messages in an isolated demo", async t => {
  const server = createPreviewApp().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (route, cookie, options = {}) => fetch(`${base}${route}`, {
    ...options,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }
  });
  const login = async profileType => {
    const response = await request("/api/auth/demo", null, {
      method: "POST", body: JSON.stringify({ profileType })
    });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  };
  assert.equal((await request("/api/messages")).status, 403);
  const patient = await login("subscriber");
  const staff = await login("staff");
  const patientId = "11111111-1111-4111-8111-111111111111";
  assert.equal((await request("/api/staff/patients", patient)).status, 403);
  assert.equal((await request("/api/messages", patient, {
    method: "POST", body: JSON.stringify({ body: "Hello from the patient" })
  })).status, 201);
  let response = await request(`/api/messages?patientId=${patientId}`, staff);
  let thread = await response.json();
  assert.equal(thread.messages.at(-1).body, "Hello from the patient");
  assert.equal((await request("/api/messages", staff, {
    method: "POST", body: JSON.stringify({ patientId, body: "Hello from staff" })
  })).status, 201);
  response = await request("/api/messages", patient);
  thread = await response.json();
  assert.equal(thread.messages.at(-1).body, "Hello from staff");
  assert.equal(thread.messages.at(-1).senderRole, "staff");
  assert.equal((await request("/api/messages?patientId=other", staff)).status, 404);
  assert.equal((await request("/api/appointments", patient, { method: "POST", body: "{}" })).status, 503);
});
