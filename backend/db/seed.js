import "dotenv/config";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { pool } from "./pool.js";

const mainAdminEmail = String(process.env.MAIN_ADMIN_EMAIL || "admin@comdx.ph").trim().toLowerCase();
const mainAdminName = String(process.env.MAIN_ADMIN_NAME || "Dr. Rafael Mendoza").trim();
const mainAdminUsername = String(process.env.MAIN_ADMIN_USERNAME || mainAdminEmail.split("@")[0]).trim();
const mainAdminBranch = String(process.env.MAIN_ADMIN_BRANCH || "baguio").trim();

const branches = [
  ["baguio", "Baguio City", "Session Road, Baguio City", "Monday–Saturday, 7:00 AM–5:00 PM"],
  ["la-trinidad", "La Trinidad / Benguet", "Pico Road, La Trinidad, Benguet", "Monday–Saturday, 7:00 AM–5:00 PM"],
  ["cavite", "Imus City / Cavite", "Imus City, Cavite", "Monday–Saturday, 7:00 AM–6:00 PM"],
  ["la-union", "San Fernando City / La Union", "MacArthur Highway, San Fernando, La Union", "Monday–Saturday, 7:00 AM–5:00 PM"],
  ["pampanga", "Porac / Pampanga", "Porac, Pampanga", "Monday–Saturday, 7:00 AM–6:00 PM"]
];

const packages = [
  { id: "pkg-annual-999", name: "Annual Community Care Pass", category: "general", badge: "MOST POPULAR", regularPrice: 999, subscriberDiscountPct: 0, billing: "/ year", description: "12 free doctor check-ups and savings on diagnostic services.", inclusions: ["12 FREE Doctor Check-ups", "Up to 50% subscriber discount", "Referral medicine points"] },
  { id: "pkg-premium-4999", name: "Annual Premium Health Pass", category: "general", badge: "PREMIUM ANNUAL SUBSCRIPTION", regularPrice: 4999, subscriberDiscountPct: 0, billing: "/ year", description: "A year of the basic Community Care Pass plus quarterly laboratory checks.", inclusions: ["Everything in the Annual Community Care Pass","Quarterly executive chemistry tests (Chem 10: fasting blood glucose, total cholesterol, triglycerides, LDL, VLDL, blood uric acid, blood urea nitrogen, serum creatinine, SGPT, alkaline phosphatase)","Quarterly kidney health check (creatinine clearance and routine urinalysis)","Quarterly anemia check (hematocrit and hemoglobin)","Privilege to travel in the COMDX health and wealth generation board for cash and point rewards"] },
  { id: "pkg-maternal-1500", name: "Mother & Child Wellness Bundle", category: "maternal", badge: "MATERNAL CARE", regularPrice: 1500, subscriberDiscountPct: 40, billing: "/ year", description: "Coordinated preventive care for mothers and children.", inclusions: ["Prenatal and wellness consultations", "Diagnostic screening", "Family care guidance"] },
  { id: "pkg-senior-1800", name: "Golden Years Senior Care Bundle", category: "senior", badge: "SENIOR WELLNESS", regularPrice: 1800, subscriberDiscountPct: 50, billing: "/ year", description: "Preventive screenings and physician support for older adults.", inclusions: ["12 FREE Doctor Check-ups", "Annual diagnostic tests", "Medication review"] },
  { id: "pkg-diag-2400", name: "Executive Diagnostic & Lab Bundle", category: "diagnostics", badge: "FULL DIAGNOSTICS", regularPrice: 2400, subscriberDiscountPct: 50, billing: "/ bundle", description: "A broad diagnostic bundle with discounted clinic services.", inclusions: ["CBC and chemistry panels", "ECG screening", "Physician review"] },
  { id: "pkg-family-3000", name: "Household Community Shield (4 Members)", category: "general", badge: "FAMILY SHARE (UP TO 4)", regularPrice: 3000, subscriberDiscountPct: 30, billing: "/ year", description: "Shared annual care for up to four family members.", inclusions: ["12 check-ups per member", "Shared family points wallet", "Teleconsultation access"] },
  { id: "pkg-cardio-2000", name: "Cardio-Metabolic Care Bundle", category: "diagnostics", badge: "HEART & METABOLIC", regularPrice: 2000, subscriberDiscountPct: 40, billing: "/ bundle", description: "Monitoring support for cardiovascular and metabolic health.", inclusions: ["Quarterly glucose tests", "12-lead ECG", "Lifestyle counseling"] }
];

