    /**
     * =========================================================================
     * MODULE 3: AppState (Global State, Pending Redemptions, Broadcasts & Users)
     * =========================================================================
     */
    const AppState = {
      publicDemo: false,
      currentView: "auth",
      selectedCategory: "all",
      rewardCategory: "services",
      rewardServices: [],
      rewardServicesLoaded: false,
      selectedBranch: "baguio",
      calendarEvents: CommunityCalendar.map(event => ({ ...event })),
      calendarLoaded: false,
      calendarLoading: false,
      calendarMonth: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).slice(0, 7),
      adminSalesPeriod: "monthly", // daily | weekly | monthly | total
      adminAnalyticsCache: null,
      adminAnalyticsLoadingKey: null,
      adminCrudTab: "packages",    // packages | services | medicines | announcements | users
      adminUserCategory: "all",    // all | patients | subscribers | staff | admin
      adminUserSearch: "",
      bannerDismissed: false,
      session: {
        role: null, // null | 'user' | 'staff' | 'admin'
        user: null
      },
      isMainAdmin() {
        return this.session.role === "admin" && this.session.user?.adminLevel !== "secondary";
      },
      isSecondaryAdmin() {
        return this.session.role === "admin" && this.session.user?.adminLevel === "secondary";
      },

      // Clinic-wide Announcements Broadcast List (Created by Admin)
      announcements: [
        {
          id: "ANN-2026-03",
          title: "December Holiday Clinic Hours & Free Check-up Slots",
          audience: "All Users",
          priority: "Important",
          message: "COMDX Diagnostic Clinics will remain open Dec 26–30 from 7:00 AM to 5:00 PM. Subscribers may book any of their 12 free check-ups online.",
          publishedBy: "Dr. Rafael Mendoza (Admin)",
          date: "Dec 02, 2026 • 09:00 AM"
        },
        {
          id: "ANN-2026-02",
          title: "Up to 50% Subscriber Discount on Executive & Senior Lab Bundles",
          audience: "Subscribers",
          priority: "Promo",
          message: "All ₱999 Annual Care Pass members automatically receive 50% off on Golden Years Senior Care and Executive Diagnostic Bundles this month.",
          publishedBy: "Dr. Rafael Mendoza (Admin)",
          date: "Nov 28, 2026 • 02:30 PM"
        }
      ],

      // Global Pending & Processed Redemptions Queue (Staff approves/rejects/verifies)
      redemptionQueue: [
        {
          claimCode: "RX-2026-4810",
          patientName: "Juan Dela Cruz",
          patientEmail: "juan.delacruz@comdx.ph",
          memberId: "COMDX-2026-8841",
          itemName: "Losartan Potassium 50mg (30 Tablets)",
          pointsCost: 250,
          source: "COMDX Clinic Pharmacy Only",
          requestedAt: "Dec 02, 2026 • 10:15 AM",
          status: "Pending", // Pending | Approved | Rejected
          verifiedBy: null,
          remarks: "Awaiting pharmacist prescription & ID verification"
        },
        {
          claimCode: "RX-2026-4795",
          patientName: "Elena Bautista",
          patientEmail: "elena.b@comdx.ph",
          memberId: "COMDX-2026-7721",
          itemName: "Metformin 500mg (30 Tablets)",
          pointsCost: 200,
          source: "COMDX Clinic Pharmacy Only",
          requestedAt: "Dec 01, 2026 • 4:40 PM",
          status: "Pending",
          verifiedBy: null,
          remarks: "Awaiting pharmacist verification at COMDX Counter"
        },
        {
          claimCode: "RX-2026-4620",
          patientName: "Juan Dela Cruz",
          patientEmail: "juan.delacruz@comdx.ph",
          memberId: "COMDX-2026-8841",
          itemName: "Ascorbic Acid + Zinc (30 Capsules)",
          pointsCost: 150,
          source: "COMDX Clinic Pharmacy Only",
          requestedAt: "Nov 20, 2026 • 10:05 AM",
          status: "Approved",
          verifiedBy: "Nurse Clara Reyes (Staff)",
          remarks: "Verified & dispensed at COMDX Main Pharmacy"
        }
      ],

      // Managed Clinic Users Directory (Subscriber fields are strictly READ-ONLY for Admin)
      managedUsers: [],
      renewalHistory: [],

      notificationDefaults: [
        {
          id: "notif-ann-1",
          title: "[Clinic Announcement] December Holiday Clinic Hours & Free Check-up Slots",
          message: "COMDX Diagnostic Clinics will remain open Dec 26–30 from 7:00 AM to 5:00 PM. Subscribers may book any of their 12 free check-ups online.",
          date: "Today, 9:00 AM",
          read: false
        },
        {
          id: "notif-1",
          title: "Annual Community Pass (₱999/yr) — 12 Free Check-ups!",
          message: "Subscribe today and unlock 12 FREE doctor check-ups plus up to 50% subscriber discount on all lab bundles.",
          date: "Today, 8:30 AM",
          read: false
        },
        {
          id: "notif-2",
          title: "COMDX Pharmacy Redemption Policy",
          message: "All medicine redemptions are fulfilled exclusively at COMDX Clinic Pharmacy upon Staff verification.",
          date: "Yesterday, 2:15 PM",
          read: false
        }
      ],
      notifications: [],
      directNotifications: [],
      broadcastNotifications: [],

      init() {
        try {
          const savedBranch = localStorage.getItem("comdx_branch");
          if (savedBranch && Object.prototype.hasOwnProperty.call(BranchData, savedBranch)) {
            this.selectedBranch = savedBranch;
          }
          this.session = { role: null, user: null };
          this.calendarLoaded = false;
        } catch (err) {
          console.warn("Could not load local preferences:", err);
        }
      },

      applyServerBootstrap(data) {
        this.publicDemo = Boolean(data.publicDemo);
        this.directNotifications = [];
        this.broadcastNotifications = [];
        document.getElementById("previewNotice").classList.toggle("hidden", !data.preview);
        document.getElementById("previewNotice").textContent = data.publicDemo
          ? "Public demo: fictional data only. Do not enter personal or patient information. Messages cannot be sent."
          : "Messaging prototype: fictional accounts only. Messages are shared in this preview and erased when it stops. Do not enter real patient information.";
        document.getElementById("previewLoginHelp").classList.toggle("hidden", !data.preview);
        document.getElementById("loginRoles").classList.toggle("hidden", !data.demoAuthEnabled);
        document.getElementById("sidebarRoles").classList.toggle("hidden", !data.demoAuthEnabled);
        document.getElementById("tabRegisterBtn").disabled = false;
        document.getElementById("tabRegisterBtn").title = "";
        const applyCatalog = source => {
          if (!source) return;
          if (Array.isArray(source.packages)) {
            const localPackageImages = Object.fromEntries(CatalogData.packages.filter(pkg => pkg.image).map(pkg => [pkg.id, pkg.image]));
            CatalogData.packages = source.packages.map(pkg => ({
              ...pkg,
              image: pkg.image || localPackageImages[pkg.id] || "",
              badgeColor: pkg.badgeColor || "bg-medical-100 text-medical-800 border-medical-200",
              inclusions: Array.isArray(pkg.inclusions) ? pkg.inclusions : [],
              branchIds: Array.isArray(pkg.branchIds) ? pkg.branchIds : []
            })).filter(pkg => pkg.branchIds.length > 0);
            Object.keys(BranchData).forEach(branchId => {
              BranchData[branchId].packageIds = CatalogData.packages
                .filter(pkg => pkg.branchIds.includes(branchId))
                .map(pkg => pkg.id);
            });
          }
          if (Array.isArray(source.medicines)) {
            CatalogData.medicines = source.medicines.map(medicine => ({
              ...medicine,
              branchIds: Array.isArray(medicine.branchIds) ? medicine.branchIds : Object.keys(BranchData)
            }));
          }
          if (source.branchServices) {
            Object.keys(BranchData).forEach(branchId => {
              if (Array.isArray(source.branchServices[branchId])) {
                BranchData[branchId].services = source.branchServices[branchId];
              }
            });
          }
          if (Array.isArray(source.services)) {
            Object.keys(BranchData).forEach(branchId => {
              const services = source.services.filter(service => service.branchId === branchId);
              BranchData[branchId].services = services;
            });
          }
          if (Array.isArray(source.announcements)) this.announcements = source.announcements;
          if (Array.isArray(source.broadcastNotifications)) this.broadcastNotifications = source.broadcastNotifications;
        };

        applyCatalog(data.catalog);
        this.rewardServicesLoaded = Array.isArray(data.rewardServices);
        this.rewardServices = this.rewardServicesLoaded ? data.rewardServices : [];
        if (Array.isArray(data.publicState?.announcements)) this.announcements = data.publicState.announcements;
        if (Array.isArray(data.publicState?.broadcastNotifications)) {
          this.broadcastNotifications = data.publicState.broadcastNotifications;
        }
        const user = data.sessionUser;
        if (!user) {
          this.session = { role: null, user: null };
          this.notifications = [];
          return;
        }

        if (data.adminState) {
          const adminState = data.adminState;
          this.adminStateVersion = adminState.version || null;
          if (Array.isArray(adminState.managedUsers)) this.managedUsers = adminState.managedUsers;
          if (Array.isArray(adminState.renewalHistory)) this.renewalHistory = adminState.renewalHistory;
          if (Array.isArray(adminState.announcements)) this.announcements = adminState.announcements;
          if (Array.isArray(adminState.directNotifications)) this.directNotifications = adminState.directNotifications;
          if (Array.isArray(adminState.broadcastNotifications)) this.broadcastNotifications = adminState.broadcastNotifications;
          if (Array.isArray(adminState.redemptionQueue)) this.redemptionQueue = adminState.redemptionQueue;
        }

        const userState = data.userState || {};
        const sessionUser = {
          ...user,
          ...userState,
          isSubscribed: Boolean(user.isSubscribed),
          points: Number(user.points) || 0,
          preferredLanguage: "en"
        };
        if (!sessionUser.referrals) sessionUser.referrals = [];
        if (!sessionUser.appointments) sessionUser.appointments = [];
        if (!sessionUser.medicalHistory) sessionUser.medicalHistory = [];
        if (!sessionUser.transactions) sessionUser.transactions = [];
        if (sessionUser.isSubscribed && !sessionUser.subscription) {
          sessionUser.subscription = {
            packageId: sessionUser.packageId,
            packageName: sessionUser.packageName,
            memberId: `COMDX-${String(sessionUser.id).slice(0, 10)}`,
            validUntil: sessionUser.subscriptionExpiresAt
              ? new Date(sessionUser.subscriptionExpiresAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
              : "Not set",
            expiresAt: sessionUser.subscriptionExpiresAt,
            totalCheckups: 12,
            usedCheckups: 0
          };
        }
        this.session = { role: user.role, user: sessionUser };
        if (user.role === "user") {
          this.redemptionQueue = Array.isArray(data.redemptionQueue) ? data.redemptionQueue : [];
          this.managedUsers = [{
            ...user,
            referrals: sessionUser.referrals,
            points: sessionUser.points || 0
          }];
          if (Array.isArray(data.directNotifications)) this.directNotifications = data.directNotifications;
          if (Array.isArray(data.broadcastNotifications)) this.broadcastNotifications = data.broadcastNotifications;
        }
        const readIds = new Set(Array.isArray(data.readNotificationIds) ? data.readNotificationIds : []);
        const withReadStatus = notification => ({
          ...notification,
          date: notification.date || (notification.createdAt ? new Date(notification.createdAt).toLocaleString() : ""),
          read: readIds.has(notification.id) || Boolean(notification.readAt)
        });
        this.directNotifications = this.directNotifications.map(withReadStatus);
        this.broadcastNotifications = this.broadcastNotifications.map(withReadStatus);
        this.notifications = (Array.isArray(data.notifications) ? data.notifications : this.notificationDefaults).map(withReadStatus);
        if (user.role === "staff" && Array.isArray(data.redemptionQueue)) {
          this.redemptionQueue = data.redemptionQueue;
        }
      },

      async saveSession() {
        if (this.session.role !== "user" || !this.session.user || !window.ComdxApi) return false;
        try {
          await window.ComdxApi.savePatientProfile(this.session.user);
          return true;
        } catch (error) {
          console.error("Could not save patient profile:", error);
          UIRenderer.showToast(error.message || "Patient profile could not be saved to the server.", "error");
          return false;
        }
      },

      async saveDirectNotification(notification) {
        const previousNotifications = this.directNotifications;
        this.directNotifications = [notification, ...previousNotifications];
        const saved = await this.saveAdminData();
        if (!saved) this.directNotifications = previousNotifications;
        return saved;
      },

      async saveBroadcastNotification(notification) {
        const previousNotifications = this.broadcastNotifications;
        this.broadcastNotifications = [notification, ...previousNotifications];
        const saved = await this.saveAdminData();
        if (!saved) this.broadcastNotifications = previousNotifications;
        return saved;
      },

      async saveBroadcastNotifications() {
        const currentEmail = this.session.user?.email?.toLowerCase();
        const ids = [
          ...this.notifications.filter(notification => notification.read).map(notification => notification.id),
          ...this.directNotifications
            .filter(notification => notification.read && notification.recipientEmail?.toLowerCase() === currentEmail)
            .map(notification => notification.id),
          ...this.broadcastNotifications.filter(notification => notification.read).map(notification => notification.id)
        ];
        if (this.session.role === "user") {
          try {
            await window.ComdxApi.markNotificationsRead(ids);
            return true;
          } catch (error) {
            console.error("Could not save notification read status:", error);
            UIRenderer.showToast(error.message || "Notification status could not be saved.", "error");
            return false;
          }
        }
        return this.saveAdminData();
      },

      async saveAdminData() {
        const branchServices = {};
        Object.keys(BranchData).forEach(branchId => {
          branchServices[branchId] = BranchData[branchId].services;
        });
        if (this.session.role === "admin") {
          const state = {
            managedUsers: this.managedUsers,
            renewalHistory: this.renewalHistory,
            packages: CatalogData.packages,
            medicines: CatalogData.medicines,
            branchServices,
            packageBranches: Object.fromEntries(Object.entries(BranchData).map(([id, branch]) => [id, branch.packageIds])),
            announcements: this.announcements,
            directNotifications: this.directNotifications,
            broadcastNotifications: this.broadcastNotifications,
            redemptionQueue: this.redemptionQueue,
            notifications: this.notifications
          };
          try {
            const saved = await window.ComdxApi.saveAdminState(state, this.adminStateVersion);
            this.adminStateVersion = saved.version;
            return true;
          } catch (error) {
            console.error("Could not save clinic admin data:", error);
            UIRenderer.showToast(error.message || "Clinic changes could not be saved to PostgreSQL.", "error");
            return false;
          }
        } else if (this.session.role === "user") {
          return this.saveSession();
        }
        return false;
      }
    };
