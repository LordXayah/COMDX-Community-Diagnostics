CREATE TABLE IF NOT EXISTS calendar_events (
  id uuid PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  title text NOT NULL,
  event_date date NOT NULL,
  start_time time,
  end_time time,
  audience text NOT NULL DEFAULT 'General Public',
  location text NOT NULL DEFAULT '',
  topic text NOT NULL DEFAULT '',
  registration_url text NOT NULL DEFAULT '',
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS calendar_events_date_branch_idx
  ON calendar_events(event_date, branch_id);

INSERT INTO calendar_events (
  id, branch_id, title, event_date, start_time, end_time, audience, location, topic, registration_url
) SELECT
  '00000000-0000-4000-8000-000000000027'::uuid, b.id,
  'Soft Launching of COMDX-1774 Healthcare Network System', '2026-12-27'::date,
  '13:00'::time, '17:00'::time, 'General Public', 'Virtual Platform via Zoom',
  'Soft launching', 'https://forms.gle/Spf2WHC9z5mauVBC6'
FROM branches b WHERE b.id = 'baguio'
ON CONFLICT (id) DO NOTHING;

INSERT INTO calendar_events (
  id, branch_id, title, event_date, start_time, end_time, audience, location, topic, registration_url
) SELECT
  '00000000-0000-4000-8000-000000000028'::uuid, b.id,
  'Soft Launching of COMDX-1774 Healthcare Network System', '2026-12-28'::date,
  '13:00'::time, '17:00'::time, 'General Public', 'ANADECO, Anabu 2F, Imus City Cavite',
  'Soft launching', 'https://forms.gle/Spf2WHC9z5mauVBC6'
FROM branches b WHERE b.id = 'cavite'
ON CONFLICT (id) DO NOTHING;