const branchPackages = {
  baguio: ["pkg-annual-999", "pkg-premium-4999", "pkg-senior-1800", "pkg-diag-2400"],
  "la-trinidad": ["pkg-annual-999", "pkg-premium-4999", "pkg-maternal-1500", "pkg-diag-2400"],
  cavite: ["pkg-annual-999", "pkg-premium-4999", "pkg-maternal-1500", "pkg-family-3000"],
  "la-union": ["pkg-annual-999", "pkg-premium-4999", "pkg-senior-1800", "pkg-family-3000"],
  pampanga: ["pkg-annual-999", "pkg-premium-4999", "pkg-diag-2400", "pkg-family-3000"]
};

const services = [
  ["baguio-consult", "baguio", "General Physician Consultation", "In-person assessment, health counseling, and a personalized care plan.", "Approx. 30 minutes · General Medicine", 650, "stethoscope"],
  ["baguio-cbc", "baguio", "Complete Blood Count", "Routine blood screening to support your preventive health check.", "Laboratory test · Fasting not required", 480, "test-tube-2"],
  ["baguio-ecg", "baguio", "12-Lead ECG", "A resting electrocardiogram recording for your physician to review.", "Diagnostic test · Approx. 15 minutes", 700, "heart-pulse"],
  ["trinidad-consult", "la-trinidad", "Family Medicine Consultation", "Primary care consultation for adults and children, with follow-up guidance.", "Approx. 30 minutes · Family Medicine", 600, "stethoscope"],
  ["trinidad-prenatal", "la-trinidad", "Prenatal Ultrasound", "Prenatal imaging appointment with a written report for your provider.", "By appointment · Bring referral if available", 1450, "scan-heart"],
  ["trinidad-cbc", "la-trinidad", "Complete Blood Count", "Routine blood screening available for preventive and prenatal care.", "Laboratory test · Fasting not required", 450, "test-tube-2"],
  ["cavite-consult", "cavite", "General Physician Consultation", "A face-to-face health assessment with guidance on your next steps.", "Approx. 30 minutes · General Medicine", 700, "stethoscope"],
  ["cavite-xray", "cavite", "Chest X-Ray", "Chest radiography with a radiologist's report for your attending physician.", "Diagnostic imaging · Bring a referral if available", 850, "scan"],
  ["cavite-lipid", "cavite", "Lipid Profile", "Cholesterol and triglyceride screening to support cardiovascular care.", "Laboratory test · Fasting may be required", 650, "activity"],
  ["launion-consult", "la-union", "General Physician Consultation", "Primary care assessment and care recommendations for your health needs.", "Approx. 30 minutes · General Medicine", 600, "stethoscope"],
  ["launion-urinalysis", "la-union", "Urinalysis", "Routine urine screening with results for your healthcare provider.", "Laboratory test · Midstream sample recommended", 250, "flask-conical"],
  ["launion-ecg", "la-union", "12-Lead ECG", "A resting electrocardiogram recording for physician review.", "Diagnostic test · Approx. 15 minutes", 680, "heart-pulse"],
  ["pampanga-consult", "pampanga", "General Physician Consultation", "An in-person consultation with practical follow-up and preventive care guidance.", "Approx. 30 minutes · General Medicine", 700, "stethoscope"],
  ["pampanga-chemistry", "pampanga", "Blood Chemistry Panel", "A multi-marker laboratory panel to help assess metabolic health.", "Laboratory test · Fasting may be required", 1200, "test-tube-2"],
  ["pampanga-ultrasound", "pampanga", "Abdominal Ultrasound", "Ultrasound imaging appointment with a written report for your provider.", "Diagnostic imaging · By appointment", 1600, "scan"]
];

const medicines = [
  { id: "med-paracetamol", name: "Paracetamol 500mg (Box of 20 tabs)", category: "Fever & Pain Relief", pointsCost: 100, stock: 85, branchIds: ["baguio", "la-trinidad", "cavite", "pampanga"], icon: "pill" },
  { id: "med-vitc", name: "Ascorbic Acid + Zinc (30 Capsules)", category: "Immunity & Vitamins", pointsCost: 150, stock: 120, branchIds: ["baguio", "la-trinidad", "la-union"], icon: "pill" },
  { id: "med-metformin", name: "Metformin 500mg (30 Tablets)", category: "Diabetes Maintenance", pointsCost: 200, stock: 64, branchIds: ["la-trinidad", "cavite", "pampanga"], icon: "pill" },
  { id: "med-losartan", name: "Losartan Potassium 50mg (30 Tablets)", category: "Hypertension Maintenance", pointsCost: 250, stock: 58, branchIds: ["baguio", "cavite", "la-union"], icon: "heart-pulse" },
  { id: "med-multivit", name: "Pediatric Multivitamins Syrup (120mL)", category: "Child Wellness", pointsCost: 180, stock: 42, branchIds: ["la-trinidad", "la-union", "pampanga"], icon: "flask-conical" },
  { id: "med-firstaid", name: "COMDX Home First Aid & Thermometer Kit", category: "Medical Supplies", pointsCost: 400, stock: 19, branchIds: ["baguio", "cavite", "la-union", "pampanga"], icon: "briefcase-medical" }
];

