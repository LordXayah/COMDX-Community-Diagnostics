    /**
     * Patients under 18: the sign-up fields for the parent or guardian, and the admin review screen.
     */
    const MinorController = {
      busy: false,
      requests: [],

      toggleGuardianFields() {
        const age = Number(document.getElementById("regAge").value);
        const minor = age >= 1 && age < 18;
        const block = document.getElementById("guardianFields");
        block.classList.toggle("hidden", !minor);
        block.disabled = !minor;
      },

      // Returns the guardian part of the sign-up, or null for adults.
      async guardian() {
        if (document.getElementById("guardianFields").disabled) return null;
        const file = document.getElementById("guardianForm").files[0];
        return {
          name: document.getElementById("guardianName").value.trim(),
          relationship: document.getElementById("guardianRelationship").value,
          phone: document.getElementById("guardianPhone").value.trim(),
          consentForm: await PaymentController.readFile(file, 2 * 1024 * 1024)
        };
      },

      async load() {
        const target = document.getElementById("minorsContent");
        if (!target || AppState.session.role !== "admin") return;
        try {
          const result = await window.ComdxApi.minorConsents();
          this.requests = result.requests;
          this.updateBadge();
          this.render(result.emailReady);
        } catch (error) {
          target.innerHTML = `<p role="alert" class="text-sm text-rose-700">${UIRenderer.escapeHTML(error.message)}</p>`;
        }
      },

      async refreshBadge() {
        if (AppState.session.role !== "admin") return;
        try {
          this.requests = (await window.ComdxApi.minorConsents()).requests;
          this.updateBadge();
        } catch (error) {
          console.warn("Could not count minor registrations:", error);
        }
      },

      updateBadge() {
        const badge = document.getElementById("minorPendingBadge");
        if (!badge) return;
        const count = this.requests.filter(item => item.status === "Pending").length;
        badge.textContent = count;
        badge.classList.toggle("hidden", count === 0);
      },

      render(emailReady) {
        const escape = value => UIRenderer.escapeHTML(value);
        const colors = { Pending: "bg-amber-100 text-amber-800", Approved: "bg-emerald-100 text-emerald-800", Rejected: "bg-rose-100 text-rose-800" };
        const warning = emailReady ? "" : '<p role="note" class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Email is not set up on the server, so patients will not get an email about your decision. Please tell them yourself.</p>';
        document.getElementById("minorsContent").innerHTML = warning + (this.requests.length ? this.requests.map(item => `
          <article class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-display font-bold text-slate-900">${escape(item.name)} · ${escape(item.age)} years old</h3>
              <span class="px-2.5 py-1 rounded-lg text-xs font-bold ${colors[item.status]}">${escape(item.status)}</span>
            </div>
            <dl class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-slate-600">
              <div>Branch: <strong>${escape(item.branch || "Not set")}</strong></div>
              <div>Submitted: <strong>${escape(UIRenderer.formatAuditDate(item.submittedAt))}</strong></div>
              <div>Email: <strong>${escape(item.email)}</strong></div>
              <div>Phone: <strong>${escape(item.phone)}</strong></div>
              <div>Parent or guardian: <strong>${escape(item.guardianName)}</strong> (${escape(item.guardianRelationship)})</div>
              <div>Guardian phone: <strong>${escape(item.guardianPhone)}</strong></div>
            </dl>
            ${item.status === "Rejected" ? `<p class="text-sm text-rose-700">Reason: ${escape(item.rejectReason)}</p>` : ""}
            ${item.reviewedBy ? `<p class="text-xs text-slate-500">Reviewed by ${escape(item.reviewedBy)}</p>` : ""}
            <div class="flex flex-wrap gap-2">
              <a href="/api/admin/minor-consents/${escape(item.id)}/file" download class="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700">Download consent form</a>
              ${item.status === "Pending" ? `
                <button type="button" onclick="MinorController.decide('${escape(item.id)}', 'Approved')" class="px-4 py-2 rounded-xl bg-medical-600 text-white text-sm font-semibold">Approve</button>
                <button type="button" onclick="MinorController.decide('${escape(item.id)}', 'Rejected')" class="px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold">Reject</button>` : ""}
            </div>
          </article>
        `).join("") : '<p class="text-sm text-slate-500">No registrations from patients under 18 yet.</p>');
      },

      async decide(id, decision) {
        if (this.busy) return;
        const item = this.requests.find(request => request.id === id);
        if (!item) return;
        let reason = "";
        if (decision === "Rejected") {
          reason = (window.prompt(`Why is ${item.name}'s registration rejected? The patient will see this.`) || "").trim();
          if (!reason) return;
        } else if (!window.confirm(`Approve ${item.name}? Check the consent form and the guardian details first.`)) {
          return;
        }
        this.busy = true;
        try {
          const result = await window.ComdxApi.decideMinor(id, decision, reason);
          UIRenderer.showToast(
            `Registration ${decision.toLowerCase()}. ${result.emailSent ? "The patient was emailed." : "No email was sent, so please tell the patient."}`,
            result.emailSent ? "success" : "warning"
          );
          await this.load();
        } catch (error) {
          UIRenderer.showToast(error.message || "The decision could not be saved.", "error");
        } finally {
          this.busy = false;
        }
      }
    };
