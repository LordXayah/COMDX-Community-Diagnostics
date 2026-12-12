CREATE TABLE clinic_messages (
  id uuid PRIMARY KEY,
  patient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES users(id) ON DELETE SET NULL,
  sender_role text NOT NULL CHECK (sender_role IN ('user', 'staff', 'admin')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX clinic_messages_patient_date_idx ON clinic_messages(patient_id, created_at DESC, id);
