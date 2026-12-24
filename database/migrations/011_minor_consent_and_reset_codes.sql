-- Patients under 18 wait for an admin to check their parent or guardian consent form.
CREATE TABLE IF NOT EXISTS minor_consents (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  guardian_name text NOT NULL,
  guardian_relationship text NOT NULL,
  guardian_phone text NOT NULL,
  file_name text NOT NULL,
  file_mime text NOT NULL,
  proof_data bytea NOT NULL,
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  reject_reason text NOT NULL DEFAULT '',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS minor_consents_status_idx ON minor_consents(status, submitted_at);

-- Wrong guesses of a 6-digit password reset code.
ALTER TABLE password_reset_tokens ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
