/**
 * COMDX Views: DOM rendering and navigation.
 */
const UIRenderer = {
      toggleSidebar(open) {
        const sidebar = document.getElementById("appSidebar");
        const backdrop = document.getElementById("sidebarBackdrop");
        if (open) {
          sidebar.classList.remove("-translate-x-full");
          backdrop.classList.remove("hidden");
        } else {
          sidebar.classList.add("-translate-x-full");
          backdrop.classList.add("hidden");
        }
      },

      navigateTo(viewName) {
        AppState.currentView = viewName;
        this.toggleSidebar(false);
        this.renderAll();
        window.scrollTo({ top: 0, behavior: "smooth" });
      },

      handleNotificationBellClick() {
        if (!AppState.session.role || AppState.session.role === "guest") {
          this.openGuestLockModal("Sign in to view clinic notifications, redemption approvals, and check-up reminders.");
          return;
        }
        this.navigateTo("notifications");
      },

      filterPackages(category) {
        AppState.selectedCategory = category;
        document.querySelectorAll(".cat-pill").forEach(btn => {
          if (btn.getAttribute("data-cat") === category) {
            btn.className = "cat-pill px-3.5 py-2 rounded-xl text-xs font-semibold bg-medical-600 text-white shadow-xs transition";
          } else {
            btn.className = "cat-pill px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 transition";
          }
        });
        this.renderPackages();
      },

      renderAll() {
        this.renderHeaderSession();
        this.renderNavigationState();
        this.renderPackages();
        this.renderDashboard();
        this.renderMedicalHistory();
        this.renderTransactionHistory();
        this.renderReferralsAndPharmacy();
        this.renderNotifications();
        this.renderStaffQueue();
        this.renderAdminAnalytics();
        this.renderAdminCrud();
        i18nController.applyTranslations();
        if (window.lucide) lucide.createIcons();
      },

      renderHeaderSession() {
        const area = document.getElementById("headerUserArea");
        const guestBanner = document.getElementById("guestBanner");
        const badge = document.getElementById("notifBadge");
        const sectionLabel = document.getElementById("headerCurrentSection");

        const sectionNames = {
          landing: "Home",
          packages: "Packages & Bundles",
          dashboard: "Health Pass (12 Free Check-ups)",
          medical: "Medical History",
          transactions: "Transactions & Receipts",
          referrals: "Refer & COMDX Pharmacy",
          notifications: "Notifications",
          "staff-queue": "Staff Verification Queue",
          "admin-analytics": "Admin Analytics & Sales",
          "admin-crud": "Admin Catalog & User CRUD"
        };
        if (sectionLabel) sectionLabel.textContent = sectionNames[AppState.currentView] || "Home";

        const unreadCount = AppState.notifications.filter(n => !n.read).length;
        if (unreadCount > 0 && AppState.session.role && AppState.session.role !== "guest") {
          badge.textContent = unreadCount;
          badge.classList.remove("hidden");
        } else {
          badge.classList.add("hidden");
        }

        if (!AppState.session.role) {
          guestBanner.classList.add("hidden");
          area.innerHTML = `
            <button onclick="AuthController.openAuthModal('login')" class="px-3.5 py-1.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition shadow-xs" data-i18n="signInNow">
              ${i18nController.t("signInNow")}
            </button>
          `;
          return;
        }

        if (AppState.session.role === "guest" && AppState.currentView !== "auth") {
          guestBanner.classList.remove("hidden");
          area.innerHTML = `
            <div class="flex items-center gap-1.5">
              <span class="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-xs font-semibold">
                Guest
              </span>
              <button onclick="AuthController.openAuthModal('login')" class="px-3 py-1.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition shadow-xs">
                Sign In
              </button>
            </div>
          `;
        } else {
          guestBanner.classList.add("hidden");
          const user = AppState.session.user;
          const roleBadge = AppState.session.role === "admin"
            ? `<span class="text-[10px] font-bold text-indigo-700">ADMIN</span>`
            : AppState.session.role === "staff"
              ? `<span class="text-[10px] font-bold text-amber-700">STAFF</span>`
              : `<span class="text-[10px] font-semibold text-medical-700">${user.points} pts</span>`;

          const targetNav = AppState.session.role === "admin"
            ? "admin-analytics"
            : AppState.session.role === "staff"
              ? "staff-queue"
              : "dashboard";

          area.innerHTML = `
            <div class="flex items-center gap-1.5">
              <div onclick="UIRenderer.navigateTo('${targetNav}')" class="cursor-pointer flex items-center gap-2 bg-slate-100 hover:bg-slate-200/70 border border-slate-200 px-2.5 py-1.5 rounded-xl transition">
                <div class="w-6 h-6 rounded-full bg-medical-600 text-white text-xs font-bold flex items-center justify-center">
                  ${user.name.charAt(0).toUpperCase()}
                </div>
                <div class="hidden sm:block text-left">
                  <div class="text-xs font-bold text-slate-900 leading-none">${user.name.split(" ")[0]}</div>
                  <div class="mt-0.5 leading-none">${roleBadge}</div>
                </div>
              </div>
              <button onclick="AuthController.logout()" class="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition" title="Sign Out">
                <i data-lucide="log-out" class="w-4 h-4"></i>
              </button>
            </div>
          `;
        }
      },

      renderNavigationState() {
        const isAuthView = AppState.currentView === "auth";
        const appSidebar = document.getElementById("appSidebar");
        const appHeader = document.getElementById("appHeader");
        const appFooter = document.getElementById("appFooter");
        const guestBanner = document.getElementById("guestBanner");

        // Hide Sidebar, Top Header, Guest Banner, and Footer when on Login/Register screen
        if (isAuthView) {
          appSidebar.classList.add("hidden");
          appHeader.classList.add("hidden");
          appFooter.classList.add("hidden");
          guestBanner.classList.add("hidden");
        } else {
          appSidebar.classList.remove("hidden");
          appHeader.classList.remove("hidden");
          appFooter.classList.remove("hidden");
        }

        // Role-specific sidebar sections
        const staffSection = document.getElementById("sidebarStaffSection");
        const adminSection = document.getElementById("sidebarAdminSection");
        const pendingBadge = document.getElementById("sidebarPendingBadge");
        const pendingCount = AppState.redemptionQueue.filter(r => r.status === "Pending").length;
        if (pendingBadge) pendingBadge.textContent = pendingCount;

        if (AppState.session.role === "staff") {
          staffSection.classList.remove("hidden");
          adminSection.classList.add("hidden");
        } else if (AppState.session.role === "admin") {
          staffSection.classList.remove("hidden");
          adminSection.classList.remove("hidden");
        } else {
          staffSection.classList.add("hidden");
          adminSection.classList.add("hidden");
        }

        const views = [
          "landing", "auth", "packages", "dashboard", "medical",
          "transactions", "referrals", "notifications",
          "staff-queue", "admin-analytics", "admin-crud"
        ];
        views.forEach(v => {
          const el = document.getElementById(`view-${v}`);
          if (el) {
            if (AppState.currentView === v) el.classList.remove("hidden");
            else el.classList.add("hidden");
          }
        });

        document.querySelectorAll(".sidebar-nav-btn").forEach(btn => {
          const target = btn.getAttribute("data-nav");
          if (target === AppState.currentView) {
            btn.className = "sidebar-nav-btn w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold bg-medical-50 text-medical-800 border border-medical-200/80 transition text-left";
          } else {
            btn.className = "sidebar-nav-btn w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition text-left";
          }
        });
      },

      renderPackages() {
        const grid = document.getElementById("packagesGrid");
        if (!grid) return;

        const filtered = AppState.selectedCategory === "all"
          ? CatalogData.packages
          : CatalogData.packages.filter(p => p.category === AppState.selectedCategory);

        const isPatient = AppState.session.role === "user";
        const isSubscribed = Boolean(AppState.session.user?.isSubscribed);
        const activePkgId = AppState.session.user?.subscription?.packageId;

        grid.innerHTML = filtered.map(pkg => {
          const isCurrentPlan = activePkgId === pkg.id;
          const pricing = CatalogData.getEffectivePrice(pkg, isSubscribed);
          const hasDiscount = pkg.subscriberDiscountPct > 0;

          return `
            <div class="bg-white rounded-3xl border ${pkg.highlight ? 'border-medical-500 ring-2 ring-medical-500/20' : 'border-slate-200'} p-6 flex flex-col justify-between shadow-xs hover:shadow-md transition">
              <div class="space-y-4">
                <div class="flex items-center justify-between gap-2">
                  <span class="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${pkg.badgeColor}">
                    ${pkg.badge}
                  </span>
                  ${isCurrentPlan ? '<span class="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">ACTIVE PASS</span>' : ''}
                  ${!isCurrentPlan && hasDiscount ? `<span class="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">${pkg.subscriberDiscountPct}% SUBSCRIBER OFF</span>` : ''}
                </div>

                <div>
                  <h4 class="font-display text-lg font-bold text-slate-900">${pkg.name}</h4>
                  <div class="mt-2 flex items-baseline gap-2">
                    ${isSubscribed && hasDiscount ? `
                      <span class="font-display text-3xl font-extrabold text-emerald-700">₱${pricing.finalPrice.toLocaleString()}</span>
                      <span class="text-sm line-through text-slate-400">₱${pkg.regularPrice.toLocaleString()}</span>
                    ` : `
                      <span class="font-display text-3xl font-extrabold text-slate-900">₱${pkg.regularPrice.toLocaleString()}</span>
                    `}
                    <span class="text-xs font-medium text-slate-500">${pkg.billing}</span>
                  </div>
                  ${!isSubscribed && hasDiscount ? `
                    <p class="text-[11px] font-semibold text-medical-700 mt-1">
                      Subscriber Price: ₱${Math.round(pkg.regularPrice * (1 - pkg.subscriberDiscountPct / 100)).toLocaleString()} (${pkg.subscriberDiscountPct}% OFF)
                    </p>
                  ` : ''}
                </div>

                <div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold w-full">
                  <i data-lucide="stethoscope" class="w-3.5 h-3.5 text-emerald-600"></i>
                  <span>${i18nController.t("freeCheckupTag")}</span>
                </div>

                <p class="text-xs text-slate-600 leading-relaxed">${pkg.description}</p>

                <ul class="space-y-2 pt-2 border-t border-slate-100">
                  ${pkg.inclusions.map(item => `
                    <li class="flex items-start gap-2 text-xs text-slate-700">
                      <i data-lucide="check" class="w-3.5 h-3.5 text-medical-600 mt-0.5 shrink-0"></i>
                      <span>${item}</span>
                    </li>
                  `).join("")}
                </ul>
              </div>

              <div class="pt-6 mt-4">
                ${isCurrentPlan ? `
                  <button onclick="UIRenderer.navigateTo('dashboard')" class="w-full py-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center justify-center gap-2">
                    <i data-lucide="id-card" class="w-4 h-4"></i> View Active Health Pass
                  </button>
                ` : `
                  <button onclick="PaymentController.initiateCheckout('${pkg.id}')"
                    class="w-full py-3 rounded-xl ${pkg.highlight ? 'bg-medical-600 hover:bg-medical-700 text-white shadow-sm' : 'bg-slate-900 hover:bg-slate-800 text-white'} font-semibold text-xs transition flex items-center justify-center gap-2">
                    <i data-lucide="${isPatient ? 'shopping-cart' : 'lock'}" class="w-3.5 h-3.5"></i>
                    <span>${i18nController.t("selectPackageBtn")}</span>
                  </button>
                `}
              </div>
            </div>
          `;
        }).join("");
      },

      renderDashboard() {
        const container = document.getElementById("dashboardContent");
        if (!container) return;

        if (AppState.session.role !== "user") {
          container.innerHTML = this.buildGuestFeaturePreviewCard(
            "Digital Health Pass & 12 Free Annual Check-ups",
            "Active COMDX subscribers receive a Digital Health Pass with 12 FREE doctor check-up credits per year and automatic up to 50% discounts on diagnostic services."
          );
          return;
        }

        const user = AppState.session.user;
        if (!user.isSubscribed) {
          container.innerHTML = `
            <div class="bg-white rounded-3xl border border-slate-200 p-8 text-center max-w-2xl mx-auto space-y-5 shadow-xs">
              <div class="w-16 h-16 rounded-2xl bg-medical-50 text-medical-600 flex items-center justify-center mx-auto">
                <i data-lucide="id-card" class="w-8 h-8"></i>
              </div>
              <h2 class="font-display text-2xl font-bold text-slate-900">Activate Your 12 Free Check-ups Pass</h2>
              <p class="text-sm text-slate-600 leading-relaxed">
                Hello, <strong>${user.name}</strong>! Avail our <strong>₱999 Annual Community Care Pass</strong> to unlock <strong>12 FREE doctor check-ups</strong> this year plus <strong>up to 50% subscriber discounts</strong> on all diagnostic packages.
              </p>
              <button onclick="PaymentController.initiateCheckout('pkg-annual-999')" class="px-6 py-3 rounded-xl bg-medical-600 hover:bg-medical-700 text-white font-bold text-sm shadow-md transition">
                Subscribe to ₱999 Annual Pass Now
              </button>
            </div>
          `;
          return;
        }

        const sub = user.subscription;
        const remainingCheckups = Math.max(0, sub.totalCheckups - sub.usedCheckups);
        const progressPct = Math.round((remainingCheckups / sub.totalCheckups) * 100);

        container.innerHTML = `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div class="lg:col-span-5 space-y-4">
              <div class="rounded-3xl bg-gradient-to-br from-slate-900 via-medical-900 to-emerald-900 text-white p-6 shadow-xl">
                <div class="flex items-center justify-between border-b border-white/15 pb-4">
                  <div class="flex items-center gap-2.5">
                    <div class="w-9 h-9 rounded-xl bg-emerald-400/20 text-emerald-300 flex items-center justify-center">
                      <i data-lucide="heart-pulse" class="w-5 h-5"></i>
                    </div>
                    <div>
                      <div class="font-display font-bold text-sm">COMDX HEALTH PASS</div>
                      <div class="text-[11px] text-emerald-300 font-semibold">UP TO 50% SERVICE DISCOUNT ACTIVE</div>
                    </div>
                  </div>
                  <span class="px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 text-[10px] font-extrabold uppercase">12 CHECK-UPS</span>
                </div>

                <div class="py-4 space-y-3">
                  <div>
                    <div class="text-[10px] uppercase tracking-wider text-slate-300">Member Name</div>
                    <div class="font-display text-xl font-bold">${user.name}</div>
                  </div>
                  <div class="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div class="text-[10px] uppercase text-slate-300">Member ID</div>
                      <div class="font-mono font-bold text-emerald-200">${sub.memberId}</div>
                    </div>
                    <div>
                      <div class="text-[10px] uppercase text-slate-300">Valid Until</div>
                      <div class="font-semibold">${sub.validUntil}</div>
                    </div>
                  </div>

                  <div class="bg-white/10 rounded-2xl p-3.5 space-y-2 border border-white/15">
                    <div class="flex items-center justify-between text-xs">
                      <span class="font-semibold text-emerald-200">Annual Free Check-ups</span>
                      <span class="font-display font-extrabold text-base text-white">${remainingCheckups} / ${sub.totalCheckups} Left</span>
                    </div>
                    <div class="w-full h-2 rounded-full bg-white/20 overflow-hidden">
                      <div class="h-full bg-emerald-400 rounded-full transition-all" style="width: ${progressPct}%"></div>
                    </div>
                    <p class="text-[11px] text-medical-100">${sub.usedCheckups} used &bull; ${remainingCheckups} remaining (₱0.00 fee per visit)</p>
                  </div>
                </div>

                <div class="pt-3 border-t border-white/15 flex items-center justify-between text-xs">
                  <span>Medicine Wallet: <strong class="text-amber-300">${user.points} pts</strong></span>
                  <button onclick="UIRenderer.navigateTo('referrals')" class="text-emerald-300 hover:underline font-semibold">COMDX Pharmacy &rarr;</button>
                </div>
              </div>
            </div>

            <div class="lg:col-span-7 space-y-6">
              <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                <div class="flex items-center justify-between">
                  <div>
                    <h3 class="font-display text-lg font-bold text-slate-900">Book a FREE Clinic Check-up</h3>
                    <p class="text-xs text-slate-500">Uses 1 of your 12 annual free check-up credits (₱0.00 consultation fee).</p>
                  </div>
                  <span class="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">${remainingCheckups} Credits Left</span>
                </div>

                <form onsubmit="PharmacyController.bookFreeCheckup(event)" class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-600 mb-1">Preferred Date</label>
                    <input type="date" id="checkupDate" required value="2026-12-12" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:ring-2 focus:ring-medical-500" />
                  </div>
                  <div>
                    <label class="block text-[11px] font-semibold text-slate-600 mb-1">Clinic Department</label>
                    <select id="checkupDept" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:ring-2 focus:ring-medical-500">
                      <option>General Medicine Check-up</option>
                      <option>Annual CBC &amp; Urinalysis Review</option>
                      <option>OB-GYN / Maternal Consult</option>
                      <option>Senior Care &amp; BP Monitoring</option>
                    </select>
                  </div>
                  <div class="flex items-end">
                    <button type="submit" class="w-full py-2.5 px-4 rounded-xl bg-medical-600 hover:bg-medical-700 text-white font-semibold text-xs transition shadow-xs">
                      Use 1 Free Credit
                    </button>
                  </div>
                </form>
              </div>

              <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-3">
                <div class="flex items-center justify-between">
                  <h4 class="font-display font-bold text-sm text-slate-900">Booked Free Check-up Visits</h4>
                  <button onclick="UIRenderer.navigateTo('medical')" class="text-xs text-medical-700 font-semibold hover:underline">Full Medical History &rarr;</button>
                </div>
                <div class="space-y-2.5">
                  ${(user.appointments || []).map(apt => `
                    <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div class="text-xs font-bold text-slate-900">${apt.doctor}</div>
                        <div class="text-[11px] text-slate-500">${apt.date} &bull; Ref: ${apt.id}</div>
                      </div>
                      <span class="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold self-start sm:self-center">
                        ${apt.fee}
                      </span>
                    </div>
                  `).join("")}
                </div>
              </div>
            </div>
          </div>
        `;
      },

      renderMedicalHistory() {
        const container = document.getElementById("medicalHistoryContent");
        if (!container) return;

        if (AppState.session.role !== "user") {
          container.innerHTML = this.buildGuestFeaturePreviewCard(
            i18nController.t("medHistoryTitle"),
            "Signed-in patients can access their complete clinical records, vital signs, physician diagnoses, and laboratory findings."
          );
          return;
        }

        const user = AppState.session.user;
        const hp = user.healthProfile || { bloodType: "O+", allergies: "None", lastBP: "120/80 mmHg", bmi: "22.0" };
        const records = user.medicalHistory || [];

        container.innerHTML = `
          <div class="space-y-6">
            <div>
              <h2 class="font-display text-2xl font-bold text-slate-900">${i18nController.t("medHistoryTitle")}</h2>
              <p class="text-xs sm:text-sm text-slate-500">${i18nController.t("medHistorySub")}</p>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <span class="text-[11px] font-semibold text-slate-400 uppercase">Blood Type</span>
                <div class="font-display text-xl font-extrabold text-rose-600 mt-1">${hp.bloodType}</div>
              </div>
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <span class="text-[11px] font-semibold text-slate-400 uppercase">Latest Blood Pressure</span>
                <div class="font-display text-xl font-extrabold text-slate-900 mt-1">${hp.lastBP}</div>
              </div>
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <span class="text-[11px] font-semibold text-slate-400 uppercase">Body Mass Index</span>
                <div class="font-display text-xl font-extrabold text-medical-700 mt-1">${hp.bmi}</div>
              </div>
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <span class="text-[11px] font-semibold text-slate-400 uppercase">Known Allergies</span>
                <div class="font-display text-base font-bold text-slate-800 mt-1.5">${hp.allergies}</div>
              </div>
            </div>

            <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
              <div class="flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">Clinical Check-ups &amp; Diagnostic Reports (${records.length})</h3>
                <button onclick="UIRenderer.navigateTo('dashboard')" class="px-3.5 py-2 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition">
                  + Book Free Check-up
                </button>
              </div>

              ${records.length === 0 ? `
                <div class="text-center py-8 text-xs text-slate-500">
                  No clinical records logged yet. Book one of your 12 free check-ups to begin your digital health chart.
                </div>
              ` : `
                <div class="space-y-4">
                  ${records.map(rec => `
                    <div class="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
                        <div>
                          <div class="flex items-center gap-2">
                            <span class="px-2 py-0.5 rounded bg-medical-100 text-medical-800 font-mono text-[11px] font-bold">${rec.id}</span>
                            <h4 class="font-bold text-sm text-slate-900">${rec.service}</h4>
                          </div>
                          <p class="text-xs text-slate-500 mt-0.5">${rec.date} &bull; Attending Physician: <strong>${rec.doctor}</strong></p>
                        </div>
                        <span class="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold self-start">
                          ${rec.coveredBy}
                        </span>
                      </div>

                      <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div class="bg-white p-3 rounded-xl border border-slate-200/60">
                          <span class="text-[10px] font-bold uppercase text-slate-400 block">Vital Signs</span>
                          <span class="text-slate-800 font-medium">${rec.vitals}</span>
                        </div>
                        <div class="bg-white p-3 rounded-xl border border-slate-200/60">
                          <span class="text-[10px] font-bold uppercase text-slate-400 block">Diagnosis / Lab Findings</span>
                          <span class="text-slate-800 font-medium">${rec.diagnosis}</span>
                        </div>
                        <div class="bg-white p-3 rounded-xl border border-slate-200/60">
                          <span class="text-[10px] font-bold uppercase text-slate-400 block">Prescription / Notes</span>
                          <span class="text-medical-800 font-semibold">${rec.prescription}</span>
                        </div>
                      </div>
                    </div>
                  `).join("")}
                </div>
              `}
            </div>
          </div>
        `;
      },

      renderTransactionHistory() {
        const container = document.getElementById("transactionHistoryContent");
        if (!container) return;

        if (AppState.session.role !== "user") {
          container.innerHTML = this.buildGuestFeaturePreviewCard(
            i18nController.t("txHistoryTitle"),
            "Signed-in members can view official digital receipts for their ₱999 annual pass, discounted diagnostic bundles, and COMDX Pharmacy redemptions."
          );
          return;
        }

        const user = AppState.session.user;
        const txs = user.transactions || [];

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-2xl font-bold text-slate-900">${i18nController.t("txHistoryTitle")}</h2>
                <p class="text-xs sm:text-sm text-slate-500">${i18nController.t("txHistorySub")}</p>
              </div>
              <button onclick="UIRenderer.navigateTo('packages')" class="px-4 py-2.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition self-start">
                + Avail Discounted Bundle
              </button>
            </div>

            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              ${txs.length === 0 ? `
                <div class="p-10 text-center text-xs text-slate-500">
                  No transactions recorded yet. Subscribe to the ₱999 Annual Pass to get started!
                </div>
              ` : `
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse">
                    <thead>
                      <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th class="py-3.5 px-5">Reference ID</th>
                        <th class="py-3.5 px-5">Date</th>
                        <th class="py-3.5 px-5">Package / Service / Redemption</th>
                        <th class="py-3.5 px-5">Payment Method</th>
                        <th class="py-3.5 px-5">Amount</th>
                        <th class="py-3.5 px-5">Clinic Policy / Benefit</th>
                        <th class="py-3.5 px-5">Status</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 text-xs">
                      ${txs.map(tx => {
                        // Sync live status from AppState.redemptionQueue if matching claim code
                        const liveClaim = AppState.redemptionQueue.find(c => c.claimCode === tx.ref);
                        const displayStatus = liveClaim
                          ? (liveClaim.status === "Pending" ? "Pending Staff Verification" : liveClaim.status === "Approved" ? "Approved & Verified" : "Rejected (Points Refunded)")
                          : tx.status;

                        const badgeClass = displayStatus.includes("Pending")
                          ? "bg-amber-100 text-amber-800"
                          : displayStatus.includes("Rejected")
                            ? "bg-rose-100 text-rose-800"
                            : "bg-emerald-100 text-emerald-800";

                        return `
                          <tr class="hover:bg-slate-50/80 transition">
                            <td class="py-4 px-5 font-mono font-bold text-slate-800">${tx.ref}</td>
                            <td class="py-4 px-5 text-slate-500 whitespace-nowrap">${tx.date}</td>
                            <td class="py-4 px-5 font-semibold text-slate-900">${tx.item}</td>
                            <td class="py-4 px-5 text-slate-600">${tx.method}</td>
                            <td class="py-4 px-5 font-display font-bold text-slate-900">${tx.amount}</td>
                            <td class="py-4 px-5">
                              <span class="px-2.5 py-1 rounded-lg bg-medical-50 text-medical-800 font-semibold text-[11px]">
                                ${tx.discountSaved}
                              </span>
                            </td>
                            <td class="py-4 px-5">
                              <span class="px-2.5 py-1 rounded-full ${badgeClass} font-bold text-[11px] whitespace-nowrap">
                                ${displayStatus}
                              </span>
                            </td>
                          </tr>
                        `;
                      }).join("")}
                    </tbody>
                  </table>
                </div>
              `}
            </div>
          </div>
        `;
      },

      renderReferralsAndPharmacy() {
        const container = document.getElementById("referralsContent");
        if (!container) return;

        const isPatient = AppState.session.role === "user";
        const user = AppState.session.user;
        const userClaims = isPatient
          ? AppState.redemptionQueue.filter(c => c.patientEmail === user.email)
          : [];

        container.innerHTML = `
          <div class="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div class="lg:col-span-7 space-y-3">
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                  <i data-lucide="award" class="w-3.5 h-3.5"></i> SUBSCRIBER REWARDS PROGRAM
                </span>
                <h2 class="font-display text-2xl font-bold text-slate-900">Refer Friends &amp; Redeem Medicines at COMDX Pharmacy</h2>
                <p class="text-sm text-slate-600 leading-relaxed">
                  Active COMDX subscribers earn <strong>+150 Medicine Points</strong> per friend referred. Points can be redeemed for medicines <strong>exclusively at COMDX Clinic Pharmacy</strong>, subject to Staff verification and approval.
                </p>
              </div>

              <div class="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-3">
                ${!isPatient ? `
                  <div class="text-center space-y-3 py-2">
                    <div class="text-xs font-bold text-amber-800 bg-amber-100 px-3 py-1 rounded-lg inline-block">
                      Patient Subscriber Feature
                    </div>
                    <p class="text-xs text-slate-600">Sign in as a subscribed patient to unlock your referral code and medicine wallet.</p>
                    <button onclick="AuthController.openAuthModal('login')" class="w-full py-2.5 rounded-xl bg-medical-600 text-white text-xs font-semibold">
                      Sign In as Patient
                    </button>
                  </div>
                ` : `
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-semibold text-slate-500">Your Referral Code</span>
                    <span class="text-xs font-bold text-medical-700">Balance: ${user.points} pts</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <div class="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 font-mono font-bold text-sm text-slate-900 tracking-wider">
                      ${user.referralCode}
                    </div>
                    <button onclick="PharmacyController.copyReferralCode()" class="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition flex items-center gap-1.5">
                      <i data-lucide="copy" class="w-3.5 h-3.5"></i> Copy
                    </button>
                  </div>
                  <button onclick="PharmacyController.simulateReferralSuccess()" class="w-full py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition flex items-center justify-center gap-1.5">
                    <i data-lucide="user-plus" class="w-3.5 h-3.5"></i> Simulate Friend Referral (+150 pts)
                  </button>
                `}
              </div>
            </div>
          </div>

          <!-- COMDX Clinic Pharmacy Catalog -->
          <div class="space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div class="flex items-center gap-2">
                  <h3 class="font-display text-xl font-bold text-slate-900">COMDX Clinic Pharmacy Catalog</h3>
                  <span class="px-2.5 py-0.5 rounded-full bg-medical-100 text-medical-800 text-[11px] font-bold">COMDX Clinic Only</span>
                </div>
                <p class="text-xs text-slate-500">All redemptions enter <strong>Pending Staff Verification</strong> until approved by a licensed COMDX Pharmacist.</p>
              </div>
              ${isPatient && user ? `
                <div class="px-4 py-2 rounded-xl bg-medical-50 border border-medical-200 text-medical-900 text-xs font-bold self-start">
                  Available Points: <span class="text-base text-medical-700">${user.points} pts</span>
                </div>
              ` : ''}
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              ${CatalogData.medicines.map(med => `
                <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs">
                  <div class="space-y-2.5">
                    <div class="flex items-center justify-between">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">${med.category}</span>
                      <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">COMDX Only</span>
                    </div>
                    <h4 class="font-bold text-sm text-slate-900">${med.name}</h4>
                    <div class="text-[11px] font-medium ${med.stock > 0 ? 'text-emerald-600' : 'text-rose-600'}">
                      ${med.stock > 0 ? `In Stock (${med.stock} units available)` : 'Out of Stock'}
                    </div>
                  </div>

                  <div class="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <span class="text-[10px] text-slate-400 block">Exchange Cost</span>
                      <span class="font-display font-extrabold text-base text-medical-700">${med.pointsCost} pts</span>
                    </div>
                    <button onclick="PharmacyController.redeemMedicine('${med.id}')"
                      class="px-4 py-2 rounded-xl ${!isPatient ? 'bg-slate-100 text-slate-600' : 'bg-medical-600 hover:bg-medical-700 text-white'} text-xs font-semibold transition">
                      ${!isPatient ? 'Patient Only' : 'Request Redemption'}
                    </button>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>

          <!-- Patient's COMDX Pharmacy Redemption Requests (Pending / Approved / Rejected) -->
          ${isPatient && userClaims.length > 0 ? `
            <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
              <div class="flex items-center justify-between">
                <div>
                  <h4 class="font-display font-bold text-base text-slate-900">Your COMDX Pharmacy Redemption Claims</h4>
                  <p class="text-xs text-slate-500">Present approved claim codes at the COMDX Clinic Pharmacy counter.</p>
                </div>
                <button onclick="AuthController.quickDemoLogin('staff')" class="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold transition">
                  Switch to Staff to Approve &rarr;
                </button>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${userClaims.map(c => {
                  const statusStyle = c.status === "Pending"
                    ? "bg-amber-50 border-amber-200 text-amber-900"
                    : c.status === "Approved"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-rose-50 border-rose-200 text-rose-900";

                  const badgeStyle = c.status === "Pending"
                    ? "bg-amber-200 text-amber-950"
                    : c.status === "Approved"
                      ? "bg-emerald-600 text-white"
                      : "bg-rose-600 text-white";

                  return `
                    <div class="p-4 rounded-2xl border ${statusStyle} flex items-start justify-between gap-3">
                      <div class="space-y-1">
                        <div class="flex items-center gap-2">
                          <span class="font-mono font-bold text-xs">${c.claimCode}</span>
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${badgeStyle}">${c.status}</span>
                        </div>
                        <div class="text-xs font-bold text-slate-900">${c.itemName}</div>
                        <div class="text-[11px] text-slate-600">${c.pointsCost} pts &bull; ${c.remarks}</div>
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>
            </div>
          ` : ''}
        `;
      },

      renderNotifications() {
        const container = document.getElementById("notificationsContent");
        if (!container) return;

        if (!AppState.session.role || AppState.session.role === "guest") {
          container.innerHTML = this.buildGuestFeaturePreviewCard(
            "Patient Notifications & Clinic Updates",
            "Signed-in users receive real-time notifications for pharmacy claim approvals, lab advisories, and 12 free check-up reminders."
          );
          return;
        }

        container.innerHTML = `
          <div class="max-w-3xl mx-auto space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <h2 class="font-display text-xl font-bold text-slate-900">Notifications &amp; Clinic Advisories</h2>
                <p class="text-xs text-slate-500">Updates on subscription perks, COMDX Pharmacy redemptions, and clinic schedules.</p>
              </div>
              <button onclick="UIRenderer.markAllNotificationsRead()" class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 transition">
                Mark all as read
              </button>
            </div>

            <div class="space-y-3">
              ${AppState.notifications.map(n => `
                <div class="p-4 rounded-2xl border ${n.read ? 'bg-white border-slate-200' : 'bg-medical-50/60 border-medical-200'} shadow-xs flex items-start gap-3.5">
                  <div class="w-10 h-10 rounded-xl ${n.read ? 'bg-slate-100 text-slate-500' : 'bg-medical-600 text-white'} flex items-center justify-center shrink-0">
                    <i data-lucide="bell" class="w-4 h-4"></i>
                  </div>
                  <div class="flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <h4 class="font-bold text-sm text-slate-900">${n.title}</h4>
                      <span class="text-[11px] text-slate-400 shrink-0">${n.date}</span>
                    </div>
                    <p class="text-xs text-slate-600 mt-1 leading-relaxed">${n.message}</p>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
      },

      /**
       * =======================================================================
       * STAFF PORTAL VIEW: Approve, Reject, and Verify ONLY (Strict No-CRUD)
       * =======================================================================
       */
      renderStaffQueue() {
        const container = document.getElementById("staffQueueContent");
        if (!container) return;

        if (AppState.session.role !== "staff" && AppState.session.role !== "admin") {
          container.innerHTML = this.buildGuestFeaturePreviewCard(
            "COMDX Staff Verification Portal",
            "Restricted to licensed COMDX Clinic Staff to approve, reject, and verify medicine redemptions."
          );
          return;
        }

        const pendingList = AppState.redemptionQueue.filter(r => r.status === "Pending");
        const historyList = AppState.redemptionQueue.filter(r => r.status !== "Pending");

        container.innerHTML = `
          <div class="space-y-6">
            <!-- Staff Role Permissions Banner -->
            <div class="bg-amber-50 border border-amber-200 rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div class="space-y-1">
                <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[10px] font-extrabold uppercase tracking-wider">
                  Staff Verification Mode
                </div>
                <h2 class="font-display text-xl font-bold text-slate-900">COMDX Pharmacy Redemption &amp; Claim Verification</h2>
                <p class="text-xs text-slate-600">
                  Role Scope: <strong>Approve, Reject, and Verify</strong> COMDX-exclusive medicine redemptions. (Catalog &amp; User CRUD is restricted to Clinic Admin.)
                </p>
              </div>

              <!-- Quick Claim Code Verifier -->
              <form onsubmit="StaffController.verifyByCode(event)" class="flex items-center gap-2 shrink-0">
                <input type="text" id="staffVerifyCodeInput" placeholder="Enter Claim Code (e.g. RX-2026-4810)" class="px-3.5 py-2.5 rounded-xl bg-white border border-amber-300 text-xs font-mono uppercase w-56 outline-none focus:ring-2 focus:ring-amber-500" />
                <button type="submit" class="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition">
                  Verify Code
                </button>
              </form>
            </div>

            <!-- Pending Redemptions Queue -->
            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">
                  Pending Medicine Redemptions (${pendingList.length})
                </h3>
                <span class="text-xs font-semibold text-amber-700">COMDX Clinic Pharmacy Only</span>
              </div>

              ${pendingList.length === 0 ? `
                <div class="p-10 text-center text-xs text-slate-500">
                  All medicine redemption requests have been verified and processed.
                </div>
              ` : `
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse">
                    <thead>
                      <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th class="py-3.5 px-5">Claim Code</th>
                        <th class="py-3.5 px-5">Subscriber Patient</th>
                        <th class="py-3.5 px-5">Medicine Requested</th>
                        <th class="py-3.5 px-5">Points</th>
                        <th class="py-3.5 px-5">Requested</th>
                        <th class="py-3.5 px-5 text-right">Staff Verification Action</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100 text-xs">
                      ${pendingList.map(item => `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-4 px-5 font-mono font-bold text-slate-900">${item.claimCode}</td>
                          <td class="py-4 px-5">
                            <div class="font-bold text-slate-900">${item.patientName}</div>
                            <div class="text-[11px] text-slate-500">${item.memberId}</div>
                          </td>
                          <td class="py-4 px-5">
                            <div class="font-semibold text-slate-800">${item.itemName}</div>
                            <div class="text-[10px] font-semibold text-medical-700">${item.source}</div>
                          </td>
                          <td class="py-4 px-5 font-bold text-slate-900">${item.pointsCost} pts</td>
                          <td class="py-4 px-5 text-slate-500">${item.requestedAt}</td>
                          <td class="py-4 px-5 text-right space-x-2 whitespace-nowrap">
                            <button onclick="StaffController.approveRedemption('${item.claimCode}')" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition inline-flex items-center gap-1">
                              <i data-lucide="check" class="w-3.5 h-3.5"></i> Verify &amp; Approve
                            </button>
                            <button onclick="StaffController.rejectRedemption('${item.claimCode}')" class="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-xs transition inline-flex items-center gap-1">
                              <i data-lucide="x" class="w-3.5 h-3.5"></i> Reject
                            </button>
                          </td>
                        </tr>
                      `).join("")}
                    </tbody>
                  </table>
                </div>
              `}
            </div>

            <!-- Processed Verification Log -->
            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="px-6 py-4 border-b border-slate-200">
                <h3 class="font-display font-bold text-sm text-slate-900">Verified &amp; Processed History (${historyList.length})</h3>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th class="py-3 px-5">Claim Code</th>
                      <th class="py-3 px-5">Patient</th>
                      <th class="py-3 px-5">Medicine</th>
                      <th class="py-3 px-5">Verified By</th>
                      <th class="py-3 px-5">Decision</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    ${historyList.map(h => `
                      <tr>
                        <td class="py-3.5 px-5 font-mono font-bold text-slate-700">${h.claimCode}</td>
                        <td class="py-3.5 px-5 font-semibold text-slate-900">${h.patientName}</td>
                        <td class="py-3.5 px-5 text-slate-700">${h.itemName} (${h.pointsCost} pts)</td>
                        <td class="py-3.5 px-5 text-slate-500">${h.verifiedBy || 'Clinic Staff'}</td>
                        <td class="py-3.5 px-5">
                          <span class="px-2.5 py-1 rounded-full ${h.status === 'Approved' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'} font-bold text-[11px]">
                            ${h.status}
                          </span>
                        </td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
      },

      /**
       * =======================================================================
       * ADMIN ANALYTICS VIEW: User Stats, Package Subscribers & Sales Breakdown
       * =======================================================================
       */
      renderAdminAnalytics() {
        const container = document.getElementById("adminAnalyticsContent");
        if (!container) return;

        if (AppState.session.role !== "admin") {
          container.innerHTML = this.buildGuestFeaturePreviewCard(
            "COMDX Clinic Admin Analytics",
            "Restricted to Clinic Administrators to monitor active users, package subscribers, and daily/weekly/monthly/yearly sales."
          );
          return;
        }

        const totalSubscribers = CatalogData.packages.reduce((acc, p) => acc + (p.subscribersCount || 0), 0);
        const totalRegisteredUsers = 1840 + AppState.managedUsers.length;
        const activeUsersCount = 1425;

        const periodDatasets = {
          daily: {
            label: "Today (Nov 30, 2026)",
            grossSales: 28450,
            subscriptionSales: 14985,
            bundleSales: 13465,
            transactions: 24,
            bars: [
              { label: "8 AM", val: 3200 },
              { label: "10 AM", val: 5800 },
              { label: "12 PM", val: 4500 },
              { label: "2 PM", val: 6450 },
              { label: "4 PM", val: 5100 },
              { label: "6 PM", val: 3400 }
            ]
          },
          weekly: {
            label: "This Week (Nov 24 – Nov 30, 2026)",
            grossSales: 184200,
            subscriptionSales: 96903,
            bundleSales: 87297,
            transactions: 152,
            bars: [
              { label: "Mon", val: 24500 },
              { label: "Tue", val: 28100 },
              { label: "Wed", val: 22900 },
              { label: "Thu", val: 31200 },
              { label: "Fri", val: 33400 },
              { label: "Sat", val: 26800 },
              { label: "Sun", val: 17300 }
            ]
          },
          monthly: {
            label: "November 2026",
            grossSales: 742850,
            subscriptionSales: 411588,
            bundleSales: 331262,
            transactions: 618,
            bars: [
              { label: "Week 1", val: 168400 },
              { label: "Week 2", val: 189200 },
              { label: "Week 3", val: 194500 },
              { label: "Week 4", val: 190750 }
            ]
          },
          yearly: {
            label: "Full Year 2026",
            grossSales: 8492600,
            subscriptionSales: 4685400,
            bundleSales: 3807200,
            transactions: 7120,
            bars: [
              { label: "Q1 (Jan–Mar)", val: 1840000 },
              { label: "Q2 (Apr–Jun)", val: 2050000 },
              { label: "Q3 (Jul–Sep)", val: 2210000 },
              { label: "Q4 (Oct–Dec)", val: 2392600 }
            ]
          }
        };

        const activePeriod = AppState.adminSalesPeriod;
        const stats = periodDatasets[activePeriod];
        const maxBarVal = Math.max(...stats.bars.map(b => b.val));

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-2xl font-bold text-slate-900">COMDX Clinic Analytics &amp; Revenue Overview</h2>
                <p class="text-xs sm:text-sm text-slate-500">Real-time user adoption, package subscriber counts, and financial performance.</p>
              </div>
              <button onclick="UIRenderer.navigateTo('admin-crud')" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition self-start flex items-center gap-2">
                <i data-lucide="database" class="w-4 h-4"></i> Manage Catalog &amp; Users (CRUD)
              </button>
            </div>

            <!-- Top KPI Cards: Total Users, Active Users, Total Subscribers, Period Gross Sales -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total App Users</span>
                <div class="font-display text-2xl font-extrabold text-slate-900">${totalRegisteredUsers.toLocaleString()}</div>
                <div class="text-xs text-emerald-600 font-semibold">+14.2% vs last month</div>
              </div>
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Users (30-Day)</span>
                <div class="font-display text-2xl font-extrabold text-medical-700">${activeUsersCount.toLocaleString()}</div>
                <div class="text-xs text-slate-500">77.2% monthly engagement rate</div>
              </div>
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Package Subscribers</span>
                <div class="font-display text-2xl font-extrabold text-emerald-700">${totalSubscribers.toLocaleString()}</div>
                <div class="text-xs text-slate-500">Across ${CatalogData.packages.length} active bundles</div>
              </div>
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Gross Sales (${activePeriod})</span>
                <div class="font-display text-2xl font-extrabold text-indigo-700">₱${stats.grossSales.toLocaleString()}</div>
                <div class="text-xs text-slate-500">${stats.transactions.toLocaleString()} completed transactions</div>
              </div>
            </div>

            <!-- Sales Report Switcher: Daily, Weekly, Monthly, Yearly -->
            <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-6">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 class="font-display font-bold text-lg text-slate-900">Sales &amp; Revenue Breakdown</h3>
                  <p class="text-xs text-slate-500">Reporting Period: <strong>${stats.label}</strong></p>
                </div>

                <!-- Period Tabs -->
                <div class="inline-flex bg-slate-100 p-1 rounded-xl self-start">
                  ${["daily", "weekly", "monthly", "yearly"].map(p => `
                    <button onclick="AdminController.setSalesPeriod('${p}')"
                      class="px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition ${activePeriod === p ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                      ${p}
                    </button>
                  `).join("")}
                </div>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <!-- Revenue Sub-metrics -->
                <div class="lg:col-span-4 space-y-3">
                  <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <span class="text-[11px] font-semibold text-slate-500">₱999 Annual Pass Subscriptions</span>
                    <div class="font-display text-xl font-extrabold text-slate-900 mt-0.5">₱${stats.subscriptionSales.toLocaleString()}</div>
                  </div>
                  <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <span class="text-[11px] font-semibold text-slate-500">Specialty Diagnostic Bundles</span>
                    <div class="font-display text-xl font-extrabold text-medical-700 mt-0.5">₱${stats.bundleSales.toLocaleString()}</div>
                  </div>
                  <div class="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200/70">
                    <span class="text-[11px] font-semibold text-indigo-800">Average Transaction Value</span>
                    <div class="font-display text-xl font-extrabold text-indigo-900 mt-0.5">₱${Math.round(stats.grossSales / stats.transactions).toLocaleString()}</div>
                  </div>
                </div>

                <!-- Bar Chart Visualization -->
                <div class="lg:col-span-8 bg-slate-50 rounded-2xl p-5 border border-slate-200/70">
                  <div class="text-xs font-bold text-slate-700 mb-4">Revenue Trend (${stats.label})</div>
                  <div class="grid grid-cols-${stats.bars.length} gap-3 items-end h-44 pt-4">
                    ${stats.bars.map(b => {
                      const heightPct = Math.max(15, Math.round((b.val / maxBarVal) * 100));
                      return `
                        <div class="flex flex-col items-center justify-end h-full gap-2">
                          <span class="text-[10px] font-bold text-slate-600">₱${(b.val >= 1000000 ? (b.val/1000000).toFixed(1) + 'M' : Math.round(b.val/1000) + 'k')}</span>
                          <div class="w-full max-w-[44px] rounded-t-xl bg-gradient-to-t from-medical-600 to-emerald-500 transition-all" style="height: ${heightPct}%"></div>
                          <span class="text-[11px] font-semibold text-slate-600 text-center">${b.label}</span>
                        </div>
                      `;
                    }).join("")}
                  </div>
                </div>
              </div>
            </div>

            <!-- Subscribers Breakdown Per Specific Package / Bundle -->
            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">Subscribers Breakdown by Specific Package / Bundle</h3>
                  <p class="text-xs text-slate-500">Live count of enrolled subscribers and estimated annual revenue per bundle.</p>
                </div>
                <span class="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                  Total: ${totalSubscribers.toLocaleString()} Subscribers
                </span>
              </div>

              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th class="py-3.5 px-5">Package / Bundle Name</th>
                      <th class="py-3.5 px-5">Category</th>
                      <th class="py-3.5 px-5">Price</th>
                      <th class="py-3.5 px-5">Subscriber Discount</th>
                      <th class="py-3.5 px-5">Subscribers</th>
                      <th class="py-3.5 px-5">Share</th>
                      <th class="py-3.5 px-5 text-right">Est. Bundle Revenue</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    ${CatalogData.packages.map(pkg => {
                      const sharePct = totalSubscribers > 0 ? Math.round((pkg.subscribersCount / totalSubscribers) * 100) : 0;
                      const estRev = pkg.subscribersCount * pkg.regularPrice;
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-4 px-5 font-bold text-slate-900">${pkg.name}</td>
                          <td class="py-4 px-5 uppercase text-[11px] font-semibold text-slate-500">${pkg.category}</td>
                          <td class="py-4 px-5 font-semibold text-slate-800">₱${pkg.regularPrice.toLocaleString()}</td>
                          <td class="py-4 px-5">
                            <span class="px-2 py-0.5 rounded bg-medical-50 text-medical-800 font-semibold text-[11px]">
                              ${pkg.subscriberDiscountPct > 0 ? pkg.subscriberDiscountPct + '% OFF' : 'Base Pass'}
                            </span>
                          </td>
                          <td class="py-4 px-5 font-display font-extrabold text-slate-900">${pkg.subscribersCount.toLocaleString()}</td>
                          <td class="py-4 px-5 w-36">
                            <div class="flex items-center gap-2">
                              <div class="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div class="h-full bg-medical-600 rounded-full" style="width: ${sharePct}%"></div>
                              </div>
                              <span class="text-[11px] font-bold text-slate-600">${sharePct}%</span>
                            </div>
                          </td>
                          <td class="py-4 px-5 text-right font-display font-bold text-emerald-700">₱${estRev.toLocaleString()}</td>
                        </tr>
                      `;
                    }).join("")}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
      },

      /**
       * =======================================================================
       * ADMIN CRUD VIEW: Create, Read, Update, Delete (Packages, Meds, Users)
       * =======================================================================
       */
      renderAdminCrud() {
        const container = document.getElementById("adminCrudContent");
        if (!container) return;

        if (AppState.session.role !== "admin") {
          container.innerHTML = this.buildGuestFeaturePreviewCard(
            "COMDX Admin CRUD Management",
            "Restricted to Clinic Administrators to Create, Read, Update, and Delete packages, medicines, and user accounts."
          );
          return;
        }

        const tab = AppState.adminCrudTab;

        let tableHtml = "";
        if (tab === "packages") {
          tableHtml = `
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Diagnostic Packages &amp; Bundles (${CatalogData.packages.length})</h3>
              <button onclick="AdminController.openCrudModal('packages')" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5">
                <i data-lucide="plus" class="w-4 h-4"></i> Create Package
              </button>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th class="py-3.5 px-5">Package Name</th>
                    <th class="py-3.5 px-5">Category</th>
                    <th class="py-3.5 px-5">Regular Price</th>
                    <th class="py-3.5 px-5">Subscriber Discount</th>
                    <th class="py-3.5 px-5">Subscribers</th>
                    <th class="py-3.5 px-5 text-right">CRUD Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${CatalogData.packages.map(pkg => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-3.5 px-5 font-bold text-slate-900">${pkg.name}</td>
                      <td class="py-3.5 px-5 uppercase text-slate-500 font-semibold">${pkg.category}</td>
                      <td class="py-3.5 px-5 font-semibold text-slate-900">₱${pkg.regularPrice.toLocaleString()}</td>
                      <td class="py-3.5 px-5 text-medical-700 font-bold">${pkg.subscriberDiscountPct}% OFF</td>
                      <td class="py-3.5 px-5 font-semibold">${pkg.subscribersCount}</td>
                      <td class="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                        <button onclick="AdminController.openCrudModal('packages', '${pkg.id}')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition">
                          Edit
                        </button>
                        <button onclick="AdminController.deletePackage('${pkg.id}')" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition">
                          Delete
                        </button>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          `;
        } else if (tab === "medicines") {
          tableHtml = `
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 class="font-display font-bold text-base text-slate-900">COMDX Clinic Pharmacy Inventory (${CatalogData.medicines.length})</h3>
                <p class="text-[11px] text-slate-500">All listed medicines are redeemable exclusively at COMDX Clinic Pharmacy.</p>
              </div>
              <button onclick="AdminController.openCrudModal('medicines')" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5">
                <i data-lucide="plus" class="w-4 h-4"></i> Add Medicine
              </button>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th class="py-3.5 px-5">Medicine Name</th>
                    <th class="py-3.5 px-5">Category</th>
                    <th class="py-3.5 px-5">Points Required</th>
                    <th class="py-3.5 px-5">Stock</th>
                    <th class="py-3.5 px-5">Fulfillment</th>
                    <th class="py-3.5 px-5 text-right">CRUD Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${CatalogData.medicines.map(med => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-3.5 px-5 font-bold text-slate-900">${med.name}</td>
                      <td class="py-3.5 px-5 text-slate-600">${med.category}</td>
                      <td class="py-3.5 px-5 font-bold text-medical-700">${med.pointsCost} pts</td>
                      <td class="py-3.5 px-5 font-semibold">${med.stock} units</td>
                      <td class="py-3.5 px-5 text-[11px] font-semibold text-slate-600">${med.exclusivity}</td>
                      <td class="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                        <button onclick="AdminController.openCrudModal('medicines', '${med.id}')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition">
                          Edit
                        </button>
                        <button onclick="AdminController.deleteMedicine('${med.id}')" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition">
                          Delete
                        </button>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          `;
        } else {
          tableHtml = `
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 class="font-display font-bold text-base text-slate-900">Clinic Users, Staff &amp; Admin Directory (${AppState.managedUsers.length})</h3>
              <button onclick="AdminController.openCrudModal('users')" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5">
                <i data-lucide="user-plus" class="w-4 h-4"></i> Create User
              </button>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th class="py-3.5 px-5">User ID</th>
                    <th class="py-3.5 px-5">Name &amp; Email</th>
                    <th class="py-3.5 px-5">Role</th>
                    <th class="py-3.5 px-5">Subscription</th>
                    <th class="py-3.5 px-5">Points</th>
                    <th class="py-3.5 px-5 text-right">CRUD Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-xs">
                  ${AppState.managedUsers.map(u => `
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-3.5 px-5 font-mono font-bold text-slate-700">${u.id}</td>
                      <td class="py-3.5 px-5">
                        <div class="font-bold text-slate-900">${u.name}</div>
                        <div class="text-[11px] text-slate-500">${u.email}</div>
                      </td>
                      <td class="py-3.5 px-5">
                        <span class="px-2.5 py-0.5 rounded-full uppercase font-bold text-[10px] ${u.role === 'admin' ? 'bg-indigo-100 text-indigo-800' : u.role === 'staff' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}">
                          ${u.role}
                        </span>
                      </td>
                      <td class="py-3.5 px-5 text-slate-600">${u.packageName}</td>
                      <td class="py-3.5 px-5 font-bold text-medical-700">${u.points} pts</td>
                      <td class="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                        <button onclick="AdminController.openCrudModal('users', '${u.id}')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition">
                          Edit
                        </button>
                        <button onclick="AdminController.deleteUser('${u.id}')" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition">
                          Delete
                        </button>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          `;
        }

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                  Admin Full CRUD Privilege
                </div>
                <h2 class="font-display text-2xl font-bold text-slate-900">Manage Clinic Catalog, Pharmacy &amp; Users</h2>
                <p class="text-xs text-slate-500">Create, Read, Update, and Delete packages, COMDX Pharmacy medicines, and user accounts.</p>
              </div>

              <div class="inline-flex bg-slate-200/70 p-1 rounded-xl self-start">
                <button onclick="AdminController.setCrudTab('packages')" class="px-4 py-2 rounded-lg text-xs font-bold transition ${tab === 'packages' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}">
                  Packages &amp; Bundles
                </button>
                <button onclick="AdminController.setCrudTab('medicines')" class="px-4 py-2 rounded-lg text-xs font-bold transition ${tab === 'medicines' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}">
                  COMDX Pharmacy
                </button>
                <button onclick="AdminController.setCrudTab('users')" class="px-4 py-2 rounded-lg text-xs font-bold transition ${tab === 'users' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}">
                  Users &amp; Roles
                </button>
              </div>
            </div>

            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              ${tableHtml}
            </div>
          </div>
        `;
      },

      markAllNotificationsRead() {
        AppState.notifications.forEach(n => n.read = true);
        this.renderAll();
        this.showToast("All notifications marked as read.", "info");
      },

      buildGuestFeaturePreviewCard(title, description) {
        return `
          <div class="bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 text-center max-w-xl mx-auto space-y-5 shadow-xs">
            <div class="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
              <i data-lucide="lock" class="w-7 h-7"></i>
            </div>
            <span class="inline-block px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
              Account Access Required
            </span>
            <h3 class="font-display text-xl font-bold text-slate-900">${title}</h3>
            <p class="text-sm text-slate-600 leading-relaxed">${description}</p>
            <div class="pt-2 flex flex-col sm:flex-row justify-center gap-3">
              <button onclick="AuthController.openAuthModal('login')" class="px-6 py-2.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white font-semibold text-sm transition">
                Sign In / Register Now
              </button>
              <button onclick="UIRenderer.navigateTo('packages')" class="px-6 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition">
                Browse Care Packages
              </button>
            </div>
          </div>
        `;
      },

      openGuestLockModal(reason) {
        if (reason) {
          document.getElementById("guestLockReason").textContent = reason;
        }
        document.getElementById("guestLockModal").classList.remove("hidden");
      },

      closeGuestLockModal() {
        document.getElementById("guestLockModal").classList.add("hidden");
      },

      showToast(message, type = "info") {
        const container = document.getElementById("toastContainer");
        const colors = {
          success: "bg-emerald-900 text-white border-emerald-700",
          error: "bg-rose-900 text-white border-rose-700",
          warning: "bg-amber-900 text-white border-amber-700",
          info: "bg-slate-900 text-white border-slate-700"
        };

        const toast = document.createElement("div");
        toast.className = `pointer-events-auto px-4 py-3 rounded-2xl border shadow-xl text-xs font-medium flex items-center gap-2.5 fade-in ${colors[type] || colors.info}`;
        toast.innerHTML = `<span>${message}</span>`;
        container.appendChild(toast);

        setTimeout(() => {
          toast.style.opacity = "0";
          toast.style.transition = "opacity 0.3s ease";
          setTimeout(() => toast.remove(), 300);
        }, 3400);
      }
    };
