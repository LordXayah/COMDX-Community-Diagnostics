    /**
     * =========================================================================
     * MODULE 10: UIRenderer
     * =========================================================================
     */
    const UIRenderer = {
      openImageView(src, label) {
        const dialog = document.getElementById("imageViewDialog");
        document.getElementById("imageViewTitle").textContent = label;
        const image = document.getElementById("imageViewImg");
        image.src = src;
        image.alt = label;
        dialog.showModal();
      },

      openCardDetails(kind, id) {
        const branch = BranchData[AppState.selectedBranch];
        const dialog = document.getElementById("cardDetailDialog");
        const title = document.getElementById("cardDetailTitle");
        const body = document.getElementById("cardDetailBody");
        let item;
        let content;
        let action;
        let actionLabel;
        const escape = value => this.escapeHTML(value);

        if (kind === "feature" && /^[123]$/.test(id)) {
          const card = document.querySelector(`.detail-card[data-card-kind="feature"][data-card-id="${id}"]`);
          if (card) {
            item = { name: card.querySelector("h3").textContent };
            content = `<p class="whitespace-pre-line">${escape(card.querySelector("p").textContent.trim())}</p>`;
          }
        } else if (kind === "service") {
          item = branch.services.find(service => service.id === id);
          if (item) {
            content = `<p>${escape(item.description)}</p><p><strong>Details:</strong> ${escape(item.details)}</p>
              <p><strong>Branch:</strong> ${escape(branch.name)}<br>${escape(branch.address)} · ${escape(branch.hours)}</p>
              <p><strong>Sample price:</strong> ₱${item.price.toLocaleString()}. Staff will confirm availability and final charges.</p>`;
            actionLabel = "Book an appointment";
            action = () => ServiceController.openBooking(item.id);
          }
        } else if (kind === "package") {
          item = CatalogData.packages.find(pkg => pkg.id === id && branch.packageIds.includes(pkg.id));
          if (item) {
            const user = AppState.session.role === "user" ? AppState.session.user : null;
            const pricing = CatalogData.getEffectivePrice(item, Boolean(user?.isSubscribed));
            const active = user?.subscription?.packageId === item.id;
            content = `<p>${escape(item.description)}</p>
              <p><strong>Price:</strong> ₱${pricing.finalPrice.toLocaleString()} ${escape(item.billing)}</p>
              ${item.subscriberDiscountPct ? `<p>Regular price: ₱${item.regularPrice.toLocaleString()}. Subscribers save ${UIRenderer.escapeHTML(item.subscriberDiscountPct)}%.</p>` : ""}
              <p><strong>Branch:</strong> ${escape(branch.name)}</p>
              <h4 class="font-bold">Package inclusions</h4>
              <ul>${item.inclusions.map(inclusion => `<li>${escape(inclusion)}</li>`).join("")}</ul>`;
            actionLabel = active ? "View active pass" : PaymentController.canUpgrade(item.id) ? "Upgrade to Premium" : "Subscribe to this package";
            action = active ? () => this.navigateTo("dashboard") : () => PaymentController.initiateCheckout(item.id);
          }
        } else if (kind === "medicine") {
          item = CatalogData.medicines.find(med => med.id === id && (!Array.isArray(med.branchIds) || med.branchIds.includes(AppState.selectedBranch)));
          if (item) {
            content = `<p><strong>Category:</strong> ${escape(item.category)}</p>
              <p><strong>Branch:</strong> ${escape(branch.name)}</p>
              <p><strong>Availability:</strong> ${item.stock > 0 ? `In stock (${escape(item.stock)} units available)` : "Out of stock"}</p>
              <p><strong>Exchange cost:</strong> ${escape(item.pointsCost)} points</p>
              <p>${item.exclusivity ? `${escape(item.exclusivity)}. ` : ""}Claims require staff verification.</p>`;
            actionLabel = AppState.session.role === "user" ? "Request redemption" : "Patient only";
            action = () => PharmacyController.redeemMedicine(item.id);
          }
        } else if (kind === "event") {
          item = CalendarController.normalizedEvents().find(event => event.id === String(id));
          if (item) {
            const date = new Date(`${item.date}T00:00:00`).toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" });
            content = `<p><strong>Date:</strong> ${escape(date)}</p><p><strong>Branch:</strong> ${escape(item.branch)}</p>
              ${item.startTime ? `<p><strong>Time:</strong> ${escape(item.startTime)}${item.endTime ? `–${escape(item.endTime)}` : ""}</p>` : ""}
              <p><strong>Audience:</strong> ${escape(item.audience || "General Public")}</p>
              ${item.location ? `<p><strong>Location:</strong> ${escape(item.location)}</p>` : ""}
              ${item.topic ? `<p><strong>Topic:</strong> ${escape(item.topic)}</p>` : ""}
              ${item.registrationUrl ? `<p><a href="${escape(item.registrationUrl)}" target="_blank" rel="noopener noreferrer" class="font-semibold text-medical-700 underline">Open registration link</a></p>` : ""}`;
            if (AppState.session.role === "admin" ||
                (AppState.session.role === "staff" && item.branchId === AppState.session.user.branchId)) {
              actionLabel = "Remove event";
              action = () => CalendarController.remove(item.id);
            }
          }
        }

        if (!item) {
          this.showToast("Details are no longer available for the selected item.", "error");
          return;
        }
        title.textContent = item.name || item.title;
        body.innerHTML = content;
        if (action) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "detail-action";
          button.textContent = actionLabel;
          button.addEventListener("click", () => {
            dialog.close();
            action();
          });
          body.appendChild(button);
        }
        dialog.showModal();
      },

      setSidebarGroup(group) {
        document.querySelectorAll(".sidebar-group-toggle").forEach(button => {
          const panel = document.getElementById(button.getAttribute("aria-controls"));
          const expanded = panel.id === `sidebar-group-${group}`;
          button.setAttribute("aria-expanded", String(expanded));
          panel.hidden = !expanded;
        });
      },

      toggleSidebarGroup(group) {
        const panel = document.getElementById(`sidebar-group-${group}`);
        this.setSidebarGroup(panel.hidden ? group : null);
      },

      dismissAnnouncementBanner() {
        AppState.bannerDismissed = true;
        const banner = document.getElementById("clinicAnnouncementBanner");
        if (banner) banner.classList.add("hidden");
      },

      navigateTo(viewName) {
        if (!AppState.session.role && viewName !== "auth") viewName = "auth";
        AppState.currentView = viewName;
        const navItem = document.querySelector(`.sidebar-nav-btn[data-nav="${viewName}"]`);
        const group = navItem?.closest(".sidebar-group-content")?.parentElement?.dataset.group;
        if (group) this.setSidebarGroup(group);
        if (viewName === "admin-analytics") AppState.adminAnalyticsCache = null;
        this.renderAll();
        if (viewName === "calendar") void CalendarController.load();
        if (viewName === "messages" || viewName === "clinic-operations") ClinicController.open(viewName);
        if (viewName === "records") void RecordsController.load();
        if (viewName === "minors") void MinorController.load();
        else if (AppState.session.role === "admin") void MinorController.refreshBadge();
        if (viewName === "payments") void PaymentController.loadView();
        else if (AppState.session.role === "staff" || AppState.session.role === "admin") void PaymentController.refreshBadge();
        window.scrollTo({ top: 0, behavior: "smooth" });
      },

      handleNotificationBellClick() {
        if (!AppState.session.role) {
          this.openAccountRequiredModal("Sign in to view announcements, notifications, redemption approvals, and check-up reminders.");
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

      setRewardCategory(category) {
        if (!["services", "products"].includes(category)) return;
        AppState.rewardCategory = category;
        this.renderReferralsAndPharmacy();
        if (window.lucide) lucide.createIcons();
      },

      renderAll() {
        this.renderHeaderSession();
        this.renderNavigationState();
        this.renderServices();
        this.renderCommunity();
        this.renderInfo();
        this.renderPackages();
        this.renderProfile();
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
        DisplayZoom.syncSession();
        const area = document.getElementById("headerUserArea");
        const badge = document.getElementById("notifBadge");
        const branchSelector = document.getElementById("branchSelector");
        if (branchSelector) {
          const assignedBranch = AppState.session.role === "staff" || AppState.isSecondaryAdmin()
            ? AppState.session.user?.branchId
            : null;
          if (assignedBranch && BranchData[assignedBranch]) AppState.selectedBranch = assignedBranch;
          branchSelector.value = AppState.selectedBranch;
          branchSelector.disabled = Boolean(assignedBranch);
          branchSelector.title = assignedBranch ? "This account is assigned to one branch." : "";
          const name = document.getElementById("branchCurrentName");
          if (name && branchSelector.selectedOptions?.[0]) {
            // The branch code is left out of the closed selector on phones so the header stays on one row.
            const [, code = "", label] = branchSelector.selectedOptions[0].textContent.match(/^(\[\d+\] )?(.*)$/);
            name.textContent = label;
            if (code) name.prepend(Object.assign(document.createElement("span"), { className: "hidden sm:inline", textContent: code }));
          }
        }

        const signedInEmail = AppState.session.user?.email?.toLowerCase();
        const directUnreadCount = AppState.session.role === "user"
          ? AppState.directNotifications.filter(notification =>
              notification.recipientEmail?.toLowerCase() === signedInEmail && !notification.read
            ).length
          : 0;
        const broadcastUnreadCount = this.getVisibleBroadcastNotifications().filter(notification => !notification.read).length;
        const unreadCount = AppState.notifications.filter(n => !n.read).length + directUnreadCount + broadcastUnreadCount;
        if (unreadCount > 0 && AppState.session.role) {
          badge.textContent = unreadCount;
          badge.classList.remove("hidden");
        } else {
          badge.classList.add("hidden");
        }

        if (!AppState.session.role) {
          area.innerHTML = `
            <button onclick="AuthController.openAuthModal('login')" class="px-3.5 py-1.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition shadow-xs" data-i18n="signInNow">
              ${i18nController.t("signInNow")}
            </button>
          `;
          return;
        }

        const user = AppState.session.user;
        if (!user) {
          area.innerHTML = `
            <button onclick="AuthController.openAuthModal('login')" class="px-3.5 py-1.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition shadow-xs" data-i18n="signInNow">
              ${i18nController.t("signInNow")}
            </button>
          `;
          return;
        }

        const roleBadge = AppState.session.role === "admin"
          ? `<span class="text-[10px] font-bold text-indigo-700">${AppState.isMainAdmin() ? "MAIN ADMIN" : "SECONDARY ADMIN"}</span>`
          : AppState.session.role === "staff"
            ? `<span class="text-[10px] font-bold text-amber-700">STAFF</span>`
            : `<span class="text-[10px] font-semibold text-medical-700">${UIRenderer.escapeHTML(user.points)} pts</span>`;

        const targetNav = AppState.session.role === "admin"
          ? "admin-analytics"
          : AppState.session.role === "staff"
            ? "staff-queue"
            : "profile";

        area.innerHTML = `
          <div class="flex items-center gap-1.5">
            <div onclick="UIRenderer.navigateTo('${targetNav}')" class="header-user-profile cursor-pointer flex items-center gap-2 bg-slate-100 hover:bg-slate-200/70 border border-slate-200 px-2.5 py-1.5 rounded-xl transition">
              <div class="header-user-avatar w-6 h-6 rounded-full bg-medical-600 text-white text-xs font-bold flex items-center justify-center">
                ${this.escapeHTML(user.name.charAt(0).toUpperCase())}
              </div>
              <div class="header-user-details text-left">
                <div class="header-user-name text-xs font-bold text-slate-900 leading-none">${this.escapeHTML(user.name.split(" ")[0])}</div>
                <div class="mt-0.5 leading-none">${roleBadge}</div>
              </div>
            </div>
            <button onclick="AuthController.logout()" class="header-sign-out p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition" title="Sign Out">
              <i data-lucide="log-out" class="w-4 h-4"></i>
            </button>
          </div>
        `;
      },

      // Patients without an active subscription; staff and admins keep access to manage these pages.
      isSubscriberLocked() {
        return AppState.session.role === "user" && !AppState.session.user?.isSubscribed;
      },

      viewOnlyNotice(message) {
        return `<div role="note" class="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p class="text-sm text-amber-900"><strong>View only.</strong> ${this.escapeHTML(message)}</p>
          <button type="button" onclick="UIRenderer.navigateTo('packages')" class="shrink-0 rounded-xl bg-medical-600 px-4 py-2.5 text-sm font-semibold text-white">See Health Passes</button>
        </div>`;
      },

      async loadGenealogy() {
        const target = document.getElementById("genealogyList");
        if (!target) return;
        let tree;
        try {
          tree = await window.ComdxApi.genealogy();
        } catch (error) {
          if (target.isConnected) target.innerHTML = `<p role="alert" class="text-sm text-rose-700">${this.escapeHTML(error.message)}</p>`;
          return;
        }
        if (!target.isConnected) return;
        const section = (title, rows, empty) => `<div>
          <h3 class="text-sm font-bold text-slate-900">${title} (${rows.length})</h3>
          ${rows.length ? `<ul class="mt-2 divide-y divide-slate-100">${rows.join("")}</ul>` : `<p class="mt-2 text-sm text-slate-500">${empty}</p>`}
        </div>`;
        const code = value => `<span class="font-mono text-sm font-bold text-slate-900">${this.escapeHTML(value)}</span>`;
        target.innerHTML = [
          section("Direct referrals", tree.direct.map(row => `<li class="flex flex-wrap items-baseline justify-between gap-2 py-3">${code(row.code)}
            <span class="text-xs text-slate-600">${this.escapeHTML(row.name)} · ${this.formatAuditDate(row.date)}</span></li>`), "No direct referrals are recorded yet."),
          section("Indirect referrals", tree.indirect.map(row => `<li class="flex flex-wrap items-baseline justify-between gap-2 py-3">${code(row.code)}
            <span class="text-xs text-slate-600">Level ${Number(row.level)} · referred by ${this.escapeHTML(row.via)}</span></li>`), "No indirect referrals are recorded yet.")
        ].join("");
      },

      renderNavigationState() {
        const isAuthView = AppState.currentView === "auth";
        document.getElementById("appSidebar").classList.toggle("hidden", isAuthView);
        document.getElementById("mainContentWrapper").classList.toggle("auth-layout", isAuthView);
        const appHeader = document.getElementById("appHeader");
        const appFooter = document.getElementById("appFooter");
        const annBanner = document.getElementById("clinicAnnouncementBanner");
        const annBannerText = document.getElementById("clinicAnnouncementBannerText");

        // Hide the header, banners, and footer when on the login/register screen.
        if (isAuthView) {
          appHeader.classList.add("hidden");
          appFooter.classList.add("hidden");
          if (annBanner) annBanner.classList.add("hidden");
        } else {
          appHeader.classList.remove("hidden");
          appFooter.classList.remove("hidden");
          // Show latest clinic broadcast announcement banner if not dismissed
          if (annBanner && annBannerText && AppState.announcements.length > 0 && !AppState.bannerDismissed) {
            const latest = AppState.announcements[0];
            annBannerText.textContent = `${latest.title} — ${latest.message}`;
            annBanner.classList.remove("hidden");
          } else if (annBanner) {
            annBanner.classList.add("hidden");
          }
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
          "landing", "auth", "services", "packages", "profile", "dashboard", "medical",
          "transactions", "referrals", "notifications", "messages", "clinic-operations",
          "staff-queue", "payments", "records", "minors", "admin-analytics", "admin-crud", "calendar", "info"
        ];
        const infoViews = ["about", "products", "service", "partners", "genealogy", "jobs", "business",
          "infomercials", "academy", "gallery", "certificates", "faqs", "customer-care"];
        views.forEach(v => {
          const el = document.getElementById(`view-${v}`);
          if (el) {
            if (AppState.currentView === v || (v === "info" && infoViews.includes(AppState.currentView))) el.classList.remove("hidden");
            else el.classList.add("hidden");
          }
        });

        document.querySelectorAll(".sidebar-nav-btn").forEach(btn => {
          const target = btn.getAttribute("data-nav");
          if (target === AppState.currentView) {
            btn.setAttribute("aria-current", "page");
          } else {
            btn.removeAttribute("aria-current");
          }
        });
        document.getElementById("messagesNav").classList.toggle("hidden", !AppState.session.role);
        document.getElementById("heroSignIn")?.classList.toggle("hidden", Boolean(AppState.session.role));
        document.getElementById("myPaymentsNav")?.classList.toggle("hidden", AppState.session.role !== "user");
        document.getElementById("recordsNav")?.classList.toggle("hidden", AppState.session.role !== "admin" || AppState.isSecondaryAdmin());
      },

      // Only our own attachment URLs and inline base64 files may become links.
      attachmentHref(attachment) {
        if (/^\/api\/attachments\/[0-9a-f]{64}$/.test(attachment?.url || "")) return attachment.url;
        return /^data:[^,]*;base64,/i.test(attachment?.dataUrl || "") ? attachment.dataUrl : "";
      },

      escapeHTML(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          "\"": "&quot;",
          "'": "&#39;"
        })[character]);
      },

      formatAuditDate(value) {
        if (!value) return "—";
        const date = new Date(value);
        return Number.isNaN(date.getTime())
          ? this.escapeHTML(value)
          : date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
      },

      isSubscriptionActive(record) {
        if (!record || record.role !== "user" || !record.isSubscribed) return false;
        const expiryTime = record.subscriptionExpiresAt ? Date.parse(record.subscriptionExpiresAt) : NaN;
        return !Number.isFinite(expiryTime) || expiryTime >= Date.now();
      },

      getVisibleBroadcastNotifications() {
        const role = AppState.session.role;
        const email = AppState.session.user?.email?.toLowerCase();
        const managedUser = AppState.managedUsers.find(record =>
          record.role === "user" && record.email.toLowerCase() === email
        );
        const isSubscriber = managedUser
          ? this.isSubscriptionActive(managedUser)
          : role === "user" && Boolean(AppState.session.user?.isSubscribed);
        return AppState.broadcastNotifications.filter(notification =>
          role === "admin" ||
          notification.audience === "All Users" ||
          (role === "user" && notification.audience === "Patients") ||
          (role === "user" && isSubscriber && notification.audience === "Subscribers") ||
          (role === "staff" && notification.audience === "Clinic Staff")
        );
      },

      // Subscribers see their own price first; everyone sees both.
      profilePrice(profile) {
        const { regular, subscriber } = CatalogData.getProfilePrice(profile);
        const active = Boolean(AppState.session.user?.isSubscribed);
        const peso = amount => `₱${amount.toLocaleString("en-PH")}`;
        return `<div class="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span class="font-display text-xl font-extrabold text-medical-800">${peso(active ? subscriber : regular)}</span>
          <span class="text-xs text-slate-500">${active ? `Regular ${peso(regular)}` : `Subscriber ${peso(subscriber)}`} · ${CatalogData.profileDiscountPct}% off for subscribers</span>
        </div>`;
      },

      renderServices() {
        const servicesGrid = document.getElementById("servicesGrid");
        const packagesGrid = document.getElementById("servicePackagesGrid");
        const branch = BranchData[AppState.selectedBranch];
        if (!servicesGrid || !packagesGrid || !branch) return;

        const branchName = document.getElementById("servicesBranchName");
        const branchDetails = document.getElementById("servicesBranchDetails");
        if (branchName) branchName.textContent = branch.name;
        if (branchDetails) branchDetails.textContent = `${branch.address} · ${branch.hours}`;

        servicesGrid.innerHTML = branch.services.map(service => `
          <article class="detail-card service-card bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col" data-card-kind="service" data-card-id="${this.escapeHTML(service.id)}">
            <button type="button" class="card-summary">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div class="service-icon w-10 h-10 rounded-xl bg-medical-50 text-medical-700 flex items-center justify-center shrink-0">
                  <i data-lucide="${UIRenderer.escapeHTML(service.icon)}" class="w-5 h-5"></i>
                </div>
                <span class="service-price font-display text-xl font-extrabold text-slate-900">₱${service.price.toLocaleString()}</span>
              </div>
              <h4 class="mt-4 font-display font-bold text-slate-900">${this.escapeHTML(service.name)}</h4>
              <span class="card-detail-hint">View details</span>
            </button>
            <button type="button" onclick="ServiceController.openBooking('${UIRenderer.escapeHTML(service.id)}')" class="service-action mt-5 w-full py-2.5 px-4 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition flex items-center justify-center gap-2">
              <i data-lucide="calendar-plus" class="w-4 h-4"></i>
              Book an appointment
            </button>
          </article>
        `).join("");

        this.renderServiceList();
        packagesGrid.innerHTML = CatalogData.profileCards.map(profile => `
          <article class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col">
            <div class="relative -mx-5 -mt-5 mb-4 h-28 overflow-hidden rounded-t-2xl bg-slate-100">
              <button type="button" class="block w-full h-full cursor-zoom-in" data-image-view="${this.escapeHTML(profile.image)}" data-image-label="${this.escapeHTML(profile.name)}" aria-label="View full image: ${this.escapeHTML(profile.name)}">
                <img src="${this.escapeHTML(window.ComdxPreview(profile.image))}" data-full="${this.escapeHTML(profile.image)}" alt="" class="w-full h-full object-cover object-top">
              </button>
              <div class="absolute inset-0 pointer-events-none bg-gradient-to-b from-transparent via-transparent to-white/90"></div>
            </div>
            <h4 class="font-display font-bold text-slate-900">${this.escapeHTML(profile.name)}</h4>
            ${this.profilePrice(profile)}
            <p class="mt-2 text-xs leading-relaxed text-slate-500">Tap the image to view the full profile. Ask staff about availability at your branch.</p>
          </article>
        `).join("");
      },

      // Every service in the client's price list, bookable at the selected branch.
      renderServiceList() {
        const list = document.getElementById("serviceList");
        if (!list) return;
        const subscriber = Boolean(AppState.session.user?.isSubscribed);
        const price = amount => amount === 0 ? "Free" : `₱${amount.toLocaleString("en-PH", { minimumFractionDigits: 2 })}`;
        list.innerHTML = ServiceOfferGroups.map(([group, title, note]) => {
          const items = ServiceOffers.filter(offer => offer.group === group);
          return `<details class="rounded-xl border border-slate-200 bg-white">
            <summary class="cursor-pointer p-4 text-sm font-bold text-slate-900">${this.escapeHTML(title)} <span class="block pt-1 text-xs font-semibold text-medical-700">${this.escapeHTML(note)} · ${items.length} services</span></summary>
            <ul class="divide-y divide-slate-100 border-t border-slate-200 px-4">${items.map(offer => `<li class="flex flex-wrap items-center justify-between gap-3 py-3">
              <div class="min-w-0">
                <p class="text-sm font-semibold text-slate-800">${this.escapeHTML(offer.name)}</p>
                <p class="text-xs text-slate-600">Regular ${price(offer.regular)} · Subscriber ${price(offer.subscriber)}${subscriber ? " (your price)" : ""}</p>
              </div>
              <button type="button" onclick="ServiceController.openBooking('${this.escapeHTML(offer.id)}')" class="shrink-0 rounded-xl bg-medical-600 px-3 py-2 text-xs font-bold text-white hover:bg-medical-700">Book an appointment</button>
            </li>`).join("")}</ul>
          </details>`;
        }).join("");
      },

      productList() {
        return `<div class="space-y-3">${window.ComdxProducts.map(group => `<details class="rounded-xl border border-slate-200 bg-slate-50">
          <summary class="cursor-pointer p-4 text-sm font-bold text-slate-900">${this.escapeHTML(group.title)} <span class="text-xs font-semibold text-medical-700">· ${group.items.length}</span></summary>
          <ul class="grid gap-2 border-t border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-3">${group.items.map(item => `<li class="flex flex-col rounded-xl border border-slate-200 bg-white p-3">
            <span class="text-sm font-semibold text-slate-900">${this.escapeHTML(item.name)}</span>
            <span class="mt-1 text-sm font-extrabold text-medical-800">₱${item.price.toLocaleString("en-PH", { minimumFractionDigits: 2 })}</span>
            <button type="button" data-avail-product="${this.escapeHTML(item.name)}" data-avail-price="${item.price}" class="mt-3 rounded-lg bg-medical-600 px-3 py-2 text-xs font-bold text-white hover:bg-medical-700">AVAIL NOW</button>
          </li>`).join("")}</ul>
        </details>`).join("")}</div>`;
      },

      // One dropdown per partner category; the client's lists of services and products are still to come.
      partnerDropdowns() {
        return `<div class="space-y-2">${[
          "Medical doctor", "Specialty doctor", "Naturopathy practitioner", "Dental doctor", "Medical technologist",
          "Registered nurse", "Pharmacist", "Radiologic technologist", "Technical personnel", "Mental health and wellness coach",
          "Gym, dance or sport trainer / instructor", "Massage therapist / clinic", "Beauty and spa clinic", "Training center"
        ].map(label => `<details class="rounded-xl border border-slate-200 bg-white">
          <summary class="cursor-pointer p-3 text-sm font-semibold text-slate-800">${this.escapeHTML(label)}</summary>
          <p class="border-t border-slate-100 p-3 text-sm text-slate-600">Services and products will be listed here soon.</p>
        </details>`).join("")}</div>`;
      },

      staffDirectory() {
        const filled = window.ComdxStaff.filter(person => person.name);
        const open = window.ComdxStaff.filter(person => !person.name);
        const initials = name => name.replace(/^(Dr\.|Atty\.|Arch\.)\s+/, "").split(/[\s,]+/).slice(0, 2).map(word => word[0]).join("");
        return `<section class="border-t border-slate-200 pt-6" aria-labelledby="staffDirectoryTitle">
          <h3 id="staffDirectoryTitle" class="font-display text-xl font-extrabold text-slate-900">Staff Directory</h3>
          <ul class="mt-4 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">${filled.map(person => `
            <li class="flex min-w-0 flex-col items-center break-words rounded-xl border border-slate-200 bg-white p-2 text-center">
              ${person.photo
                ? `<img src="${this.escapeHTML(window.ComdxPreview(person.photo))}" data-full="${this.escapeHTML(person.photo)}" alt="${this.escapeHTML(person.name)}" class="h-14 w-14 rounded-full border border-slate-200 bg-slate-50 object-cover object-top">`
                : `<span aria-hidden="true" class="flex h-14 w-14 items-center justify-center rounded-full bg-medical-50 font-display text-base font-extrabold text-medical-700">${this.escapeHTML(initials(person.name))}</span>`}
              <span class="mt-2 text-xs font-bold leading-tight text-slate-900">${this.escapeHTML(person.name)}</span>
              <span class="mt-1 text-[11px] font-semibold leading-tight text-medical-700">${this.escapeHTML(person.position)}</span>
              ${person.badge ? `<span class="mt-1 font-mono text-[9px] text-slate-500">${this.escapeHTML(person.badge)}</span>` : ""}
            </li>`).join("")}
          </ul>
          <details class="mt-4 rounded-xl border border-slate-200 bg-slate-50">
            <summary class="cursor-pointer p-4 text-sm font-bold text-slate-900">Vacant positions (${open.length})</summary>
            <ul class="grid gap-2 border-t border-slate-200 p-4 sm:grid-cols-2">${open.map(person => `<li class="text-sm text-slate-700">${this.escapeHTML(person.position)}</li>`).join("")}</ul>
          </details>
        </section>`;
      },

      renderInfo() {
        const container = document.getElementById("infoContent");
        const pages = {
          about: ["About Us", "COMDX-1774 Community Healthcare Network System connects communities with quality health care service providers and business enterprises.", "Choose a branch to explore its available services and packages."],
          products: ["Products", "Explore available products from the COMDX network.", "Products can be availed using cash at your COMDX branch."],
          service: ["Service", "Explore the COMDX service provider catalog.", ""],
          partners: ["Partners and Providers", "Explore services and provider categories in the COMDX network.", ""],
          jobs: ["Job Opportunity", "Explore career opportunities within the network.", ""],
          business: ["Business Opportunity", "Explore opportunities to work with the COMDX network.", "Business opportunity details are not yet available."],
          infomercials: ["Infomercials", "Watch updates and information from the COMDX community.", "Videos are not yet available."],
          academy: ["Health Academy", "Learn more about health and preventive care.", "Learning resources are not yet available."],
          gallery: ["Gallery", "See moments from our community and branches.", "Photos are not yet available."],
          certificates: ["Certificates", "View certificates shared by the COMDX network.", "Certificates are not yet available."],
          genealogy: ["Genealogy", "View your genealogy board and strategized how you may cycle out for a bigger reward points and cash incentives", ""],
          faqs: ["FAQs", "Find answers to common questions about the portal.", ""],
          "customer-care": ["Customer Care", "Get help with your account and clinic services.", "Contact details and the community server link have not yet been provided."]
        };
        const page = pages[AppState.currentView];
        if (!container || !page) return;

        let detail = `<p class="text-sm leading-relaxed text-slate-600">${this.escapeHTML(page[2])}</p>`;
        if (AppState.currentView === "about") {
          detail = `<div class="space-y-8">
            <p class="text-sm leading-7 text-slate-700">Are You Intrigued? You should be! This is a real health and wealth opportunity and a real Business company with REAL PEOPLE NATIONWIDE making fantastic health perks and reward deals that will come to them month-after-month, year-after-year. Imagine having a community that lets you decide your health goals, the people you deal with and most importantly, the freedom to earn unlimited income streams with the efforts you put into your health circle. COMDX-1774 COMMUNITY HEALTHCARE NETOWRK SYSTEM gives you that kind of a control and a lifestyle which millions of people across the nation crave for. At your fingertips, is the power to skyrocket your health and wealth goals into orbit, regardless of your age, status, or background. Isn’t it the time to go from unsure... to unstoppable? Position yourself today and get on the wagon to success with our amazing health and wealth building system and revolutionary marketing concepts!</p>

            <section>
              <div class="grid gap-5 md:grid-cols-2">
                <details class="group overflow-hidden rounded-2xl border border-medical-200 bg-white shadow-sm">
                  <summary class="flex cursor-pointer list-none items-center justify-between gap-4 bg-gradient-to-r from-medical-50 to-emerald-50 p-5 sm:p-6">
                    <span class="flex items-center gap-3">
                      <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-medical-600 text-white"><i data-lucide="telescope" class="h-5 w-5"></i></span>
                      <span><span class="block text-[11px] font-bold uppercase tracking-[0.16em] text-medical-700">Our direction</span><span class="mt-0.5 block font-display text-xl font-extrabold text-slate-900">Vision</span></span>
                    </span>
                    <span class="text-xs font-bold text-medical-700">View statement</span>
                  </summary>
                  <div class="border-t border-medical-100 p-5 text-sm leading-7 text-slate-700 sm:p-6">To be the most trusted healthcare network in the nation, serving every community with accessible, excellent and compassionate care through an exceptional level of services, while maintaining the highest standards in healthcare delivery.</div>
                </details>

                <details class="group overflow-hidden rounded-2xl border border-indigo-200 bg-white shadow-sm">
                  <summary class="flex cursor-pointer list-none items-center justify-between gap-4 bg-gradient-to-r from-indigo-50 to-slate-50 p-5 sm:p-6">
                    <span class="flex items-center gap-3">
                      <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-700 text-white"><i data-lucide="heart-handshake" class="h-5 w-5"></i></span>
                      <span><span class="block text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-700">Our purpose</span><span class="mt-0.5 block font-display text-xl font-extrabold text-slate-900">Mission</span></span>
                    </span>
                    <span class="text-xs font-bold text-indigo-700">View statement</span>
                  </summary>
                  <div class="border-t border-indigo-100 p-5 sm:p-6">
                    <ul class="space-y-3 text-sm leading-6 text-slate-700">
                      <li>We serve toward a collaborative partnership in attaining individual optimum levels of community health.</li>
                      <li>To be a one-stop health care center serving the community without limits.</li>
                      <li>To be a corporate partner in the health of every community stakeholder.</li>
                      <li>To uphold private-public partnership by promoting health as a vested right of every person and as a shared community responsibility.</li>
                    </ul>
                  </div>
                </details>
              </div>
            </section>

            <section class="rounded-2xl border border-medical-100 bg-medical-50/35 p-5 sm:p-6">
              <div class="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
                <div>
                  <p class="text-[11px] font-bold uppercase tracking-[0.18em] text-medical-700">The meaning of COMDX</p>
                  <h3 class="mt-1 font-display text-xl font-extrabold text-slate-900">Five principles that guide how we serve</h3>
                </div>
                <p class="max-w-sm text-xs leading-5 text-slate-600">Our name reflects the standard we bring to every patient, partner and community.</p>
              </div>
              <div class="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                ${[
                  ["C", "Commit", "Commit to service excellence."],
                  ["O", "Observe", "Observe utmost honesty and treat each member of the community with respect."],
                  ["M", "Maintain", "Maintain the highest degree of confidentiality."],
                  ["D", "Demonstrate", "Demonstrate professional responsibility and personal accountability."],
                  ["X", "X-Factor", "Bring the X-factor to every task with enthusiasm for continuous improvement."]
                ].map(([letter, title, text]) => `<article class="rounded-xl border border-medical-200/80 bg-white/60 p-4 backdrop-blur-sm">
                  <div class="flex items-center gap-2.5">
                    <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-medical-100 font-display text-lg font-black text-medical-700">${UIRenderer.escapeHTML(letter)}</span>
                    <h4 class="font-display text-sm font-extrabold text-medical-800">${UIRenderer.escapeHTML(title)}</h4>
                  </div>
                  <p class="mt-2 text-xs leading-5 text-slate-600">${this.escapeHTML(text)}</p>
                </article>`).join("")}
              </div>
            </section>

            <section class="border-t border-slate-200 px-1 pt-5">
              <div class="flex items-center gap-2">
                <i data-lucide="map-pinned" class="h-4 w-4 text-medical-700"></i>
                <h3 class="font-display text-sm font-extrabold text-slate-900">Branches</h3>
              </div>
              <p class="mt-2 text-sm leading-6 text-slate-600">
                [0001] Baguio City <span class="px-1 text-medical-500">&middot;</span>
                [0002] La Trinidad, Benguet <span class="px-1 text-medical-500">&middot;</span>
                [0003] Imus City, Cavite <span class="px-1 text-medical-500">&middot;</span>
                [0004] San Fernando City, La Union <span class="px-1 text-medical-500">&middot;</span>
                [0005] Porac, Pampanga
              </p>
            </section>

            ${this.staffDirectory()}
          </div>`;
        } else if (AppState.currentView === "jobs") {
          detail = `<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">${window.ComdxJobPosters.map(poster => `
            <article class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <button type="button" class="block w-full cursor-zoom-in bg-slate-50" data-image-view="${this.escapeHTML(poster.image)}" data-image-label="Job opening: ${this.escapeHTML(poster.place)}" aria-label="View full poster: ${this.escapeHTML(poster.place)}">
                <img src="${this.escapeHTML(window.ComdxPreview(poster.image))}" data-full="${this.escapeHTML(poster.image)}" alt="Job opening poster, ${this.escapeHTML(poster.place)}" class="h-80 w-full object-contain">
              </button>
              <h3 class="border-t border-slate-100 p-4 text-sm font-bold text-slate-900">${this.escapeHTML(poster.place)}</h3>
            </article>`).join("")}
          </div>`;
        } else if (AppState.currentView === "service" || AppState.currentView === "partners") {
          const groups = [
            ["Routine individual tests", "50% off for subscribers", ServiceProviderCatalog.routine, 0.5],
            ["Special individual tests", "30% off for subscribers", ServiceProviderCatalog.special, 0.7],
            ["Community Diagnostics Ultrasound Clinic", "Published subscriber prices", ServiceProviderCatalog.ultrasound],
            ["COMDX Vaccination Unit", "Published subscriber prices", ServiceProviderCatalog.vaccination],
            ["Cardiac test procedures — 12-lead ECG", "Published subscriber prices", ServiceProviderCatalog.cardiac]
          ];
          const formatPrice = amount => amount === 0 ? "Free" : `₱${amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          const subscriber = Boolean(AppState.session.user?.isSubscribed);
          const laboratoryPackages = [
            ...CatalogData.packages.map(pkg => ({
              ...pkg,
              priceLabel: `₱${CatalogData.getEffectivePrice(pkg, subscriber).finalPrice.toLocaleString("en-PH")} ${this.escapeHTML(pkg.billing)}`
            })),
            ...CatalogData.profileCards.map(profile => ({
              ...profile,
              priceLabel: `Regular ₱${CatalogData.getProfilePrice(profile).regular.toLocaleString("en-PH")} · Subscriber ₱${CatalogData.getProfilePrice(profile).subscriber.toLocaleString("en-PH")}`
            }))
          ];
          detail = `<div class="space-y-4">
            <div><h3 class="font-display text-lg font-bold text-slate-900">Service provider catalog</h3>
              <p class="mt-1 text-sm leading-relaxed text-slate-600">Prices are from the supplied service list and are informational; they do not set booking or checkout charges. Availability, final fees and subscriber eligibility vary by branch; please confirm before booking. Subscriber prices for individual tests are calculated from the stated discount.</p></div>
            ${groups.map(([title, note, items, multiplier]) => `<details class="rounded-xl border border-slate-200 bg-slate-50">
              <summary class="cursor-pointer p-4 text-sm font-bold text-slate-900">${this.escapeHTML(title)} <span class="block pt-1 text-xs font-semibold text-medical-700">${this.escapeHTML(note)} · ${items.length} services</span></summary>
              <ul class="divide-y divide-slate-200 border-t border-slate-200 px-4">${items.map(item => `<li class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <span class="font-medium text-slate-800">${this.escapeHTML(item.name)}</span>
                <span class="text-xs text-slate-600">Regular ${formatPrice(item.regular)} · Subscriber ${formatPrice(item.subscriber ?? item.regular * multiplier)}</span>
              </li>`).join("")}</ul>
            </details>`).join("")}
            <details class="rounded-xl border border-slate-200 bg-slate-50">
              <summary class="cursor-pointer p-4 text-sm font-bold text-slate-900">Clinical laboratory package tests</summary>
              <div class="grid gap-4 border-t border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-3">
                ${laboratoryPackages.map(pkg => `
                  <article class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                    ${pkg.image ? `<button type="button" class="block h-32 w-full cursor-zoom-in overflow-hidden bg-slate-100" data-image-view="${this.escapeHTML(pkg.image)}" data-image-label="${this.escapeHTML(pkg.name)}" aria-label="View full image: ${this.escapeHTML(pkg.name)}">
                      <img src="${this.escapeHTML(window.ComdxPreview(pkg.image))}" data-full="${this.escapeHTML(pkg.image)}" alt="" class="h-full w-full object-cover object-top">
                    </button>` : ""}
                    <div class="p-4">
                      <h4 class="text-sm font-bold text-slate-900">${this.escapeHTML(pkg.name)}</h4>
                      <p class="mt-2 text-xs font-semibold text-medical-700">${pkg.priceLabel}</p>
                    </div>
                  </article>
                `).join("")}
              </div>
            </details>
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-4"><h4 class="text-sm font-bold text-slate-900">Radiology procedures</h4><p class="mt-1 text-sm text-slate-600">Not yet available.</p></div>
            <details class="rounded-xl border border-slate-200 bg-slate-50">
              <summary class="cursor-pointer p-4 text-sm font-bold text-slate-900">Service partner and provider categories</summary>
              <p class="border-t border-slate-200 px-4 pt-3 text-sm text-slate-600">Contact your branch to confirm local availability.</p>
              <div class="p-4">${this.partnerDropdowns()}</div>
            </details>
          </div>`;
        } else if (AppState.currentView === "products") {
          detail = this.productList();
        } else if (AppState.currentView === "genealogy") {
          if (AppState.session.role !== "user") {
            detail = `<p class="text-sm text-slate-600">Sign in as a patient to see your direct referrals.</p>
              <button type="button" onclick="AuthController.openAuthModal('login')" class="mt-4 rounded-xl bg-medical-600 px-4 py-2.5 text-sm font-semibold text-white">Sign in / Register</button>`;
          } else if (this.isSubscriberLocked()) {
            detail = `<p class="text-sm text-slate-600">Subscribers see the referral codes of their direct and indirect referrals here. Direct referrals earn 600 CD points each.</p>`;
          } else {
            detail = `<div id="genealogyList" class="space-y-6"><p class="text-sm text-slate-500">Loading referrals…</p></div>`;
          }
        } else if (AppState.currentView === "faqs") {
          detail = `<div class="space-y-3">${window.ComdxFaqs.map(([question, answer]) => `
            <details class="rounded-xl bg-slate-50 p-4"><summary class="cursor-pointer text-sm font-semibold text-slate-900">${this.escapeHTML(question)}</summary><p class="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">${this.escapeHTML(answer)}</p></details>`).join("")}
          </div>`;
        }
        if (["genealogy", "academy", "certificates"].includes(AppState.currentView) && this.isSubscriberLocked()) {
          detail = `<div class="space-y-4">${this.viewOnlyNotice(`${page[0]} is a subscriber feature.`)}${detail}</div>`;
        }
        const actions = {
          about: `<button type="button" onclick="UIRenderer.navigateTo('services')" class="rounded-xl bg-medical-600 px-4 py-2.5 text-sm font-semibold text-white">Explore services</button>`,
          products: `<button type="button" onclick="UIRenderer.navigateTo('referrals')" class="rounded-xl bg-medical-600 px-4 py-2.5 text-sm font-semibold text-white">View rewards catalog</button>`,
          service: `<button type="button" onclick="UIRenderer.navigateTo('services')" class="rounded-xl bg-medical-600 px-4 py-2.5 text-sm font-semibold text-white">Branch services</button><button type="button" onclick="UIRenderer.navigateTo('packages')" class="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Care packages</button>`,
          "customer-care": AppState.session.role
            ? `<button type="button" onclick="UIRenderer.navigateTo('messages')" class="rounded-xl bg-medical-600 px-4 py-2.5 text-sm font-semibold text-white">Message the Center</button>`
            : `<button type="button" onclick="AuthController.openAuthModal('login')" class="rounded-xl bg-medical-600 px-4 py-2.5 text-sm font-semibold text-white">Sign in to message the Center</button>`
        };
        container.innerHTML = `<div class="space-y-5">
          <div class="rounded-3xl bg-gradient-to-br from-slate-900 via-medical-900 to-emerald-900 p-6 sm:p-9 text-white">
            <p class="text-xs font-bold uppercase tracking-wider text-emerald-200">COMDX-1774</p>
            <h2 class="mt-2 font-display text-2xl sm:text-3xl font-extrabold">${this.escapeHTML(page[0])}</h2>
            <p class="mt-3 max-w-2xl text-sm text-medical-100">${this.escapeHTML(page[1])}</p>
          </div>
          <div class="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">${detail}
            ${actions[AppState.currentView] ? `<div class="mt-5 flex flex-wrap gap-3">${actions[AppState.currentView]}</div>` : ""}
          </div>
        </div>`;
        if (AppState.currentView === "genealogy") void this.loadGenealogy();
      },

      renderCommunity() {
        const list = document.getElementById("communityCalendarList");
        if (!list) return;
        CalendarController.render();
      },

      filterCommunityCalendar(query) {
        const input = document.getElementById("communityCalendarSearch");
        if (input && query != null) input.value = query;
        CalendarController.render();
      },

      renderProfile() {
        const container = document.getElementById("profileContent");
        if (!container) return;

        if (AppState.session.user && (AppState.session.role === "staff" || AppState.session.role === "admin")) {
          const user = AppState.session.user;
          const role = AppState.session.role === "admin"
            ? (AppState.isMainAdmin() ? "Main Admin" : "Secondary Admin")
            : "Clinic Staff";
          container.innerHTML = `
            <section class="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-3">
              <h3 class="font-display font-bold text-slate-900">Account information</h3>
              <p class="text-sm text-slate-700">${this.escapeHTML(user.name)}</p>
              <p class="text-xs text-slate-500">${this.escapeHTML(user.email)}</p>
              <p class="text-xs font-semibold text-medical-700">${role}</p>
            </section>
            <section class="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs">
              <h3 class="font-display font-bold text-slate-900">Display zoom</h3>
              <p class="mt-1 text-xs text-slate-500">Adjust the signed-in interface size for this browser.</p>
              <div class="zoom-controls mt-4" role="group" aria-label="Display zoom">
                <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
                <button type="button" data-zoom="reset" aria-label="Reset zoom">100%</button>
                <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
              </div>
            </section>
          `;
          DisplayZoom.renderControls();
          return;
        }

        if (AppState.session.role !== "user" || !AppState.session.user) {
          container.innerHTML = `
            <div class="bg-white rounded-3xl border border-slate-200 p-8 text-center max-w-xl mx-auto space-y-4 shadow-xs">
              <div class="w-14 h-14 rounded-2xl bg-medical-50 text-medical-700 flex items-center justify-center mx-auto"><i data-lucide="user-round" class="w-7 h-7"></i></div>
              <h3 class="font-display text-lg font-bold text-slate-900">Patient account required</h3>
              <p class="text-sm text-slate-600">Sign in or register to view and manage your patient account details.</p>
              <button type="button" onclick="AuthController.openAuthModal('login')" class="px-5 py-2.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-sm font-semibold">Sign in / Register</button>
            </div>
          `;
          return;
        }

        const user = AppState.session.user;
        const name = this.escapeHTML(user.name);
        const username = this.escapeHTML(user.username || (user.email || "").split("@")[0]);
        const email = this.escapeHTML(user.email);
        const age = user.age === null || typeof user.age === "undefined" ? "" : this.escapeHTML(user.age);
        const phone = this.escapeHTML(user.phone || "");
        const packageName = user.subscription ? this.escapeHTML(user.subscription.packageName) : "No active subscription";
        container.innerHTML = `
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <section class="lg:col-span-2 bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-xs">
              <div class="flex items-center gap-3 border-b border-slate-100 pb-5">
                <div class="w-12 h-12 rounded-2xl bg-medical-600 text-white font-display font-bold text-lg flex items-center justify-center">${this.escapeHTML(name.charAt(0).toUpperCase())}</div>
                <div>
                  <h3 class="font-display text-lg font-bold text-slate-900">Account information</h3>
                  <p class="text-xs text-slate-500">Update the contact details associated with your patient account.</p>
                </div>
              </div>
              <form onsubmit="ProfileController.saveProfile(event)" class="pt-5 space-y-4">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label for="profileFullName" class="block text-xs font-semibold text-slate-700 mb-1.5">Full name</label>
                    <input id="profileFullName" name="name" type="text" autocomplete="name" required value="${UIRenderer.escapeHTML(name)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                  </div>
                  <div>
                    <label for="profileUsername" class="block text-xs font-semibold text-slate-700 mb-1.5">Username</label>
                    <input id="profileUsername" name="username" type="text" autocomplete="username" required value="${UIRenderer.escapeHTML(username)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                  </div>
                  <div>
                    <label for="profileEmail" class="block text-xs font-semibold text-slate-700 mb-1.5">Email address</label>
                    <input id="profileEmail" name="email" type="email" autocomplete="email" required value="${UIRenderer.escapeHTML(email)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                  </div>
                  <div>
                    <label for="profilePhone" class="block text-xs font-semibold text-slate-700 mb-1.5">Mobile number</label>
                    <input id="profilePhone" name="phone" type="tel" autocomplete="tel" value="${UIRenderer.escapeHTML(phone)}" placeholder="Add a contact number" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                  </div>
                  <div>
                    <label for="profileAge" class="block text-xs font-semibold text-slate-700 mb-1.5">Age</label>
                    <input id="profileAge" name="age" type="number" min="0" max="120" value="${UIRenderer.escapeHTML(age)}" placeholder="Enter your age" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                  </div>
                  <div>
                    <label for="profilePassword" class="block text-xs font-semibold text-slate-700 mb-1.5">Current password</label>
                    <input id="profilePassword" type="password" autocomplete="current-password" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                    <p class="mt-1 text-[11px] text-slate-500">Needed to save any change to your profile.</p>
                  </div>
                </div>
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                  <span class="text-xs text-slate-500">Active package: <strong class="text-slate-700">${UIRenderer.escapeHTML(packageName)}</strong></span>
                  <button type="submit" class="px-5 py-2.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-sm font-semibold transition">Save profile</button>
                </div>
              </form>

              <form onsubmit="ProfileController.changePassword(event)" class="mt-6 border-t border-slate-100 pt-5 space-y-4">
                <div>
                  <h3 class="font-display font-bold text-slate-900">Change password</h3>
                  <p class="text-xs text-slate-500">Use at least 8 characters. Other devices will be signed out.</p>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label for="currentPassword" class="block text-xs font-semibold text-slate-700 mb-1.5">Current password</label>
                    <input id="currentPassword" type="password" autocomplete="current-password" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                  </div>
                  <div>
                    <label for="newPassword" class="block text-xs font-semibold text-slate-700 mb-1.5">New password</label>
                    <input id="newPassword" type="password" autocomplete="new-password" required minlength="8" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                  </div>
                  <div>
                    <label for="confirmPassword" class="block text-xs font-semibold text-slate-700 mb-1.5">Confirm new password</label>
                    <input id="confirmPassword" type="password" autocomplete="new-password" required minlength="8" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-medical-500">
                  </div>
                </div>
                <div class="flex justify-end">
                  <button type="submit" class="px-5 py-2.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-sm font-semibold transition">Change password</button>
                </div>
              </form>
            </section>

            <div class="space-y-5">
              <section class="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs h-fit">
                <div class="flex items-center gap-2">
                  <i data-lucide="map-pin" class="w-5 h-5 text-medical-700"></i>
                  <h3 class="font-display font-bold text-slate-900">Selected branch</h3>
                </div>
                <div class="mt-4 rounded-2xl bg-medical-50 border border-medical-100 p-4">
                  <p class="mt-1 text-xs text-medical-800">${BranchData[AppState.selectedBranch].name}</p>
                </div>
              </section>
              <section class="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs">
                <h3 class="font-display font-bold text-slate-900">Display zoom</h3>
                <p class="mt-1 text-xs text-slate-500">Adjust the signed-in interface size for this browser.</p>
                <div class="zoom-controls mt-4" role="group" aria-label="Display zoom">
                  <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
                  <button type="button" data-zoom="reset" aria-label="Reset zoom">100%</button>
                  <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
                </div>
              </section>
            </div>
          </div>
        `;
        DisplayZoom.renderControls();
      },

      renderPackages() {
        const grid = document.getElementById("packagesGrid");
        if (!grid) return;

        const branch = BranchData[AppState.selectedBranch];
        const filtered = AppState.selectedCategory === "all"
          ? CatalogData.packages.filter(pkg => branch.packageIds.includes(pkg.id))
          : CatalogData.packages.filter(pkg => pkg.category === AppState.selectedCategory && branch.packageIds.includes(pkg.id));
        const branchNote = document.getElementById("branchPackageNote");
        if (branchNote) branchNote.textContent = `Packages available at ${branch.name} branch`;

        if (filtered.length === 0) {
          grid.innerHTML = `
            <div class="md:col-span-2 lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-8 text-center">
              <p class="font-semibold text-slate-800">No packages in this category at ${branch.name} branch.</p>
              <button type="button" onclick="UIRenderer.filterPackages('all')" class="mt-2 text-xs font-semibold text-medical-700 hover:underline">View all branch packages</button>
            </div>
          `;
          return;
        }

        const isSubscribed = Boolean(AppState.session.user?.isSubscribed);
        const activePkgId = AppState.session.user?.subscription?.packageId;
        const profileCards = AppState.selectedCategory === "all" ? CatalogData.profileCards : [];

        grid.innerHTML = [...filtered.map(pkg => {
          const isCurrentPlan = activePkgId === pkg.id;
          const pricing = CatalogData.getEffectivePrice(pkg, isSubscribed);
          return `
            <article class="detail-card bg-white rounded-3xl border ${pkg.highlight ? 'border-medical-500 ring-2 ring-medical-500/20' : 'border-slate-200'} p-6 flex flex-col justify-between shadow-xs hover:shadow-md transition" data-card-kind="package" data-card-id="${this.escapeHTML(pkg.id)}">
              ${pkg.image ? `
                <div class="relative -mx-6 -mt-6 mb-4 h-32 overflow-hidden rounded-t-3xl bg-slate-100">
                  <button type="button" class="block w-full h-full cursor-zoom-in" data-image-view="${this.escapeHTML(pkg.image)}" data-image-label="${this.escapeHTML(pkg.name)}" aria-label="View full image: ${this.escapeHTML(pkg.name)}">
                    <img src="${this.escapeHTML(window.ComdxPreview(pkg.image))}" data-full="${this.escapeHTML(pkg.image)}" alt="" class="w-full h-full object-cover object-top">
                  </button>
                  <div class="absolute inset-0 pointer-events-none bg-gradient-to-b from-transparent via-transparent to-white/90"></div>
                </div>
              ` : ''}
              <button type="button" class="card-summary">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${UIRenderer.escapeHTML(pkg.badgeColor)}">
                    ${this.escapeHTML(pkg.badge)}
                  </span>
                  ${isCurrentPlan ? '<span class="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">ACTIVE PASS</span>' : ''}
                </div>
                <h4 class="mt-3 font-display text-base font-bold text-slate-900">${this.escapeHTML(pkg.name)}</h4>
                <div class="mt-2 flex flex-wrap items-baseline gap-2">
                  <span class="font-display text-xl font-extrabold text-medical-800">₱${pricing.finalPrice.toLocaleString()}</span>
                  <span class="text-xs font-medium text-slate-500">${this.escapeHTML(pkg.billing)}</span>
                </div>
                <span class="card-detail-hint">View details</span>
              </button>
              <div class="pt-3">
                ${isCurrentPlan ? `
                  <button onclick="UIRenderer.navigateTo('dashboard')" class="w-full py-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center justify-center gap-2">
                    <i data-lucide="id-card" class="w-4 h-4"></i> View Active Health Pass
                  </button>
                ` : `
                  <button onclick="PaymentController.initiateCheckout('${UIRenderer.escapeHTML(pkg.id)}')"
                    class="w-full py-3 rounded-xl ${pkg.highlight ? 'bg-medical-600 hover:bg-medical-700 text-white shadow-sm' : 'bg-slate-900 hover:bg-slate-800 text-white'} font-semibold text-xs transition flex items-center justify-center gap-2">
                    <i data-lucide="${AppState.session.role === 'user' ? 'shopping-cart' : 'lock'}" class="w-3.5 h-3.5"></i>
                    <span>${PaymentController.canUpgrade(pkg.id) ? "Upgrade to Premium" : i18nController.t("selectPackageBtn")}</span>
                  </button>
                `}
              </div>
            </article>
          `;
        }), ...profileCards.map(profile => `
            <article class="bg-white rounded-3xl border border-slate-200 p-6 flex flex-col justify-between shadow-xs">
              <div class="relative -mx-6 -mt-6 mb-4 h-32 overflow-hidden rounded-t-3xl bg-slate-100">
                <button type="button" class="block w-full h-full cursor-zoom-in" data-image-view="${this.escapeHTML(profile.image)}" data-image-label="${this.escapeHTML(profile.name)}" aria-label="View full image: ${this.escapeHTML(profile.name)}">
                  <img src="${this.escapeHTML(window.ComdxPreview(profile.image))}" data-full="${this.escapeHTML(profile.image)}" alt="" class="w-full h-full object-cover object-top">
                </button>
                <div class="absolute inset-0 pointer-events-none bg-gradient-to-b from-transparent via-transparent to-white/90"></div>
              </div>
              <h4 class="font-display text-base font-bold text-slate-900">${this.escapeHTML(profile.name)}</h4>
              ${this.profilePrice(profile)}
              <p class="mt-2 text-xs text-slate-500">Tap the image to view the full profile. Ask staff about availability at your branch.</p>
            </article>
          `)].join("");
      },

      renderDashboard() {
        const container = document.getElementById("dashboardContent");
        if (!container) return;

        if (AppState.session.role !== "user") {
          container.innerHTML = this.buildAccountRequiredPreviewCard(
            "Digital Health Pass & 365 DAYS of Health Care Program",
            "Active COMDX subscribers receive a Digital Health Pass with 365 DAYS of Health Care credits and automatic up to 50% discounts on health products and beauty, wellness, medical, and diagnostic services."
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
              <h2 class="font-display text-2xl font-bold text-slate-900">Activate Your Health Pass</h2>
              <p class="text-sm text-slate-600 leading-relaxed">
                Hello, <strong>${UIRenderer.escapeHTML(user.name)}</strong>! Avail our <strong>₱999 Annual Community Care Pass</strong> for a year of care and <strong>up to 50% subscriber discounts</strong>.
              </p>
              <button onclick="PaymentController.initiateCheckout('pkg-annual-999')" class="px-6 py-3 rounded-xl bg-medical-600 hover:bg-medical-700 text-white font-bold text-sm shadow-md transition">
                Subscribe to ₱999 Annual Pass Now
              </button>
            </div>
            <section class="mx-auto mt-5 max-w-2xl space-y-4 rounded-3xl border border-dashed border-slate-300 bg-white p-6" aria-labelledby="healthPassPreviewTitle">
              <p class="text-xs font-bold uppercase tracking-wider text-amber-700">Preview · View only</p>
              <h3 id="healthPassPreviewTitle" class="font-display text-lg font-bold text-slate-900">Digital Health Pass</h3>
              <ul class="list-disc space-y-1 pl-5 text-sm text-slate-600">${(CatalogData.packages.find(pkg => pkg.id === "pkg-annual-999")?.inclusions || []).map(item => `<li>${this.escapeHTML(item)}</li>`).join("")}</ul>
              <button type="button" disabled class="w-full cursor-not-allowed rounded-xl bg-medical-600 px-4 py-3 text-sm font-bold text-white opacity-50">Book a service with your discount (subscribers only)</button>
            </section>
          `;
          return;
        }

        const sub = user.subscription;
        const pass = CatalogData.packages.find(pkg => pkg.id === sub.packageId) || CatalogData.packages.find(pkg => pkg.id === "pkg-annual-999");

        container.innerHTML = `
          <div class="health-pass-layout grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div class="health-pass-left lg:col-span-5 space-y-4">
              <div class="health-pass-card rounded-3xl bg-gradient-to-br from-slate-900 via-medical-900 to-emerald-900 text-white p-6 shadow-xl">
                <div class="health-pass-header flex items-center justify-between border-b border-white/15 pb-4">
                  <div class="health-pass-brand flex items-center gap-2.5">
                    <div class="health-pass-icon w-12 h-9 rounded-xl bg-white p-1 flex items-center justify-center">
                      <img src="/assets/comdx-icon.svg" alt="" class="w-full h-full object-contain">
                    </div>
                    <div>
                      <div class="health-pass-title font-display font-bold text-sm">COMDX HEALTH PASS</div>
                      <div class="health-pass-subtitle text-[11px] text-emerald-300 font-semibold">UP TO 50% SERVICE DISCOUNT ACTIVE</div>
                    </div>
                  </div>
                  <span class="health-pass-badge px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 text-[10px] font-extrabold uppercase">ACTIVE</span>
                </div>

                <div class="health-pass-body py-4 space-y-3">
                  <div>
                    <div class="text-[10px] uppercase tracking-wider text-slate-300">Member Name</div>
                    <div class="health-pass-member-name font-display text-xl font-bold">${UIRenderer.escapeHTML(user.name)}</div>
                  </div>
                  <div class="health-pass-member-details grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div class="text-[10px] uppercase text-slate-300">Member ID</div>
                      <div class="font-mono font-bold text-emerald-200">${UIRenderer.escapeHTML(sub.memberId)}</div>
                    </div>
                    <div>
                      <div class="text-[10px] uppercase text-slate-300">Valid Until</div>
                      <div class="font-semibold">${UIRenderer.escapeHTML(sub.validUntil)}</div>
                    </div>
                  </div>
                </div>

                <div class="health-pass-footer pt-3 border-t border-white/15 flex items-center justify-between text-xs">
                  <span>Medicine Wallet: <strong class="text-amber-300">${UIRenderer.escapeHTML(user.points)} pts</strong></span>
                  <button onclick="UIRenderer.navigateTo('referrals')" class="text-emerald-300 hover:underline font-semibold">COMDX Pharmacy &rarr;</button>
                </div>
              </div>
            </div>

            <div class="health-pass-right lg:col-span-7 space-y-6">
              <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                <h3 class="font-display text-lg font-bold text-slate-900">${this.escapeHTML(sub.packageName || pass?.name)} inclusions</h3>
                <ul class="list-disc space-y-1 pl-5 text-sm text-slate-600">${(pass?.inclusions || []).map(item => `<li>${this.escapeHTML(item)}</li>`).join("")}</ul>
                <button type="button" onclick="UIRenderer.navigateTo('services')" class="rounded-xl bg-medical-600 hover:bg-medical-700 px-4 py-2.5 text-xs font-semibold text-white">Book a service</button>
                ${PaymentController.canUpgrade("pkg-premium-4999") ? `<button type="button" onclick="PaymentController.initiateCheckout('pkg-premium-4999')" class="ml-2 rounded-xl border border-indigo-300 px-4 py-2.5 text-xs font-semibold text-indigo-700">Upgrade to Premium</button>` : ""}
              </div>

              <div class="health-pass-visits bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-3">
                <div class="flex items-center justify-between">
                  <h4 class="font-display font-bold text-sm text-slate-900">Booked Visits</h4>
                  <button onclick="UIRenderer.navigateTo('medical')" class="text-xs text-medical-700 font-semibold hover:underline">Full Medical History &rarr;</button>
                </div>
                <div class="space-y-2.5">
                  ${(user.appointments || []).map(apt => `
                    <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div class="text-xs font-bold text-slate-900">${UIRenderer.escapeHTML(apt.doctor)}</div>
                        <div class="text-[11px] text-slate-500">${this.escapeHTML(/^\d{4}-\d{2}-\d{2}T/.test(apt.date) ? new Date(apt.date).toLocaleString() : apt.date)} &bull; Ref: ${this.escapeHTML(apt.id)}${apt.branch ? ` &bull; ${this.escapeHTML(apt.branch)} Branch` : ""}${apt.status ? ` &bull; ${this.escapeHTML(apt.status)}` : ""}</div>
                      </div>
                      <span class="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold self-start sm:self-center">
                        ${UIRenderer.escapeHTML(apt.fee)}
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
          container.innerHTML = this.buildAccountRequiredPreviewCard(
            i18nController.t("medHistoryTitle"),
            "Signed-in subscribers can access their complete clinical records, vital signs, physician’s diagnoses, and laboratory findings."
          );
          return;
        }

        const user = AppState.session.user;
        const hp = { bloodType: "—", allergies: "—", lastBP: "—", bmi: "—", ...user.healthProfile };
        const records = user.medicalHistory || [];

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h2 class="font-display text-2xl font-bold text-slate-900">${HistoryLanguage.t("medTitle")}</h2>
                <p class="text-xs sm:text-sm text-slate-500">${HistoryLanguage.t("medSub")}</p>
              </div>
              ${HistoryLanguage.picker()}
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <span class="text-[11px] font-semibold text-slate-400 uppercase">${HistoryLanguage.t("bloodType")}</span>
                <div class="font-display text-xl font-extrabold text-rose-600 mt-1">${UIRenderer.escapeHTML(hp.bloodType)}</div>
              </div>
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <span class="text-[11px] font-semibold text-slate-400 uppercase">${HistoryLanguage.t("bloodPressure")}</span>
                <div class="font-display text-xl font-extrabold text-slate-900 mt-1">${UIRenderer.escapeHTML(hp.lastBP)}</div>
              </div>
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <span class="text-[11px] font-semibold text-slate-400 uppercase">${HistoryLanguage.t("bmi")}</span>
                <div class="font-display text-xl font-extrabold text-medical-700 mt-1">${UIRenderer.escapeHTML(hp.bmi)}</div>
              </div>
              <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <span class="text-[11px] font-semibold text-slate-400 uppercase">${HistoryLanguage.t("allergies")}</span>
                <div class="font-display text-base font-bold text-slate-800 mt-1.5">${UIRenderer.escapeHTML(hp.allergies)}</div>
              </div>
            </div>

            <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
              <div class="flex items-center justify-between">
                <h3 class="font-display font-bold text-base text-slate-900">${HistoryLanguage.t("records")} (${records.length})</h3>
                <button onclick="UIRenderer.navigateTo('services')" class="px-3.5 py-2 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition">
                  + Book a Service
                </button>
              </div>

              ${records.length === 0 ? `
                <div class="text-center py-8 text-xs text-slate-500">
                  ${HistoryLanguage.t("noRecords")}
                </div>
              ` : `
                <div class="space-y-4">
                  ${records.map(rec => `
                    <div class="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
                        <div>
                          <div class="flex items-center gap-2">
                            <span class="px-2 py-0.5 rounded bg-medical-100 text-medical-800 font-mono text-[11px] font-bold">${UIRenderer.escapeHTML(rec.id)}</span>
                            <h4 class="font-bold text-sm text-slate-900">${UIRenderer.escapeHTML(rec.service)}</h4>
                          </div>
                          <p class="text-xs text-slate-500 mt-0.5">${UIRenderer.escapeHTML(rec.date)} &bull; ${HistoryLanguage.t("physician")}: <strong>${UIRenderer.escapeHTML(rec.doctor)}</strong></p>
                        </div>
                        <span class="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold self-start">
                          ${UIRenderer.escapeHTML(rec.coveredBy)}
                        </span>
                      </div>

                      <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div class="bg-white p-3 rounded-xl border border-slate-200/60">
                          <span class="text-[10px] font-bold uppercase text-slate-400 block">${HistoryLanguage.t("vitals")}</span>
                          <span class="text-slate-800 font-medium">${UIRenderer.escapeHTML(rec.vitals)}</span>
                        </div>
                        <div class="bg-white p-3 rounded-xl border border-slate-200/60">
                          <span class="text-[10px] font-bold uppercase text-slate-400 block">${HistoryLanguage.t("diagnosis")}</span>
                          <span class="text-slate-800 font-medium">${UIRenderer.escapeHTML(rec.diagnosis)}</span>
                        </div>
                        <div class="bg-white p-3 rounded-xl border border-slate-200/60">
                          <span class="text-[10px] font-bold uppercase text-slate-400 block">${HistoryLanguage.t("prescription")}</span>
                          <span class="text-medical-800 font-semibold">${UIRenderer.escapeHTML(rec.prescription)}</span>
                        </div>
                      </div>
                    </div>
                  `).join("")}
                </div>
              `}
            </div>

            <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-3">
              <h3 class="font-display font-bold text-base text-slate-900">${HistoryLanguage.t("docs")}</h3>
              <div id="medicalDocuments" class="space-y-2"><p class="text-center py-4 text-xs text-slate-500">${HistoryLanguage.t("noDocs")}</p></div>
            </div>
          </div>
        `;
        if (AppState.currentView === "medical") void DocumentController.loadMine();
      },

      renderTransactionHistory() {
        const container = document.getElementById("transactionHistoryContent");
        if (!container) return;

        if (AppState.session.role !== "user") {
          container.innerHTML = this.buildAccountRequiredPreviewCard(
            i18nController.t("txHistoryTitle"),
            "Signed-in subscribers can view official digital receipts for their annual ₱999 basic community health care pass, or ₱4,999 premium community health care pass, discounted diagnostic bundles, and COMDX-1774 CD points reward redemptions."
          );
          return;
        }

        const user = AppState.session.user;
        const txs = user.transactions || [];

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-2xl font-bold text-slate-900">${HistoryLanguage.t("txTitle")}</h2>
                <p class="text-xs sm:text-sm text-slate-500">${HistoryLanguage.t("txSub")}</p>
              </div>
              ${HistoryLanguage.picker()}
              <button onclick="UIRenderer.navigateTo('packages')" class="px-4 py-2.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition self-start">
                + Avail Discounted Bundle
              </button>
            </div>

            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              ${txs.length === 0 ? `
                <div class="p-10 text-center text-xs text-slate-500">
                  ${HistoryLanguage.current === "en" ? "No transactions recorded yet. Subscribe to the ₱999 Annual Pass to get started!" : HistoryLanguage.t("noTx")}
                </div>
              ` : `
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse">
                    <thead>
                      <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th class="py-3.5 px-5">${HistoryLanguage.t("reference")}</th>
                        <th class="py-3.5 px-5">${HistoryLanguage.t("date")}</th>
                        <th class="py-3.5 px-5">${HistoryLanguage.t("item")}</th>
                        <th class="py-3.5 px-5">${HistoryLanguage.t("method")}</th>
                        <th class="py-3.5 px-5">${HistoryLanguage.t("amount")}</th>
                        <th class="py-3.5 px-5">${HistoryLanguage.t("benefit")}</th>
                        <th class="py-3.5 px-5">${HistoryLanguage.t("status")}</th>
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
                            <td class="py-4 px-5 font-mono font-bold text-slate-800">${UIRenderer.escapeHTML(tx.ref)}</td>
                            <td class="py-4 px-5 text-slate-500 whitespace-nowrap">${UIRenderer.escapeHTML(tx.date)}</td>
                            <td class="py-4 px-5 font-semibold text-slate-900">${UIRenderer.escapeHTML(tx.item)}</td>
                            <td class="py-4 px-5 text-slate-600">${UIRenderer.escapeHTML(tx.method)}</td>
                            <td class="py-4 px-5 font-display font-bold text-slate-900">${UIRenderer.escapeHTML(tx.amount)}</td>
                            <td class="py-4 px-5">
                              <span class="px-2.5 py-1 rounded-lg bg-medical-50 text-medical-800 font-semibold text-[11px]">
                                ${UIRenderer.escapeHTML(tx.discountSaved)}
                              </span>
                            </td>
                            <td class="py-4 px-5">
                              <span class="px-2.5 py-1 rounded-full ${badgeClass} font-bold text-[11px] whitespace-nowrap">
                                ${UIRenderer.escapeHTML(displayStatus)}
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
        const userClaims = isPatient ? AppState.redemptionQueue : [];
        const selectedBranch = BranchData[AppState.selectedBranch];

        container.innerHTML = `
          <div class="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div class="lg:col-span-7 space-y-3">
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                  <i data-lucide="award" class="w-3.5 h-3.5"></i> SUBSCRIBER REWARDS PROGRAM
                </span>
                <h2 class="font-display text-2xl font-bold text-slate-900">Refer a Health Buddy &amp; Redeem Rewards</h2>
                <p class="text-sm text-slate-600 leading-relaxed">
                  Share your code for a new subscriber to enter during registration. Active subscribers as referrer/sponsor earn <strong>600 CD Points</strong> for a direct referral when the account has been activated. Activation means, the new subscriber referred enrolled or subscribed to any of our Community Health Care Pass: Basic PHP999.00 or Premium PHP4999.00. Service claims require staff approval and branch availability.
                </p>
              </div>

              <div class="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-3">
                ${!isPatient ? `
                  <div class="text-center space-y-3 py-2">
                    <div class="text-xs font-bold text-amber-800 bg-amber-100 px-3 py-1 rounded-lg inline-block">
                      Patient Subscriber Feature
                    </div>
                    <p class="text-xs text-slate-600">Sign in as a patient to view your referral code and CD points.</p>
                    <button onclick="AuthController.openAuthModal('login')" class="w-full py-2.5 rounded-xl bg-medical-600 text-white text-xs font-semibold">
                      Sign In as Patient
                    </button>
                  </div>
                ` : `
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-semibold text-slate-500">Your Referral Code</span>
                    <span class="text-xs font-bold text-medical-700">Balance: ${UIRenderer.escapeHTML(user.points)} pts</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <div class="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 font-mono font-bold text-sm text-slate-900 tracking-wider">
                      ${this.escapeHTML(user.referralCode || "Unavailable")}
                    </div>
                    <button onclick="PharmacyController.copyReferralCode()" ${user.referralCode ? "" : "disabled"} class="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition flex items-center gap-1.5">
                      <i data-lucide="copy" class="w-3.5 h-3.5"></i> Copy
                    </button>
                  </div>
                  <p class="text-xs text-slate-600">Your code is entered once by a new patient during registration.</p>
                `}
              </div>
            </div>
          </div>

          <!-- Rewards catalog -->
          <div class="space-y-4">
            ${this.isSubscriberLocked() ? this.viewOnlyNotice("You can browse the rewards. Exchanging CD points is for subscribers.") : ""}
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 class="font-display text-xl font-bold text-slate-900">Exchange CD Points</h3>
                <p class="text-xs text-slate-500">Requests are sent to ${this.escapeHTML(selectedBranch.name)} for staff verification. Service availability is confirmed by the branch.</p>
              </div>
              ${isPatient && user ? `
                <div class="px-4 py-2 rounded-xl bg-medical-50 border border-medical-200 text-medical-900 text-xs font-bold self-start">
                  Available Points: <span class="text-base text-medical-700">${UIRenderer.escapeHTML(user.points)} pts</span>
                </div>
              ` : ''}
            </div>

            <div class="flex flex-wrap gap-2" aria-label="Reward categories">
              <button type="button" onclick="UIRenderer.setRewardCategory('services')" aria-pressed="${AppState.rewardCategory === "services"}" class="rounded-xl px-4 py-2 text-sm font-semibold ${AppState.rewardCategory === "services" ? "bg-medical-600 text-white" : "border border-slate-300 bg-white text-slate-700"}">Services</button>
              <button type="button" onclick="UIRenderer.setRewardCategory('products')" aria-pressed="${AppState.rewardCategory === "products"}" class="rounded-xl px-4 py-2 text-sm font-semibold ${AppState.rewardCategory === "products" ? "bg-medical-600 text-white" : "border border-slate-300 bg-white text-slate-700"}">Products</button>
            </div>
            ${AppState.rewardCategory === "products"
              ? '<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Product rewards are not available yet.</div>'
              : !AppState.rewardServicesLoaded
              ? '<div role="alert" class="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">Service rewards could not be loaded. Restart the updated server and reload the page.</div>'
              : `<div class="reward-grid">
                ${AppState.rewardServices.map(service => `
                  <article class="reward-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4">
                    <h4 class="font-bold text-sm text-slate-900">${this.escapeHTML(service.name)}</h4>
                    <div class="reward-card-actions flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span class="reward-points font-display font-extrabold text-medical-700">${UIRenderer.escapeHTML(service.pointsCost)} CD points</span>
                      <button type="button" onclick="PharmacyController.redeemService('${this.escapeHTML(service.id)}')" ${PharmacyController.serviceClaimPending || this.isSubscriberLocked() ? "disabled" : ""} class="rounded-xl bg-medical-600 px-4 py-2 text-xs font-semibold text-white hover:bg-medical-700 disabled:opacity-50 disabled:cursor-not-allowed">${this.isSubscriberLocked() ? "Subscribers only" : "Request redemption"}</button>
                    </div>
                  </article>
                `).join("") || '<p class="col-span-3 text-sm text-slate-500">No service rewards are currently listed.</p>'}
              </div>`}
          </div>

          <!-- Patient's COMDX Pharmacy Redemption Requests (Pending / Approved / Rejected) -->
          ${isPatient && userClaims.length > 0 ? `
            <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
              <div class="flex items-center justify-between">
                <div>
                  <h4 class="font-display font-bold text-base text-slate-900">Your Redemption Claims</h4>
                  <p class="text-xs text-slate-500">Present each approved claim at the branch shown on its record.</p>
                </div>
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
                          <span class="font-mono font-bold text-xs">${UIRenderer.escapeHTML(c.claimCode)}</span>
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${badgeStyle}">${UIRenderer.escapeHTML(c.status)}</span>
                        </div>
                        <div class="text-xs font-bold text-slate-900">${this.escapeHTML(c.itemName)}</div>
                        <div class="text-[11px] font-semibold text-medical-700">${this.escapeHTML(c.branchName || "COMDX Clinic")}</div>
                        <div class="text-[11px] text-slate-600">${UIRenderer.escapeHTML(c.pointsCost)} pts &bull; ${this.escapeHTML(c.remarks || "")}</div>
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

        if (!AppState.session.role) {
          container.innerHTML = this.buildAccountRequiredPreviewCard(
            "Announcement and Notification",
            "Sign in to read announcements from every branch, reward approvals, and check-up reminders."
          );
          return;
        }

        const expanded = new Set(Array.from(container.querySelectorAll('[data-notification-summary][aria-expanded="true"]'),
          button => button.closest("[data-notification-kind]").dataset.notificationKey));
        const rows = Object.entries(this.getNotificationGroups()).flatMap(([kind, notifications]) =>
          notifications.map((notification, index) => {
            const key = `${kind}:${notification.id}`;
            const open = expanded.has(key);
            const detailsId = `notification-details-${kind}-${index}`;
            const styles = {
              direct: ["bg-indigo-50/60 border-indigo-200", "bg-indigo-600"],
              broadcast: ["bg-emerald-50/60 border-emerald-200", "bg-emerald-600"],
              general: ["bg-medical-50/60 border-medical-200", "bg-medical-600"]
            };
            const icon = { direct: "mail", broadcast: "megaphone", general: "bell" }[kind];
            const attachment = notification.attachment;
            const href = this.attachmentHref(attachment);
            const preview = href && /^image\/(png|jpe?g)$/i.test(attachment.type || "")
              ? `<a href="${this.escapeHTML(href)}" target="_blank" rel="noopener"><img src="${this.escapeHTML(href)}" alt="${this.escapeHTML(attachment.name)}" loading="lazy" class="mt-2 max-h-[32rem] w-auto max-w-full rounded-lg border border-slate-200"></a>`
              : "";
            const download = href
              ? `<a href="${this.escapeHTML(href)}" download="${this.escapeHTML(attachment.name)}" class="inline-block mt-2 text-xs font-semibold text-medical-700 underline">Download ${this.escapeHTML(attachment.name)}</a>`
              : attachment ? '<p class="mt-2 text-xs text-rose-700">Attachment unavailable.</p>' : "";
            return `
              <article class="rounded-xl border ${notification.read ? "bg-white border-slate-200" : styles[kind][0]} overflow-hidden"
                data-notification-kind="${kind}" data-notification-index="${index}" data-notification-key="${this.escapeHTML(key)}">
                <button type="button" class="notification-summary" data-notification-summary aria-expanded="${open}" aria-controls="${detailsId}">
                  <span class="w-8 h-8 rounded-lg ${notification.read ? "bg-slate-100 text-slate-500" : `${styles[kind][1]} text-white`} flex items-center justify-center shrink-0">
                    <i data-lucide="${icon}" class="w-4 h-4"></i>
                  </span>
                  <span class="notification-summary-content">
                    <span class="notification-summary-title block">${this.escapeHTML(notification.title)}</span>
                    <span class="notification-summary-preview block">${this.escapeHTML(notification.message)}</span>
                    <span class="notification-summary-meta block">${this.escapeHTML(notification.date)} · ${notification.read ? "Read" : "Unread"}</span>
                  </span>
                </button>
                <div id="${detailsId}" class="notification-details" ${open ? "" : "hidden"}>
                  <p class="text-xs text-slate-600 whitespace-pre-wrap">${this.escapeHTML(notification.message)}</p>
                  ${preview}
                  ${download}
                  ${notification.read ? "" : '<button type="button" data-notification-mark class="block mt-2 text-xs font-semibold text-medical-700 underline">Mark as read</button>'}
                </div>
              </article>`;
          }));
        container.innerHTML = `
          <div class="max-w-3xl mx-auto space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="font-display text-xl font-bold text-slate-900">Announcement and Notification</h2>
                <p class="text-xs text-slate-500">Opening a notification automatically marks it as read.</p>
              </div>
              <button onclick="UIRenderer.markAllNotificationsRead()" class="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 transition">
                Mark all as read
              </button>
            </div>
            ${window.ComdxAnnouncements.map(item => `
              <figure class="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <button type="button" class="block w-full cursor-zoom-in bg-slate-50" data-image-view="${this.escapeHTML(item.image)}" data-image-label="${this.escapeHTML(item.title)}" aria-label="View full announcement: ${this.escapeHTML(item.title)}">
                  <img src="${this.escapeHTML(window.ComdxPreview(item.image))}" data-full="${this.escapeHTML(item.image)}" alt="Announcement: ${this.escapeHTML(item.title)}" class="mx-auto max-h-96 w-auto max-w-full">
                </button>
                <figcaption class="border-t border-slate-100 p-3 text-sm font-bold text-slate-900">${this.escapeHTML(item.title)}</figcaption>
              </figure>`).join("")}
            <div class="space-y-3">${rows.join("") || '<div class="p-8 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-500">You have no notifications yet.</div>'}</div>
          </div>
        `;
      },

      getNotificationGroups() {
        const email = AppState.session.user?.email?.toLowerCase();
        return {
          direct: AppState.session.role === "user"
            ? AppState.directNotifications.filter(notification => notification.recipientEmail?.toLowerCase() === email)
            : [],
          broadcast: this.getVisibleBroadcastNotifications(),
          general: AppState.notifications
        };
      },

      renderStaffQueue() {
        const container = document.getElementById("staffQueueContent");
        if (!container) return;

        if (AppState.session.role !== "staff" && AppState.session.role !== "admin") {
          container.innerHTML = this.buildAccountRequiredPreviewCard(
            "COMDX Staff Reward Verification Queue",
            "Restricted to COMDX Clinic Staff to verify, approve, or reject patient reward requests."
          );
          return;
        }

        const pendingCount = AppState.redemptionQueue.filter(r => r.status === "Pending").length;

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                  Staff Operations • Approve, Reject &amp; Verify Only
                </div>
                <h2 class="font-display text-xl sm:text-2xl font-bold text-slate-900">COMDX Reward Verification Queue</h2>
                <p class="text-xs sm:text-sm text-slate-500">Verify membership and branch availability before approving a reward.</p>
              </div>
              <span class="px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold self-start">
                ${pendingCount} Pending Verification
              </span>
            </div>

            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th class="py-3.5 px-5">Claim Code</th>
                      <th class="py-3.5 px-5">Patient &amp; Member ID</th>
                      <th class="py-3.5 px-5">Reward</th>
                      <th class="py-3.5 px-5">Points</th>
                      <th class="py-3.5 px-5">Requested</th>
                      <th class="py-3.5 px-5">Status</th>
                      <th class="py-3.5 px-5 text-right">Staff Verification</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    ${AppState.redemptionQueue.map(claim => {
                      const badgeStyle = claim.status === "Pending"
                        ? "bg-amber-100 text-amber-800"
                        : claim.status === "Approved"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800";

                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-4 px-5 font-mono font-bold text-slate-900">${this.escapeHTML(claim.claimCode)}</td>
                          <td class="py-4 px-5">
                            <div class="font-bold text-slate-900">${this.escapeHTML(claim.patientName)}</div>
                            <div class="text-[11px] text-slate-500">${this.escapeHTML(claim.memberId)}</div>
                          </td>
                          <td class="py-4 px-5">
                            <div class="font-semibold text-slate-900">${this.escapeHTML(claim.itemName)}</div>
                            <div class="text-[11px] text-medical-700 font-medium">${this.escapeHTML(claim.source)}</div>
                          </td>
                          <td class="py-4 px-5 font-bold text-slate-800">${UIRenderer.escapeHTML(claim.pointsCost)} pts</td>
                          <td class="py-4 px-5 text-slate-500 whitespace-nowrap">${this.escapeHTML(claim.requestedAt)}</td>
                          <td class="py-4 px-5">
                            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${badgeStyle}">${UIRenderer.escapeHTML(claim.status)}</span>
                          </td>
                          <td class="py-4 px-5 text-right whitespace-nowrap">
                            ${claim.status === "Pending" ? `
                              <div class="inline-flex items-center gap-1.5">
                                <button onclick="StaffController.processClaim('${UIRenderer.escapeHTML(claim.claimCode)}', 'Approved')"
                                  class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition">
                                  Approve &amp; Verify
                                </button>
                                <button onclick="StaffController.processClaim('${UIRenderer.escapeHTML(claim.claimCode)}', 'Rejected')"
                                  class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs transition">
                                  Reject
                                </button>
                              </div>
                            ` : `
                              <span class="text-[11px] text-slate-500 font-medium">Verified by ${this.escapeHTML(claim.verifiedBy || "")}</span>
                            `}
                          </td>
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
       * ADMIN ANALYTICS VIEW: Appealing SVG Area/Line Revenue Trend Chart
       * =======================================================================
       */
      renderAdminAnalytics() {
        const container = document.getElementById("adminAnalyticsContent");
        if (!container) return;

        if (AppState.session.role !== "admin") {
          container.innerHTML = this.buildAccountRequiredPreviewCard(
            "COMDX Clinic Admin Analytics",
            "Restricted to Clinic Administrators to review patient, subscription, renewal, and revenue analytics by daily, weekly, monthly, or total periods."
          );
          return;
        }

        if (AppState.currentView !== "admin-analytics") return;
        const selectedBranchId = AppState.selectedBranch;
        const selectedBranchName = BranchData[selectedBranchId].name;
        const activePeriod = AppState.adminSalesPeriod;
        const analyticsKey = `${selectedBranchId}:${activePeriod}`;
        if (AppState.adminAnalyticsCache?.key !== analyticsKey) {
          if (AppState.adminAnalyticsLoadingKey !== analyticsKey) {
            AppState.adminAnalyticsLoadingKey = analyticsKey;
            container.innerHTML = `<div class="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading ${this.escapeHTML(selectedBranchName)} analytics from PostgreSQL…</div>`;
            window.ComdxApi.analytics(selectedBranchId, activePeriod).then(data => {
              AppState.adminAnalyticsCache = { key: analyticsKey, data };
              if (AppState.adminAnalyticsLoadingKey === analyticsKey) AppState.adminAnalyticsLoadingKey = null;
              if (AppState.currentView === "admin-analytics" &&
                  AppState.selectedBranch === selectedBranchId &&
                  AppState.adminSalesPeriod === activePeriod) this.renderAdminAnalytics();
            }).catch(error => {
              if (AppState.adminAnalyticsLoadingKey === analyticsKey) AppState.adminAnalyticsLoadingKey = null;
              console.error("Could not load clinic analytics:", error);
              if (AppState.currentView === "admin-analytics" &&
                  AppState.selectedBranch === selectedBranchId &&
                  AppState.adminSalesPeriod === activePeriod) {
                container.innerHTML = `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center text-sm text-rose-700">${this.escapeHTML(error.message || "Analytics could not be loaded.")} <button onclick="UIRenderer.renderAdminAnalytics()" class="ml-2 underline font-semibold">Retry</button></div>`;
                this.showToast(error.message || "Analytics could not be loaded.", "error");
              }
            });
          }
          return;
        }
        const analytics = AppState.adminAnalyticsCache.data;
        const periodNewPatients = Number(analytics.newPatients) || 0;
        const periodSubscriptionEvents = Number(analytics.subscriptionEvents) || 0;
        const periodReferralCount = Number(analytics.referrals) || 0;
        const periodRenewals = Number(analytics.renewals) || 0;
        const periodRenewalRevenue = Number(analytics.renewalRevenue) || 0;
        const categorySubscriberCounts = Object.fromEntries(
          CatalogData.packages.map(pkg => [pkg.category, 0])
        );
        for (const category of analytics.categories || []) {
          categorySubscriberCounts[category.category] = Number(category.count) || 0;
        }
        const categoryRows = Object.entries(categorySubscriberCounts);
        const renewalChartRows = analytics.renewalPoints || [];
        const maxCategorySubscribers = Math.max(1, ...categoryRows.map(([, count]) => count));
        const maxPeriodRenewals = Math.max(1, ...renewalChartRows.map(row => Number(row.count) || 0));
        const periodLabel = {
          daily: "Today",
          weekly: "This week",
          monthly: "This month",
          total: "All recorded time"
        }[activePeriod];
        const stats = {
          label: `${periodLabel} · ${selectedBranchName} branch`,
          grossSales: Number(analytics.grossSales) || 0,
          subscriptionSales: Number(analytics.subscriptionSales) || 0,
          bundleSales: Number(analytics.otherSales) || 0,
          transactions: Number(analytics.transactions) || 0,
          points: analytics.points?.length ? analytics.points : [{ label: "No sales", val: 0, tx: 0 }]
        };
        const pts = stats.points;
        const maxVal = Math.max(1, ...pts.map(p => Number(p.val) || 0));
        const peakPoint = pts.reduce((a, b) => (b.val > a.val ? b : a), pts[0]);
        const avgVal = pts.length ? Math.round(stats.grossSales / pts.length) : 0;

        // Compute responsive SVG coordinate geometry (viewBox 640 x 230)
        const svgW = 640;
        const svgH = 230;
        const padL = 52;
        const padR = 24;
        const padT = 24;
        const padB = 38;
        const plotW = svgW - padL - padR;
        const plotH = svgH - padT - padB;

        const coords = pts.map((p, idx) => {
          const x = padL + (pts.length === 1 ? plotW / 2 : (idx / (pts.length - 1)) * plotW);
          const ratio = maxVal > 0 ? p.val / (maxVal * 1.12) : 0;
          const y = padT + plotH - ratio * plotH;
          return { ...p, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
        });

        // Build smooth cubic bezier path
        let linePath = `M ${coords[0].x} ${coords[0].y}`;
        for (let i = 0; i < coords.length - 1; i++) {
          const curr = coords[i];
          const next = coords[i + 1];
          const cpX = (curr.x + next.x) / 2;
          linePath += ` C ${cpX} ${curr.y}, ${cpX} ${next.y}, ${next.x} ${next.y}`;
        }
        const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${padT + plotH} L ${coords[0].x} ${padT + plotH} Z`;

        const formatShortPeso = v => v >= 1000000 ? `₱${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `₱${Math.round(v / 1000)}k` : `₱${v}`;

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-xl sm:text-2xl font-bold text-slate-900">COMDX Center Analytics &amp; Revenue Overview</h2>
                <p class="text-xs sm:text-sm text-slate-500">${this.escapeHTML(selectedBranchName)} branch · Patient, subscription, referral, renewal, and revenue metrics are read from PostgreSQL.</p>
              </div>
              <button onclick="UIRenderer.navigateTo('admin-crud')" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition self-start flex items-center gap-2">
                <i data-lucide="database" class="w-4 h-4"></i> Manage Catalog, Announcements &amp; Directory
              </button>
            </div>

            <!-- Top KPI Cards -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Patients at ${this.escapeHTML(selectedBranchName)}</span>
                <div class="font-display text-2xl font-extrabold text-slate-900">${Number(analytics.patients).toLocaleString()}</div>
                <div class="text-xs text-slate-500">Accounts assigned to this branch</div>
              </div>
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">New Patient Accounts (${activePeriod})</span>
                <div class="font-display text-2xl font-extrabold text-medical-700">${periodNewPatients.toLocaleString()}</div>
                <div class="text-xs text-slate-500">Joined during the selected reporting period</div>
              </div>
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Subscription Events (${activePeriod})</span>
                <div class="font-display text-2xl font-extrabold text-emerald-700">${periodSubscriptionEvents.toLocaleString()}</div>
                <div class="text-xs text-slate-500">Events attributed to ${this.escapeHTML(selectedBranchName)}</div>
              </div>
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Referrals (${activePeriod})</span>
                <div class="font-display text-2xl font-extrabold text-amber-700">${periodReferralCount.toLocaleString()}</div>
                <div class="text-xs text-slate-500">Referred patients from this branch</div>
              </div>
              <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Gross Sales (${activePeriod})</span>
                <div class="font-display text-2xl font-extrabold text-indigo-700">₱${stats.grossSales.toLocaleString()}</div>
                <div class="text-xs text-slate-500">${stats.transactions.toLocaleString()} completed transactions</div>
              </div>
            </div>

            <!-- The two passes, counted separately -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              ${[["pkg-annual-999", "Basic ₱999 Health Care Pass"], ["pkg-premium-4999", "Premium ₱4,999 Health Care Pass"]].map(([id, label]) => {
                const active = (analytics.activePasses || []).find(row => row.packageId === id)?.count || 0;
                const sold = (analytics.packages || []).find(row => row.packageId === id) || { count: 0, revenue: 0 };
                return `<div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">${label}</span>
                  <div class="font-display text-2xl font-extrabold text-slate-900">${Number(active).toLocaleString()} <span class="text-sm font-semibold text-slate-500">active subscribers</span></div>
                  <div class="text-xs text-slate-500">${Number(sold.count).toLocaleString()} subscribed (${activePeriod}) · ₱${Number(sold.revenue).toLocaleString()}</div>
                </div>`;
              }).join("")}
            </div>

            <!-- Appealing Interactive SVG Area/Line Sales & Revenue Trend Card -->
            <div class="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-6">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 class="font-display font-bold text-lg text-slate-900">Sales &amp; Revenue Trend</h3>
                  <p class="text-xs text-slate-500">Reporting Period: <strong>${UIRenderer.escapeHTML(stats.label)}</strong></p>
                </div>

                <!-- Period Tabs -->
                <div class="inline-flex bg-slate-100 p-1 rounded-xl self-start">
                  ${["daily", "weekly", "monthly", "total"].map(p => `
                    <button onclick="AdminController.setSalesPeriod('${p}')"
                      class="px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition ${activePeriod === p ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                      ${p}
                    </button>
                  `).join("")}
                </div>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <!-- Revenue Sub-metrics -->
                <div class="lg:col-span-4 space-y-3">
                  <div class="p-4 rounded-2xl bg-gradient-to-br from-medical-50 to-emerald-50/70 border border-medical-200/80">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-medical-800">Health Care Pass Subscriptions</span>
                    <div class="font-display text-xl font-extrabold text-slate-900 mt-0.5">₱${stats.subscriptionSales.toLocaleString()}</div>
                    <span class="text-[11px] text-medical-700 font-medium">${stats.grossSales > 0 ? Math.round((stats.subscriptionSales / stats.grossSales) * 100) : 0}% of total clinic revenue</span>
                  </div>
                  <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Other Recorded Revenue</span>
                    <div class="font-display text-xl font-extrabold text-medical-700 mt-0.5">₱${stats.bundleSales.toLocaleString()}</div>
                    <span class="text-[11px] text-slate-500">Includes up to 50% subscriber discounts</span>
                  </div>
                  <div class="grid grid-cols-2 gap-2.5">
                    <div class="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200/70">
                      <span class="text-[10px] font-bold uppercase text-indigo-700 block">Peak Interval</span>
                      <span class="font-display text-sm font-extrabold text-indigo-950">${peakPoint.label}</span>
                      <span class="text-[11px] text-indigo-700 block font-semibold">₱${peakPoint.val.toLocaleString()}</span>
                    </div>
                    <div class="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/70">
                      <span class="text-[10px] font-bold uppercase text-amber-800 block">Period Average</span>
                      <span class="font-display text-sm font-extrabold text-amber-950">₱${avgVal.toLocaleString()}</span>
                      <span class="text-[11px] text-amber-800 block font-semibold">per interval</span>
                    </div>
                  </div>
                </div>

                <!-- Polished Interactive SVG Area + Smooth Spline Chart -->
                <div class="lg:col-span-8 bg-slate-900 rounded-2xl p-4 sm:p-5 text-white shadow-inner space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <span class="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
                      <span class="text-xs font-bold text-slate-200">Gross Revenue Curve (${UIRenderer.escapeHTML(stats.label)})</span>
                    </div>
                    <div id="chartActiveCallout" class="px-3 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] font-semibold text-emerald-300">
                      Peak: ${peakPoint.label} &bull; ₱${peakPoint.val.toLocaleString()} (${peakPoint.tx} txns)
                    </div>
                  </div>

                  <div class="w-full overflow-x-auto">
                    <svg viewBox="0 0 ${svgW} ${svgH}" class="w-full h-52 sm:h-60 select-none overflow-visible">
                      <defs>
                        <linearGradient id="comdxRevAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="#10b981" stop-opacity="0.45" />
                          <stop offset="75%" stop-color="#0d9488" stop-opacity="0.10" />
                          <stop offset="100%" stop-color="#0f172a" stop-opacity="0.0" />
                        </linearGradient>
                        <linearGradient id="comdxRevStrokeGrad" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stop-color="#2dd4bf" />
                          <stop offset="50%" stop-color="#34d399" />
                          <stop offset="100%" stop-color="#fbbf24" />
                        </linearGradient>
                      </defs>

                      <!-- Horizontal Dashed Gridlines & Y-Axis Labels -->
                      ${[0, 0.25, 0.5, 0.75, 1].map(step => {
                        const yPos = padT + plotH - step * plotH;
                        const tickVal = Math.round(maxVal * 1.12 * step);
                        return `
                          <line x1="${padL}" y1="${yPos}" x2="${svgW - padR}" y2="${yPos}" stroke="#334155" stroke-dasharray="4 4" stroke-width="1" />
                          <text x="${padL - 8}" y="${yPos + 4}" text-anchor="end" fill="#94a3b8" font-size="10" font-family="Inter, sans-serif">${formatShortPeso(tickVal)}</text>
                        `;
                      }).join("")}

                      <!-- Gradient Area Fill -->
                      <path d="${areaPath}" fill="url(#comdxRevAreaGrad)" />

                      <!-- Smooth Cubic Revenue Line -->
                      <path d="${linePath}" fill="none" stroke="url(#comdxRevStrokeGrad)" stroke-width="3.5" stroke-linecap="round" />

                      <!-- Data Nodes, Vertical Drop Guides & X-Axis Labels -->
                      ${coords.map(c => `
                        <g class="cursor-pointer group"
                           onmouseenter="document.getElementById('chartActiveCallout').innerHTML = '${UIRenderer.escapeHTML(c.label)}: <strong>₱${c.val.toLocaleString()}</strong> (${UIRenderer.escapeHTML(c.tx)} txns)'"
                           onclick="document.getElementById('chartActiveCallout').innerHTML = '${UIRenderer.escapeHTML(c.label)}: <strong>₱${c.val.toLocaleString()}</strong> (${UIRenderer.escapeHTML(c.tx)} txns)'">
                          <line x1="${UIRenderer.escapeHTML(c.x)}" y1="${UIRenderer.escapeHTML(c.y)}" x2="${UIRenderer.escapeHTML(c.x)}" y2="${padT + plotH}" stroke="#475569" stroke-width="1" stroke-dasharray="2 2" />
                          <circle cx="${UIRenderer.escapeHTML(c.x)}" cy="${UIRenderer.escapeHTML(c.y)}" r="9" fill="#10b981" fill-opacity="0.22" />
                          <circle cx="${UIRenderer.escapeHTML(c.x)}" cy="${UIRenderer.escapeHTML(c.y)}" r="4.5" fill="#10b981" stroke="#ffffff" stroke-width="2" />
                          <text x="${UIRenderer.escapeHTML(c.x)}" y="${c.y - 11}" text-anchor="middle" fill="#e2e8f0" font-size="10" font-weight="700" font-family="Inter, sans-serif">${formatShortPeso(c.val)}</text>
                          <text x="${UIRenderer.escapeHTML(c.x)}" y="${padT + plotH + 20}" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="600" font-family="Inter, sans-serif">${UIRenderer.escapeHTML(c.label)}</text>
                        </g>
                      `).join("")}
                    </svg>
                  </div>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                <div class="px-5 py-4 border-b border-slate-100">
                  <h3 class="font-display font-bold text-base text-slate-900">Subscription Events by Category (${activePeriod})</h3>
                  <p class="text-xs text-slate-500">Events attributed to ${this.escapeHTML(selectedBranchName)} in the selected reporting period.</p>
                </div>
                <div class="p-5 space-y-4">
                  ${categoryRows.map(([category, count]) => `
                    <div>
                      <div class="flex items-center justify-between gap-3 mb-1.5">
                        <span class="text-xs font-semibold text-slate-700 capitalize">${this.escapeHTML(category)}</span>
                        <span class="text-xs font-bold text-slate-900">${count}</span>
                      </div>
                      <div class="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div class="h-full rounded-full bg-medical-600" style="width:${Math.round((count / maxCategorySubscribers) * 100)}%"></div>
                      </div>
                    </div>
                  `).join("")}
                  ${periodSubscriptionEvents === 0 ? `<p class="text-xs text-slate-500">No subscription events in this period.</p>` : ""}
                </div>
              </section>

              <section class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                <div class="px-5 py-4 border-b border-slate-100">
                  <h3 class="font-display font-bold text-base text-slate-900">Renewals After Expiration (${activePeriod})</h3>
                  <p class="text-xs text-slate-500">Renewals at ${this.escapeHTML(selectedBranchName)} filtered to the selected reporting period.</p>
                </div>
                <div class="p-5">
                  <div class="flex items-end gap-3 min-h-32 border-b border-slate-200 pb-2">
                    ${renewalChartRows.map(row => `
                      <div class="flex-1 flex flex-col items-center justify-end gap-2 h-32">
                        <span class="text-[11px] font-bold text-indigo-700">${UIRenderer.escapeHTML(row.count)}</span>
                        <div class="w-full max-w-10 rounded-t-md bg-indigo-500" style="height:${Math.max(8, Math.round((row.count / maxPeriodRenewals) * 76))}px"></div>
                        <span class="text-[10px] text-slate-500">${this.escapeHTML(row.label)}</span>
                      </div>
                    `).join("")}
                    ${renewalChartRows.length === 0 ? `<p class="w-full text-center self-center text-xs text-slate-500">No post-expiration renewals recorded in this period.</p>` : ""}
                  </div>
                  <div class="mt-4 grid grid-cols-2 gap-3">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs text-slate-500">Renewals</span>
                      <span class="font-display text-lg font-extrabold text-indigo-700">${periodRenewals.toLocaleString()}</span>
                    </div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs text-slate-500">Renewal revenue</span>
                      <span class="font-display text-lg font-extrabold text-emerald-700">₱${periodRenewalRevenue.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <!-- Subscribers Breakdown Per Specific Package / Bundle -->
            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">Subscriptions by Package / Bundle (${activePeriod})</h3>
                  <p class="text-xs text-slate-500">${this.escapeHTML(selectedBranchName)} branch subscription and renewal totals for the selected period.</p>
                </div>
                <span class="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold self-start">
                  ${periodSubscriptionEvents.toLocaleString()} Events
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
                      <th class="py-3.5 px-5">Events</th>
                      <th class="py-3.5 px-5">Share</th>
                      <th class="py-3.5 px-5 text-right">Subscription Revenue</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    ${CatalogData.packages
                      .filter(pkg => BranchData[selectedBranchId].packageIds.includes(pkg.id))
                      .map(pkg => {
                      const packageStats = (analytics.packages || []).find(item => item.packageId === pkg.id);
                      const eventCount = Number(packageStats?.count) || 0;
                      const sharePct = periodSubscriptionEvents > 0 ? Math.round((eventCount / periodSubscriptionEvents) * 100) : 0;
                      const estRev = Number(packageStats?.revenue) || 0;
                      return `
                        <tr class="hover:bg-slate-50/70">
                          <td class="py-4 px-5 font-bold text-slate-900">${UIRenderer.escapeHTML(pkg.name)}</td>
                          <td class="py-4 px-5 uppercase text-[11px] font-semibold text-slate-500">${UIRenderer.escapeHTML(pkg.category)}</td>
                          <td class="py-4 px-5 font-semibold text-slate-800">₱${pkg.regularPrice.toLocaleString()}</td>
                          <td class="py-4 px-5">
                            <span class="px-2 py-0.5 rounded bg-medical-50 text-medical-800 font-semibold text-[11px]">
                              ${pkg.subscriberDiscountPct > 0 ? pkg.subscriberDiscountPct + '% OFF' : 'Base Pass'}
                            </span>
                          </td>
                          <td class="py-4 px-5 font-display font-extrabold text-slate-900">${eventCount.toLocaleString()}</td>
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
       * ADMIN MANAGEMENT VIEW:
       * - Catalog CRUD (Packages & COMDX Pharmacy Medicines)
       * - Clinic Announcements Broadcast (To All Users / Patients / Subscribers / Staff)
       * - Read-Only Subscriber Directory with Categorization & Search Bar
       * =======================================================================
       */
      renderAdminCrud() {
        const container = document.getElementById("adminCrudContent");
        if (!container) return;

        if (AppState.session.role !== "admin") {
          container.innerHTML = this.buildAccountRequiredPreviewCard(
            "COMDX Admin Management Portal",
            "Restricted to Clinic Administrators to manage clinic catalogs, publish announcements, and audit categorized directories."
          );
          return;
        }

        if (!AppState.isMainAdmin() && AppState.adminCrudTab !== "users") {
          AppState.adminCrudTab = "users";
        }
        const tab = AppState.adminCrudTab;
        const selectedBranch = BranchData[AppState.selectedBranch];
        const branchMedicines = CatalogData.medicines.filter(medicine =>
          !Array.isArray(medicine.branchIds) || medicine.branchIds.includes(AppState.selectedBranch)
        );
        let bodyHtml = "";

        if (tab === "services") {
          const branchServices = Object.entries(BranchData).flatMap(([branchId, branch]) =>
            branch.services.map(service => ({ branchId, branchName: branch.name, service }))
          );
          bodyHtml = `
            <section class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">Clinic Services (${branchServices.length})</h3>
                  <p class="text-[11px] text-slate-500">Services are listed and booked at the branch where they are offered.</p>
                </div>
                <button type="button" onclick="AdminController.openCrudModal('services')" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5 self-start">
                  <i data-lucide="plus" class="w-4 h-4"></i> Create Service
                </button>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th class="py-3.5 px-5">Service</th>
                      <th class="py-3.5 px-5">Branch</th>
                      <th class="py-3.5 px-5">Details</th>
                      <th class="py-3.5 px-5">Price</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    ${branchServices.map(({ branchName, service }) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="py-3.5 px-5">
                          <div class="font-bold text-slate-900">${this.escapeHTML(service.name)}</div>
                          <div class="mt-1 text-[11px] text-slate-500">${this.escapeHTML(service.description)}</div>
                        </td>
                        <td class="py-3.5 px-5 font-semibold text-slate-700">${this.escapeHTML(branchName)}</td>
                        <td class="py-3.5 px-5 text-slate-600">${this.escapeHTML(service.details)}</td>
                        <td class="py-3.5 px-5 font-bold text-medical-700">₱${Number(service.price).toLocaleString()}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            </section>
          `;
        } else if (tab === "packages") {
          bodyHtml = `
            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">Diagnostic Packages &amp; Bundles (${UIRenderer.escapeHTML(CatalogData.packages.length)})</h3>
                  <p class="text-[11px] text-slate-500">Subscriber counts are read-only audit metrics driven by patient checkouts.</p>
                </div>
                <button onclick="AdminController.openCrudModal('packages')" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5 self-start">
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
                      <th class="py-3.5 px-5">Subscribers (Read-Only)</th>
                      <th class="py-3.5 px-5 text-right">Catalog Actions</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    ${CatalogData.packages.map(pkg => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="py-3.5 px-5 font-bold text-slate-900">${UIRenderer.escapeHTML(pkg.name)}</td>
                        <td class="py-3.5 px-5 uppercase text-slate-500 font-semibold">${UIRenderer.escapeHTML(pkg.category)}</td>
                        <td class="py-3.5 px-5 font-semibold text-slate-900">₱${pkg.regularPrice.toLocaleString()}</td>
                        <td class="py-3.5 px-5 text-medical-700 font-bold">${UIRenderer.escapeHTML(pkg.subscriberDiscountPct)}% OFF</td>
                        <td class="py-3.5 px-5 font-semibold text-slate-700">${UIRenderer.escapeHTML(pkg.subscribersCount)} enrolled</td>
                        <td class="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                          <button onclick="AdminController.openCrudModal('packages', '${UIRenderer.escapeHTML(pkg.id)}')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition">
                            Edit
                          </button>
                          <button onclick="AdminController.deletePackage('${UIRenderer.escapeHTML(pkg.id)}')" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition">
                            Delete
                          </button>
                        </td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            </div>
          `;
        } else if (tab === "medicines") {
          bodyHtml = `
            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 class="font-display font-bold text-base text-slate-900">${this.escapeHTML(selectedBranch.name)} Pharmacy Inventory (${branchMedicines.length})</h3>
                  <p class="text-[11px] text-slate-500">Showing items available for patient redemption at the selected branch.</p>
                </div>
                <button onclick="AdminController.openCrudModal('medicines')" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5 self-start">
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
                      <th class="py-3.5 px-5 text-right">Catalog Actions</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    ${branchMedicines.map(med => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="py-3.5 px-5 font-bold text-slate-900">${UIRenderer.escapeHTML(med.name)}</td>
                        <td class="py-3.5 px-5 text-slate-600">${UIRenderer.escapeHTML(med.category)}</td>
                        <td class="py-3.5 px-5 font-bold text-medical-700">${UIRenderer.escapeHTML(med.pointsCost)} pts</td>
                        <td class="py-3.5 px-5 font-semibold">${UIRenderer.escapeHTML(med.stock)} units</td>
                        <td class="py-3.5 px-5 text-[11px] font-semibold text-slate-600">${UIRenderer.escapeHTML(med.exclusivity)}</td>
                        <td class="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                          <button onclick="AdminController.openCrudModal('medicines', '${UIRenderer.escapeHTML(med.id)}')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition">
                            Edit
                          </button>
                          <button onclick="AdminController.deleteMedicine('${UIRenderer.escapeHTML(med.id)}')" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition">
                            Delete
                          </button>
                        </td>
                      </tr>
                    `).join("")}
                    ${branchMedicines.length === 0 ? `<tr><td colspan="6" class="py-8 px-5 text-center text-slate-500">No items are assigned to this branch yet.</td></tr>` : ""}
                  </tbody>
                </table>
              </div>
            </div>
          `;
        } else if (tab === "announcements") {
          bodyHtml = `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <!-- Compose Clinic Announcement Form -->
              <div class="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div class="space-y-1">
                  <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold uppercase">
                    Clinic Broadcast System
                  </span>
                  <h3 class="font-display font-bold text-lg text-slate-900">Announce to Patients &amp; Users</h3>
                  <p class="text-xs text-slate-500">Published announcements appear on the top clinic banner and in every user's Notification Center.</p>
                </div>

                <form onsubmit="AdminController.publishAnnouncement(event)" class="space-y-3.5">
                  <div>
                    <label class="block text-xs font-bold text-slate-700 mb-1">Announcement Headline</label>
                    <input type="text" id="annTitle" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-indigo-500" placeholder="e.g., Free Cholesterol Screening This Saturday" />
                  </div>

                  <div class="grid grid-cols-2 gap-3">
                    <div>
                      <label class="block text-xs font-bold text-slate-700 mb-1">Target Audience</label>
                      <select id="annAudience" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs outline-none focus:ring-2 focus:ring-indigo-500">
                        <option value="All Users">All Users &amp; Patients</option>
                        <option value="Subscribers">Annual Pass Subscribers</option>
                        <option value="Patients">All Registered Patients</option>
                        <option value="Clinic Staff">Clinic Staff Only</option>
                      </select>
                    </div>
                    <div>
                      <label class="block text-xs font-bold text-slate-700 mb-1">Priority Tag</label>
                      <select id="annPriority" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs outline-none focus:ring-2 focus:ring-indigo-500">
                        <option value="Important">Important Advisory</option>
                        <option value="Clinic Update">Clinic Update</option>
                        <option value="Promo">Subscriber Perk / Promo</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label class="block text-xs font-bold text-slate-700 mb-1">Announcement Message Details</label>
                    <textarea id="annMessage" rows="4" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-indigo-500" placeholder="Enter clinic advisory, schedule updates, or pharmacy notice..."></textarea>
                  </div>

                  <div>
                    <label for="annAttachment" class="block text-xs font-bold text-slate-700 mb-1">File attachment (optional)</label>
                    <input type="file" id="annAttachment" class="w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700">
                    <p class="mt-1 text-[11px] text-slate-500">The selected audience can download this file from their Notification Center. Maximum size: 1 MB.</p>
                  </div>

                  <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm shadow-md transition flex items-center justify-center gap-2">
                    <i data-lucide="megaphone" class="w-4 h-4"></i> Publish &amp; Notify Audience
                  </button>
                </form>
              </div>

              <!-- Published Announcements Feed -->
              <div class="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div class="flex items-center justify-between">
                  <h3 class="font-display font-bold text-base text-slate-900">Published Clinic Announcements (${UIRenderer.escapeHTML(AppState.announcements.length)})</h3>
                  <span class="text-xs text-slate-500">Live on Patient Portal</span>
                </div>

                <div class="space-y-3">
                  ${AppState.announcements.map(ann => `
                    <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                      <div class="flex items-start justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase">${UIRenderer.escapeHTML(ann.priority)}</span>
                          <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">${UIRenderer.escapeHTML(ann.audience)}</span>
                          <span class="text-[11px] text-slate-400">${UIRenderer.escapeHTML(ann.date)}</span>
                        </div>
                        <button onclick="AdminController.deleteAnnouncement('${UIRenderer.escapeHTML(ann.id)}')" class="text-slate-400 hover:text-rose-600 p-1" title="Delete Announcement">
                          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
                      </div>
                      <h4 class="font-bold text-sm text-slate-900">${UIRenderer.escapeHTML(ann.title)}</h4>
                      <p class="text-xs text-slate-600 leading-relaxed">${UIRenderer.escapeHTML(ann.message)}</p>
                      ${this.attachmentHref(ann.attachment) ? `
                        <a href="${this.escapeHTML(this.attachmentHref(ann.attachment))}" download="${this.escapeHTML(ann.attachment.name)}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-indigo-200 text-indigo-700 text-xs font-semibold hover:bg-indigo-50">
                          <i data-lucide="paperclip" class="w-3.5 h-3.5"></i>${this.escapeHTML(ann.attachment.name)}
                        </a>
                      ` : ""}
                      <div class="text-[11px] text-slate-400">Published by ${UIRenderer.escapeHTML(ann.publishedBy)}</div>
                    </div>
                  `).join("")}
                </div>
              </div>
            </div>
          `;
        } else {
          // Categorized & Searchable Directory (Read-Only Subscriber Integrity Enforced)
          const cat = AppState.adminUserCategory;
          const query = (AppState.adminUserSearch || "").trim().toLowerCase();

          const filteredUsers = AppState.managedUsers.filter(u => {
            const matchesCat =
              cat === "all" ||
              (cat === "patients" && u.role === "user") ||
              (cat === "subscribers" && UIRenderer.isSubscriptionActive(u)) ||
              (cat === "staff" && u.role === "staff") ||
              (cat === "admin" && u.role === "admin");

            const matchesQuery =
              !query ||
              u.name.toLowerCase().includes(query) ||
              u.email.toLowerCase().includes(query) ||
              u.id.toLowerCase().includes(query) ||
              (u.packageName || "").toLowerCase().includes(query);

            return matchesCat && matchesQuery;
          });

          const countAll = AppState.managedUsers.length;
          const countPatients = AppState.managedUsers.filter(u => u.role === "user").length;
          const countSubscribers = AppState.managedUsers.filter(u => UIRenderer.isSubscriptionActive(u)).length;
          const countStaff = AppState.managedUsers.filter(u => u.role === "staff").length;
          const countAdmin = AppState.managedUsers.filter(u => u.role === "admin").length;

          bodyHtml = `
            <div class="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <div class="px-5 sm:px-6 py-4 border-b border-slate-200 space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div class="flex items-center gap-2">
                      <h3 class="font-display font-bold text-base text-slate-900">Categorized Clinic Directory (${filteredUsers.length})</h3>
                      <span class="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-300 text-slate-700 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                        <i data-lucide="shield-alert" class="w-3 h-3 text-indigo-600"></i> Subscriber Data Read-Only
                      </span>
                    </div>
                    <p class="text-[11px] text-slate-500 mt-0.5">
                      Audit safeguard: Admin can view and filter all Patients, Subscribers, Staff, and Admins, but cannot edit or manipulate subscriber plans, check-up credits, or points.
                    </p>
                  </div>
                  <div class="flex flex-wrap gap-2 self-start shrink-0">
                    <button onclick="AdminController.openCrudModal('patient-account')" class="px-4 py-2 rounded-xl bg-medical-600 hover:bg-medical-700 text-white text-xs font-semibold transition flex items-center gap-1.5">
                      <i data-lucide="user-plus" class="w-4 h-4"></i> Register Patient
                    </button>
                    <button onclick="AdminController.openCrudModal('staff-account')" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center gap-1.5">
                      <i data-lucide="user-plus" class="w-4 h-4"></i> Register Staff
                    </button>
                    ${AppState.isMainAdmin() ? `<button onclick="AdminController.openCrudModal('admin-account')" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition flex items-center gap-1.5">
                      <i data-lucide="shield-plus" class="w-4 h-4"></i> Register Admin
                    </button>` : ""}
                  </div>
                </div>

                <!-- Categorization Pills & Real-Time Search Bar -->
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <button onclick="AdminController.setUserCategory('all')" class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${cat === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">
                      All (${countAll})
                    </button>
                    <button onclick="AdminController.setUserCategory('patients')" class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${cat === 'patients' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'}">
                      Patients (${countPatients})
                    </button>
                    <button onclick="AdminController.setUserCategory('subscribers')" class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${cat === 'subscribers' ? 'bg-medical-600 text-white' : 'bg-medical-50 text-medical-800 hover:bg-medical-100'}">
                      Subscribers (${countSubscribers})
                    </button>
                    <button onclick="AdminController.setUserCategory('staff')" class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${cat === 'staff' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-900 hover:bg-amber-100'}">
                      Staff (${countStaff})
                    </button>
                    <button onclick="AdminController.setUserCategory('admin')" class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${cat === 'admin' ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100'}">
                      Admin (${countAdmin})
                    </button>
                  </div>

                  <!-- Search Input -->
                  <div class="relative w-full lg:w-72">
                    <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                    <input
                      type="text"
                      id="adminUserSearchInput"
                      value="${UIRenderer.escapeHTML(AppState.adminUserSearch)}"
                      oninput="AdminController.setUserSearch(this.value)"
                      placeholder="Search name, email, ID, or bundle..."
                      class="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th class="py-3.5 px-5">Account ID</th>
                      <th class="py-3.5 px-5">Name &amp; Email</th>
                      <th class="py-3.5 px-5">Category / Role</th>
                      <th class="py-3.5 px-5">Subscribed Bundle</th>
                      <th class="py-3.5 px-5">Joined</th>
                      <th class="py-3.5 px-5">Subscribed / Expires</th>
                      <th class="py-3.5 px-5">Referrals</th>
                      <th class="py-3.5 px-5">Renewals</th>
                      <th class="py-3.5 px-5">Points Balance</th>
                      <th class="py-3.5 px-5 text-right">Status / Actions</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs">
                    ${filteredUsers.length === 0 ? `
                      <tr>
                        <td colspan="10" class="py-8 px-5 text-center text-slate-500">
                          No matching records found for "${this.escapeHTML(AppState.adminUserSearch)}".
                        </td>
                      </tr>
                    ` : filteredUsers.map(u => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="py-3.5 px-5 font-mono font-bold text-slate-700">${UIRenderer.escapeHTML(u.id)}</td>
                        <td class="py-3.5 px-5">
                          <div class="font-bold text-slate-900">${this.escapeHTML(u.name)}</div>
                          <div class="text-[11px] text-slate-500">${this.escapeHTML(u.email)}</div>
                        </td>
                        <td class="py-3.5 px-5">
                          <span class="px-2.5 py-0.5 rounded-full uppercase font-bold text-[10px] ${u.role === 'admin' ? 'bg-indigo-100 text-indigo-800' : u.role === 'staff' ? 'bg-amber-100 text-amber-800' : UIRenderer.isSubscriptionActive(u) ? 'bg-medical-100 text-medical-800' : 'bg-slate-100 text-slate-700'}">
                            ${u.role === 'user'
                              ? (UIRenderer.isSubscriptionActive(u) ? 'Patient • Subscribed' : u.isSubscribed ? 'Patient • Expired' : 'Patient')
                              : u.role === 'admin'
                                ? (u.adminLevel === 'secondary' ? 'Secondary Admin' : 'Main Admin')
                                : this.escapeHTML(u.role)}
                          </span>
                        </td>
                        <td class="py-3.5 px-5 font-semibold text-slate-800">${this.escapeHTML(u.packageName || "—")}</td>
                        <td class="py-3.5 px-5 whitespace-nowrap text-slate-600">${this.formatAuditDate(u.joinedAt)}</td>
                        <td class="py-3.5 px-5 whitespace-nowrap text-slate-600">
                          ${u.firstSubscribedAt ? `${this.formatAuditDate(u.firstSubscribedAt)}<div class="text-[10px] text-slate-400">Expires ${this.formatAuditDate(u.subscriptionExpiresAt)}</div>` : "—"}
                        </td>
                        <td class="py-3.5 px-5 text-center font-semibold text-slate-700">${(u.referrals || []).length || u.referralCount || 0}</td>
                        <td class="py-3.5 px-5 text-center font-semibold text-slate-700">${UIRenderer.escapeHTML(u.renewalCount || 0)}</td>
                        <td class="py-3.5 px-5 font-bold text-medical-700">${UIRenderer.escapeHTML(u.points || 0)} pts</td>
                        <td class="py-3.5 px-5 text-right whitespace-nowrap">
                          <div class="inline-flex flex-col items-end gap-1.5">
                            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ${u.role === "user" && u.isSubscribed && !UIRenderer.isSubscriptionActive(u) ? "bg-rose-50 text-rose-700 border-rose-200" : "bg-slate-100 text-slate-600 border-slate-200"} text-[11px] font-semibold border">
                              ${u.role === "user" && u.isSubscribed && !UIRenderer.isSubscriptionActive(u) ? "Expired" : this.escapeHTML(u.status || "Active")}
                            </span>
                            ${u.role === "user" && AppState.isMainAdmin() ? `<button type="button" onclick="AdminController.openDirectMessage('${this.escapeHTML(u.email)}')" class="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold">Notify</button>` : ""}
                            ${AppState.isMainAdmin() && u.id !== AppState.session.user.id && !["Pending Approval", "Rejected"].includes(u.status)
                              ? u.status === "Inactive"
                                ? `<button type="button" onclick="AdminController.setAccountActive('${this.escapeHTML(u.id)}', true)" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">Reactivate</button>`
                                : `<button type="button" onclick="AdminController.setAccountActive('${this.escapeHTML(u.id)}', false)" class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold">Deactivate</button>`
                              : ""}
                          </div>
                        </td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
            </div>
          `;
        }

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                  Clinic Administration Portal
                </div>
                <h2 class="font-display text-xl sm:text-2xl font-bold text-slate-900">Catalog Management, Announcements &amp; Audit Directory</h2>
                <p class="text-xs text-slate-500">Manage packages &amp; pharmacy items, publish clinic-wide announcements, and view read-only user records.</p>
              </div>

              <div class="flex flex-wrap bg-slate-200/70 p-1 rounded-xl self-start gap-1">
                ${AppState.isMainAdmin() ? `<button onclick="AdminController.setCrudTab('services')" class="px-3 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition ${tab === 'services' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}">
                  Services
                </button>` : ""}
                ${AppState.isMainAdmin() ? `<button onclick="AdminController.setCrudTab('packages')" class="px-3 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition ${tab === 'packages' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}">
                  Packages
                </button>` : ""}
                ${AppState.isMainAdmin() ? `<button onclick="AdminController.setCrudTab('medicines')" class="px-3 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition ${tab === 'medicines' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}">
                  Pharmacy
                </button>` : ""}
                ${AppState.isMainAdmin() ? `<button onclick="AdminController.setCrudTab('announcements')" class="px-3 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition ${tab === 'announcements' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}">
                  Announcements
                </button>` : ""}
                <button onclick="AdminController.setCrudTab('users')" class="px-3 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition ${tab === 'users' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'}">
                  Directory
                </button>
              </div>
            </div>

            ${bodyHtml}
          </div>
        `;
      },

      async markNotificationsRead(notifications) {
        const userId = AppState.session.user?.id;
        if (!userId) return false;
        const unread = notifications.filter(notification => !notification.read);
        for (let offset = 0; offset < unread.length; offset += 500) {
          const batch = unread.slice(offset, offset + 500);
          try {
            await window.ComdxApi.markNotificationsRead(batch.map(notification => notification.id));
          } catch (error) {
            console.error("Could not save notification read status:", error);
            this.showToast(error.message || "Notifications could not be marked as read.", "error");
            return false;
          }
          if (AppState.session.user?.id !== userId) return false;
          batch.forEach(notification => { notification.read = true; });
          const focusedKey = document.activeElement?.closest("[data-notification-kind]")?.dataset.notificationKey;
          this.renderNotifications();
          this.renderHeaderSession();
          if (window.lucide) lucide.createIcons();
          if (focusedKey) {
            const row = Array.from(document.querySelectorAll("[data-notification-kind]"))
              .find(item => item.dataset.notificationKey === focusedKey);
            row?.querySelector("[data-notification-summary]")?.focus();
          }
        }
        return true;
      },

      markNotificationRead(row) {
        const notification = this.getNotificationGroups()[row.dataset.notificationKind]?.[Number(row.dataset.notificationIndex)];
        if (!notification) {
          this.showToast("This notification is no longer available.", "error");
          return;
        }
        void this.markNotificationsRead([notification]);
      },

      async markAllNotificationsRead() {
        if (!AppState.session.role) return;
        if (await this.markNotificationsRead(Object.values(this.getNotificationGroups()).flat())) {
          this.showToast("All notifications marked as read.", "info");
        }
      },

      buildAccountRequiredPreviewCard(title, description) {
        const signedIn = Boolean(AppState.session.role);
        return `
          <div class="bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 text-center max-w-xl mx-auto space-y-5 shadow-xs">
            <div class="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
              <i data-lucide="lock" class="w-7 h-7"></i>
            </div>
            <span class="inline-block px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
              ${signedIn ? "Not available for this account" : "Account Access Required"}
            </span>
            <h3 class="font-display text-xl font-bold text-slate-900">${title}</h3>
            <p class="text-sm text-slate-600 leading-relaxed">${description}</p>
            ${signedIn ? '<p class="text-sm font-semibold text-slate-700">You are signed in with an account that does not use this page.</p>' : ""}
            <div class="pt-2 flex flex-col sm:flex-row justify-center gap-3">
              ${signedIn ? "" : `<button onclick="AuthController.openAuthModal('login')" class="px-6 py-2.5 rounded-xl bg-medical-600 hover:bg-medical-700 text-white font-semibold text-sm transition">
                Sign In / Register Now
              </button>`}
              <button onclick="UIRenderer.navigateTo('packages')" class="px-6 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition">
                Browse Care Packages
              </button>
            </div>
          </div>
        `;
      },

      openAccountRequiredModal(reason) {
        if (reason) {
          document.getElementById("accountRequiredReason").textContent = reason;
        }
        document.getElementById("accountRequiredModal").classList.remove("hidden");
      },

      closeAccountRequiredModal() {
        document.getElementById("accountRequiredModal").classList.add("hidden");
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
        toast.textContent = message;
        toast.setAttribute("role", "status");
        container.appendChild(toast);

        setTimeout(() => {
          toast.style.opacity = "0";
          toast.style.transition = "opacity 0.3s ease";
          setTimeout(() => toast.remove(), 300);
        }, 3400);
      }
    };
