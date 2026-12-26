    /**
     * Result forms and medical certificates: patients download them, the clinic adds them.
     */
    const DocumentController = {
      patient: null,

      api() {
        return AppState.publicDemo ? null : window.ComdxApi?.medicalDocuments ? window.ComdxApi : null;
      },

      list(documents, manage) {
        const escape = value => UIRenderer.escapeHTML(value);
        const words = key => HistoryLanguage.t(key);
        return documents.map(item => `
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 break-words">${escape(item.title)}</p>
              <p class="text-xs text-slate-500">${escape(manage ? item.kind : words(item.kind === "Medical certificate" ? "medCert" : item.kind === "Result form" ? "resultForm" : "otherDoc"))} · ${escape(item.branchName)} · ${escape(new Date(item.createdAt).toLocaleDateString("en-PH", { dateStyle: "medium" }))}</p>
            </div>
            <div class="flex gap-2">
              <a href="/api/medical-documents/${encodeURIComponent(item.id)}/file" download class="rounded-lg bg-medical-600 px-3 py-1.5 text-xs font-semibold text-white">${escape(manage ? "Download" : words("download"))}</a>
              ${manage ? `<button type="button" onclick="DocumentController.remove('${escape(item.id)}')" class="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700">Remove</button>` : ""}
            </div>
          </div>`).join("");
      },

      // Fills the list on the patient's Medical History page.
      async loadMine() {
        const container = document.getElementById("medicalDocuments");
        const userId = AppState.session.user?.id;
        if (!container || !this.api() || AppState.session.role !== "user") return;
        try {
          const { documents } = await this.api().medicalDocuments();
          if (AppState.session.user?.id !== userId) return;
          container.innerHTML = this.list(documents, false) ||
            `<p class="text-center py-4 text-xs text-slate-500">${UIRenderer.escapeHTML(HistoryLanguage.t("noDocs"))}</p>`;
        } catch (error) {
          container.textContent = error.message || "Documents could not be loaded.";
        }
      },

      // Clinic side, opened from the patient search.
      async openPatient(id, name) {
        const panel = document.getElementById("patientDocuments");
        if (!panel || !this.api()) return;
        const escape = value => UIRenderer.escapeHTML(value);
        this.patient = { id, name };
        panel.innerHTML = `
          <div class="rounded-2xl border bg-white p-4 space-y-3">
            <div class="flex flex-wrap justify-between gap-2">
              <h3 class="font-bold">Results &amp; certificates: ${escape(name)}</h3>
              <button type="button" onclick="DocumentController.close()" class="text-sm text-medical-700 underline">Close</button>
            </div>
            <form onsubmit="DocumentController.upload(event)" class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select name="kind" aria-label="Type of document" class="rounded-lg border p-2 text-sm bg-white">
                <option>Result form</option><option>Medical certificate</option><option>Other document</option>
              </select>
              <input name="title" required maxlength="120" placeholder="Title, e.g. CBC result" aria-label="Document title" class="min-w-0 rounded-lg border p-2 text-sm">
              <input name="file" type="file" required accept="image/png,image/jpeg,application/pdf" aria-label="File (PDF, PNG or JPG, up to 2 MB)" class="min-w-0 text-xs">
              <p class="sm:col-span-2 text-xs text-slate-500">PDF, PNG or JPG, up to 2 MB. The patient can download it right away.</p>
              <button class="rounded-lg bg-medical-600 px-3 py-2 text-sm font-semibold text-white">Upload</button>
            </form>
            <div id="patientDocumentList" class="space-y-2">Loading documents...</div>
          </div>`;
        panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
        await this.refresh();
      },

      async refresh() {
        const patient = this.patient;
        const list = document.getElementById("patientDocumentList");
        if (!patient || !list) return;
        try {
          const { documents } = await this.api().medicalDocuments(patient.id);
          if (this.patient !== patient) return;
          list.innerHTML = this.list(documents, true) || '<p class="text-sm text-slate-500">No documents yet.</p>';
        } catch (error) {
          list.textContent = error.message || "Documents could not be loaded.";
        }
      },

      async upload(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector("button");
        button.disabled = true;
        try {
          const file = await PaymentController.readFile(form.elements.file.files[0], 2 * 1024 * 1024);
          await this.api().addMedicalDocument({
            patientId: this.patient.id, kind: form.elements.kind.value, title: form.elements.title.value.trim(), file
          });
          form.reset();
          UIRenderer.showToast("Document added.", "success");
          await this.refresh();
        } catch (error) {
          UIRenderer.showToast(error.message || "The document could not be added.", "error");
        } finally {
          button.disabled = false;
        }
      },

      async remove(id) {
        if (!window.confirm("Remove this document? The patient will no longer see it.")) return;
        try {
          await this.api().removeMedicalDocument(id);
          UIRenderer.showToast("Document removed.", "success");
          await this.refresh();
        } catch (error) {
          UIRenderer.showToast(error.message || "The document could not be removed.", "error");
        }
      },

      close() {
        this.patient = null;
        document.getElementById("patientDocuments").innerHTML = "";
      }
    };
