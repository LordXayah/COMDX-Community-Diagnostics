const ClinicController = {
  patientId: null,
  patientName: "",
  branchId: null,

  escape(value) {
    return UIRenderer.escapeHTML(value);
  },

  current(view, userId) {
    return AppState.currentView === view && AppState.session.user?.id === userId;
  },

  defaultBranchId() {
    return this.branchId || AppState.session.user?.branchId || AppState.selectedBranch || null;
  },

  async open(view) {
    if (view === "clinic-operations") {
      if (!["staff", "admin"].includes(AppState.session.role)) return;
      await Promise.all([this.search(), this.loadAppointments()]);
    } else if (AppState.session.role) {
      if (AppState.session.role === "user") {
        this.patientId = null;
        this.patientName = "";
        this.branchId = null;
      }
      await this.loadMessages();
    }
  },

  async search() {
    const container = document.getElementById("patientSearchResults");
    const userId = AppState.session.user.id;
    container.textContent = "Loading patients...";
    try {
      const { patients } = await ComdxApi.searchPatients(document.getElementById("patientSearch").value);
      if (!this.current("clinic-operations", userId)) return;
      container.innerHTML = `<div class="rounded-2xl border bg-white p-4 space-y-3">
        <h3 class="font-bold">Patients <span class="text-xs font-normal text-slate-500">(up to 100 results)</span></h3>
        ${patients.map(patient => `<div class="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <div><strong>${this.escape(patient.name)}</strong><p class="text-sm text-slate-500">${patient.isSubscribed ? `Active subscription: ${this.escape(patient.packageName)}` : "Not subscribed"}</p></div>
          <div class="flex flex-wrap gap-2">
            <button type="button" data-documents-for="${this.escape(patient.id)}" data-documents-name="${this.escape(patient.name)}" class="rounded-lg border px-3 py-1 text-sm">Results &amp; certificates</button>
            <button type="button" data-patient-id="${this.escape(patient.id)}" data-patient-name="${this.escape(patient.name)}" class="rounded-lg border px-3 py-1 text-sm">Message</button>
          </div>
        </div>`).join("") || '<p class="text-sm text-slate-500">No patients found.</p>'}
      </div>`;
    } catch (error) {
      if (this.current("clinic-operations", userId)) container.textContent = `Unable to search patients: ${error.message}`;
    }
  },

  async loadMessages() {
    const container = document.getElementById("clinicMessages");
    const userId = AppState.session.user.id;
    const isPatient = AppState.session.role === "user";
    const isStaff = AppState.session.role === "staff" || AppState.isSecondaryAdmin?.();
    const patientId = this.patientId;
    const branchId = this.defaultBranchId();
    container.textContent = "Loading messages...";
    try {
      const [inbox, thread] = await Promise.all([
        isPatient ? Promise.resolve({ conversations: [] }) : ComdxApi.conversations(),
        isPatient || patientId ? ComdxApi.messages(patientId, branchId) : Promise.resolve({ messages: [], branches: [], branch: null })
      ]);
      if (!this.current("messages", userId) || patientId !== this.patientId || branchId !== this.defaultBranchId()) return;
      const { branch, branches = [] } = thread;
      if (thread.patient) {
        this.patientName = thread.patient.homeBranchName
          ? `${thread.patient.name} - ${thread.patient.homeBranchName}`
          : thread.patient.name;
      }
      const branchName = branch ? this.escape(branch.name) : "";
      const branchOptions = branches.map(item =>
        `<option value="${this.escape(item.id)}" ${branch?.id === item.id ? "selected" : ""}>${this.escape(item.name)}</option>`
      ).join("");
      const branchPicker = isStaff
        ? `<p class="text-sm text-slate-500">Assigned branch: <strong>${branchName}</strong></p>`
        : `<label class="text-sm font-semibold">Branch
            <select id="clinicBranchSelect" class="ml-2 rounded-lg border p-2 font-normal">
              ${branch ? "" : '<option value="">Select a branch</option>'}${branchOptions}
            </select>
          </label>`;
      container.innerHTML = `<div class="space-y-4">
        ${isPatient ? "" : `<div class="rounded-2xl border bg-white p-4">
          <h3 class="font-bold">Patient conversations${isStaff ? "" : " (all branches)"}</h3>
          <div class="mt-2 flex flex-wrap gap-2">${inbox.conversations.map(item =>
            `<button type="button" data-patient-id="${this.escape(item.id)}" data-patient-name="${this.escape(item.displayName || item.name)}" data-branch-id="${this.escape(item.branchId)}" class="rounded-lg border px-3 py-2 text-sm">${this.escape(item.displayName || item.name)} &middot; ${this.escape(item.branchName)}</button>`
          ).join("") || '<p class="text-sm text-slate-500">No conversations yet. Search for a patient to start one.</p>'}</div>
        </div>`}
        ${isPatient || patientId ? `<div class="rounded-2xl border bg-white p-4 space-y-3">
          <div class="flex flex-wrap justify-between gap-2">
            <div>
              <h3 class="font-bold">${isPatient ? "Your clinic messages" : this.escape(this.patientName)}</h3>
              ${branch ? `<p class="text-sm text-slate-500">${isPatient ? "Messaging" : "Conversation with"} ${branchName} branch</p>` : ""}
            </div>
            <button type="button" data-refresh-messages class="text-sm text-medical-700 underline">Refresh</button>
          </div>
          ${branchPicker}
          <div class="max-h-96 space-y-2 overflow-y-auto" aria-live="polite">
            ${thread.messages.map(message => {
              const fromPatient = message.senderRole === "user";
              const role = message.senderRole === "admin" ? "Admin" : "Staff";
              const label = fromPatient
                ? (isPatient ? "You" : this.escape(this.patientName))
                : `Replied by ${this.escape(message.senderName || "Clinic staff")} (${role}) &middot; ${branchName}`;
              return `<div class="rounded-xl bg-slate-50 p-3 text-sm">
              <div class="font-semibold">${label} <span class="font-normal text-slate-500">${this.escape(new Date(message.createdAt).toLocaleString())}</span></div>
              <p class="whitespace-pre-wrap">${this.escape(message.body)}</p>
            </div>`;
            }).join("") || '<p class="text-sm text-slate-500">No messages yet.</p>'}
          </div>
          ${AppState.publicDemo ? '<p class="text-sm text-slate-500">Sending messages is disabled in the public demo.</p>' : `<form id="clinicMessageForm" class="space-y-2">
            <label for="clinicMessageBody" class="sr-only">Message</label>
            <textarea id="clinicMessageBody" maxlength="2000" required rows="3" placeholder="Write a message" class="w-full rounded-xl border border-slate-300 p-3"></textarea>
            <button class="rounded-xl bg-medical-600 px-4 py-2 text-white">Send message</button>
          </form>`}
        </div>` : ""}
      </div>`;
    } catch (error) {
      if (this.current("messages", userId)) container.textContent = `Unable to load messages: ${error.message}`;
    }
  },

  async sendMessage(form) {
    const body = document.getElementById("clinicMessageBody").value.trim();
    if (!body) return;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      await ComdxApi.sendMessage(this.patientId, this.defaultBranchId(), body);
      await this.loadMessages();
    } catch (error) {
      UIRenderer.showToast(error.message || "Message could not be sent.", "error");
      button.disabled = false;
    }
  },

  async loadAppointments() {
    const container = document.getElementById("clinicAppointments");
    const userId = AppState.session.user.id;
    container.textContent = "Loading appointments...";
    try {
      const { appointments } = await ComdxApi.appointments();
      if (!this.current("clinic-operations", userId)) return;
      const admin = AppState.session.role === "admin";
      container.innerHTML = `<div class="rounded-2xl border bg-white p-4 space-y-3">
        <div class="flex justify-between"><h3 class="font-bold">Appointments</h3><button type="button" data-refresh-appointments class="text-sm text-medical-700 underline">Refresh</button></div>
        ${appointments.map(appointment => {
          const date = new Date(appointment.scheduledAt);
          const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
          return `<div class="border-t pt-3 space-y-2">
            <p class="font-semibold">${this.escape(appointment.patientName)} · ${this.escape(appointment.service)}</p>
            <p class="text-sm text-slate-500">${this.escape(appointment.branch)} · ${this.escape(date.toLocaleString())} · ${this.escape(appointment.status)} · ${this.escape(appointment.id)}</p>
            ${admin ? `<form data-appointment-id="${this.escape(appointment.id)}" class="flex flex-wrap gap-2 items-center">
              <label class="text-sm">Date and time <input type="datetime-local" name="scheduledAt" required value="${localDate}" class="rounded-lg border p-2"></label>
              <label class="text-sm">Status <select name="status" class="rounded-lg border p-2">
                ${[...new Set([appointment.status, "Requested", "Confirmed", "Completed", "Cancelled"])].map(status => `<option ${status === appointment.status ? "selected" : ""}>${this.escape(status)}</option>`).join("")}
              </select></label>
              <button class="rounded-lg bg-medical-600 px-3 py-2 text-sm text-white">Save</button>
              <button type="button" data-delete-appointment="${this.escape(appointment.id)}" class="rounded-lg border border-rose-300 px-3 py-2 text-sm text-rose-700">Delete</button>
            </form>` : ""}
          </div>`;
        }).join("") || '<p class="text-sm text-slate-500">No appointments found.</p>'}
      </div>`;
    } catch (error) {
      if (this.current("clinic-operations", userId)) container.textContent = `Unable to load appointments: ${error.message}`;
    }
  },

  async saveAppointment(form) {
    const button = form.querySelector('button[type="submit"], button:not([type])');
    button.disabled = true;
    try {
      await ComdxApi.updateAppointment(form.dataset.appointmentId, {
        scheduledAt: new Date(form.elements.scheduledAt.value).toISOString(),
        status: form.elements.status.value
      });
      UIRenderer.showToast("Appointment updated.", "success");
      await this.loadAppointments();
    } catch (error) {
      UIRenderer.showToast(error.message || "Appointment could not be updated.", "error");
      button.disabled = false;
    }
  },

  async deleteAppointment(id) {
    if (!window.confirm("Delete this appointment?")) return;
    try {
      await ComdxApi.deleteAppointment(id);
      UIRenderer.showToast("Appointment deleted.", "success");
      await this.loadAppointments();
    } catch (error) {
      UIRenderer.showToast(error.message || "Appointment could not be deleted.", "error");
    }
  }
};

