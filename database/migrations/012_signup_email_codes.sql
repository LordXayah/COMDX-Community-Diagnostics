-- 6-digit codes that prove a new patient owns the email address before the account is created.
CREATE TABLE IF NOT EXISTS signup_email_codes (
  email text PRIMARY KEY,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0
);
