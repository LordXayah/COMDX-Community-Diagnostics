-- Products are paid first and verified like bookings and subscriptions.
ALTER TABLE payment_requests DROP CONSTRAINT IF EXISTS payment_requests_purpose_check;
ALTER TABLE payment_requests ADD CONSTRAINT payment_requests_purpose_check
  CHECK (purpose IN ('booking', 'subscription', 'product'));

-- The expiry date a member has already been reminded about, so each pass is announced once.
ALTER TABLE users ADD COLUMN IF NOT EXISTS expiry_reminder_for timestamptz;
