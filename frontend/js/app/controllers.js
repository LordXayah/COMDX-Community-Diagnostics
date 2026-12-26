    /**
     * =========================================================================
     * MODULE 4: i18nController
     * =========================================================================
     */
    const i18nController = {
      t(key) {
        return i18nTranslations.en[key] || key;
      },

      applyTranslations() {
        document.querySelectorAll("[data-i18n]").forEach(el => {
          const key = el.getAttribute("data-i18n");
          const translated = this.t(key);
          if (translated) el.textContent = translated;
        });
      }
    };

    const DisplayZoom = {
      levels: [25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100],
      level: 100,
      supported: false,

      init() {
        this.supported = "zoom" in document.documentElement.style;
        if (this.supported) {
          try {
            const saved = localStorage.getItem("comdx_display_zoom");
            if (saved !== null) {
              const level = Number(saved);
              if (this.levels.includes(level)) this.level = level;
              else if ([110, 120, 130, 140, 150].includes(level)) {
                this.level = 100;
                localStorage.setItem("comdx_display_zoom", "100");
              } else {
                console.warn("Invalid saved display zoom:", saved);
              }
            }
          } catch (error) {
            console.warn("Could not load display zoom:", error);
          }
          this.syncSession();
        }
        this.renderControls();
      },

      apply() {
        const style = document.documentElement?.style;
        if (!style) return;
        style.zoom = String(this.level / 100);
        style.setProperty("--display-scale", String(this.level / 100));
        style.setProperty("--zoom-control-scale", String(100 / this.level));
      },

      syncSession() {
        if (AppState.session?.role) {
          this.apply();
          return;
        }
        const style = document.documentElement?.style;
        if (!style) return;
        style.zoom = "1";
        style.setProperty("--display-scale", "1");
        style.setProperty("--zoom-control-scale", "1");
      },

      renderControls() {
        if (typeof document.querySelectorAll !== "function") return;
        document.querySelectorAll(".zoom-controls").forEach(group => {
          if (!group || typeof group.querySelector !== "function") return;
          const out = group.querySelector('[data-zoom="out"]');
          const reset = group.querySelector('[data-zoom="reset"]');
          const increase = group.querySelector('[data-zoom="in"]');
          if (!out || !reset || !increase) return;
          out.disabled = !this.supported || this.level === this.levels[0];
          increase.disabled = !this.supported || this.level === this.levels[this.levels.length - 1];
          reset.disabled = !this.supported;
          reset.textContent = this.supported ? `${this.level}%` : "Browser zoom";
          reset.setAttribute("aria-label", this.supported
            ? `Reset zoom, currently ${this.level} percent`
            : "Use your browser's zoom controls");
          group.title = this.supported ? "" : "Display zoom is unavailable. Use your browser's zoom controls.";
        });
      },

      change(action) {
        if (!this.supported) return;
        const index = this.levels.indexOf(this.level);
        if (action === "out") this.level = this.levels[Math.max(0, index - 1)];
        else if (action === "in") this.level = this.levels[Math.min(this.levels.length - 1, index + 1)];
        else if (action === "reset") this.level = 100;
        else {
          console.warn("Unknown display zoom action:", action);
          return;
        }
        this.apply();
        this.renderControls();
        try {
          localStorage.setItem("comdx_display_zoom", String(this.level));
        } catch (error) {
          console.warn("Could not save display zoom:", error);
        }
      }
    };

    const BranchController = {
      setBranch(branchId) {
        if (!Object.prototype.hasOwnProperty.call(BranchData, branchId)) return;
        if (AppState.session?.role === "staff" || AppState.isSecondaryAdmin()) {
          UIRenderer.showToast("This account is assigned to one branch.", "info");
          document.getElementById("branchSelector").value = AppState.selectedBranch;
          return;
        }
        AppState.selectedBranch = branchId;
        try {
          localStorage.setItem("comdx_branch", branchId);
        } catch (err) {
          console.warn("Could not save selected branch:", err);
        }
        UIRenderer.renderAll();
        UIRenderer.showToast(`${BranchData[branchId].name} branch selected.`, "info");
      }
    };

    const LegalController = {
      open(key) {
        const policy = window.ComdxLegalPolicies?.[key];
        if (!policy) {
          UIRenderer.showToast("This policy is unavailable.", "error");
          return;
        }
        document.getElementById("legalPolicyTitle").textContent = policy.title;
        document.getElementById("legalPolicyBody").innerHTML = policy.sections
          .map(([heading, text]) => `<section class="legal-policy-section"><h4>${UIRenderer.escapeHTML(heading)}</h4><p>${UIRenderer.escapeHTML(text)}</p></section>`)
          .join("");
        document.getElementById("legalPolicyDialog").showModal();
      }
    };

    const CalendarController = {
      async load(force = false) {
        if (!AppState.session.role || AppState.calendarLoading || (AppState.calendarLoaded && !force)) return;
        AppState.calendarLoading = true;
        try {
          const result = await window.ComdxApi.calendarEvents();
          AppState.calendarEvents = Array.isArray(result.events) ? result.events : [];
          AppState.calendarLoaded = true;
          this.render();
        } catch (error) {
          UIRenderer.showToast(error.message || "Calendar events could not be loaded.", "error");
        } finally {
          AppState.calendarLoading = false;
        }
      },

      dateKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      },

      today() {
        return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
      },

      parseDay(key) {
        return new Date(`${key}T12:00:00`);
      },

      setView(view) {
        if (!["month", "week", "schedule"].includes(view)) return;
        // Week view opens on today, or on the 1st when another month is showing.
        if (view === "week" && !AppState.calendarDay.startsWith(AppState.calendarMonth)) {
          AppState.calendarDay = this.today().startsWith(AppState.calendarMonth) ? this.today() : `${AppState.calendarMonth}-01`;
        }
        AppState.calendarView = view;
        this.render();
      },

      goToDate(key) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
        AppState.calendarDay = key;
        AppState.calendarMonth = key.slice(0, 7);
        this.render();
      },

      // Arrows move by one week in the week view and by one month otherwise.
      changeMonth(offset) {
        if (AppState.calendarView === "week") {
          const day = this.parseDay(AppState.calendarDay);
          day.setDate(day.getDate() + offset * 7);
          return this.goToDate(this.dateKey(day));
        }
        const [year, month] = AppState.calendarMonth.split("-").map(Number);
        this.goToDate(this.dateKey(new Date(year, month - 1 + offset, 1, 12)));
      },

      goToToday() {
        this.goToDate(this.today());
      },

      weekDays() {
        const monday = this.parseDay(AppState.calendarDay);
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        return Array.from({ length: 7 }, (_, index) => {
          const day = new Date(monday);
          day.setDate(monday.getDate() + index);
          return day;
        });
      },

      eventChip(event, withTime = false) {
        const time = withTime && event.startTime ? `${event.startTime}${event.endTime ? `–${event.endTime}` : ""} ` : "";
        return `<button type="button" class="block w-full truncate rounded bg-medical-100 px-1 py-0.5 text-left text-[10px] font-semibold text-medical-800" data-card-kind="event" data-card-id="${UIRenderer.escapeHTML(event.id)}">${UIRenderer.escapeHTML(time + event.title)}</button>`;
      },

      weekHTML(events) {
        const days = this.weekDays();
        const keys = days.map(day => this.dateKey(day));
        const inWeek = events.filter(event => keys.includes(event.date));
        const hourOf = time => Number(String(time).slice(0, 2));
        const timed = inWeek.filter(event => event.startTime);
        const first = Math.min(8, ...timed.map(event => hourOf(event.startTime)));
        const last = Math.max(18, ...timed.map(event => hourOf(event.startTime)));
        const hourLabel = hour => `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
        const row = (label, cell) => `<div class="pr-1 pt-1 text-right text-[10px] text-slate-400">${label}</div>${keys.map(key => `<div class="min-h-10 space-y-1 border-l border-t border-slate-200 p-0.5">${cell(key)}</div>`).join("")}`;
        const head = days.map((day, index) => `<div class="py-1 text-center">
          <span class="block text-[10px] font-bold uppercase text-slate-400">${day.toLocaleDateString("en-PH", { weekday: "short" })}</span>
          <span class="inline-block rounded-full px-2 text-sm font-bold ${keys[index] === this.today() ? "bg-medical-600 text-white" : "text-slate-700"}">${day.getDate()}</span>
        </div>`).join("");
        const allDay = inWeek.some(event => !event.startTime)
          ? row("All day", key => inWeek.filter(event => event.date === key && !event.startTime).map(event => this.eventChip(event)).join(""))
          : "";
        const hours = Array.from({ length: last - first + 1 }, (_, index) => first + index).map(hour =>
          row(hourLabel(hour), key => timed.filter(event => event.date === key && hourOf(event.startTime) === hour).map(event => this.eventChip(event, true)).join(""))
        ).join("");
        return `<div class="overflow-x-auto"><div class="grid" style="min-width: 40rem; grid-template-columns: 3.5rem repeat(7, minmax(0, 1fr))"><div></div>${head}${allDay}${hours}</div></div>`;
      },

      eventCard(event) {
        const escape = value => UIRenderer.escapeHTML(value);
        const time = event.startTime ? ` · ${event.startTime}${event.endTime ? `–${event.endTime}` : ""}` : "";
        return `<article class="detail-card rounded-xl border border-slate-200 bg-slate-50 p-3" data-card-kind="event" data-card-id="${escape(event.id)}">
          <button type="button" class="card-summary flex w-full flex-wrap items-start justify-between gap-3">
            <span class="text-left"><span class="block text-sm font-bold text-slate-900">${escape(event.title)}</span><span class="card-detail-hint">${escape(event.branch)} · ${escape(event.location || event.topic)}${escape(time)}</span></span>
            <time datetime="${escape(event.date)}" class="shrink-0 rounded-lg bg-medical-100 px-2 py-1 text-[11px] font-bold text-medical-800">${this.parseDay(escape(event.date)).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</time>
          </button>
        </article>`;
      },

      normalizedEvents() {
        return AppState.calendarEvents.map(event => ({
          ...event,
          id: String(event.id),
          date: String(event.date).slice(0, 10),
          startTime: String(event.startTime || "").slice(0, 5),
          endTime: String(event.endTime || "").slice(0, 5),
          branch: event.branch || BranchData[event.branchId]?.name || event.branchId
        })).sort((a, b) => `${a.date}${a.startTime || ""}`.localeCompare(`${b.date}${b.startTime || ""}`));
      },

      render() {
        const grid = document.getElementById("communityCalendarGrid");
        const list = document.getElementById("communityCalendarList");
        const monthLabel = document.getElementById("communityCalendarMonth");
        const staffPanel = document.getElementById("calendarStaffPanel");
        if (!grid || !list || !monthLabel) return;
        const query = String(document.getElementById("communityCalendarSearch")?.value || "").trim().toLowerCase();
        const allEvents = this.normalizedEvents();
        const events = allEvents.filter(event =>
          !query || `${event.date} ${event.title} ${event.branch} ${event.topic} ${event.location}`.toLowerCase().includes(query)
        );
        const view = AppState.calendarView;
        const [year, month] = AppState.calendarMonth.split("-").map(Number);
        const monthDate = new Date(year, month - 1, 1);
        const monthName = monthDate.toLocaleDateString("en-PH", { month: "long", year: "numeric" });
        const empty = text => `<p class="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">${text}</p>`;
        const viewSelect = document.getElementById("communityCalendarView");
        if (viewSelect) viewSelect.value = view;

        if (view === "week") {
          const days = this.weekDays();
          const short = day => day.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
          monthLabel.textContent = `${short(days[0])} – ${short(days[6])}, ${days[6].getFullYear()}`;
          grid.innerHTML = this.weekHTML(events);
        } else if (view === "schedule") {
          // A search looks through past events too.
          const from = query ? "" : AppState.calendarDay.startsWith(AppState.calendarMonth) ? AppState.calendarDay : `${AppState.calendarMonth}-01`;
          const upcoming = events.filter(event => event.date >= from);
          monthLabel.textContent = query ? "Search results" : `From ${this.parseDay(from).toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" })}`;
          grid.innerHTML = upcoming.length
            ? `<div class="space-y-3">${upcoming.map(event => this.eventCard(event)).join("")}</div>`
            : empty(query ? "No matching calendar events." : "No events from this date. Use the arrows to look at other months.");
        } else {
          monthLabel.textContent = monthName;
          const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
          const cells = Array.from({ length: (monthDate.getDay() + 6) % 7 }, () => '<div class="min-h-20 rounded-lg bg-slate-50"></div>');
          const dayCount = new Date(year, month, 0).getDate();
          for (let day = 1; day <= dayCount; day++) {
            const date = `${AppState.calendarMonth}-${String(day).padStart(2, "0")}`;
            const marked = events.filter(event => event.date === date);
            cells.push(`<div class="min-h-20 min-w-0 rounded-lg border border-slate-200 p-1.5">
              <span class="inline-block rounded-full px-1 text-[11px] font-semibold ${date === this.today() ? "bg-medical-600 text-white" : "text-slate-500"}">${day}</span>
              <div class="mt-1 space-y-1">${marked.map(event => this.eventChip(event)).join("")}</div>
            </div>`);
          }
          grid.innerHTML = `<div class="grid grid-cols-7 gap-1 text-center">${dayNames.map(day => `<div class="py-1 text-[10px] font-bold uppercase text-slate-400">${day}</div>`).join("")}${cells.join("")}</div>`;
        }
        // The schedule view is already a list.
        list.innerHTML = view === "schedule" ? ""
          : events.length ? events.map(event => this.eventCard(event)).join("") : empty("No matching calendar events.");
        const canManage = ["staff", "admin"].includes(AppState.session.role);
        staffPanel?.classList.toggle("hidden", !canManage);
        const branchSelect = document.getElementById("calendarEventBranch");
        if (canManage && branchSelect) {
          const options = Object.entries(BranchData)
            .filter(([id]) => AppState.isMainAdmin() || id === AppState.session.user.branchId)
            .map(([id, branch]) => `<option value="${UIRenderer.escapeHTML(id)}">${UIRenderer.escapeHTML(branch.name)}</option>`)
            .join("");
          branchSelect.innerHTML = options;
          branchSelect.disabled = AppState.session.role === "staff" || AppState.isSecondaryAdmin();
        }
        if (window.lucide) lucide.createIcons();
      },

      async create(submitEvent) {
        submitEvent.preventDefault();
        const form = submitEvent.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
          const branchId = AppState.session.role === "staff"
            ? AppState.session.user.branchId
            : document.getElementById("calendarEventBranch").value;
          const result = await window.ComdxApi.createCalendarEvent({
            branchId,
            title: document.getElementById("calendarEventTitle").value.trim(),
            date: document.getElementById("calendarEventDate").value,
            startTime: document.getElementById("calendarEventStart").value,
            endTime: document.getElementById("calendarEventEnd").value,
            audience: document.getElementById("calendarEventAudience").value.trim(),
            location: document.getElementById("calendarEventLocation").value.trim(),
            registrationUrl: document.getElementById("calendarEventUrl").value.trim(),
            topic: document.getElementById("calendarEventTopic").value.trim()
          });
          AppState.calendarEvents = [result.event, ...AppState.calendarEvents];
          AppState.calendarMonth = result.event.date.slice(0, 7);
          form.reset();
          this.render();
          UIRenderer.showToast("Calendar event added.", "success");
        } catch (error) {
          UIRenderer.showToast(error.message || "Calendar event could not be added.", "error");
        } finally {
          button.disabled = false;
        }
      },

      async remove(id) {
        if (!window.confirm("Remove this calendar event?")) return;
        try {
          await window.ComdxApi.deleteCalendarEvent(id);
          AppState.calendarEvents = AppState.calendarEvents.filter(event => String(event.id) !== String(id));
          this.render();
          document.getElementById("cardDetailDialog").close();
          UIRenderer.showToast("Calendar event removed.", "success");
        } catch (error) {
          UIRenderer.showToast(error.message || "Calendar event could not be removed.", "error");
        }
      }
    };

    /**
     * =========================================================================
     * MODULE 5: AuthController (Patient, Clinic Staff & Admin Authentication)
     * =========================================================================
     */
    const AuthController = {
      openAuthModal(tab = "login") {
        this.switchAuthTab(tab);
        UIRenderer.navigateTo("auth");
      },

      switchAuthTab(tab) {
        const loginForm = document.getElementById("loginForm");
        const registerForm = document.getElementById("registerForm");
        const tabLoginBtn = document.getElementById("tabLoginBtn");
        const tabRegisterBtn = document.getElementById("tabRegisterBtn");
        if (!loginForm || !registerForm) return;
        document.getElementById("forgotPasswordForm").classList.add("hidden");
        document.getElementById("resetCodeForm").classList.add("hidden");
        document.getElementById("resetRequestStatus").textContent = "";

        if (tab === "login") {
          loginForm.classList.remove("hidden");
          registerForm.classList.add("hidden");
          tabLoginBtn.className = "py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white text-slate-900 shadow-xs transition";
          tabRegisterBtn.className = "py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 transition";
        } else {
          loginForm.classList.add("hidden");
          registerForm.classList.remove("hidden");
          tabRegisterBtn.className = "py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white text-slate-900 shadow-xs transition";
          tabLoginBtn.className = "py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 transition";
        }
      },

      openForgotPassword() {
        this.switchAuthTab("login");
        document.getElementById("loginForm").classList.add("hidden");
        document.getElementById("forgotPasswordForm").classList.remove("hidden");
        const email = document.getElementById("resetRequestEmail");
        email.value = document.getElementById("loginEmail").value.trim();
        email.focus();
      },

      async handleForgotPassword(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const status = document.getElementById("resetRequestStatus");
        button.disabled = true;
        status.textContent = "Sending your code...";
        try {
          const email = document.getElementById("resetRequestEmail").value.trim();
          const result = await window.ComdxApi.forgotPassword(email);
          form.classList.add("hidden");
          const next = document.getElementById("resetCodeForm");
          next.reset();
          next.dataset.email = email;
          next.classList.remove("hidden");
          document.getElementById("resetCodeStatus").textContent = result.message;
          status.textContent = "";
          document.getElementById("resetCode").focus();
        } catch (error) {
          status.textContent = error.message || "Password reset is unavailable. Please try again.";
        } finally {
          button.disabled = false;
        }
      },

      async handleResetCode(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const status = document.getElementById("resetCodeStatus");
        const password = document.getElementById("resetPassword").value;
        if (password !== document.getElementById("resetPasswordAgain").value) {
          status.textContent = "The passwords do not match.";
          return;
        }
        button.disabled = true;
        try {
          const result = await window.ComdxApi.resetPassword(form.dataset.email, document.getElementById("resetCode").value.trim(), password);
          form.reset();
          this.switchAuthTab("login");
          UIRenderer.showToast(result.message, "success");
        } catch (error) {
          status.textContent = error.message || "Password could not be changed. Please try again.";
        } finally {
          button.disabled = false;
        }
      },

      async handleLogin(e) {
        e.preventDefault();
        const email = document.getElementById("loginEmail").value.trim().toLowerCase();
        const password = document.getElementById("loginPassword").value;
        try {
          const login = await window.ComdxApi.login({ email, password });
          const bootstrap = await window.ComdxApi.bootstrap();
          AppState.applyServerBootstrap(bootstrap);
          AppState.selectedBranch = login.branchId;
          try {
            localStorage.setItem("comdx_branch", login.branchId);
          } catch (err) {
            console.warn("Could not save selected branch:", err);
          }
          if (AppState.isMainAdmin() && !bootstrap.preview && !bootstrap.adminState) {
            await AppState.saveAdminData();
          }
          UIRenderer.navigateTo(login.preview ? "messages" :
            AppState.session.role === "admin" ? "admin-analytics" :
              AppState.session.role === "staff" ? "staff-queue" :
                AppState.session.user?.isSubscribed ? "dashboard" : "packages"
          );
          UIRenderer.renderAll();
          UIRenderer.showToast(`Signed in as ${AppState.session.user.name} at ${BranchData[login.branchId].name}.`, "success");
        } catch (error) {
          UIRenderer.showToast(error.message || "Sign-in failed.", "error");
        }
      },

      // Shows or hides the email code step. A changed email address needs a new code.
      resetSignupCode(show = false) {
        const fields = document.getElementById("signupCodeFields");
        document.getElementById("regEmailCode").value = "";
        fields.disabled = !show;
        fields.classList.toggle("hidden", !show);
      },

      // Returns false when this server cannot send email, so no code is needed.
      async sendSignupCode() {
        const email = document.getElementById("regEmail").value.trim().toLowerCase();
        // A double click must not send a second code that replaces the first.
        if (this.sendingSignupCode) return true;
        this.sendingSignupCode = true;
        try {
          const sent = await window.ComdxApi.signupCode(email);
          if (!sent.required) return false;
          this.resetSignupCode(true);
          document.getElementById("regEmailCode").focus();
          UIRenderer.showToast(sent.message, "success");
        } catch (error) {
          UIRenderer.showToast(error.message || "We could not send the code.", "error");
        } finally {
          this.sendingSignupCode = false;
        }
        return true;
      },

      async handleRegister(e) {
        e.preventDefault();
        // First submit emails the code; the second one, with the code filled in, creates the account.
        if (document.getElementById("signupCodeFields").disabled && await this.sendSignupCode()) return;
        const name = document.getElementById("regName").value.trim();
        const email = document.getElementById("regEmail").value.trim().toLowerCase();
        const password = document.getElementById("regPassword").value;
        const refCode = document.getElementById("regReferral").value.trim().toUpperCase();
        const branchId = document.getElementById("regBranch").value;
        const phone = document.getElementById("regPhone").value.trim();
        try {
          const result = await window.ComdxApi.register({
            name,
            email,
            username: email.split("@")[0],
            password,
            phone,
            age: Number(document.getElementById("regAge").value),
            guardian: await MinorController.guardian(),
            referralCode: refCode,
            emailCode: document.getElementById("regEmailCode").value.trim(),
            branchId,
            privacyConsent: document.getElementById("regConsent").checked,
            guidelinesAccepted: document.getElementById("regGuidelines").checked,
            preferredLanguage: "en"
          });
          if (result.pendingApproval) {
            e.target.reset();
            this.resetSignupCode();
            MinorController.toggleGuardianFields();
            this.switchAuthTab("login");
            UIRenderer.showToast("Registration sent. The clinic will check the consent form and email you the result.", "success");
            return;
          }
          this.resetSignupCode();
          const bootstrap = await window.ComdxApi.bootstrap();
          AppState.applyServerBootstrap(bootstrap);
          UIRenderer.navigateTo("packages");
          UIRenderer.showToast(
            result.referredBy
              ? `Welcome, ${name}! Your referral code was applied.`
              : `Welcome to COMDX, ${name}! Subscribe to the ₱999 Pass for a year of care and discounts.`,
            "success"
          );
        } catch (error) {
          UIRenderer.showToast(error.message || "Account registration failed.", "error");
        }
      },

      async quickDemoLogin(profileType) {
        const buttons = document.querySelectorAll("[data-demo-role]");
        buttons.forEach(button => { button.disabled = true; });
        try {
          const login = await window.ComdxApi.loginDemo(profileType);
          AppState.session = { role: null, user: null };
          UIRenderer.navigateTo("auth");
          const bootstrap = await window.ComdxApi.bootstrap();
          AppState.applyServerBootstrap(bootstrap);
          UIRenderer.navigateTo(login.preview ? "messages" :
            AppState.session.role === "admin" ? "admin-analytics" :
              AppState.session.role === "staff" ? "staff-queue" :
                AppState.session.user?.isSubscribed ? "dashboard" : "packages");
          UIRenderer.showToast(`Testing as ${AppState.session.user.name}.`, "success");
        } catch (error) {
          UIRenderer.showToast(error.message || "Testing role switch failed.", "error");
        } finally {
          buttons.forEach(button => { button.disabled = false; });
        }
      },

      async logout() {
        try {
          await window.ComdxApi.logout();
        } catch (error) {
          console.error("Could not end the server session:", error);
          UIRenderer.showToast(error.message || "Could not end the server session.", "error");
          return;
        }
        AppState.session = { role: null, user: null };
        document.getElementById("loginForm").reset();
        this.openAuthModal("login");
        UIRenderer.showToast("Signed out of COMDX Portal.", "info");
      }
    };

    const ProfileController = {
      async saveProfile(e) {
        e.preventDefault();
        if (AppState.session.role !== "user" || !AppState.session.user) {
          UIRenderer.openAccountRequiredModal("Sign in as a patient to manage your account profile.");
          return;
        }

        const user = AppState.session.user;
        const previousUser = { ...user };
        const previousEmail = user.email;
        const name = document.getElementById("profileFullName").value.trim();
        const username = document.getElementById("profileUsername").value.trim();
        const email = document.getElementById("profileEmail").value.trim().toLowerCase();
        const ageValue = document.getElementById("profileAge").value;

        if (!name || !username || !email) {
          UIRenderer.showToast("Full name, username, and email are required.", "error");
          return;
        }

        user.name = name;
        user.username = username;
        user.email = email;
        user.age = ageValue === "" ? null : Number(ageValue);
        user.currentPassword = document.getElementById("profilePassword").value;
        if (!user.currentPassword) {
          Object.assign(user, previousUser);
          UIRenderer.showToast("Enter your current password to save changes.", "error");
          return;
        }
        user.phone = document.getElementById("profilePhone").value.trim();

        const managedUser = AppState.managedUsers.find(entry => entry.email === previousEmail);
        if (managedUser) Object.assign(managedUser, {
          name, email, username, age: user.age, phone: user.phone
        });
        const saved = await AppState.saveSession();
        delete user.currentPassword;
        if (!saved) {
          Object.assign(user, previousUser);
          if (managedUser) Object.assign(managedUser, {
            name: previousUser.name,
            email: previousEmail,
            username: previousUser.username,
            age: previousUser.age,
            phone: previousUser.phone
          });
          // The form is left as typed, so a mistyped password can simply be corrected.
          return;
        }
        UIRenderer.renderAll();
        UIRenderer.showToast("Profile details updated.", "success");
      },

      async changePassword(e) {
        e.preventDefault();
        const form = e.target;
        const current = document.getElementById("currentPassword").value;
        const next = document.getElementById("newPassword").value;
        if (next !== document.getElementById("confirmPassword").value) {
          UIRenderer.showToast("The new passwords do not match.", "error");
          return;
        }
        try {
          const changed = await window.ComdxApi.changePassword(current, next);
          form.reset();
          UIRenderer.showToast(changed.message, "success");
        } catch (error) {
          UIRenderer.showToast(error.message || "Your password could not be changed.", "error");
        }
      }
    };

    const ServiceController = {
      selectedService: null,
      selectedBranch: null,

      openBooking(serviceId) {
        if (AppState.session.role !== "user") {
          UIRenderer.openAccountRequiredModal("Sign in as a patient to request a clinic service appointment.");
          return;
        }

        const branchId = AppState.selectedBranch;
        const offer = ServiceOffers.find(item => item.id === serviceId);
        const service = offer
          ? { ...offer, price: AppState.session.user?.isSubscribed ? offer.subscriber : offer.regular }
          : BranchData[branchId].services.find(item => item.id === serviceId);
        if (!service) {
          UIRenderer.showToast("That service is not available at the selected branch.", "error");
          return;
        }

        this.selectedService = service;
        this.selectedBranch = branchId;
        document.getElementById("serviceBookingTitle").textContent = service.name;
        document.getElementById("serviceBookingBranch").textContent = `${BranchData[branchId].name} Branch`;
        document.getElementById("serviceBookingDetails").textContent = offer
          ? `Price ₱${service.price.toLocaleString()} at the branch`
          : `${service.details} · Sample price ₱${service.price.toLocaleString()}`;

        const now = new Date();
        const minDate = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
        const dateInput = document.getElementById("serviceBookingDate");
        dateInput.min = minDate;
        dateInput.value = minDate;
        document.getElementById("serviceBookingTime").value = "";
        document.getElementById("serviceBookingModal").classList.remove("hidden");
        if (window.lucide) lucide.createIcons();
      },

      closeBooking() {
        document.getElementById("serviceBookingModal").classList.add("hidden");
        this.selectedService = null;
        this.selectedBranch = null;
      },

      async submitBooking(e) {
        e.preventDefault();
        if (AppState.session.role !== "user" || !AppState.session.user || !this.selectedService || !this.selectedBranch) {
          UIRenderer.showToast("Please select a service and sign in as a patient before booking.", "error");
          return;
        }

        const date = document.getElementById("serviceBookingDate").value;
        const time = document.getElementById("serviceBookingTime").value;
        if (!date || !time) {
          UIRenderer.showToast("Choose a preferred date and time to continue.", "error");
          return;
        }

        const payload = { kind: "service", serviceId: this.selectedService.id, branchId: this.selectedBranch, date, time };
        const title = `${this.selectedService.name} on ${date} at ${time}`;
        this.closeBooking();
        await PaymentController.openBooking({ title, payload });
      }
    };

    /**
     * =========================================================================
     * MODULE 7: PharmacyController (Referrals & COMDX Claims)
     * =========================================================================
     */
    const PharmacyController = {
      async copyReferralCode() {
        const code = AppState.session.user?.referralCode;
        if (!code) {
          UIRenderer.showToast("Your referral code is unavailable.", "error");
          return;
        }
        try {
          if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
          await navigator.clipboard.writeText(code);
          UIRenderer.showToast("Referral code copied.", "success");
        } catch (error) {
          console.warn("Could not copy referral code:", error);
          UIRenderer.showToast("Could not copy the code. Please select it and copy it manually.", "error");
        }
      },

      async redeemService(serviceId) {
        if (this.serviceClaimPending) return;
        if (AppState.session.role !== "user") {
          UIRenderer.openAccountRequiredModal("Sign in as a subscribed patient to redeem a service.");
          return;
        }
        const user = AppState.session.user;
        const service = AppState.rewardServices.find(item => item.id === serviceId);
        if (!service) {
          UIRenderer.showToast("This service reward is unavailable.", "error");
          return;
        }
        if (!user.isSubscribed) {
          UIRenderer.showToast("An active subscription is required to redeem services.", "warning");
          return;
        }
        if (user.points < service.pointsCost) {
          UIRenderer.showToast(`Insufficient CD points. You need ${service.pointsCost} points.`, "error");
          return;
        }
        let result;
        this.serviceClaimPending = true;
        UIRenderer.renderReferralsAndPharmacy();
        try {
          result = await window.ComdxApi.redeemService({ serviceId, branchId: AppState.selectedBranch });
        } catch (error) {
          UIRenderer.showToast(error.message || "Service reward could not be requested.", "error");
          return;
        } finally {
          this.serviceClaimPending = false;
          UIRenderer.renderReferralsAndPharmacy();
        }
        user.points = result.points;
        AppState.redemptionQueue.unshift(result.claim);
        user.transactions = [result.transaction, ...(user.transactions || [])];
        const managed = AppState.managedUsers.find(u => u.email === user.email);
        if (managed) managed.points = user.points;
        UIRenderer.renderAll();
        UIRenderer.showToast(`Claim ${result.claim.claimCode} submitted for staff verification.`, "success");
      },

      async redeemMedicine(medId) {
        if (AppState.session.role !== "user") {
          UIRenderer.openAccountRequiredModal("Sign in as a subscribed patient to redeem medicine points at COMDX Clinic Pharmacy.");
          return;
        }

        const user = AppState.session.user;
        const med = CatalogData.medicines.find(m => m.id === medId);
        if (!med) return;
        const branch = BranchData[AppState.selectedBranch];
        if (!branch || (Array.isArray(med.branchIds) && !med.branchIds.includes(AppState.selectedBranch))) {
          UIRenderer.showToast("This redemption item is not available at the selected branch.", "error");
          return;
        }

        if (!user.isSubscribed) {
          UIRenderer.showToast("Only active COMDX subscribers can redeem medicine points.", "warning");
          return;
        }
        if (med.stock <= 0) {
          UIRenderer.showToast("This medicine is currently out of stock at COMDX Pharmacy.", "error");
          return;
        }
        if (user.points < med.pointsCost) {
          UIRenderer.showToast(`Insufficient points. You need ${med.pointsCost} pts (Current: ${user.points} pts).`, "error");
          return;
        }

        let result;
        try {
          result = await window.ComdxApi.redeemMedicine({ medicineId: med.id, branchId: AppState.selectedBranch });
        } catch (error) {
          UIRenderer.showToast(error.message || "Medicine claim could not be submitted.", "error");
          return;
        }
        user.points = result.points;
        med.stock = Math.max(0, med.stock - 1);
        AppState.redemptionQueue.unshift(result.claim);
        user.transactions = [result.transaction, ...(user.transactions || [])];
        const managed = AppState.managedUsers.find(u => u.email === user.email);
        if (managed) managed.points = user.points;
        UIRenderer.renderAll();
        UIRenderer.showToast(`Claim ${result.claim.claimCode} submitted to ${branch.name} Pharmacy for staff verification.`, "info");
      }
    };

    /**
     * =========================================================================
     * MODULE 8: StaffController (Approve, Reject & Verify Redemptions Only)
     * =========================================================================
     */
    const StaffController = {
      async processClaim(claimCode, decision) {
        if (AppState.session.role !== "staff" && AppState.session.role !== "admin") {
          UIRenderer.showToast("Access Denied: Only Clinic Staff can verify claims.", "error");
          return;
        }

        try {
          const result = await window.ComdxApi.processClaim(claimCode, decision);
          const index = AppState.redemptionQueue.findIndex(claim => claim.claimCode === claimCode);
          if (index >= 0) AppState.redemptionQueue[index] = result.claim;
        } catch (error) {
          UIRenderer.showToast(error.message || "Claim could not be processed.", "error");
          return;
        }
        UIRenderer.renderAll();
        UIRenderer.showToast(
          decision === "Approved" ? `Claim ${claimCode} approved and verified.` : `Claim ${claimCode} rejected and points refunded.`,
          decision === "Approved" ? "success" : "warning"
        );
      }
    };