const patients = [
  { email: "juan.delacruz@comdx.ph", username: "juan.delacruz", name: "Juan Dela Cruz", age: 34, phone: "+63 917 555 0142", role: "user", branchId: "baguio", referralCode: "COMDX-JUAN884", packageId: "pkg-annual-999", packageName: "Annual Community Care Pass", joinedAt: "2025-09-11T08:30:00.000Z", firstSubscribedAt: "2025-09-11T08:30:00.000Z", subscriptionExpiresAt: "2026-12-31T23:59:59.000Z", points: 350 },
  { email: "clarissa.m@comdx.ph", username: "clarissa.m", name: "Clarissa Mendoza", age: 28, role: "user", branchId: "la-trinidad", referralCode: "COMDX-CLARISSA102", packageName: "Not Subscribed", joinedAt: "2026-11-20T09:00:00.000Z" },
  { email: "elena.b@comdx.ph", username: "elena.b", name: "Elena Bautista", role: "user", branchId: "cavite", referralCode: "COMDX-ELENA772", packageId: "pkg-senior-1800", packageName: "Golden Years Senior Care Bundle", joinedAt: "2024-06-14T08:30:00.000Z", firstSubscribedAt: "2024-06-14T08:30:00.000Z", subscriptionExpiresAt: "2027-06-16T08:30:00.000Z", renewalCount: 2, points: 280 },
  { email: "roberto.v@comdx.ph", username: "roberto.v", name: "Roberto Villanueva", role: "user", branchId: "pampanga", referralCode: "COMDX-ROBERTO721", packageId: "pkg-diag-2400", packageName: "Executive Diagnostic & Lab Bundle", joinedAt: "2025-02-02T08:30:00.000Z", firstSubscribedAt: "2025-02-02T08:30:00.000Z", subscriptionExpiresAt: "2027-02-03T08:30:00.000Z", renewalCount: 1, points: 500 },
  { email: "clara.staff@comdx.ph", username: "clara.staff", name: "Nurse Clara Reyes", role: "staff", branchId: "baguio", referralCode: "COMDX-STAFF2026", packageName: "Staff Role" },
  { email: mainAdminEmail, username: mainAdminUsername, name: mainAdminName, role: "admin", adminLevel: "main", branchId: mainAdminBranch, referralCode: "COMDX-ADMIN2026", packageName: "Main Admin" }
];

const referrals = [
  ["juan.delacruz@comdx.ph", "Maria Dela Cruz", "2026-03-15T10:00:00.000Z"],
  ["juan.delacruz@comdx.ph", "Pedro Dela Cruz", "2026-08-20T10:00:00.000Z"],
  ["elena.b@comdx.ph", "Rosa Bautista", "2025-11-18T10:00:00.000Z"],
  ["roberto.v@comdx.ph", "Ana Villanueva", "2025-04-04T10:00:00.000Z"],
  ["roberto.v@comdx.ph", "Luis Villanueva", "2025-07-19T10:00:00.000Z"],
  ["roberto.v@comdx.ph", "Carla Villanueva", "2025-10-12T10:00:00.000Z"],
  ["roberto.v@comdx.ph", "Mario Villanueva", "2026-01-21T10:00:00.000Z"]
];

const historicalRenewals = [
  { id: "REN-SEED-ELENA-2025", email: "elena.b@comdx.ph", expiredAt: "2025-06-14T08:30:00.000Z", renewedAt: "2025-06-15T08:30:00.000Z" },
  { id: "REN-SEED-ELENA-2026", email: "elena.b@comdx.ph", expiredAt: "2026-06-15T08:30:00.000Z", renewedAt: "2026-06-16T08:30:00.000Z" },
  { id: "REN-SEED-ROBERTO-2026", email: "roberto.v@comdx.ph", expiredAt: "2026-02-02T08:30:00.000Z", renewedAt: "2026-02-03T08:30:00.000Z" }
];

