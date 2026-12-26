    /**
     * Manual payments: patients pay outside the app and upload proof; staff and admins verify it.
     */
    const PaymentController = {
      draft: null,
      info: null,
      busy: false,
      showReviewed: false,
      payments: [],

      async initiateCheckout(packageId) {
        if (AppState.session.role !== "user") {
          UIRenderer.openAccountRequiredModal("Please sign in or register as a patient to subscribe to care packages and get subscriber discounts.");
          return;
        }
        const pkg = CatalogData.packages.find(item => item.id === packageId);
        if (!pkg) return;
        const upgrade = this.canUpgrade(pkg.id);
        if (AppState.session.user.isSubscribed && !upgrade) {
          UIRenderer.showToast(`Your Health Care Pass is active until ${AppState.session.user.subscription?.validUntil || "its expiry date"}. You can subscribe again after it ends.`, "info");
          return;
        }
        const pricing = CatalogData.getEffectivePrice(pkg, AppState.session.user.isSubscribed);
        await this.open({
          title: upgrade ? `Upgrade to ${pkg.name}` : pkg.name,
          note: upgrade
            ? "Includes everything in the Basic pass. A new 365 days starts after the clinic verifies your payment."
            : "Your subscription starts after the clinic verifies your payment.",
          amount: pricing.finalPrice,
          payload: { purpose: "subscription", packageId: pkg.id, branchId: AppState.selectedBranch }
        });
      },

      canUpgrade(packageId) {
        return Boolean(AppState.session.user?.isSubscribed) && AppState.session.user.subscription?.packageId === "pkg-annual-999" &&
          packageId === "pkg-premium-4999";
      },

      // Products are paid first; the branch verifies the payment and then messages the patient.
      async initiateProduct(name) {
        if (AppState.session.role !== "user") {
          UIRenderer.openAccountRequiredModal("Sign in as a patient to avail a product.");
          return;
        }
        const product = window.ComdxProducts.flatMap(group => group.items).find(item => item.name === name);
        if (!product) return;
        await this.open({
          title: product.name,
          note: `Pay first. ${BranchData[AppState.selectedBranch].name} branch verifies your payment and then sends you a message.`,
          amount: product.price,
          unitPrice: product.price,
          payload: { purpose: "product", productName: product.name, quantity: 1, branchId: AppState.selectedBranch }
        });
      },

      // Centavos are always shown with two digits.
      peso(amount) {
        const value = Number(amount);
        return `₱${value.toLocaleString("en-PH", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2 })}`;
      },

      setQuantity(value) {
        if (!this.draft?.unitPrice) return;
        const quantity = Math.min(999, Math.max(1, Math.floor(Number(value) || 1)));
        this.draft.payload.quantity = quantity;
        this.draft.amount = Math.round(this.draft.unitPrice * quantity * 100) / 100;
        document.getElementById("paymentAmount").textContent = this.peso(this.draft.amount);
      },

      async openBooking({ title, payload }) {
        await this.open({
          title,
          note: "Your booking is reserved and confirmed only after the clinic verifies this booking fee.",
          payload: { purpose: "booking", ...payload }
        });
      },

      async open(draft) {
        const escape = value => UIRenderer.escapeHTML(value);
        const body = document.getElementById("paymentModalBody");
        this.draft = draft;
        body.innerHTML = '<p class="text-sm text-slate-500">Loading payment details...</p>';
        document.getElementById("paymentModal").classList.remove("hidden");
        try {
          this.info = await window.ComdxApi.paymentSettings();
        } catch (error) {
          body.textContent = error.message || "Payment details could not be loaded.";
          return;
        }
        if (this.draft !== draft) return;
        const { settings, methods, bookingFee } = this.info;
        const amount = draft.payload.purpose === "booking" ? bookingFee : draft.amount;
        const available = settings.configured ? methods : ["Clinic Over-the-Counter"];
        body.innerHTML = `
          <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <h4 class="font-display text-base font-bold text-slate-900">${escape(draft.title)}</h4>
            <p class="text-xs text-slate-500">${escape(draft.note)}</p>
            <p id="paymentAmount" class="mt-2 font-display text-2xl font-extrabold text-medical-700">${escape(this.peso(amount))}</p>
          </div>
          <form onsubmit="PaymentController.submit(event)" class="space-y-3">
            ${draft.unitPrice ? `<label class="block text-xs font-semibold text-slate-700">Quantity
              <input type="number" min="1" max="999" value="1" required oninput="PaymentController.setQuantity(this.value)" class="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm">
            </label>` : ""}
            <label class="block text-xs font-semibold text-slate-700">How did you pay?
              <select id="paymentMethod" onchange="PaymentController.renderInstructions()" class="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
                ${available.map(method => `<option>${escape(method)}</option>`).join("")}
              </select>
            </label>
            <div id="paymentInstructions" class="rounded-2xl border border-slate-200 p-3 text-xs text-slate-700 space-y-1"></div>
            <label class="block text-xs font-semibold text-slate-700">Proof of payment (PNG, JPG or PDF, up to 2 MB)
              <input id="paymentProof" type="file" required accept="image/png,image/jpeg,application/pdf" class="mt-1 block w-full text-xs">
            </label>
            <label class="block text-xs font-semibold text-slate-700">Reference number (optional)
              <input id="paymentReference" maxlength="60" class="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm">
            </label>
            <button type="submit" id="paymentSubmit" class="w-full py-3 rounded-xl bg-medical-600 hover:bg-medical-700 text-white font-bold text-sm">Submit for verification</button>
          </form>
        `;
        this.renderInstructions();
      },

      renderInstructions() {
        const box = document.getElementById("paymentInstructions");
        if (!box || !this.info) return;
        const escape = value => UIRenderer.escapeHTML(value);
        const { settings } = this.info;
        const method = document.getElementById("paymentMethod").value;
        const line = (label, value) => value ? `<p><strong>${label}:</strong> ${escape(value)}</p>` : "";
        let html;
        if (method === "Clinic Over-the-Counter") {
          html = "<p>Pay at your branch, then upload a photo of the receipt the clinic gives you.</p>";
        } else if (method === "Bank Transfer") {
          html = line("Bank", settings.bankName) + line("Account name", settings.bankAccountName) + line("Account number", settings.bankAccountNumber);
          html += this.accountLines("bank", "Bank", "Account number");
        } else {
          html = line("E-wallet", settings.ewalletName) + line("Account name", settings.ewalletAccountName) + line("Number", settings.ewalletNumber);
          html += this.accountLines("ewallet", "E-wallet", "Number");
        }
        if (method !== "Clinic Over-the-Counter" && settings.qrImage) {
          html += `<img src="${escape(settings.qrImage)}" alt="Payment QR code" class="mx-auto mt-2 max-h-56 rounded-xl border">`;
        }
        if (settings.instructions) html += `<p class="text-slate-500 whitespace-pre-line">${escape(settings.instructions)}</p>`;
        if (!settings.configured) html += '<p class="text-amber-700">Online payment details are not set up yet.</p>';
        box.innerHTML = html || "<p>Scan the QR code or ask the clinic for the account details.</p>";
      },

      accountLines(kind, nameLabel, numberLabel) {
        const escape = value => UIRenderer.escapeHTML(value);
        const line = (label, value) => value ? `<p><strong>${label}:</strong> ${escape(value)}</p>` : "";
        return (this.info?.settings.accounts || []).filter(account => account.kind === kind).map(account =>
          `<div class="border-t border-slate-200 pt-1">${line(nameLabel, account.name)}${line("Account name", account.accountName)}${line(numberLabel, account.number)}${line("Account type", account.accountType)}</div>`
        ).join("");
      },

      accountRow(account = {}) {
        const escape = value => UIRenderer.escapeHTML(value || "");
        const input = (key, label, limit) => `<input data-field="${key}" maxlength="${limit}" value="${escape(account[key])}" placeholder="${label}" aria-label="${label}" class="min-w-0 px-3 py-2 rounded-xl border border-slate-300 text-sm">`;
        return `
          <div data-account-row class="grid grid-cols-1 sm:grid-cols-6 gap-2 rounded-2xl border border-slate-200 p-2">
            <select data-field="kind" aria-label="Kind of account" class="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              <option value="bank">Bank</option>
              <option value="ewallet" ${account.kind === "ewallet" ? "selected" : ""}>E-wallet</option>
            </select>
            ${input("name", "Bank or e-wallet", 80)}${input("accountName", "Account name", 120)}${input("number", "Account number", 40)}${input("accountType", "Account type", 40)}
            <button type="button" onclick="this.closest('[data-account-row]').remove()" class="rounded-xl border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700">Remove</button>
          </div>`;
      },

      addAccountRow() {
        const list = document.getElementById("paymentAccounts");
        if (list.children.length >= 10) return UIRenderer.showToast("You can add up to 10 more accounts.", "error");
        list.insertAdjacentHTML("beforeend", this.accountRow());
      },

      // Rows left completely empty are skipped.
      readAccounts(form) {
        return [...form.querySelectorAll("[data-account-row]")]
          .map(row => Object.fromEntries([...row.querySelectorAll("[data-field]")].map(input => [input.dataset.field, input.value.trim()])))
          .filter(account => account.name || account.accountName || account.number || account.accountType);
      },

      readFile(file, maxBytes) {
        return new Promise((resolve, reject) => {
          if (!file) return resolve(null);
          if (file.size > maxBytes) return reject(new Error(`Choose a file of ${maxBytes / 1024 / 1024} MB or less.`));
          const reader = new FileReader();
          reader.onload = () => resolve({ name: file.name, dataUrl: reader.result });
          reader.onerror = () => reject(new Error("The file could not be read."));
          reader.readAsDataURL(file);
        });
      },

      async submit(event) {
        event.preventDefault();
        if (this.busy || !this.draft) return;
        const button = document.getElementById("paymentSubmit");
        this.busy = true;
        button.disabled = true;
        try {
          const proof = await this.readFile(document.getElementById("paymentProof").files[0], 2 * 1024 * 1024);
          const { payment } = await window.ComdxApi.submitPayment({
            ...this.draft.payload,
            method: document.getElementById("paymentMethod").value,
            referenceNumber: document.getElementById("paymentReference").value.trim(),
            proof
          });
          this.closeModal();
          AppState.applyServerBootstrap(await window.ComdxApi.bootstrap());
          UIRenderer.navigateTo("payments");
          UIRenderer.showToast(`Proof of ${this.peso(payment.amount)} payment sent. The clinic will verify it.`, "success");
        } catch (error) {
          UIRenderer.showToast(error.message || "Payment could not be submitted.", "error");
        } finally {
          this.busy = false;
          button.disabled = false;
        }
      },

      closeModal() {
        this.draft = null;
        document.getElementById("paymentModal").classList.add("hidden");
      },

      isReviewer() {
        return AppState.session.role === "staff" || AppState.session.role === "admin";
      },

      updateBadge() {
        const count = this.payments.filter(payment => payment.status === "Pending").length;
        document.querySelectorAll(".payment-pending-badge").forEach(badge => {
          badge.textContent = count;
          badge.classList.toggle("hidden", !count);
        });
      },

      async refreshBadge() {
        if (!this.isReviewer()) return;
        try {
          this.payments = (await window.ComdxApi.payments()).payments;
          this.updateBadge();
        } catch (error) {
          console.warn("Could not count pending payments:", error);
        }
      },

      async loadView() {
        const container = document.getElementById("paymentsContent");
        const userId = AppState.session.user?.id;
        if (!container || !userId) return;
        container.innerHTML = '<p class="text-sm text-slate-500">Loading payments...</p>';
        try {
          const [{ payments }, info] = await Promise.all([window.ComdxApi.payments(), window.ComdxApi.paymentSettings()]);
          if (AppState.session.user?.id !== userId) return;
          this.payments = payments;
          this.info = info;
          this.renderView();
        } catch (error) {
          container.textContent = `Unable to load payments: ${error.message}`;
        }
      },

      renderView() {
        const container = document.getElementById("paymentsContent");
        if (!container) return;
        const reviewer = this.isReviewer();
        const pending = this.payments.filter(payment => payment.status === "Pending");
        const reviewed = this.payments.filter(payment => payment.status !== "Pending");
        const list = (items, empty) => items.map(payment => this.card(payment, reviewer)).join("") ||
          `<p class="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">${empty}</p>`;
        container.innerHTML = `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display text-2xl font-bold text-slate-900">${reviewer ? "Payment verification" : "My payments"}</h2>
              <p class="text-sm text-slate-500">${reviewer
                ? "Check each receipt against your e-wallet or bank records before approving."
                : "Bookings, subscriptions and products are confirmed once the clinic verifies your payment."}</p>
            </div>
            <button type="button" onclick="PaymentController.loadView()" class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">Refresh</button>
          </div>
          <div class="space-y-3">
            <h3 class="font-display font-bold text-slate-900">Waiting for verification (${pending.length})</h3>
            ${list(pending, "Nothing is waiting for verification.")}
          </div>
          <div class="space-y-3">
            <h3 class="font-display font-bold text-slate-900">Reviewed (${reviewed.length})</h3>
            ${list(reviewed, "No reviewed payments yet.")}
          </div>
          ${AppState.isMainAdmin() ? this.settingsForm() : ""}
        `;
        this.updateBadge();
        if (window.lucide) lucide.createIcons();
      },

      card(payment, reviewer) {
        const escape = value => UIRenderer.escapeHTML(value);
        const badge = { Pending: "bg-amber-100 text-amber-900", Approved: "bg-emerald-100 text-emerald-800", Rejected: "bg-rose-100 text-rose-800" }[payment.status];
        const who = reviewer ? `<p class="text-xs text-slate-600">${escape(payment.patientName)} · ${escape(payment.patientEmail)}</p>` : "";
        return `
          <article class="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sm font-bold text-slate-900">${escape(payment.description)}</p>
              <span class="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${badge}">${escape(payment.status)}</span>
            </div>
            ${who}
            <p class="text-xs text-slate-600">${escape(this.peso(payment.amount))} · ${escape(payment.method)}${payment.referenceNumber ? ` · Ref ${escape(payment.referenceNumber)}` : ""} · ${escape(payment.branchName)} · ${escape(new Date(payment.createdAt).toLocaleString())}</p>
            ${payment.rejectionReason ? `<p class="text-xs text-rose-700">Reason: ${escape(payment.rejectionReason)}</p>` : ""}
            ${payment.reviewedBy && reviewer ? `<p class="text-[11px] text-slate-500">Reviewed by ${escape(payment.reviewedBy)}</p>` : ""}
            <div class="flex flex-wrap gap-2">
              <a href="/api/payments/${encodeURIComponent(payment.id)}/proof" target="_blank" rel="noopener" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-medical-700">View proof</a>
              ${reviewer && payment.status === "Pending" ? `
                <button type="button" onclick="PaymentController.decide('${escape(payment.id)}', 'Approved')" class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Approve</button>
                <button type="button" onclick="PaymentController.decide('${escape(payment.id)}', 'Rejected')" class="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700">Reject</button>
              ` : ""}
            </div>
          </article>
        `;
      },

      async decide(id, decision) {
        if (this.busy) return;
        let reason = "";
        if (decision === "Approved") {
          if (!window.confirm("Approve this payment? Confirm that the money was actually received.")) return;
        } else {
          reason = (window.prompt("Why is this payment rejected? The patient will see this.") || "").trim();
          if (!reason) return;
        }
        this.busy = true;
        try {
          await window.ComdxApi.decidePayment(id, decision, reason);
          UIRenderer.showToast(`Payment ${decision.toLowerCase()}.`, "success");
          AppState.applyServerBootstrap(await window.ComdxApi.bootstrap());
        } catch (error) {
          UIRenderer.showToast(error.message || "The payment could not be updated.", "error");
        } finally {
          this.busy = false;
        }
        await this.loadView();
      },

      settingsForm() {
        const escape = value => UIRenderer.escapeHTML(value);
        const settings = this.info?.settings || {};
        const field = (key, label, limit) => `
          <label class="block text-xs font-semibold text-slate-700">${label}
            <input name="${key}" maxlength="${limit}" value="${escape(settings[key])}" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
          </label>`;
        return `
          <form onsubmit="PaymentController.saveSettings(event)" class="rounded-3xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 class="font-display font-bold text-slate-900">Payment details shown to patients (Main Admin)</h3>
            <p class="text-xs text-slate-500">Double-check every number. Patients send money to exactly what you enter here.</p>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              ${field("ewalletName", "E-wallet (e.g. GCash)", 60)}${field("ewalletAccountName", "E-wallet account name", 120)}${field("ewalletNumber", "E-wallet number", 40)}
              ${field("bankName", "Bank", 80)}${field("bankAccountName", "Bank account name", 120)}${field("bankAccountNumber", "Bank account number", 40)}
            </div>
            <div class="space-y-2">
              <p class="text-xs font-semibold text-slate-700">More accounts</p>
              <div id="paymentAccounts" class="space-y-2">${(settings.accounts || []).map(account => this.accountRow(account)).join("")}</div>
              <button type="button" onclick="PaymentController.addAccountRow()" class="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-medical-700">+ Add account</button>
            </div>
            <label class="block text-xs font-semibold text-slate-700">Instructions
              <textarea name="instructions" maxlength="600" rows="2" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">${escape(settings.instructions)}</textarea>
            </label>
            <label class="block text-xs font-semibold text-slate-700">QR code image (PNG or JPG, up to 1 MB)
              <input name="qr" type="file" accept="image/png,image/jpeg" class="mt-1 block w-full text-xs">
            </label>
            ${settings.qrImage ? `<img src="${escape(settings.qrImage)}" alt="Current QR code" class="max-h-40 rounded-xl border">
              <label class="flex items-center gap-2 text-xs"><input type="checkbox" name="removeQr"> Remove the current QR code</label>` : ""}
            <button type="submit" class="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white">Save payment details</button>
          </form>
        `;
      },

      async saveSettings(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const data = Object.fromEntries(new FormData(form));
        try {
          data.qr = await this.readFile(form.elements.qr.files[0], 1024 * 1024);
          data.removeQr = Boolean(form.elements.removeQr?.checked);
          data.accounts = this.readAccounts(form);
          if (!window.confirm("Save these payment details? Patients will send money to them.")) return;
          await window.ComdxApi.savePaymentSettings(data);
          UIRenderer.showToast("Payment details saved.", "success");
          await this.loadView();
        } catch (error) {
          UIRenderer.showToast(error.message || "Payment details could not be saved.", "error");
        }
      }
    };

document.addEventListener?.("click", event => {
  const button = event.target.closest?.("[data-avail-product]");
  if (button) void PaymentController.initiateProduct(button.dataset.availProduct);
});
