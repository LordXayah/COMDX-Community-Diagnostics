-- Annual Premium Health Pass, offered at every branch.
INSERT INTO packages (id, name, category, badge, regular_price, subscriber_discount_pct, billing, description, inclusions)
VALUES ('pkg-premium-4999', 'Annual Premium Health Pass', 'general', 'PREMIUM ANNUAL SUBSCRIPTION', 4999, 0, '/ year',
  'A year of the basic Community Care Pass plus quarterly laboratory checks.',
  '["Everything in the Annual Community Care Pass","Quarterly executive chemistry tests (Chem 10: fasting blood glucose, total cholesterol, triglycerides, LDL, VLDL, blood uric acid, blood urea nitrogen, serum creatinine, SGPT, alkaline phosphatase)","Quarterly kidney health check (creatinine clearance and routine urinalysis)","Quarterly anemia check (hematocrit and hemoglobin)","Privilege to travel in the COMDX health and wealth generation board for cash and point rewards"]'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO branch_packages (branch_id, package_id)
SELECT id, 'pkg-premium-4999' FROM branches
ON CONFLICT DO NOTHING;

-- Indirect referrals no longer earn points; remove the old wording from saved packages.
UPDATE packages SET inclusions = replace(inclusions::text, ' and 300 for indirect referrals', '')::jsonb
WHERE inclusions::text LIKE '%300 for indirect referrals%';