const calendarEvents = [
  ["00000000-0000-4000-8000-000000000027", "baguio", "2026-12-27", "13:00", "17:00", "Virtual Platform via Zoom"],
  ["00000000-0000-4000-8000-000000000028", "cavite", "2026-12-28", "13:00", "17:00", "ANADECO, Anabu 2F, Imus City Cavite"]
];

if (process.env.NODE_ENV === "production") {
  throw new Error("Demo data must not be seeded in production. Use npm run admin:create instead.");
}

const client = await pool.connect();
try {
  await client.query("BEGIN");
  for (const [id, name, address, hours] of branches) {
    await client.query(`
      INSERT INTO branches (id, name, address, hours) VALUES ($1, $2, $3, $4)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, address = EXCLUDED.address, hours = EXCLUDED.hours
    `, [id, name, address, hours]);
  }
  for (const [id, branchId, date, startTime, endTime, location] of calendarEvents) {
    await client.query(`
      INSERT INTO calendar_events (
        id, branch_id, title, event_date, start_time, end_time, audience,
        location, topic, registration_url
      ) VALUES ($1, $2, 'Soft Launching of COMDX-1774 Healthcare Network System',
        $3::date, $4::time, $5::time, 'General Public', $6, 'Soft launching',
        'https://forms.gle/Spf2WHC9z5mauVBC6')
      ON CONFLICT (id) DO NOTHING
    `, [id, branchId, date, startTime, endTime, location]);
  }

  for (const item of packages) {
    await client.query(`
      INSERT INTO packages (id, name, category, badge, regular_price, subscriber_discount_pct, billing, description, inclusions)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category,
        regular_price = EXCLUDED.regular_price, subscriber_discount_pct = EXCLUDED.subscriber_discount_pct,
        description = EXCLUDED.description, inclusions = EXCLUDED.inclusions, updated_at = now()
    `, [item.id, item.name, item.category, item.badge, item.regularPrice, item.subscriberDiscountPct, item.billing, item.description, JSON.stringify(item.inclusions)]);
  }
  for (const [branchId, packageIds] of Object.entries(branchPackages)) {
    for (const packageId of packageIds) {
      await client.query("INSERT INTO branch_packages (branch_id, package_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [branchId, packageId]);
    }
  }
  for (const [id, branchId, name, description, details, price, icon] of services) {
    await client.query(`
      INSERT INTO services (id, branch_id, name, description, details, price, icon)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
        details = EXCLUDED.details, price = EXCLUDED.price, updated_at = now()
    `, [id, branchId, name, description, details, price, icon]);
  }
  for (const item of medicines) {
    await client.query(`
      INSERT INTO medicines (id, name, category, points_cost, stock, exclusivity, icon)
      VALUES ($1, $2, $3, $4, $5, 'COMDX Clinic Pharmacy Only', $6)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category,
        points_cost = EXCLUDED.points_cost, stock = EXCLUDED.stock, icon = EXCLUDED.icon, updated_at = now()
    `, [item.id, item.name, item.category, item.pointsCost, item.stock, item.icon]);
    for (const branchId of item.branchIds) {
      await client.query("INSERT INTO branch_medicines (branch_id, medicine_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [branchId, item.id]);
    }
  }

  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (!demoPassword || demoPassword.length < 8) {
    throw new Error("Set SEED_DEMO_PASSWORD to at least 8 characters before seeding demo accounts.");
  }
  const passwordHash = await bcrypt.hash(demoPassword, 12);
  const userIds = new Map();
  for (const item of patients) {
    const id = randomUUID();
    const existing = await client.query("SELECT id FROM users WHERE lower(email) = lower($1)", [item.email]);
    const userId = existing.rows[0]?.id || id;
    userIds.set(item.email, userId);
    await client.query(`
      INSERT INTO users (
        id, email, username, password_hash, name, age, phone, role, branch_id, referral_code,
        package_id, package_name, is_subscribed, first_subscribed_at, first_subscription_branch_id,
        subscription_expires_at, renewal_count, points, joined_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
      ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, branch_id = EXCLUDED.branch_id,
        subscription_expires_at = EXCLUDED.subscription_expires_at,
        renewal_count = EXCLUDED.renewal_count, updated_at = now()
    `, [
      userId, item.email, item.username, passwordHash, item.name, item.age || null, item.phone || "",
      item.role, item.branchId, item.referralCode, item.packageId || null, item.packageName,
      Boolean(item.firstSubscribedAt), item.firstSubscribedAt || null,
      item.firstSubscribedAt ? item.branchId : null, item.subscriptionExpiresAt || null,
      item.renewalCount || 0, item.points || 0, item.joinedAt || new Date().toISOString()
    ]);
    await client.query(
      "INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb) ON CONFLICT (user_id) DO NOTHING",
      [userId, JSON.stringify({ referrals: [], appointments: [], medicalHistory: [], transactions: [], preferredLanguage: "en" })]
    );
    if (item.adminLevel === "main") {
      // An existing administrator keeps their password; seeding never resets it.
      await client.query(`
        UPDATE users SET role = 'admin', package_name = 'Main Admin', admin_level = 'main', updated_at = now()
        WHERE id = $1
      `, [userId]);
    }
  }

  for (const item of patients.filter(patient => patient.firstSubscribedAt && patient.packageId)) {
    const userId = userIds.get(item.email);
    const pkg = packages.find(packageItem => packageItem.id === item.packageId);
    if (!userId || !pkg) continue;
    const renewalsForUser = historicalRenewals.filter(renewal => renewal.email === item.email);
    const initialStart = new Date(item.firstSubscribedAt);
    const initialExpiry = renewalsForUser.length
      ? new Date(renewalsForUser[0].expiredAt)
      : new Date(item.subscriptionExpiresAt);
    const subscriptionRows = [
      { startedAt: initialStart, expiresAt: initialExpiry },
      ...renewalsForUser.map((renewal, index) => ({
        startedAt: new Date(renewal.renewedAt),
        expiresAt: index + 1 < renewalsForUser.length
          ? new Date(renewalsForUser[index + 1].expiredAt)
          : new Date(item.subscriptionExpiresAt)
      }))
    ];
    for (const subscription of subscriptionRows) {
      const status = subscription.expiresAt > new Date() ? "active" : "expired";
      await client.query(`
        INSERT INTO subscriptions (id, user_id, branch_id, package_id, amount, member_id, status, started_at, expires_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (user_id, started_at) DO NOTHING
      `, [
        randomUUID(), userId, item.branchId, item.packageId, pkg.regularPrice,
        `COMDX-${userId.slice(0, 10).toUpperCase()}`, status, subscription.startedAt, subscription.expiresAt
      ]);
    }
    const initialRef = `TXN-SEED-${userId.slice(0, 8).toUpperCase()}`;
    await client.query(`
      INSERT INTO transactions (reference, user_id, branch_id, package_id, item, method, amount, status, created_at, data)
      VALUES ($1, $2, $3, $4, $5, 'Seeded subscription', $6, 'Paid & Active', $7, $8::jsonb)
      ON CONFLICT (reference) DO NOTHING
    `, [
      initialRef, userId, item.branchId, item.packageId, pkg.name, pkg.regularPrice,
      initialStart, JSON.stringify({ ref: initialRef, item: pkg.name, amount: `₱${pkg.regularPrice.toLocaleString()}`, status: "Paid & Active" })
    ]);
    for (const renewal of renewalsForUser) {
      await client.query(`
        INSERT INTO renewals (id, user_id, branch_id, package_id, expired_at, renewed_at, amount)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (id) DO NOTHING
      `, [renewal.id, userId, item.branchId, item.packageId, renewal.expiredAt, renewal.renewedAt, pkg.regularPrice]);
      const reference = `TXN-${renewal.id}`;
      await client.query(`
        INSERT INTO transactions (reference, user_id, branch_id, package_id, item, method, amount, status, created_at, data)
        VALUES ($1, $2, $3, $4, $5, 'Seeded renewal', $6, 'Paid & Active', $7, $8::jsonb)
        ON CONFLICT (reference) DO NOTHING
      `, [
        reference, userId, item.branchId, item.packageId, pkg.name, pkg.regularPrice,
        renewal.renewedAt, JSON.stringify({ ref: reference, item: pkg.name, amount: `₱${pkg.regularPrice.toLocaleString()}`, status: "Paid & Active" })
      ]);
    }
  }

  for (const [email, name, createdAt] of referrals) {
    const referrerId = userIds.get(email);
    if (!referrerId) continue;
    const exists = await client.query(
      "SELECT 1 FROM referrals WHERE referrer_user_id = $1 AND referred_name = $2",
      [referrerId, name]
    );
    if (!exists.rowCount) {
      await client.query(
        "INSERT INTO referrals (id, referrer_user_id, referred_name, created_at) VALUES ($1, $2, $3, $4)",
        [randomUUID(), referrerId, name, createdAt]
      );
    }
  }
  await client.query("COMMIT");
  console.log(`Seeded ${branches.length} branches, ${packages.length} packages, ${services.length} services, ${medicines.length} medicines, and ${patients.length} demo accounts.`);
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
