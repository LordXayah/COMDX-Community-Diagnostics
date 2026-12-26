(() => {
  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    let response;
    try {
      response = await fetch(`/api${path}`, {
        ...options,
        headers,
        credentials: "same-origin"
      });
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      const message = window.location.port === "4173"
        ? "The COMDX preview server is not running. Start it with npm.cmd run preview."
        : "The COMDX server could not be reached. Start it with npm.cmd start and make sure PostgreSQL is running.";
      throw new Error(message);
    }
    if (response.status === 204) return null;
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const failure = new Error(result.error || `Request failed (${response.status}).`);
      failure.status = response.status;
      throw failure;
    }
    return result;
  }

  window.ComdxApi = {
    request,
    bootstrap: () => request("/bootstrap"),
    login: credentials => request("/auth/login", { method: "POST", body: JSON.stringify(credentials) }),
    forgotPassword: email => request("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }),
    resetPassword: (email, code, password) => request("/auth/reset-password", { method: "POST", body: JSON.stringify({ email, code, password }) }),
    minorConsents: () => request("/admin/minor-consents"),
    decideMinor: (id, decision, reason) => request(`/admin/minor-consents/${encodeURIComponent(id)}/decision`, { method: "POST", body: JSON.stringify({ decision, reason }) }),
    loginDemo: profileType => request("/auth/demo", { method: "POST", body: JSON.stringify({ profileType }) }),
    signupCode: email => request("/auth/signup-code", { method: "POST", body: JSON.stringify({ email }) }),
    register: account => request("/auth/register", { method: "POST", body: JSON.stringify(account) }),
    logout: () => request("/auth/logout", { method: "POST" }),
    saveAdminState: (state, version) => request("/state/admin", { method: "PUT", body: JSON.stringify({ state, version }) }),
    genealogy: () => request("/genealogy"),
    paymentSettings: () => request("/payment-settings"),
    savePaymentSettings: settings => request("/payment-settings", { method: "PUT", body: JSON.stringify(settings) }),
    payments: () => request("/payments"),
    records: (kind, search, page) => request(`/records/${encodeURIComponent(kind)}?${new URLSearchParams({ q: search, page })}`),
    submitPayment: payment => request("/payments", { method: "POST", body: JSON.stringify(payment) }),
    decidePayment: (id, decision, reason) => request(`/payments/${encodeURIComponent(id)}/decision`, { method: "POST", body: JSON.stringify({ decision, reason }) }),
    createPatientAccount: account => request("/admin/users", { method: "POST", body: JSON.stringify(account) }),
    deactivateAccount: id => request(`/admin/users/${encodeURIComponent(id)}`, { method: "DELETE" }),
    reactivateAccount: id => request(`/admin/users/${encodeURIComponent(id)}/reactivate`, { method: "POST" }),
    saveMedicine: medicine => request(`/admin/medicines/${encodeURIComponent(medicine.id)}`, { method: "PUT", body: JSON.stringify(medicine) }),
    deleteMedicine: id => request(`/admin/medicines/${encodeURIComponent(id)}`, { method: "DELETE" }),
    changePassword: (currentPassword, newPassword) => request("/account/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),
    savePatientProfile: user => request("/state/me", { method: "PUT", body: JSON.stringify({ user }) }),
    markNotificationsRead: ids => request("/notifications/read", { method: "POST", body: JSON.stringify({ ids }) }),
    calendarEvents: () => request("/calendar-events"),
    createCalendarEvent: event => request("/calendar-events", { method: "POST", body: JSON.stringify(event) }),
    deleteCalendarEvent: id => request(`/calendar-events/${encodeURIComponent(id)}`, { method: "DELETE" }),
    medicalDocuments: patientId => request(`/medical-documents${patientId ? `?patientId=${encodeURIComponent(patientId)}` : ""}`),
    addMedicalDocument: document => request("/medical-documents", { method: "POST", body: JSON.stringify(document) }),
    removeMedicalDocument: id => request(`/medical-documents/${encodeURIComponent(id)}`, { method: "DELETE" }),
    searchPatients: search => request(`/staff/patients?search=${encodeURIComponent(search)}`),
    conversations: () => request("/staff/conversations"),
    messages: (patientId, branchId) => {
      const params = new URLSearchParams();
      if (patientId) params.set("patientId", patientId);
      if (branchId) params.set("branchId", branchId);
      const query = params.toString();
      return request(`/messages${query ? `?${query}` : ""}`);
    },
    sendMessage: (patientId, branchId, body) => request("/messages", { method: "POST", body: JSON.stringify({ patientId, branchId, body }) }),
    appointments: () => request("/staff/appointments"),
    updateAppointment: (id, appointment) => request(`/admin/appointments/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(appointment) }),
    deleteAppointment: id => request(`/admin/appointments/${encodeURIComponent(id)}`, { method: "DELETE" }),
    redeemService: redemption => request("/rewards/service-claims", { method: "POST", body: JSON.stringify(redemption) }),
    redeemMedicine: redemption => request("/pharmacy/claims", { method: "POST", body: JSON.stringify(redemption) }),
    processClaim: (claimCode, decision) => request(`/staff/claims/${encodeURIComponent(claimCode)}`, {
      method: "POST",
      body: JSON.stringify({ decision })
    }),
    analytics: (branchId, period) => request(`/analytics?branchId=${encodeURIComponent(branchId)}&period=${encodeURIComponent(period)}`)
  };
})();
