/**
 * COMDX Controllers: localization, authentication, payments, pharmacy, staff, and admin.
 */
const i18nController = {
      t(key) {
        const dict = i18nTranslations[AppState.lang] || i18nTranslations.en;
        return dict[key] || i18nTranslations.en[key] || key;
      },

      setLanguage(langCode) {
        if (!i18nTranslations[langCode]) return;
        AppState.lang = langCode;
        try { localStorage.setItem("comdx_lang", langCode); } catch (e) {}

        const selector = document.getElementById("langSelector");
        if (selector) selector.value = langCode;

        this.applyTranslations();
        UIRenderer.renderAll();

        const langName = selector ? selector.options[selector.selectedIndex].text : langCode;
        UIRenderer.showToast(`Language / Dialect: ${langName}`, "info");
      },

      applyTranslations() {
        document.querySelectorAll("[data-i18n]").forEach(el => {
          const key = el.getAttribute("data-i18n");
          el.textContent = this.t(key);
        });
      }
    };

    /**
     * =========================================================================
     * MODULE 5: AuthController (Patient, Guest, Clinic Staff, Clinic Admin)
     * =========================================================================
     */
    const AuthController = {
      switchAuthTab(tab) {
        const loginForm = document.getElementById("loginForm");
        const regForm = document.getElementById("registerForm");
        const tabLogin = document.getElementById("tabLoginBtn");
        const tabReg = document.getElementById("tabRegisterBtn");

        if (tab === "login") {
          loginForm.classList.remove("hidden");
          regForm.classList.add("hidden");
          tabLogin.className = "py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white text-slate-900 shadow-xs transition";
          tabReg.className = "py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 transition";
        } else {
          loginForm.classList.add("hidden");
          regForm.classList.remove("hidden");
          tabReg.className = "py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white text-slate-900 shadow-xs transition";
          tabLogin.className = "py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 transition";
        }
      },

      openAuthModal(tab = "login") {
        this.switchAuthTab(tab);
        UIRenderer.navigateTo("auth");
      },

      createDefaultSubscriberProfile(name, email) {
        return {
          name,
          email,
          isSubscribed: true,
          subscription: {
            packageId: "pkg-annual-999",
            packageName: "Annual Community Care Pass",
            pricePaid: 999,
            validUntil: "November 29, 2027",
            memberId: "COMDX-2026-8841",
            totalCheckups: 12,
            usedCheckups: 2
          },
          healthProfile: {
            bloodType: "O+",
            allergies: "None Known",
            lastBP: "118/78 mmHg",
            bmi: "22.4 (Normal)"
          },
          points: 350,
          referralCode: "COMDX-" + name.split(" ")[0].toUpperCase() + "2026",
          referralsCount: 2,
          appointments: [
            { id: "APT-105", date: "2026-12-08", doctor: "Dr. Elena Santos (General Medicine)", fee: "FREE (Check-up Credit #3 of 12)" }
          ],
          medicalHistory: [
            {
              id: "MED-2026-041",
              date: "Nov 15, 2026",
              doctor: "Dr. Elena Santos, MD",
              service: "Annual Check-up #2 + CBC & Urinalysis",
              vitals: "BP: 118/78 • HR: 72 bpm • Temp: 36.6°C",
              diagnosis: "Healthy Baseline — Normal CBC and Urinalysis results.",
              prescription: "Ascorbic Acid + Zinc 1 cap daily",
              coveredBy: "Annual Pass (₱0.00)"
            },
            {
              id: "MED-2026-019",
              date: "Oct 04, 2026",
              doctor: "Dr. Rafael Mendoza, MD",
              service: "Annual Check-up #1 (General Consultation)",
              vitals: "BP: 120/80 • HR: 75 bpm • Temp: 36.7°C",
              diagnosis: "Mild seasonal allergic rhinitis; cleared for regular activity.",
              prescription: "Cetirizine 10mg as needed",
              coveredBy: "Annual Pass (₱0.00)"
            }
          ],
          transactions: [
            {
              ref: "RX-2026-4810",
              date: "Nov 30, 2026",
              item: "COMDX Pharmacy: Losartan Potassium 50mg",
              method: "Medicine Points",
              amount: "250 pts",
              discountSaved: "COMDX Pharmacy Only",
              status: "Pending Staff Verification"
            },
            {
              ref: "RX-2026-4620",
              date: "Nov 20, 2026",
              item: "COMDX Pharmacy: Ascorbic Acid + Zinc",
              method: "Medicine Points",
              amount: "150 pts",
              discountSaved: "COMDX Pharmacy Only",
              status: "Approved & Verified"
            },
            {
              ref: "TXN-2026-8412",
              date: "Oct 01, 2026",
              item: "Annual Community Care Pass (12 Free Check-ups)",
              method: "GCash E-Wallet",
              amount: "₱999.00",
              discountSaved: "Unlocks Up to 50% Off",
              status: "Paid"
            }
          ]
        };
      },

      handleLogin(e) {
        e.preventDefault();
        const email = document.getElementById("loginEmail").value.trim().toLowerCase();

        if (email.includes("admin")) {
          this.quickDemoLogin("admin");
          return;
        }
        if (email.includes("staff")) {
          this.quickDemoLogin("staff");
          return;
        }

        const namePart = email.split("@")[0].replace(".", " ");
        const formattedName = namePart.replace(/\b\w/g, c => c.toUpperCase()) || "Juan Dela Cruz";
        const profile = this.createDefaultSubscriberProfile(formattedName, email);

        AppState.session = { role: "user", user: profile };
        AppState.saveSession();
        UIRenderer.navigateTo("dashboard");
        UIRenderer.showToast(`Signed in as ${profile.name}`, "success");
      },

      handleRegister(e) {
        e.preventDefault();
        const name = document.getElementById("regName").value.trim();
        const email = document.getElementById("regEmail").value.trim();
        const refInput = document.getElementById("regReferral").value.trim();

        const newUser = {
          name,
          email,
          isSubscribed: false,
          subscription: null,
          healthProfile: { bloodType: "Pending", allergies: "None Reported", lastBP: "--", bmi: "--" },
          points: refInput ? 50 : 0,
          referralCode: "COMDX-" + name.split(" ")[0].toUpperCase().replace(/[^A-Z]/g, "") + Math.floor(100 + Math.random() * 900),
          referralsCount: 0,
          appointments: [],
          medicalHistory: [],
          transactions: []
        };

        AppState.managedUsers.unshift({
          id: "USR-" + Math.floor(100 + Math.random() * 899),
          name,
          email,
          role: "user",
          isSubscribed: false,
          packageName: "None",
          points: newUser.points,
          status: "Active"
        });

        AppState.session = { role: "user", user: newUser };
        AppState.saveSession();
        UIRenderer.navigateTo("packages");
        UIRenderer.showToast(`Account created! Avail the ₱999 Pass for 12 FREE check-ups & up to 50% discounts.`, "success");
      },

      quickDemoLogin(type) {
        if (type === "subscriber") {
          AppState.session = {
            role: "user",
            user: this.createDefaultSubscriberProfile("Juan Dela Cruz", "juan.delacruz@comdx.ph")
          };
          AppState.saveSession();
          UIRenderer.navigateTo("dashboard");
          UIRenderer.showToast("Signed in as Subscribed Patient (Juan Dela Cruz)", "success");
        } else if (type === "unsubscribed") {
          AppState.session = {
            role: "user",
            user: {
              name: "Clarissa Mendoza",
              email: "clarissa.m@comdx.ph",
              isSubscribed: false,
              subscription: null,
              healthProfile: { bloodType: "A+", allergies: "None", lastBP: "115/75 mmHg", bmi: "21.8" },
              points: 0,
              referralCode: "COMDX-CLARISSA26",
              referralsCount: 0,
              appointments: [],
              medicalHistory: [],
              transactions: []
            }
          };
          AppState.saveSession();
          UIRenderer.navigateTo("packages");
          UIRenderer.showToast("Signed in as New Member (Clarissa Mendoza)", "info");
        } else if (type === "staff") {
          AppState.session = {
            role: "staff",
            user: {
              name: "Nurse Clara Reyes",
              email: "clara.staff@comdx.ph",
              title: "Licensed Pharmacist & Verifier",
              points: 0
            }
          };
          AppState.saveSession();
          UIRenderer.navigateTo("staff-queue");
          UIRenderer.showToast("Signed in as Clinic Staff (Approve, Reject & Verify Only)", "info");
        } else if (type === "admin") {
          AppState.session = {
            role: "admin",
            user: {
              name: "Dr. Rafael Mendoza",
              email: "admin@comdx.ph",
              title: "Clinic Director & System Administrator",
              points: 0
            }
          };
          AppState.saveSession();
          UIRenderer.navigateTo("admin-analytics");
          UIRenderer.showToast("Signed in as Clinic Admin (Full Analytics & CRUD Access)", "success");
        }
      },

      enterGuestMode() {
        AppState.session = { role: "guest", user: null };
        AppState.saveSession();
        UIRenderer.navigateTo("packages");
        UIRenderer.showToast("Guest Preview Mode active (Read-Only)", "info");
      },

      logout() {
        AppState.session = { role: null, user: null };
        localStorage.removeItem("comdx_session_v3");
        UIRenderer.navigateTo("landing");
        UIRenderer.showToast("Signed out successfully.", "info");
      },

      requireAuthenticatedPatient(customReason) {
        if (AppState.session.role === "user" && AppState.session.user) {
          return true;
        }
        if (AppState.session.role === "staff" || AppState.session.role === "admin") {
          UIRenderer.showToast("Switch to a Patient account to perform patient bookings or redemptions.", "warning");
          return false;
        }
        UIRenderer.openGuestLockModal(customReason);
        return false;
      }
    };

    /**
     * =========================================================================
     * MODULE 6: PaymentController
     * =========================================================================
     */
    const PaymentController = {
      selectedPackage: null,
      selectedMethod: "gcash",

      initiateCheckout(packageId) {
        if (!AuthController.requireAuthenticatedPatient("Guests can browse packages, but you must sign in or register an account to subscribe and unlock 12 free check-ups.")) {
          return;
        }
        const pkg = CatalogData.packages.find(p => p.id === packageId);
        if (!pkg) return;

        this.selectedPackage = pkg;
        this.selectedMethod = "gcash";
        this.renderPaymentModal();
        document.getElementById("paymentModal").classList.remove("hidden");
      },

      closeModal() {
        document.getElementById("paymentModal").classList.add("hidden");
      },

      selectMethod(method) {
        this.selectedMethod = method;
        this.renderPaymentModal();
      },

      renderPaymentModal() {
        const pkg = this.selectedPackage;
        const user = AppState.session.user;
        const pricing = CatalogData.getEffectivePrice(pkg, user.isSubscribed);

        const methods = [
          { id: "gcash", name: "GCash E-Wallet", icon: "smartphone", color: "text-blue-600" },
          { id: "maya", name: "Maya Wallet", icon: "wallet", color: "text-emerald-600" },
          { id: "card", name: "Credit / Debit Card", icon: "credit-card", color: "text-indigo-600" },
          { id: "otc", name: "Clinic Counter / Bank", icon: "building-2", color: "text-slate-700" }
        ];

        const body = document.getElementById("paymentModalBody");
        body.innerHTML = `
          <div class="bg-medical-50 border border-medical-200 rounded-2xl p-4 space-y-2">
            <div class="flex items-center justify-between text-xs font-semibold text-medical-700 uppercase">
              <span>Selected Care Bundle</span>
              <span>12 FREE Check-ups Included</span>
            </div>
            <div class="flex items-baseline justify-between gap-2">
              <h4 class="font-display font-bold text-slate-900 text-base">${pkg.name}</h4>
              <div class="text-right">
                ${pricing.discountAmount > 0 ? `<span class="text-xs line-through text-slate-400 mr-1.5">₱${pkg.regularPrice.toLocaleString()}</span>` : ''}
                <span class="font-display font-extrabold text-xl text-medical-800">₱${pricing.finalPrice.toLocaleString()}</span>
              </div>
            </div>
            ${pricing.discountAmount > 0 ? `
              <div class="text-xs text-emerald-700 font-bold bg-emerald-100/80 px-2.5 py-1 rounded-lg inline-block">
                Subscriber Discount (${pricing.discountPct}% OFF): You save ₱${pricing.discountAmount.toLocaleString()}!
              </div>
            ` : `
              <p class="text-xs text-emerald-700 font-medium">
                Grants 12 FREE Doctor Check-ups + up to 50% off future diagnostic services
              </p>
            `}
          </div>

          <div class="text-xs text-slate-500 flex items-center justify-between px-1">
            <span>Patient: <strong class="text-slate-800">${user.name}</strong></span>
            <span>${user.email}</span>
          </div>

          <div class="space-y-2">
            <label class="block text-xs font-bold uppercase tracking-wider text-slate-700">Payment Method</label>
            <div class="grid grid-cols-2 gap-2.5">
              ${methods.map(m => `
                <button type="button" onclick="PaymentController.selectMethod('${m.id}')"
                  class="p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${this.selectedMethod === m.id ? 'border-medical-600 bg-medical-50/70 ring-2 ring-medical-500/20' : 'border-slate-200 hover:bg-slate-50'}">
                  <i data-lucide="${m.icon}" class="w-4 h-4 ${m.color}"></i>
                  <span class="text-xs font-semibold text-slate-800">${m.name}</span>
                </button>
              `).join("")}
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Account / Mobile Reference</label>
            <input type="text" value="${this.selectedMethod === 'card' ? '4532 •••• •••• 8890' : '0917 555 0199'}"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-medical-500 outline-none" />
          </div>

          <button type="button" onclick="PaymentController.confirmPayment()"
            class="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/25 transition flex items-center justify-center gap-2">
            <i data-lucide="shield-check" class="w-4 h-4"></i>
            <span>Confirm &amp; Pay ₱${pricing.finalPrice.toLocaleString()}.00</span>
          </button>
        `;
        if (window.lucide) lucide.createIcons();
      },

      confirmPayment() {
        const pkg = this.selectedPackage;
        const user = AppState.session.user;
        const pricing = CatalogData.getEffectivePrice(pkg, user.isSubscribed);
        const bonusPoints = pkg.regularPrice >= 1500 ? 200 : 100;
        const methodLabels = { gcash: "GCash E-Wallet", maya: "Maya Wallet", card: "Credit/Debit Card", otc: "Clinic Counter" };

        const existingUsed = user.subscription?.usedCheckups || 0;
        user.isSubscribed = true;
        user.subscription = {
          packageId: pkg.id,
          packageName: pkg.name,
          pricePaid: pricing.finalPrice,
          validUntil: "November 29, 2027",
          memberId: user.subscription?.memberId || ("COMDX-2026-" + Math.floor(1000 + Math.random() * 9000)),
          totalCheckups: 12,
          usedCheckups: existingUsed
        };
        user.points = (user.points || 0) + bonusPoints;
        pkg.subscribersCount = (pkg.subscribersCount || 0) + 1;

        user.transactions = user.transactions || [];
        user.transactions.unshift({
          ref: "TXN-2026-" + Math.floor(1000 + Math.random() * 9000),
          date: "Nov 30, 2026",
          item: pkg.name,
          method: methodLabels[this.selectedMethod] || "GCash",
          amount: `₱${pricing.finalPrice.toLocaleString()}.00`,
          discountSaved: pricing.discountAmount > 0 ? `Saved ₱${pricing.discountAmount.toLocaleString()} (${pricing.discountPct}% OFF)` : "Unlocks 12 Free Check-ups",
          status: "Paid"
        });

        AppState.notifications.unshift({
          id: "notif-" + Date.now(),
          title: `Payment Confirmed: ${pkg.name}`,
          message: `You now have ${12 - existingUsed} of 12 FREE check-ups available and active subscriber discounts! (+${bonusPoints} bonus medicine pts)`,
          date: "Just now",
          read: false
        });

        AppState.saveSession();
        this.closeModal();
        UIRenderer.navigateTo("dashboard");
        UIRenderer.showToast(`Payment successful! ${pkg.name} activated.`, "success");
      }
    };

    /**
     * =========================================================================
     * MODULE 7: PharmacyController (COMDX-Only Pending Redemption + Check-ups)
     * =========================================================================
     */
    const PharmacyController = {
      copyReferralCode() {
        if (!AuthController.requireAuthenticatedPatient()) return;
        const user = AppState.session.user;
        if (!user.isSubscribed) {
          UIRenderer.showToast("Subscribe to an annual bundle first to activate referral rewards!", "warning");
          return;
        }
        const tempInput = document.createElement("input");
        tempInput.value = user.referralCode;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand("copy");
        document.body.removeChild(tempInput);
        UIRenderer.showToast(`Copied referral code: ${user.referralCode}`, "success");
      },

      simulateReferralSuccess() {
        if (!AuthController.requireAuthenticatedPatient()) return;
        const user = AppState.session.user;
        if (!user.isSubscribed) {
          UIRenderer.showToast("Only active subscribers can earn referral points.", "warning");
          return;
        }

        user.points += 150;
        user.referralsCount = (user.referralsCount || 0) + 1;

        AppState.notifications.unshift({
          id: "notif-" + Date.now(),
          title: "+150 Medicine Points Earned!",
          message: `A friend subscribed using your code (${user.referralCode}). Exchange your points for medicines at COMDX Clinic Pharmacy!`,
          date: "Just now",
          read: false
        });

        AppState.saveSession();
        UIRenderer.renderAll();
        UIRenderer.showToast("Referral verified! +150 Medicine Points added.", "success");
      },

      redeemMedicine(medId) {
        if (!AuthController.requireAuthenticatedPatient("Please sign in to redeem medicines using referral points at COMDX Pharmacy.")) return;
        const user = AppState.session.user;
        if (!user.isSubscribed) {
          UIRenderer.showToast("Active subscription required to exchange points at COMDX Clinic Pharmacy.", "warning");
          return;
        }

        const med = CatalogData.medicines.find(m => m.id === medId);
        if (!med) return;

        if (med.stock <= 0) {
          UIRenderer.showToast("This medicine is currently out of stock at COMDX Pharmacy.", "error");
          return;
        }

        if (user.points < med.pointsCost) {
          UIRenderer.showToast(`Insufficient points. You need ${med.pointsCost - user.points} more pts.`, "error");
          return;
        }

        // Deduct points and create a PENDING redemption claim for Staff Approval
        user.points -= med.pointsCost;
        const claimCode = "RX-2026-" + Math.floor(1000 + Math.random() * 9000);

        AppState.redemptionQueue.unshift({
          claimCode,
          patientName: user.name,
          patientEmail: user.email,
          memberId: user.subscription?.memberId || "COMDX-MEMBER",
          itemName: med.name,
          pointsCost: med.pointsCost,
          source: "COMDX Clinic Pharmacy Only",
          requestedAt: "Nov 30, 2026 • Just now",
          status: "Pending",
          verifiedBy: null,
          remarks: "Submitted by patient — awaiting COMDX Staff verification"
        });

        user.transactions = user.transactions || [];
        user.transactions.unshift({
          ref: claimCode,
          date: "Nov 30, 2026",
          item: `COMDX Pharmacy: ${med.name}`,
          method: "Medicine Points",
          amount: `${med.pointsCost} pts`,
          discountSaved: "COMDX Pharmacy Only",
          status: "Pending Staff Verification"
        });

        AppState.notifications.unshift({
          id: "notif-" + Date.now(),
          title: `Redemption Submitted (${claimCode})`,
          message: `Your request for ${med.name} is now Pending Staff Verification at COMDX Clinic Pharmacy.`,
          date: "Just now",
          read: false
        });

        AppState.saveSession();
        UIRenderer.renderAll();
        UIRenderer.showToast(`Claim ${claimCode} submitted! Status: Pending Staff Verification.`, "info");
      },

      bookFreeCheckup(e) {
        e.preventDefault();
        if (!AuthController.requireAuthenticatedPatient()) return;
        const user = AppState.session.user;
        if (!user.isSubscribed) {
          UIRenderer.showToast("Please subscribe to the ₱999 Annual Pass first to book FREE check-ups.", "warning");
          return;
        }

        const sub = user.subscription;
        if (sub.usedCheckups >= sub.totalCheckups) {
          UIRenderer.showToast("All 12 annual free check-up credits have been used. Renew pass for 12 more!", "warning");
          return;
        }

        const dateVal = document.getElementById("checkupDate").value;
        const deptVal = document.getElementById("checkupDept").value;
        if (!dateVal) return;

        sub.usedCheckups += 1;
        const creditNum = sub.usedCheckups;

        user.appointments = user.appointments || [];
        user.appointments.unshift({
          id: "APT-" + Math.floor(200 + Math.random() * 800),
          date: dateVal,
          doctor: deptVal,
          fee: `FREE (Check-up Credit #${creditNum} of ${sub.totalCheckups})`
        });

        user.medicalHistory = user.medicalHistory || [];
        user.medicalHistory.unshift({
          id: "MED-2026-" + Math.floor(100 + Math.random() * 899),
          date: dateVal,
          doctor: deptVal,
          service: `Scheduled Free Check-up (#${creditNum} of 12)`,
          vitals: "Scheduled • Vitals to be recorded at clinic",
          diagnosis: "Upcoming Consultation Confirmed",
          prescription: "Pending Doctor Evaluation",
          coveredBy: "Annual Pass (₱0.00)"
        });

        AppState.saveSession();
        UIRenderer.renderAll();
        UIRenderer.showToast(`Check-up booked! (${sub.totalCheckups - sub.usedCheckups} of 12 free check-ups left)`, "success");
      }
    };

    /**
     * =========================================================================
     * MODULE 8: StaffController (ONLY Approve, Reject, and Verify — NO CRUD)
     * =========================================================================
     */
    const StaffController = {
      verifyByCode(e) {
        e.preventDefault();
        const codeInput = document.getElementById("staffVerifyCodeInput").value.trim().toUpperCase();
        if (!codeInput) return;

        const claim = AppState.redemptionQueue.find(c => c.claimCode === codeInput);
        if (!claim) {
          UIRenderer.showToast(`Claim code "${codeInput}" not found in COMDX Pharmacy queue.`, "error");
          return;
        }
        UIRenderer.showToast(`Verified Record: ${claim.claimCode} — ${claim.patientName} (${claim.status})`, "info");
      },

      approveRedemption(claimCode) {
        if (AppState.session.role !== "staff" && AppState.session.role !== "admin") {
          UIRenderer.showToast("Unauthorized: Clinic Staff access required.", "error");
          return;
        }

        const claim = AppState.redemptionQueue.find(c => c.claimCode === claimCode);
        if (!claim || claim.status !== "Pending") return;

        const staffName = AppState.session.user?.name || "Clinic Staff";
        claim.status = "Approved";
        claim.verifiedBy = staffName;
        claim.remarks = "Verified & Approved for dispensing at COMDX Clinic Pharmacy";

        // Decrement stock in COMDX Pharmacy
        const med = CatalogData.medicines.find(m => m.name === claim.itemName);
        if (med && med.stock > 0) med.stock -= 1;

        // Sync patient transaction status if currently logged in or in history
        if (AppState.session.user && AppState.session.user.transactions) {
          const tx = AppState.session.user.transactions.find(t => t.ref === claimCode);
          if (tx) tx.status = "Approved & Verified";
        }

        AppState.notifications.unshift({
          id: "notif-" + Date.now(),
          title: `Medicine Redemption Approved (${claimCode})`,
          message: `Your claim for ${claim.itemName} has been verified & approved by ${staffName}. Ready for pickup at COMDX Clinic Pharmacy.`,
          date: "Just now",
          read: false
        });

        UIRenderer.renderAll();
        UIRenderer.showToast(`Claim ${claimCode} Approved & Verified!`, "success");
      },

      rejectRedemption(claimCode) {
        if (AppState.session.role !== "staff" && AppState.session.role !== "admin") {
          UIRenderer.showToast("Unauthorized: Clinic Staff access required.", "error");
          return;
        }

        const claim = AppState.redemptionQueue.find(c => c.claimCode === claimCode);
        if (!claim || claim.status !== "Pending") return;

        const staffName = AppState.session.user?.name || "Clinic Staff";
        claim.status = "Rejected";
        claim.verifiedBy = staffName;
        claim.remarks = "Rejected by Staff — Points refunded to patient wallet";

        // Refund points to patient in managedUsers
        const patientRecord = AppState.managedUsers.find(u => u.email === claim.patientEmail);
        if (patientRecord) {
          patientRecord.points += claim.pointsCost;
        }

        AppState.notifications.unshift({
          id: "notif-" + Date.now(),
          title: `Medicine Redemption Rejected (${claimCode})`,
          message: `Your claim for ${claim.itemName} was rejected by ${staffName}. ${claim.pointsCost} pts have been refunded.`,
          date: "Just now",
          read: false
        });

        UIRenderer.renderAll();
        UIRenderer.showToast(`Claim ${claimCode} Rejected (${claim.pointsCost} pts refunded).`, "warning");
      }
    };

    /**
     * =========================================================================
     * MODULE 9: AdminController (Full Analytics + Full CRUD on Packages/Meds/Users)
     * =========================================================================
     */
    const AdminController = {
      setSalesPeriod(period) {
        AppState.adminSalesPeriod = period;
        UIRenderer.renderAdminAnalytics();
      },

      setCrudTab(tab) {
        AppState.adminCrudTab = tab;
        UIRenderer.renderAdminCrud();
      },

      openCrudModal(entityType, id = null) {
        if (AppState.session.role !== "admin") {
          UIRenderer.showToast("Access Denied: Only Clinic Admin can perform Create/Update/Delete.", "error");
          return;
        }

        const modal = document.getElementById("adminCrudModal");
        const titleEl = document.getElementById("adminCrudModalTitle");
        const bodyEl = document.getElementById("adminCrudModalBody");

        if (entityType === "packages") {
          const existing = id ? CatalogData.packages.find(p => p.id === id) : null;
          titleEl.textContent = existing ? "Update Diagnostic Package / Bundle" : "Create New Package / Bundle";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.savePackage(event, '${id || ''}')" class="space-y-4">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Package / Bundle Name</label>
                <input type="text" id="crudPkgName" required value="${existing ? existing.name : ''}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="e.g., Diabetes Care Panel" />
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
                  <input type="number" id="crudPkgPrice" required min="1" value="${existing ? existing.regularPrice : 1200}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Subscriber Discount (0–50%)</label>
                  <input type="number" id="crudPkgDiscount" required min="0" max="50" value="${existing ? existing.subscriberDiscountPct : 30}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Active Subscribers Count</label>
                  <input type="number" id="crudPkgSubs" required min="0" value="${existing ? existing.subscribersCount : 25}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Description</label>
                <textarea id="crudPkgDesc" rows="2" required class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm">${existing ? existing.description : 'Includes 12 FREE physician check-ups plus full diagnostic workup.'}</textarea>
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">
                ${existing ? 'Save Changes' : 'Create Package'}
              </button>
            </form>
          `;
        } else if (entityType === "medicines") {
          const existing = id ? CatalogData.medicines.find(m => m.id === id) : null;
          titleEl.textContent = existing ? "Update COMDX Pharmacy Medicine" : "Add New COMDX Pharmacy Medicine";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.saveMedicine(event, '${id || ''}')" class="space-y-4">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Medicine Name &amp; Packaging</label>
                <input type="text" id="crudMedName" required value="${existing ? existing.name : ''}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" placeholder="e.g., Amlodipine 5mg (30 Tablets)" />
              </div>
              <div class="grid grid-cols-3 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Category</label>
                  <input type="text" id="crudMedCat" required value="${existing ? existing.category : 'Maintenance'}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Points Cost</label>
                  <input type="number" id="crudMedPts" required min="10" value="${existing ? existing.pointsCost : 150}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Pharmacy Stock</label>
                  <input type="number" id="crudMedStock" required min="0" value="${existing ? existing.stock : 50}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>
              <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong>Policy Enforcement:</strong> Item is automatically tagged as <em>COMDX Clinic Pharmacy Only</em> and requires Staff verification upon redemption.
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">
                ${existing ? 'Update Medicine' : 'Add to COMDX Pharmacy'}
              </button>
            </form>
          `;
        } else if (entityType === "users") {
          const existing = id ? AppState.managedUsers.find(u => u.id === id) : null;
          titleEl.textContent = existing ? "Update User Account & Role" : "Create New User Account";
          bodyEl.innerHTML = `
            <form onsubmit="AdminController.saveUser(event, '${id || ''}')" class="space-y-4">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <input type="text" id="crudUserName" required value="${existing ? existing.name : ''}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                <input type="email" id="crudUserEmail" required value="${existing ? existing.email : ''}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">System Role</label>
                  <select id="crudUserRole" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm">
                    <option value="user" ${existing?.role === 'user' ? 'selected' : ''}>Patient (User)</option>
                    <option value="staff" ${existing?.role === 'staff' ? 'selected' : ''}>Clinic Staff (Verify Only)</option>
                    <option value="admin" ${existing?.role === 'admin' ? 'selected' : ''}>Clinic Admin (Full CRUD)</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">Medicine Points</label>
                  <input type="number" id="crudUserPts" min="0" value="${existing ? existing.points : 0}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
                </div>
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm transition">
                ${existing ? 'Update Account' : 'Create Account'}
              </button>
            </form>
          `;
        }

        modal.classList.remove("hidden");
      },

      closeCrudModal() {
        document.getElementById("adminCrudModal").classList.add("hidden");
      },

      savePackage(e, id) {
        e.preventDefault();
        const name = document.getElementById("crudPkgName").value.trim();
        const category = document.getElementById("crudPkgCat").value;
        const regularPrice = Number(document.getElementById("crudPkgPrice").value);
        const subscriberDiscountPct = Math.min(50, Math.max(0, Number(document.getElementById("crudPkgDiscount").value)));
        const subscribersCount = Number(document.getElementById("crudPkgSubs").value);
        const description = document.getElementById("crudPkgDesc").value.trim();

        if (id) {
          const pkg = CatalogData.packages.find(p => p.id === id);
          if (pkg) {
            Object.assign(pkg, { name, category, regularPrice, subscriberDiscountPct, subscribersCount, description });
          }
          UIRenderer.showToast(`Updated package: ${name}`, "success");
        } else {
          CatalogData.packages.push({
            id: "pkg-" + Date.now(),
            category,
            badge: category.toUpperCase() + " BUNDLE",
            badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200",
            name,
            regularPrice,
            subscriberDiscountPct,
            billing: "/ bundle",
            subscribersCount,
            description,
            inclusions: [
              "Includes 12 FREE Doctor Check-ups",
              `Up to ${subscriberDiscountPct}% Subscriber Discount Applied`,
              "Priority Clinic Diagnostic Lane"
            ],
            highlight: false
          });
          UIRenderer.showToast(`Created new package: ${name}`, "success");
        }
        this.closeCrudModal();
        UIRenderer.renderAll();
      },

      deletePackage(id) {
        if (AppState.session.role !== "admin") return;
        CatalogData.packages = CatalogData.packages.filter(p => p.id !== id);
        UIRenderer.renderAll();
        UIRenderer.showToast("Package deleted from catalog.", "warning");
      },

      saveMedicine(e, id) {
        e.preventDefault();
        const name = document.getElementById("crudMedName").value.trim();
        const category = document.getElementById("crudMedCat").value.trim();
        const pointsCost = Number(document.getElementById("crudMedPts").value);
        const stock = Number(document.getElementById("crudMedStock").value);

        if (id) {
          const med = CatalogData.medicines.find(m => m.id === id);
          if (med) Object.assign(med, { name, category, pointsCost, stock });
          UIRenderer.showToast(`Updated medicine: ${name}`, "success");
        } else {
          CatalogData.medicines.push({
            id: "med-" + Date.now(),
            name,
            category,
            pointsCost,
            stock,
            exclusivity: "COMDX Clinic Pharmacy Only",
            icon: "pill"
          });
          UIRenderer.showToast(`Added ${name} to COMDX Pharmacy`, "success");
        }
        this.closeCrudModal();
        UIRenderer.renderAll();
      },

      deleteMedicine(id) {
        if (AppState.session.role !== "admin") return;
        CatalogData.medicines = CatalogData.medicines.filter(m => m.id !== id);
        UIRenderer.renderAll();
        UIRenderer.showToast("Medicine removed from COMDX Pharmacy catalog.", "warning");
      },

      saveUser(e, id) {
        e.preventDefault();
        const name = document.getElementById("crudUserName").value.trim();
        const email = document.getElementById("crudUserEmail").value.trim();
        const role = document.getElementById("crudUserRole").value;
        const points = Number(document.getElementById("crudUserPts").value);

        if (id) {
          const u = AppState.managedUsers.find(x => x.id === id);
          if (u) Object.assign(u, { name, email, role, points });
          UIRenderer.showToast(`Updated user: ${name}`, "success");
        } else {
          AppState.managedUsers.unshift({
            id: "USR-" + Math.floor(100 + Math.random() * 899),
            name,
            email,
            role,
            isSubscribed: role === "user",
            packageName: role === "user" ? "Annual Community Care Pass" : (role.toUpperCase() + " Account"),
            points,
            status: "Active"
          });
          UIRenderer.showToast(`Created user account: ${name}`, "success");
        }
        this.closeCrudModal();
        UIRenderer.renderAll();
      },

      deleteUser(id) {
        if (AppState.session.role !== "admin") return;
        AppState.managedUsers = AppState.managedUsers.filter(u => u.id !== id);
        UIRenderer.renderAll();
        UIRenderer.showToast("User account removed.", "warning");
      }
    };

    /**
     * =========================================================================
     * MODULE 10: UIRenderer
     * =========================================================================
     */
