ALTER TABLE clinic_messages
  ADD COLUMN branch_id text REFERENCES branches(id),
  ADD COLUMN sender_name text NOT NULL DEFAULT '';

UPDATE clinic_messages m
SET branch_id = COALESCE(
      (SELECT u.first_subscription_branch_id FROM users u WHERE u.id = m.patient_id),
      (SELECT u.branch_id FROM users u WHERE u.id = m.patient_id),
      (SELECT b.id FROM branches b ORDER BY b.id LIMIT 1)
    ),
    sender_name = COALESCE(
      (SELECT u.name FROM users u WHERE u.id = m.sender_id),
      CASE WHEN m.sender_role = 'user' THEN 'Patient' ELSE 'Clinic staff' END
    );

ALTER TABLE clinic_messages
  ALTER COLUMN branch_id SET NOT NULL;

DROP INDEX IF EXISTS clinic_messages_patient_date_idx;
CREATE INDEX clinic_messages_patient_branch_date_idx ON clinic_messages(patient_id, branch_id, created_at DESC, id);
CREATE INDEX clinic_messages_branch_date_idx ON clinic_messages(branch_id, created_at DESC);