document.addEventListener("submit", event => {
  if (event.target.id === "patientSearchForm") {
    event.preventDefault();
    ClinicController.search();
  } else if (event.target.id === "clinicMessageForm") {
    event.preventDefault();
    ClinicController.sendMessage(event.target);
  } else if (event.target.dataset.appointmentId) {
    event.preventDefault();
    ClinicController.saveAppointment(event.target);
  }
});

document.addEventListener("change", event => {
  if (event.target.id === "clinicBranchSelect") {
    ClinicController.branchId = event.target.value || null;
    ClinicController.loadMessages();
  }
});

document.addEventListener("click", event => {
  const patient = event.target.closest("[data-patient-id]");
  if (patient) {
    ClinicController.patientId = patient.dataset.patientId;
    ClinicController.patientName = patient.dataset.patientName;
    ClinicController.branchId = patient.dataset.branchId || null;
    if (AppState.currentView === "messages") ClinicController.loadMessages();
    else UIRenderer.navigateTo("messages");
  } else if (event.target.closest("[data-documents-for]")) {
    const button = event.target.closest("[data-documents-for]");
    DocumentController.openPatient(button.dataset.documentsFor, button.dataset.documentsName);
  } else if (event.target.closest("[data-refresh-messages]")) {
    ClinicController.loadMessages();
  } else if (event.target.closest("[data-refresh-appointments]")) {
    ClinicController.loadAppointments();
  } else {
    const button = event.target.closest("[data-delete-appointment]");
    if (button) ClinicController.deleteAppointment(button.dataset.deleteAppointment);
  }
});
