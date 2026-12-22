    /**
     * =========================================================================
     * MODULE 9: AdminController
     * - Interactive Analytics (Daily, Weekly, Monthly, Yearly)
     * - Broadcast Announcements to All Patients/Users
     * - Categorized & Searchable Directory (Patients, Subscribers, Staff, Admin)
     * - STRICT READ-ONLY INTEGRITY: Admin CANNOT edit/manipulate subscriber data
     * =========================================================================
     */
    const AdminController = {
      setSalesPeriod(period) {
        if (!["daily", "weekly", "monthly", "total"].includes(period)) return;
        AppState.adminSalesPeriod = period;
        UIRenderer.renderAdminAnalytics();
      },

      setCrudTab(tab) {
        if (!AppState.isMainAdmin() && tab !== "users") return;
        AppState.adminCrudTab = tab;
        UIRenderer.renderAdminCrud();
      },

      setUserCategory(category) {
        AppState.adminUserCategory = category;
        UIRenderer.renderAdminCrud();
      },

      setUserSearch(query) {
        AppState.adminUserSearch = query;
        UIRenderer.renderAdminCrud();
        const input = document.getElementById("adminUserSearchInput");
        if (input) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
      },

      openDirectMessage(email) {
        this.openCrudModal("direct-message", email);
      },

      async readNotificationAttachment(file) {
        if (!file) return null;
        if (file.size > 1024 * 1024) {
          throw new Error("Attachments must be 1 MB or smaller.");
        }
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Attachment could not be read."));
          reader.onerror = () => reject(reader.error || new Error("Attachment could not be read."));
          reader.readAsDataURL(file);
        });
        return { name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl };
      },

      async sendDirectMessage(e) {
        e.preventDefault();
        if (AppState.session.role !== "admin") {
          UIRenderer.showToast("Access denied: only Clinic Admin can message patients.", "error");
          return;
        }

        const recipientEmail = document.getElementById("directMessageRecipient").value;
        const recipient = AppState.managedUsers.find(record => record.role === "user" && record.email === recipientEmail);
        const title = document.getElementById("directMessageTitle").value.trim();
        const message = document.getElementById("directMessageBody").value.trim();
        const file = document.getElementById("directMessageFile").files[0];

        if (!recipient || !title || !message) {
          UIRenderer.showToast("Select a patient and enter a title and message.", "error");
          return;
        }
        let attachment = null;
        if (file) {
          try {
            attachment = await this.readNotificationAttachment(file);
          } catch (err) {
            console.error("Could not read notification attachment:", err);
            UIRenderer.showToast(err.message || "The attachment could not be read. Please choose another file.", "error");
            return;
          }
        }

        const notification = {
          id: "direct-" + Date.now(),
          title,
          message,
          recipientEmail,
          recipientName: recipient.name,
          date: new Date().toLocaleString(),
          createdAt: new Date().toISOString(),
          attachment,
          read: false
        };
        if (!await AppState.saveDirectNotification(notification)) {
          UIRenderer.showToast("The notification could not be saved. Remove the attachment or try again.", "error");
          return;
        }

        this.closeCrudModal();
        UIRenderer.renderAll();
        UIRenderer.showToast(`Notification sent to ${recipient.name}.`, "success");
      },

      async savePatientAccount(e) {
        e.preventDefault();
        if (AppState.session.role !== "admin") {
          UIRenderer.showToast("Access denied: only Clinic Admin can register patients.", "error");
          return;
        }

        const name = document.getElementById("crudPatientName").value.trim();
        const email = document.getElementById("crudPatientEmail").value.trim().toLowerCase();
        const username = document.getElementById("crudPatientUsername").value.trim();
        const password = document.getElementById("crudPatientPassword").value;
        const ageValue = document.getElementById("crudPatientAge").value;
        const phone = document.getElementById("crudPatientPhone").value.trim();

        if (AppState.managedUsers.some(record => record.email.toLowerCase() === email)) {
          UIRenderer.showToast("An account already uses that email address.", "error");
          return;
        }

        let result;
        try {
          result = await window.ComdxApi.createPatientAccount({
            name,
            email,
            username,
            password,
            branchId: AppState.selectedBranch,
            age: ageValue === "" ? null : Number(ageValue),
            phone
          });
        } catch (error) {
          UIRenderer.showToast(error.message || "Patient account could not be created.", "error");
          return;
        }

        const patient = {
          ...result.user,
          referrals: [],
          checkupsUsed: "0 / 0",
          points: 0
        };

        AppState.managedUsers.unshift(patient);
        const directorySaved = AppState.isMainAdmin() ? await AppState.saveAdminData() : true;

        this.closeCrudModal();
        AppState.adminUserCategory = "patients";
        AppState.adminUserSearch = "";
        this.setCrudTab("users");
        UIRenderer.showToast(
          directorySaved ? `Patient account created for ${name}.` : `Patient account created, but the admin directory snapshot could not be updated.`,
          directorySaved ? "success" : "warning"
        );
      },

      async saveService(e) {
        e.preventDefault();
        if (AppState.session.role !== "admin") {
          UIRenderer.showToast("Access denied: only Clinic Admin can create services.", "error");
          return;
        }

        const branchId = document.getElementById("crudServiceBranch").value;
        const name = document.getElementById("crudServiceName").value.trim();
        const description = document.getElementById("crudServiceDescription").value.trim();
        const details = document.getElementById("crudServiceDetails").value.trim();
        const price = Number(document.getElementById("crudServicePrice").value);
        const branch = BranchData[branchId];
        if (!branch || !name || !description || !details || !Number.isFinite(price) || price <= 0) {
          UIRenderer.showToast("Enter a service name, branch, description, details, and valid price.", "error");
          return;
        }

        const service = { id: `${branchId}-${Date.now()}`, name, description, details, price, icon: "stethoscope" };
        branch.services.unshift(service);
        if (!await AppState.saveAdminData()) {
          branch.services = branch.services.filter(item => item.id !== service.id);
          UIRenderer.showToast("Service was not created because clinic records could not be saved.", "error");
          return;
        }

        this.closeCrudModal();
        UIRenderer.renderAll();
        UIRenderer.showToast(`${name} added to ${branch.name}.`, "success");
      },

      async publishAnnouncement(e) {
        e.preventDefault();
        if (AppState.session.role !== "admin") {
          UIRenderer.showToast("Access Denied: Only Clinic Admin can publish announcements.", "error");
          return;
        }

        const title = document.getElementById("annTitle").value.trim();
        const audience = document.getElementById("annAudience").value;
        const priority = document.getElementById("annPriority").value;
        const message = document.getElementById("annMessage").value.trim();
        const file = document.getElementById("annAttachment").files[0];
        if (!title || !message) return;

        let attachment = null;
        if (file) {
          try {
            attachment = await this.readNotificationAttachment(file);
          } catch (err) {
            console.error("Could not read broadcast attachment:", err);
            UIRenderer.showToast(err.message || "The attachment could not be read. Please choose another file.", "error");
            return;
          }
        }

        const adminName = AppState.session.user?.name || "Clinic Admin";
        const createdAt = new Date().toISOString();
        const notification = {
          id: "broadcast-" + Date.now(),
          title: `[${priority} • ${audience}] ${title}`,
          message,
          audience,
          date: new Date().toLocaleString(),
          createdAt,
          attachment,
          read: false
        };
        const newAnn = {
          id: "ANN-" + Date.now(),
          title,
          audience,
          priority,
          message,
          attachment,
          broadcastId: notification.id,
          publishedBy: `${adminName} (Admin)`,
          date: new Date().toLocaleString()
        };

        AppState.announcements.unshift(newAnn);
        if (!await AppState.saveBroadcastNotification(notification)) {
          AppState.announcements.shift();
          UIRenderer.showToast("The announcement could not be saved. Remove the attachment or try again.", "error");
          return;
        }
        AppState.bannerDismissed = false;

        UIRenderer.renderAll();
        UIRenderer.showToast(`Announcement sent to ${audience}${attachment ? " with attachment" : ""}.`, "success");
      },

      async deleteAnnouncement(id) {
        if (AppState.session.role !== "admin") return;
        const previousAnnouncements = AppState.announcements;
        const previousBroadcasts = AppState.broadcastNotifications;
        const removed = AppState.announcements.find(announcement => announcement.id === id);
        AppState.announcements = AppState.announcements.filter(a => a.id !== id);
        if (removed?.broadcastId) {
          AppState.broadcastNotifications = AppState.broadcastNotifications.filter(
            notification => notification.id !== removed.broadcastId
          );
        }
        if (!await AppState.saveAdminData()) {
          AppState.announcements = previousAnnouncements;
          AppState.broadcastNotifications = previousBroadcasts;
          return;
        }
        UIRenderer.renderAll();
        UIRenderer.showToast("Announcement removed.", "warning");
      },

      openCrudModal(entityType, id = null) {
        if (AppState.session.role !== "admin") {
          UIRenderer.showToast("Access Denied: Only Clinic Admin can manage catalog items.", "error");
          return;
        }
        if (!AppState.isMainAdmin() && !["patient-account", "staff-account"].includes(entityType)) {
          UIRenderer.showToast("This action is available to the Main Admin only.", "error");
          return;
        }

        const modal = document.getElementById("adminCrudModal");
        const titleEl = document.getElementById("adminCrudModalTitle");
        const bodyEl = document.getElementById("adminCrudModalBody");

        if (entityType === "direct-message") {
          const patients = AppState.managedUsers.filter(record => record.role === "user");
          const selectedEmail = patients.some(patient => patient.email === id) ? id : "";
          titleEl.textContent = "Send Patient Notification";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.sendDirectMessage(event)" class="space-y-4">
              <div>
                <label for="directMessageRecipient" class="block text-xs font-bold text-slate-700 mb-1">Patient</label>
                <select id="directMessageRecipient" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">
                  <option value="">Select a patient</option>
                  ${patients.map(patient => `<option value="${UIRenderer.escapeHTML(patient.email)}" ${selectedEmail === patient.email ? "selected" : ""}>${UIRenderer.escapeHTML(patient.name)} · ${UIRenderer.escapeHTML(patient.email)}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="directMessageTitle" class="block text-xs font-bold text-slate-700 mb-1">Notification title</label>
                <input id="directMessageTitle" type="text" required maxlength="120" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="Appointment or account update">
              </div>
              <div>
                <label for="directMessageBody" class="block text-xs font-bold text-slate-700 mb-1">Message</label>
                <textarea id="directMessageBody" rows="4" required maxlength="2000" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="Write a private message to this patient"></textarea>
              </div>
              <div>
                <label for="directMessageFile" class="block text-xs font-bold text-slate-700 mb-1">Attachment (optional)</label>
                <input id="directMessageFile" type="file" class="w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700">
                <p class="mt-1 text-[11px] text-slate-500">One file, up to 1 MB. It will be available only in the selected patient's notification center.</p>
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">Send notification</button>
            </form>
          `;
        } else if (entityType === "patient-account") {
          titleEl.textContent = "Register Patient Account";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.savePatientAccount(event)" class="space-y-4">
              <p class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">Create a patient portal account. The patient can use this email to sign in and complete their profile.</p>
              <div>
                <label for="crudPatientName" class="block text-xs font-bold text-slate-700 mb-1">Full name</label>
                <input id="crudPatientName" type="text" required maxlength="120" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="Patient full name">
              </div>
              <div>
                <label for="crudPatientEmail" class="block text-xs font-bold text-slate-700 mb-1">Email address</label>
                <input id="crudPatientEmail" type="email" required maxlength="160" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="patient@example.com">
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label for="crudPatientUsername" class="block text-xs font-bold text-slate-700 mb-1">Username</label>
                  <input id="crudPatientUsername" type="text" required maxlength="40" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="Username">
                </div>
                <div>
                  <label for="crudPatientAge" class="block text-xs font-bold text-slate-700 mb-1">Age</label>
                  <input id="crudPatientAge" type="number" min="0" max="120" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="Optional">
                </div>
                <div>
                  <label for="crudPatientPhone" class="block text-xs font-bold text-slate-700 mb-1">Mobile</label>
                  <input id="crudPatientPhone" type="tel" maxlength="30" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="Optional">
                </div>
              </div>
              <div>
                <label for="crudPatientPassword" class="block text-xs font-bold text-slate-700 mb-1">Temporary password</label>
                <input id="crudPatientPassword" type="password" required minlength="8" maxlength="200" autocomplete="new-password" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="At least 8 characters">
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">Create patient account</button>
            </form>
          `;
        } else if (entityType === "services") {
          titleEl.textContent = "Create Clinic Service";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.saveService(event)" class="space-y-4">
              <div>
                <label for="crudServiceBranch" class="block text-xs font-bold text-slate-700 mb-1">Branch</label>
                <select id="crudServiceBranch" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">
                  ${Object.entries(BranchData).map(([branchId, branch]) => `<option value="${branchId}" ${AppState.selectedBranch === branchId ? "selected" : ""}>${branch.name}</option>`).join("")}
                </select>
              </div>
              <div>
                <label for="crudServiceName" class="block text-xs font-bold text-slate-700 mb-1">Service name</label>
                <input id="crudServiceName" type="text" required maxlength="120" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="e.g., Wellness Consultation">
              </div>
              <div>
                <label for="crudServiceDescription" class="block text-xs font-bold text-slate-700 mb-1">Description</label>
                <textarea id="crudServiceDescription" rows="2" required maxlength="500" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="What the service includes"></textarea>
              </div>
              <div>
                <label for="crudServiceDetails" class="block text-xs font-bold text-slate-700 mb-1">Appointment details</label>
                <input id="crudServiceDetails" type="text" required maxlength="160" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="Duration, preparation, or referral information">
              </div>
              <div>
                <label for="crudServicePrice" class="block text-xs font-bold text-slate-700 mb-1">Price (₱)</label>
                <input id="crudServicePrice" type="number" min="1" step="1" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" placeholder="650">
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">Create service</button>
            </form>
          `;
        } else if (entityType === "packages") {
          const existing = id ? CatalogData.packages.find(p => p.id === id) : null;
          titleEl.textContent = existing ? "Update Diagnostic Package / Bundle" : "Create New Package / Bundle";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.savePackage(event, '${id || ''}')" class="space-y-4">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Package / Bundle Name</label>
                <input type="text" id="crudPkgName" required value="${UIRenderer.escapeHTML(existing ? existing.name : '')}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="e.g., Diabetes Care Panel" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Category</label>
                  <select id="crudPkgCat" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm">
                    <option value="general" ${existing?.category === 'general' ? 'selected' : ''}>Annual Pass / General</option>
                    <option value="maternal" ${existing?.category === 'maternal' ? 'selected' : ''}>Maternal &amp; Child</option>
                    <option value="senior" ${existing?.category === 'senior' ? 'selected' : ''}>Senior Care</option>
                    <option value="diagnostics" ${existing?.category === 'diagnostics' ? 'selected' : ''}>Lab Diagnostics</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Regular Price (₱)</label>
                  <input type="number" id="crudPkgPrice" required min="1" value="${UIRenderer.escapeHTML(existing ? existing.regularPrice : 1200)}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Subscriber Discount (0–50%)</label>
                <input type="number" id="crudPkgDiscount" required min="0" max="50" value="${UIRenderer.escapeHTML(existing ? existing.subscriberDiscountPct : 30)}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Description</label>
                <textarea id="crudPkgDesc" rows="2" required class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm">${UIRenderer.escapeHTML(existing ? existing.description : 'Includes 12 FREE physician check-ups plus full diagnostic workup.')}</textarea>
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">
                ${existing ? 'Save Package Changes' : 'Create Package'}
              </button>
            </form>
          `;
        } else if (entityType === "medicines") {
          const existing = id ? CatalogData.medicines.find(m => m.id === id) : null;
          const assignedBranches = existing && Array.isArray(existing.branchIds)
            ? existing.branchIds
            : existing
              ? Object.keys(BranchData)
              : [AppState.selectedBranch];
          titleEl.textContent = existing ? "Update COMDX Pharmacy Medicine" : "Add New COMDX Pharmacy Medicine";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.saveMedicine(event, '${id || ''}')" class="space-y-4">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Medicine Name &amp; Packaging</label>
                <input type="text" id="crudMedName" required value="${UIRenderer.escapeHTML(existing ? existing.name : '')}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="e.g., Amlodipine 5mg (30 Tablets)" />
              </div>
              <div class="grid grid-cols-3 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Category</label>
                  <input type="text" id="crudMedCat" required value="${UIRenderer.escapeHTML(existing ? existing.category : 'Maintenance')}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Points Cost</label>
                  <input type="number" id="crudMedPts" required min="10" value="${UIRenderer.escapeHTML(existing ? existing.pointsCost : 150)}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Pharmacy Stock</label>
                  <input type="number" id="crudMedStock" required min="0" value="${UIRenderer.escapeHTML(existing ? existing.stock : 50)}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>
              <fieldset>
                <legend class="block text-xs font-bold text-slate-700 mb-2">Branches where patients can redeem this item</legend>
                <div class="grid grid-cols-2 gap-2">
                  ${Object.entries(BranchData).map(([branchId, branch]) => `
                    <label class="flex items-center gap-2 p-2 rounded-lg border border-slate-200 text-xs text-slate-700">
                      <input type="checkbox" name="crudMedBranch" value="${branchId}" ${assignedBranches.includes(branchId) ? "checked" : ""} class="accent-indigo-600">
                      ${UIRenderer.escapeHTML(branch.name)}
                    </label>
                  `).join("")}
                </div>
              </fieldset>
              <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong>Policy Enforcement:</strong> Item is automatically tagged as <em>COMDX Clinic Pharmacy Only</em> and requires Staff verification upon redemption.
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">
                ${existing ? 'Update Medicine' : 'Add to COMDX Pharmacy'}
              </button>
            </form>
          `;
        } else if (entityType === "staff-account") {
          titleEl.textContent = "Register New Clinic Staff Account";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.saveStaffAccount(event)" class="space-y-4">
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                <strong>Audit Safeguard:</strong> Admin may create Staff accounts for pharmacy verification. Patient subscriber records and points are system-verified and cannot be edited or manipulated.
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Staff Full Name</label>
                <input type="text" id="crudStaffName" required class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="e.g., RPh. Marco Antonio" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Clinic Email Address</label>
                <input type="email" id="crudStaffEmail" required class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="marco.staff@comdx.ph" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Temporary password</label>
                <input type="password" id="crudStaffPassword" required minlength="8" maxlength="200" autocomplete="new-password" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="At least 8 characters" />
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">
                Create Staff Account
              </button>
            </form>
          `;
        } else if (entityType === "admin-account") {
          titleEl.textContent = "Register Administrator";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.saveAdminAccount(event)" class="space-y-4">
              <div class="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs leading-5 text-indigo-950">
                <strong>Administrator access:</strong> Main Admins can access every branch and all global functions. Secondary Admins are restricted to their assigned branch and cannot create administrators or change global settings.
              </div>
              <div>
                <label for="crudAdminLevel" class="block text-xs font-bold text-slate-700 mb-1">Admin type</label>
                <select id="crudAdminLevel" required class="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm">
                  <option value="secondary" selected>Secondary Admin — one branch only</option>
                  <option value="main">Main Admin — all branches and global functions</option>
                </select>
              </div>
              <div>
                <label for="crudAdminName" class="block text-xs font-bold text-slate-700 mb-1">Administrator full name</label>
                <input id="crudAdminName" type="text" required maxlength="160" class="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" placeholder="Your full name">
              </div>
              <div>
                <label for="crudAdminEmail" class="block text-xs font-bold text-slate-700 mb-1">Administrator email</label>
                <input id="crudAdminEmail" type="email" required maxlength="160" class="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" placeholder="yourname@comdx.ph">
              </div>
              <div>
                <label for="crudAdminBranch" class="block text-xs font-bold text-slate-700 mb-1">Primary / assigned branch</label>
                <select id="crudAdminBranch" required class="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm">
                  ${Object.entries(BranchData).map(([branchId, branch]) => `<option value="${branchId}" ${AppState.selectedBranch === branchId ? "selected" : ""}>${branch.name}</option>`).join("")}
                </select>
                <p class="mt-1 text-[11px] text-slate-500">For a Secondary Admin, access is limited to this branch. A Main Admin can switch to every branch.</p>
              </div>
              <div>
                <label for="crudAdminPassword" class="block text-xs font-bold text-slate-700 mb-1">Initial password</label>
                <input id="crudAdminPassword" type="password" required minlength="8" maxlength="200" autocomplete="new-password" class="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" placeholder="At least 8 characters">
              </div>
              <button type="submit" class="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white transition hover:bg-slate-800">
                Create Administrator Account
              </button>
            </form>
          `;
        }

        modal.classList.remove("hidden");
      },

      closeCrudModal() {
        document.getElementById("adminCrudModal").classList.add("hidden");
      },

      async savePackage(e, id) {
        e.preventDefault();
        const name = document.getElementById("crudPkgName").value.trim();
        const category = document.getElementById("crudPkgCat").value;
        const regularPrice = Number(document.getElementById("crudPkgPrice").value);
        const subscriberDiscountPct = Math.min(50, Math.max(0, Number(document.getElementById("crudPkgDiscount").value)));
        const description = document.getElementById("crudPkgDesc").value.trim();

        const previousPackages = CatalogData.packages.map(pkg => ({ ...pkg }));
        const previousBranchPackages = Object.fromEntries(Object.entries(BranchData).map(([branchId, branch]) => [branchId, [...branch.packageIds]]));
        if (id) {
          const pkg = CatalogData.packages.find(p => p.id === id);
          if (pkg) {
            Object.assign(pkg, { name, category, regularPrice, subscriberDiscountPct, description });
          }
        } else {
          const pkg = {
            id: "pkg-" + Date.now(),
            category,
            badge: category.toUpperCase() + " BUNDLE",
            badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200",
            name,
            regularPrice,
            subscriberDiscountPct,
            billing: "/ bundle",
            subscribersCount: 0,
            description,
            inclusions: [
              "Includes 12 FREE Doctor Check-ups",
              `Up to ${subscriberDiscountPct}% Subscriber Discount Applied`,
              "Priority Clinic Diagnostic Lane"
            ],
            highlight: false
          };
          CatalogData.packages.push(pkg);
          BranchData[AppState.selectedBranch].packageIds.push(pkg.id);
        }
        if (!await AppState.saveAdminData()) {
          CatalogData.packages = previousPackages;
          Object.entries(previousBranchPackages).forEach(([branchId, packageIds]) => {
            BranchData[branchId].packageIds = packageIds;
          });
          return;
        }
        this.closeCrudModal();
        UIRenderer.renderAll();
        UIRenderer.showToast(id ? `Updated package: ${name}` : `Created new package: ${name}`, "success");
      },

      async deletePackage(id) {
        if (AppState.session.role !== "admin") return;
        const previousPackages = CatalogData.packages;
        const previousBranchPackages = Object.fromEntries(Object.entries(BranchData).map(([branchId, branch]) => [branchId, [...branch.packageIds]]));
        CatalogData.packages = CatalogData.packages.filter(p => p.id !== id);
        Object.values(BranchData).forEach(branch => {
          branch.packageIds = branch.packageIds.filter(packageId => packageId !== id);
        });
        if (!await AppState.saveAdminData()) {
          CatalogData.packages = previousPackages;
          Object.entries(previousBranchPackages).forEach(([branchId, packageIds]) => {
            BranchData[branchId].packageIds = packageIds;
          });
          return;
        }
        UIRenderer.renderAll();
        UIRenderer.showToast("Package deleted from catalog.", "warning");
      },

      async saveMedicine(e, id) {
        e.preventDefault();
        if (AppState.session.role !== "admin") {
          UIRenderer.showToast("Access denied: only Clinic Admin can manage pharmacy items.", "error");
          return;
        }
        const name = document.getElementById("crudMedName").value.trim();
        const category = document.getElementById("crudMedCat").value.trim();
        const pointsCost = Number(document.getElementById("crudMedPts").value);
        const stock = Number(document.getElementById("crudMedStock").value);
        const branchIds = Array.from(document.querySelectorAll('input[name="crudMedBranch"]:checked'))
          .map(input => input.value)
          .filter(branchId => Object.prototype.hasOwnProperty.call(BranchData, branchId));
        if (!name || !category || !Number.isFinite(pointsCost) || pointsCost < 10 ||
            !Number.isInteger(stock) || stock < 0 || branchIds.length === 0) {
          UIRenderer.showToast("Enter valid item details and select at least one branch.", "error");
          return;
        }

        const previousMedicines = CatalogData.medicines.map(medicine => ({ ...medicine }));
        let medicine;
        if (id) {
          medicine = CatalogData.medicines.find(m => m.id === id);
          if (!medicine) {
            UIRenderer.showToast("The pharmacy item could not be found.", "error");
            return;
          }
          Object.assign(medicine, { name, category, pointsCost, stock, branchIds });
        } else {
          medicine = {
            id: "med-" + Date.now(),
            name,
            category,
            pointsCost,
            stock,
            branchIds,
            exclusivity: "COMDX Clinic Pharmacy Only",
            icon: "pill"
          };
          CatalogData.medicines.push(medicine);
        }
        try {
          await window.ComdxApi.saveMedicine(medicine);
        } catch (error) {
          CatalogData.medicines = previousMedicines;
          UIRenderer.showToast(error.message || "Pharmacy item changes were not saved.", "error");
          return;
        }
        this.closeCrudModal();
        UIRenderer.renderAll();
        UIRenderer.showToast(id ? `Updated medicine: ${name}` : `Added ${name} to selected branches.`, "success");
      },

      async deleteMedicine(id) {
        if (AppState.session.role !== "admin") return;
        try {
          await window.ComdxApi.deleteMedicine(id);
        } catch (error) {
          UIRenderer.showToast(error.message || "The pharmacy item could not be removed.", "error");
          return;
        }
        CatalogData.medicines = CatalogData.medicines.filter(m => m.id !== id);
        UIRenderer.renderAll();
        UIRenderer.showToast("Medicine removed from COMDX Pharmacy catalog.", "warning");
      },

      async saveStaffAccount(e) {
        e.preventDefault();
        const name = document.getElementById("crudStaffName").value.trim();
        const email = document.getElementById("crudStaffEmail").value.trim().toLowerCase();
        const password = document.getElementById("crudStaffPassword").value;
        if (AppState.session.role !== "admin") {
          UIRenderer.showToast("Access denied: only Clinic Admin can create staff accounts.", "error");
          return;
        }

        let result;
        try {
          result = await window.ComdxApi.createPatientAccount({
            name,
            email,
            username: email.split("@")[0],
            password,
            role: "staff",
            branchId: AppState.selectedBranch
          });
        } catch (error) {
          UIRenderer.showToast(error.message || "Staff account could not be created.", "error");
          return;
        }

        AppState.managedUsers.unshift({
          ...result.user,
          name,
          email,
          checkupsUsed: "N/A",
          points: 0
        });
        const saved = AppState.isMainAdmin() ? await AppState.saveAdminData() : true;
        this.closeCrudModal();
        UIRenderer.renderAll();
        UIRenderer.showToast(
          saved ? `Registered Clinic Staff account: ${name}` : "Staff account created, but the admin directory snapshot could not be updated.",
          saved ? "success" : "warning"
        );
      },

      async saveAdminAccount(e) {
        e.preventDefault();
        if (!AppState.isMainAdmin()) {
          UIRenderer.showToast("Access denied: only the permanent Main Admin can create a Secondary Admin.", "error");
          return;
        }
        const name = document.getElementById("crudAdminName").value.trim();
        const email = document.getElementById("crudAdminEmail").value.trim().toLowerCase();
        const password = document.getElementById("crudAdminPassword").value;
        const branchId = document.getElementById("crudAdminBranch").value;
        const adminLevel = document.getElementById("crudAdminLevel").value;
        try {
          const result = await window.ComdxApi.createPatientAccount({
            name,
            email,
            username: email.split("@")[0],
            password,
            role: "admin",
            adminLevel,
            branchId
          });
          AppState.managedUsers.unshift({
            ...result.user,
            name,
            email,
            checkupsUsed: "N/A",
            points: 0
          });
          const saved = await AppState.saveAdminData();
          this.closeCrudModal();
          UIRenderer.renderAll();
          UIRenderer.showToast(
            saved
              ? `${adminLevel === "main" ? "Main" : "Secondary"} Admin account created for ${name}.`
              : "Administrator account created, but the directory snapshot could not be updated.",
            saved ? "success" : "warning"
          );
        } catch (error) {
          UIRenderer.showToast(error.message || "Administrator account could not be created.", "error");
        }
      },

      async setAccountActive(id, active) {
        if (!AppState.isMainAdmin()) return;
        const account = AppState.managedUsers.find(user => user.id === id);
        const name = account?.name || "this account";
        const question = active
          ? `Reactivate ${name}? They will be able to sign in again.`
          : `Deactivate ${name}? They are signed out and cannot sign in until reactivated.`;
        if (!window.confirm(question)) return;
        try {
          if (active) await window.ComdxApi.reactivateAccount(id);
          else await window.ComdxApi.deactivateAccount(id);
          if (account) account.status = active ? "Active" : "Inactive";
          UIRenderer.renderAdminCrud();
          UIRenderer.showToast(`${name} ${active ? "reactivated" : "deactivated"}.`, "success");
        } catch (error) {
          UIRenderer.showToast(error.message || "The account could not be updated.", "error");
        }
      }
    };
