    const CommunityCalendar = [
      {
        id: "00000000-0000-4000-8000-000000000027", branchId: "baguio", branch: "Baguio City",
        title: "Soft Launching of COMDX-1774 Healthcare Network System", date: "2026-12-27",
        startTime: "13:00", endTime: "17:00", audience: "General Public",
        location: "Virtual Platform via Zoom", topic: "Soft launching",
        registrationUrl: "https://forms.gle/Spf2WHC9z5mauVBC6"
      },
      {
        id: "00000000-0000-4000-8000-000000000028", branchId: "cavite", branch: "Imus City / Cavite",
        title: "Soft Launching of COMDX-1774 Healthcare Network System", date: "2026-12-28",
        startTime: "13:00", endTime: "17:00", audience: "General Public",
        location: "ANADECO, Anabu 2F, Imus City Cavite", topic: "Soft launching",
        registrationUrl: "https://forms.gle/Spf2WHC9z5mauVBC6"
      }
    ];

    /**
     * =========================================================================
     * MODULE 1: English interface text
     * =========================================================================
     */
    const i18nTranslations = {
      en: {
        brandSubtitle: "Community Healthcare Network System",
        mottoBadge: "Accessible Care, Empowered Communities",
        sidebarClinicSection: "Clinic & Patient Portal",
        navHome: "Home",
        navPackages: "Packages",
        navDashboard: "Health Pass",
        navMedical: "Medical History",
        navTransactions: "Transactions",
        navRewards: "Refer & Pharmacy",
        guestBadge: "Guest Preview",
        guestBannerText: "You are viewing COMDX features in read-only mode. Sign in or register an account to subscribe, earn referral points, and claim 12 free check-ups.",
        signInNow: "Sign In / Register",
        backToHome: "Back to Home",
        landingIntro: "COMDX-1774 is a modern, community-centered digital network connecting community members to affordable healthcare for Filipino families. The network brings together clinical laboratory testing, ultrasound, health and wellness services, medical consultations, beauty services, naturopathy, gyms, sports coaches, mental health services, pharmacy and healthy food products, and other partners aligned with the COMDX-1774 vision, selected for subscribers.",
        explorePackagesBtn: "Explore ₱999 Care Packages",
        guestPreviewBtn: "Preview as Guest",
        annualPassLabel: "Annual Community Care Pass",
        perYear: "/ year",
        perk12Checkups: "12 FREE Doctor Check-ups per year (₱0 consultation fee)",
        perkDiscount: "Up to 50% Subscriber Discount on all diagnostic packages & lab tests",
        perkPoints: "+600 CD Points for a direct referral",
        perkRecords: "Digital Medical & Transaction History accessible 24/7",
        aboutComdxTag: "About COMDX Clinic",
        whyComdxTitle: "Why Families Trust COMDX-1774",
        whyComdxSub: "Bridging quality beauty, health, and wellness products and services for preventive care and health monitoring for every community member.",
        pillar1Title: "365 Days of Healthcare Packages",
        pillar1Desc: "Regular monitoring prevents serious illness. Your ₱999 subscription covers whole-year-round of healthcare program with VIP access to rewards and promotional services.",
        pillar2Title: "Up to 50% Service Discounts",
        pillar2Desc: "Active subscribers automatically unlock up to 50% off on specialized diagnostic bundles, ECGs, ultrasounds, blood chemistry panels, and health products.",
        pillar3Title: "COMDX Rewards",
        pillar3Desc: "Refer friends and family to earn points redeemable for services and products exclusively picked-and-packed by COMDX, verified by our licensed staff.",
        loginTab: "Login",
        registerTab: "New Patient",
        emailLabel: "Email Address",
        passwordLabel: "Password",
        fullNameLabel: "Full Name",
        signInBtn: "Login",
        createAccountBtn: "Create Patient Account",
        continueGuestBtn: "Continue as Guest (View Features Only)",
        promoHeadline: "365 Days of Care — ₱999/Year",
        promoSubheadline: "Explore a year of nursing care, regular monitoring, subscriber discounts, referral points and digital records. Confirm benefits and availability with your branch.",
        avail999Btn: "Avail ₱999 Annual Pass Now",
        discountBannerNote: "Subscriber discounts vary by service.",
        includedBenefitLabel: "Included Perks",
        twelveCheckupsTitle: "Care throughout the year",
        bullet1: "Basic nursing care and vital signs",
        bullet2: "Routine and special procedure discounts",
        bullet3: "+600 CD Points for direct referrals",
        packagesSectionTitle: "Diagnostic Packages & Subscription Bundles",
        packagesSectionSub: "Explore the annual pass and other packages offered at your selected branch.",
        catAll: "All Packages",
        catGeneral: "Annual Pass (₱999)",
        catMaternal: "Maternal & Child",
        catSenior: "Senior Care",
        catDiagnostics: "Lab Diagnostics",
        selectPackageBtn: "Select & Subscribe",
        freeCheckupTag: "12 FREE Check-ups Included",
        paymentPortalTitle: "COMDX Secure Payment Portal",
        guestModalTitle: "Member Account Required",
        guestModalDesc: "You are currently browsing as a Guest. Please sign in or register an account to subscribe to packages, book free check-ups, view personal records, or redeem medicine points.",
        keepBrowsingBtn: "Continue Viewing",
        medHistoryTitle: "Patient Medical History & Clinical Records",
        medHistorySub: "Complete log of your check-ups, vital signs, physician diagnoses, and laboratory findings.",
        txHistoryTitle: "Transaction History & Invoice Receipts",
        txHistorySub: "Track all your subscription payments, discounted lab services, and COMDX Pharmacy point redemptions."
      }
    };

    /**
     * =========================================================================
     * MODULE 2: CatalogData (Mutable Store for Admin CRUD + Patient Views)
     * =========================================================================
     */
    const CatalogData = {
      packages: [
        {
          id: "pkg-annual-999",
          image: "../2027 PACKAGE TESTS/GENWELL PROFILE_PHP 3500.jpg",
          category: "general",
          badge: "BASE ANNUAL SUBSCRIPTION",
          badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
          name: "Annual Community Care Pass",
          regularPrice: 999,
          subscriberDiscountPct: 0,
          billing: "/ year",
          subscribersCount: 412,
          description: "A year of care and monitoring, subscriber discounts, referral points, and digital records. Confirm benefits and availability with your branch.",
          inclusions: [
            "365 days of basic nursing care and vital signs",
            "Monthly ECG, BMI monitoring and lean/body fat analysis",
            "Quarterly blood circulation stimulation",
            "50% off routine procedures and consultations; 30% off special procedures and vaccinations; 20% off specialty consultations",
            "600 CD points for direct referrals",
            "Digital medical and transaction history accessible 24/7"
          ],
          highlight: true
        },
        {
          id: "pkg-premium-4999",
          category: "general",
          badge: "PREMIUM ANNUAL SUBSCRIPTION",
          badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200",
          name: "Annual Premium Health Pass",
          regularPrice: 4999,
          subscriberDiscountPct: 0,
          billing: "/ year",
          subscribersCount: 0,
          description: "A year of the basic Community Care Pass plus quarterly laboratory checks.",
          inclusions: ["Everything in the Annual Community Care Pass","Quarterly executive chemistry tests (Chem 10: fasting blood glucose, total cholesterol, triglycerides, LDL, VLDL, blood uric acid, blood urea nitrogen, serum creatinine, SGPT, alkaline phosphatase)","Quarterly kidney health check (creatinine clearance and routine urinalysis)","Quarterly anemia check (hematocrit and hemoglobin)","Privilege to travel in the COMDX health and wealth generation board for cash and point rewards"],
          highlight: false
        },
        {
          id: "pkg-maternal-1500",
          image: "../2027 PACKAGE TESTS/ANTENATAL PROFILE_PHP 6700.jpg",
          category: "maternal",
          badge: "MATERNAL & CHILD CARE",
          badgeColor: "bg-rose-100 text-rose-800 border-rose-200",
          name: "Mother & Child Wellness Bundle",
          regularPrice: 1500,
          subscriberDiscountPct: 40,
          billing: "/ bundle",
          subscribersCount: 168,
          description: "Comprehensive prenatal and pediatric diagnostic panel with pelvic ultrasound and lab workup.",
          inclusions: [
            "Includes 12 FREE OB-GYN & Pediatric Check-ups",
            "2x Pelvic / Prenatal Ultrasound Sessions",
            "Complete Prenatal Lab Panel (CBC, Blood Typing, Urinalysis)",
            "1x Newborn / Pediatric Wellness Assessment",
            "+200 Bonus Medicine Points upon enrollment"
          ],
          highlight: false
        },
        {
          id: "pkg-senior-1800",
          image: "../2027 PACKAGE TESTS/CARDIOVASCULAR RISK PROFILE_PHP 4700.jpg",
          category: "senior",
          badge: "SENIOR CITIZEN VITALITY",
          badgeColor: "bg-sky-100 text-sky-800 border-sky-200",
          name: "Golden Years Senior Care Bundle",
          regularPrice: 1800,
          subscriberDiscountPct: 50,
          billing: "/ bundle",
          subscribersCount: 235,
          description: "Designed for adults aged 60+ focusing on cardiovascular, metabolic, and kidney health.",
          inclusions: [
            "Includes 12 FREE Geriatric & Internal Medicine Check-ups",
            "12-Lead Electrocardiogram (ECG)",
            "Lipid Profile, Fasting Blood Sugar (FBS) & Uric Acid",
            "Creatinine & Kidney Function Screening",
            "+250 Bonus Medicine Points for maintenance meds"
          ],
          highlight: false
        },
        {
          id: "pkg-diag-2400",
          image: "../2027 PACKAGE TESTS/BIOCHEMISTRY PROFILE_PHP 5600.jpg",
          category: "diagnostics",
          badge: "COMPREHENSIVE LABS",
          badgeColor: "bg-purple-100 text-purple-800 border-purple-200",
          name: "Executive Diagnostic & Lab Bundle",
          regularPrice: 2400,
          subscriberDiscountPct: 50,
          billing: "/ bundle",
          subscribersCount: 194,
          description: "Full-body annual laboratory workup and imaging paired with 12 annual doctor consultations.",
          inclusions: [
            "Includes 12 FREE Specialist & GP Check-ups",
            "Full Blood Chemistry (Liver, Kidney, Lipid, HbA1c)",
            "Chest X-Ray (PA View) & Thyroid Panel (TSH)",
            "Complete Urinalysis & Fecalysis",
            "+350 Bonus Medicine Points upon enrollment"
          ],
          highlight: false
        },
        {
          id: "pkg-family-3000",
          image: "../2027 PACKAGE TESTS/HAEMATOLOGY PROFILE_PHP 3300.jpg",
          category: "general",
          badge: "FAMILY SHARE (UP TO 4)",
          badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
          name: "Household Community Shield (4 Members)",
          regularPrice: 3000,
          subscriberDiscountPct: 30,
          billing: "/ year",
          subscribersCount: 129,
          description: "Cover up to 4 household members under one shared annual subscription with 12 free check-ups each.",
          inclusions: [
            "12 FREE Check-ups per Family Member (up to 4 members)",
            "4x Annual CBC, Urinalysis & Blood Sugar Tests",
            "Shared Family Medicine Points Wallet",
            "24/7 Teleconsultation Hotline Access",
            "+400 Bonus Medicine Points upon enrollment"
          ],
          highlight: false
        },
        {
          id: "pkg-cardio-2000",
          image: "../2027 PACKAGE TESTS/DIABETIC PROFILE_PHP 1700.jpg",
          category: "diagnostics",
          badge: "HEART & METABOLIC",
          badgeColor: "bg-teal-100 text-teal-800 border-teal-200",
          name: "Cardio-Metabolic Care Bundle",
          regularPrice: 2000,
          subscriberDiscountPct: 40,
          billing: "/ bundle",
          subscribersCount: 146,
          description: "Targeted monitoring for hypertension and diabetes management with quarterly lab tests.",
          inclusions: [
            "Includes 12 FREE Doctor Check-ups & BP Monitoring",
            "Quarterly HbA1c & Fasting Blood Glucose Tests",
            "12-Lead ECG & Complete Lipid Profile",
            "Dietary & Lifestyle Counseling Session",
            "+250 Bonus Medicine Points upon enrollment"
          ],
          highlight: false
        }
      ],

      // Regular test cost from "2027 PACKAGE TESTS"; subscribers get 20% off.
      profileCards: [
        { id: "acute-hepatitis", name: "Acute Hepatitis Screening", image: "../2027 PACKAGE TESTS/ACUTE HEPATITIS SREENING PROFILE_PHP 600.00.jpg", price: 600 },
        { id: "amenorrhea", name: "Amenorrhea Profile", image: "../2027 PACKAGE TESTS/AMENORRHEA PROFILE_PHP 3000.jpg", price: 3000 },
        { id: "anaemia", name: "Anaemia Profile", image: "../2027 PACKAGE TESTS/ANAEMIA PROFILE_PHP 4000.jpg", price: 4000 },
        { id: "andropause", name: "Andropause Profile", image: "../2027 PACKAGE TESTS/ANDROPAUSE PROFILE_PHP 4800.jpg", price: 4800 },
        { id: "antenatal", name: "Antenatal Profile", image: "../2027 PACKAGE TESTS/ANTENATAL PROFILE_PHP 6700.jpg", price: 6700 },
        { id: "biochemistry", name: "Biochemistry Profile", image: "../2027 PACKAGE TESTS/BIOCHEMISTRY PROFILE_PHP 5600.jpg", price: 5600 },
        { id: "bone-screen", name: "Bone Screen Profile", image: "../2027 PACKAGE TESTS/BONE SCREEN PROFILE_PHP 3300.jpg", price: 3300 },
        { id: "cardiovascular-risk", name: "Cardiovascular Risk Profile", image: "../2027 PACKAGE TESTS/CARDIOVASCULAR RISK PROFILE_PHP 4700.jpg", price: 4700 },
        { id: "chronic-fatigue", name: "Chronic Fatigue Syndrome Profile", image: "../2027 PACKAGE TESTS/CHRONIC FATIGUE SYNDROME PROFILE_PHP 3400.jpg", price: 3400 },
        { id: "coagulation", name: "Coagulation Profile", image: "../2027 PACKAGE TESTS/COAGULATION PROFILE_PHP 2900.jpg", price: 2900 },
        { id: "diabetic", name: "Diabetic Profile", image: "../2027 PACKAGE TESTS/DIABETIC PROFILE_PHP 1700.jpg", price: 1700 },
        { id: "erectile-dysfunction", name: "Erectile Dysfunction Profile", image: "../2027 PACKAGE TESTS/ERECTILE DYSFUNCTION PROFILE_PHP 7200.jpg", price: 7200 },
        { id: "female-hormone", name: "Female Hormone Profile", image: "../2027 PACKAGE TESTS/FEMALE HORMONE PROFILE_PHP 4400.jpg", price: 4400 },
        { id: "genwell", name: "Genwell Profile", image: "../2027 PACKAGE TESTS/GENWELL PROFILE_PHP 3500.jpg", price: 3500 },
        { id: "haematology", name: "Haematology Profile", image: "../2027 PACKAGE TESTS/HAEMATOLOGY PROFILE_PHP 3300.jpg", price: 3300 },
        { id: "post-travel", name: "Post-Travel Screen Profile", image: "../2027 PACKAGE TESTS/POST-TRAVEL SCREEN PROFILE_PHP 1500.jpg", price: 1500 },
        { id: "pre-travel", name: "Pre-Travel Screen Profile", image: "../2027 PACKAGE TESTS/PRE-TRAVEL SCREEN PROFILE_PHP 2800.jpg", price: 2800 },
        { id: "sti", name: "STI Profile", image: "../2027 PACKAGE TESTS/STI PROFILE_PHP 5000.jpg", price: 5000 }
      ],

      medicines: [
        { id: "med-paracetamol", name: "Paracetamol 500mg (Box of 20 tabs)", category: "Fever & Pain Relief", pointsCost: 100, stock: 85, branchIds: ["baguio", "la-trinidad", "cavite", "pampanga"], exclusivity: "COMDX Clinic Pharmacy Only", icon: "pill" },
        { id: "med-vitc", name: "Ascorbic Acid + Zinc (30 Capsules)", category: "Immunity & Vitamins", pointsCost: 150, stock: 120, branchIds: ["baguio", "la-trinidad", "la-union"], exclusivity: "COMDX Clinic Pharmacy Only", icon: "pill" },
        { id: "med-metformin", name: "Metformin 500mg (30 Tablets)", category: "Diabetes Maintenance", pointsCost: 200, stock: 64, branchIds: ["la-trinidad", "cavite", "pampanga"], exclusivity: "COMDX Clinic Pharmacy Only", icon: "pill" },
        { id: "med-losartan", name: "Losartan Potassium 50mg (30 Tablets)", category: "Hypertension Maintenance", pointsCost: 250, stock: 58, branchIds: ["baguio", "cavite", "la-union"], exclusivity: "COMDX Clinic Pharmacy Only", icon: "heart-pulse" },
        { id: "med-multivit", name: "Pediatric Multivitamins Syrup (120mL)", category: "Child Wellness", pointsCost: 180, stock: 42, branchIds: ["la-trinidad", "la-union", "pampanga"], exclusivity: "COMDX Clinic Pharmacy Only", icon: "flask-conical" },
        { id: "med-firstaid", name: "COMDX Home First Aid & Thermometer Kit", category: "Medical Supplies", pointsCost: 400, stock: 19, branchIds: ["baguio", "cavite", "la-union", "pampanga"], exclusivity: "COMDX Clinic Pharmacy Only", icon: "briefcase-medical" }
      ],

      profileDiscountPct: 20,

      getProfilePrice(profile) {
        return {
          regular: profile.price,
          subscriber: profile.price - Math.round(profile.price * this.profileDiscountPct / 100)
        };
      },

      getEffectivePrice(pkg, isSubscribed) {
        if (!isSubscribed || !pkg.subscriberDiscountPct) {
          return { finalPrice: pkg.regularPrice, discountAmount: 0, discountPct: 0 };
        }
        const discountAmount = Math.round(pkg.regularPrice * (pkg.subscriberDiscountPct / 100));
        return {
          finalPrice: pkg.regularPrice - discountAmount,
          discountAmount,
          discountPct: pkg.subscriberDiscountPct
        };
      }
    };

    const BranchData = {
      baguio: {
        name: "Baguio City",
        address: "Session Road, Baguio City",
        hours: "Monday–Saturday, 7:00 AM–5:00 PM",
        packageIds: ["pkg-annual-999", "pkg-premium-4999", "pkg-senior-1800", "pkg-diag-2400"],
        services: [
          { id: "baguio-consult", name: "General Physician Consultation", description: "In-person assessment, health counseling, and a personalized care plan.", details: "Approx. 30 minutes · General Medicine", price: 650, icon: "stethoscope" },
          { id: "baguio-cbc", name: "Complete Blood Count", description: "Routine blood screening to support your preventive health check.", details: "Laboratory test · Fasting not required", price: 480, icon: "test-tube-2" },
          { id: "baguio-ecg", name: "12-Lead ECG", description: "A resting electrocardiogram recording for your physician to review.", details: "Diagnostic test · Approx. 15 minutes", price: 700, icon: "heart-pulse" }
        ]
      },
      "la-trinidad": {
        name: "La Trinidad / Benguet",
        address: "Pico Road, La Trinidad, Benguet",
        hours: "Monday–Saturday, 7:00 AM–5:00 PM",
        packageIds: ["pkg-annual-999", "pkg-premium-4999", "pkg-maternal-1500", "pkg-diag-2400"],
        services: [
          { id: "trinidad-consult", name: "Family Medicine Consultation", description: "Primary care consultation for adults and children, with follow-up guidance.", details: "Approx. 30 minutes · Family Medicine", price: 600, icon: "stethoscope" },
          { id: "trinidad-prenatal", name: "Prenatal Ultrasound", description: "Prenatal imaging appointment with a written report for your provider.", details: "By appointment · Bring referral if available", price: 1450, icon: "scan-heart" },
          { id: "trinidad-cbc", name: "Complete Blood Count", description: "Routine blood screening available for preventive and prenatal care.", details: "Laboratory test · Fasting not required", price: 450, icon: "test-tube-2" }
        ]
      },
      cavite: {
        name: "Imus City / Cavite",
        address: "Imus City, Cavite",
        hours: "Monday–Saturday, 7:00 AM–6:00 PM",
        packageIds: ["pkg-annual-999", "pkg-premium-4999", "pkg-maternal-1500", "pkg-family-3000"],
        services: [
          { id: "cavite-consult", name: "General Physician Consultation", description: "A face-to-face health assessment with guidance on your next steps.", details: "Approx. 30 minutes · General Medicine", price: 700, icon: "stethoscope" },
          { id: "cavite-xray", name: "Chest X-Ray", description: "Chest radiography with a radiologist's report for your attending physician.", details: "Diagnostic imaging · Bring a referral if available", price: 850, icon: "scan" },
          { id: "cavite-lipid", name: "Lipid Profile", description: "Cholesterol and triglyceride screening to support cardiovascular care.", details: "Laboratory test · Fasting may be required", price: 650, icon: "activity" }
        ]
      },
      "la-union": {
        name: "San Fernando City / La Union",
        address: "MacArthur Highway, San Fernando, La Union",
        hours: "Monday–Saturday, 7:00 AM–5:00 PM",
        packageIds: ["pkg-annual-999", "pkg-premium-4999", "pkg-senior-1800", "pkg-family-3000"],
        services: [
          { id: "launion-consult", name: "General Physician Consultation", description: "Primary care assessment and care recommendations for your health needs.", details: "Approx. 30 minutes · General Medicine", price: 600, icon: "stethoscope" },
          { id: "launion-urinalysis", name: "Urinalysis", description: "Routine urine screening with results for your healthcare provider.", details: "Laboratory test · Midstream sample recommended", price: 250, icon: "flask-conical" },
          { id: "launion-ecg", name: "12-Lead ECG", description: "A resting electrocardiogram recording for physician review.", details: "Diagnostic test · Approx. 15 minutes", price: 680, icon: "heart-pulse" }
        ]
      },
      pampanga: {
        name: "Porac / Pampanga",
        address: "Porac, Pampanga",
        hours: "Monday–Saturday, 7:00 AM–6:00 PM",
        packageIds: ["pkg-annual-999", "pkg-premium-4999", "pkg-diag-2400", "pkg-family-3000"],
        services: [
          { id: "pampanga-consult", name: "General Physician Consultation", description: "An in-person consultation with practical follow-up and preventive care guidance.", details: "Approx. 30 minutes · General Medicine", price: 700, icon: "stethoscope" },
          { id: "pampanga-chemistry", name: "Blood Chemistry Panel", description: "A multi-marker laboratory panel to help assess metabolic health.", details: "Laboratory test · Fasting may be required", price: 1200, icon: "test-tube-2" },
          { id: "pampanga-ultrasound", name: "Abdominal Ultrasound", description: "Ultrasound imaging appointment with a written report for your provider.", details: "Diagnostic imaging · By appointment", price: 1600, icon: "scan" }
        ]
      }
    };
