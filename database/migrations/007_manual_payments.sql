-- Manual payments with staff verification, payment instructions, attachments and privacy consent.

ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_consent_at timestamptz;

-- One row only: the QR code and account details patients pay into.
CREATE TABLE IF NOT EXISTS payment_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ewallet_name text NOT NULL DEFAULT '',
  ewallet_account_name text NOT NULL DEFAULT '',
  ewallet_number text NOT NULL DEFAULT '',
  bank_name text NOT NULL DEFAULT '',
  bank_account_name text NOT NULL DEFAULT '',
  bank_account_number text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  qr_image bytea,
  qr_mime text,
  updated_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payment_requests (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id text NOT NULL REFERENCES branches(id),
  purpose text NOT NULL CHECK (purpose IN ('booking', 'subscription')),
  package_id text REFERENCES packages(id),
  appointment_id text REFERENCES appointments(id) ON DELETE SET NULL,
  description text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  method text NOT NULL,
  reference_number text NOT NULL DEFAULT '',
  proof_name text NOT NULL,
  proof_mime text NOT NULL,
  proof_data bytea NOT NULL,
  proof_sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  rejection_reason text NOT NULL DEFAULT '',
  reviewed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payment_requests_queue_idx ON payment_requests(status, branch_id, created_at);
CREATE INDEX IF NOT EXISTS payment_requests_user_idx ON payment_requests(user_id, created_at DESC);
-- A patient can have only one subscription waiting for review.
CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_one_pending_subscription
  ON payment_requests(user_id) WHERE purpose = 'subscription' AND status = 'Pending';
-- The same receipt file cannot pay for two things.
CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_unique_proof
  ON payment_requests(proof_sha256) WHERE status <> 'Rejected';

-- Notification and announcement files, stored outside the admin snapshot.
CREATE TABLE IF NOT EXISTS attachments (
  id text PRIMARY KEY,
  name text NOT NULL,
  mime text NOT NULL,
  data bytea NOT NULL,
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
