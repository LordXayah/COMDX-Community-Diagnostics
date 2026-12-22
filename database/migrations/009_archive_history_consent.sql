-- Deleted-record archive, activity history, and the two sign-up agreements.

ALTER TABLE users ADD COLUMN IF NOT EXISTS guidelines_accepted_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS consent_version text;

CREATE TABLE IF NOT EXISTS archived_records (
  id bigserial PRIMARY KEY,
  record_type text NOT NULL,
  record_id text NOT NULL,
  data jsonb NOT NULL,
  deleted_by_user_id uuid,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS archived_records_lookup_idx ON archived_records(record_type, record_id, deleted_at);

CREATE TABLE IF NOT EXISTS activity_log (
  id bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid,
  actor_role text NOT NULL DEFAULT '',
  action text NOT NULL,
  target_id text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Runs at commit, so rows that a catalog save deletes and re-inserts are not treated as deleted.
CREATE OR REPLACE FUNCTION archive_deleted_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  removed jsonb := to_jsonb(OLD) - 'password_hash' - 'auth_version' - 'proof_data' - 'qr_image';
  key_value text := to_jsonb(OLD) ->> TG_ARGV[0];
  still_there boolean;
BEGIN
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I::text = $1)', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_ARGV[0])
    INTO still_there USING key_value;
  IF NOT still_there THEN
    EXECUTE format('INSERT INTO %I.archived_records (record_type, record_id, data, deleted_by_user_id) VALUES ($1, $2, $3, $4)', TG_TABLE_SCHEMA)
      USING TG_TABLE_NAME::text, key_value, removed, NULLIF(current_setting('comdx.actor', true), '')::uuid;
  END IF;
  RETURN NULL;
END $$;

-- A package counts as deleted once no branch offers it.
CREATE OR REPLACE FUNCTION archive_removed_package() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format($q$
    INSERT INTO %1$I.archived_records (record_type, record_id, data, deleted_by_user_id)
    SELECT 'packages', p.id, to_jsonb(p), NULLIF(current_setting('comdx.actor', true), '')::uuid
    FROM %1$I.packages p
    WHERE p.id = $1
      AND NOT EXISTS (SELECT 1 FROM %1$I.branch_packages b WHERE b.package_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM %1$I.archived_records a
                      WHERE a.record_type = 'packages' AND a.record_id = p.id AND a.deleted_at = now())
  $q$, TG_TABLE_SCHEMA) USING OLD.package_id;
  RETURN NULL;
END $$;

-- Entries removed from lists kept as JSON. Arguments: column name, then the list names.
CREATE OR REPLACE FUNCTION archive_removed_items() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  previous jsonb := to_jsonb(OLD) -> TG_ARGV[0];
  current_value jsonb := to_jsonb(NEW) -> TG_ARGV[0];
  list_name text;
BEGIN
  FOR i IN 1 .. TG_NARGS - 1 LOOP
    list_name := TG_ARGV[i];
    IF jsonb_typeof(previous -> list_name) IS DISTINCT FROM 'array' THEN CONTINUE; END IF;
    EXECUTE format('INSERT INTO %I.archived_records (record_type, record_id, data, deleted_by_user_id)
      SELECT $1, COALESCE(item ->> ''id'', item ->> ''ref''), item || $4, $5
      FROM jsonb_array_elements($2) item
      WHERE COALESCE(item ->> ''id'', item ->> ''ref'') IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements($3) kept
          WHERE COALESCE(kept ->> ''id'', kept ->> ''ref'') = COALESCE(item ->> ''id'', item ->> ''ref''))', TG_TABLE_SCHEMA)
      USING list_name, previous -> list_name,
        CASE WHEN jsonb_typeof(current_value -> list_name) = 'array' THEN current_value -> list_name ELSE '[]'::jsonb END,
        jsonb_strip_nulls(jsonb_build_object('ownerUserId', to_jsonb(NEW) ->> 'user_id')),
        NULLIF(current_setting('comdx.actor', true), '')::uuid;
  END LOOP;
  RETURN NULL;
END $$;

DO $$
DECLARE
  target text[];
BEGIN
  FOREACH target SLICE 1 IN ARRAY ARRAY[
    ['appointments', 'id'], ['medicines', 'id'], ['services', 'id'], ['calendar_events', 'id'], ['packages', 'id'],
    ['notifications', 'id'], ['users', 'id'], ['transactions', 'reference'], ['payment_requests', 'id'],
    ['subscriptions', 'id'], ['renewals', 'id'], ['redemption_claims', 'claim_code'], ['clinic_messages', 'id']
  ] LOOP
    EXECUTE format('CREATE CONSTRAINT TRIGGER %I AFTER DELETE ON %I DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION archive_deleted_row(%L)', target[1] || '_archive', target[1], target[2]);
  END LOOP;
END $$;

CREATE CONSTRAINT TRIGGER branch_packages_archive AFTER DELETE ON branch_packages
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION archive_removed_package();

CREATE TRIGGER user_state_archive AFTER UPDATE ON user_state
  FOR EACH ROW EXECUTE FUNCTION archive_removed_items('state', 'medicalHistory', 'transactions');
CREATE TRIGGER admin_snapshot_archive AFTER UPDATE ON state_snapshots
  FOR EACH ROW WHEN (NEW.snapshot_key = 'admin') EXECUTE FUNCTION archive_removed_items('data', 'announcements');
