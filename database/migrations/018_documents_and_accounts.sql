-- Downloadable result forms and medical certificates, and more than one payment account.

-- Removing a document only hides it, so the clinic keeps the file.
CREATE TABLE IF NOT EXISTS medical_documents (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id text NOT NULL REFERENCES branches(id),
  kind text NOT NULL CHECK (kind IN ('Result form', 'Medical certificate', 'Other document')),
  title text NOT NULL,
  file_name text NOT NULL,
  file_mime text NOT NULL,
  file_data bytea NOT NULL,
  uploaded_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS medical_documents_patient_idx ON medical_documents(user_id, created_at DESC);

ALTER TABLE payment_settings ADD COLUMN IF NOT EXISTS accounts jsonb NOT NULL DEFAULT '[]'::jsonb;
