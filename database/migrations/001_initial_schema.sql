CREATE TABLE IF NOT EXISTS branches (
  id text PRIMARY KEY,
  name text NOT NULL,
  address text NOT NULL,
  hours text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS packages (
  id text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL,
  badge text NOT NULL DEFAULT '',
  badge_color text NOT NULL DEFAULT '',
  regular_price numeric(12, 2) NOT NULL CHECK (regular_price >= 0),
  subscriber_discount_pct integer NOT NULL DEFAULT 0 CHECK (subscriber_discount_pct BETWEEN 0 AND 100),
  billing text NOT NULL DEFAULT '',
  subscribers_count integer NOT NULL DEFAULT 0 CHECK (subscribers_count >= 0),
  description text NOT NULL DEFAULT '',
  inclusions jsonb NOT NULL DEFAULT '[]'::jsonb,
  highlight boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS branch_packages (
  branch_id text NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  package_id text NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  PRIMARY KEY (branch_id, package_id)
);

CREATE TABLE IF NOT EXISTS services (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  details text NOT NULL DEFAULT '',
  price numeric(12, 2) NOT NULL CHECK (price >= 0),
  icon text NOT NULL DEFAULT 'stethoscope',
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS services_branch_active_idx ON services(branch_id, active);

CREATE TABLE IF NOT EXISTS medicines (
  id text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL DEFAULT '',
  points_cost integer NOT NULL CHECK (points_cost >= 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  exclusivity text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'pill',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS branch_medicines (
  branch_id text NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  medicine_id text NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  PRIMARY KEY (branch_id, medicine_id)
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  name text NOT NULL,
  age integer CHECK (age IS NULL OR age BETWEEN 0 AND 125),
  phone text NOT NULL DEFAULT '',
  role text NOT NULL CHECK (role IN ('user', 'staff', 'admin')),
  branch_id text REFERENCES branches(id),
  preferred_language text NOT NULL DEFAULT 'en',
  referral_code text NOT NULL UNIQUE,
  referred_by_user_id uuid REFERENCES users(id),
  is_subscribed boolean NOT NULL DEFAULT false,
  package_id text REFERENCES packages(id),
  package_name text NOT NULL DEFAULT 'Not Subscribed',
  first_subscribed_at timestamptz,
  first_subscription_branch_id text REFERENCES branches(id),
  subscription_expires_at timestamptz,
  renewal_count integer NOT NULL DEFAULT 0 CHECK (renewal_count >= 0),
  points integer NOT NULL DEFAULT 0 CHECK (points >= 0),
  status text NOT NULL DEFAULT 'Active',
  health_profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  joined_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS users_branch_joined_idx ON users(branch_id, joined_at);
CREATE INDEX IF NOT EXISTS users_role_subscribed_idx ON users(role, is_subscribed);

CREATE TABLE IF NOT EXISTS user_state (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id text NOT NULL REFERENCES branches(id),
  package_id text NOT NULL REFERENCES packages(id),
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  member_id text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cancelled')),
  started_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, started_at)
);

CREATE INDEX IF NOT EXISTS subscriptions_branch_started_idx ON subscriptions(branch_id, started_at);
CREATE INDEX IF NOT EXISTS subscriptions_user_status_idx ON subscriptions(user_id, status);

CREATE TABLE IF NOT EXISTS renewals (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id text NOT NULL REFERENCES branches(id),
  package_id text NOT NULL REFERENCES packages(id),
  expired_at timestamptz NOT NULL,
  renewed_at timestamptz NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (renewed_at > expired_at)
);

CREATE INDEX IF NOT EXISTS renewals_branch_date_idx ON renewals(branch_id, renewed_at);

CREATE TABLE IF NOT EXISTS appointments (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id text NOT NULL REFERENCES branches(id),
  service_id text,
  service_name text NOT NULL,
  scheduled_at timestamptz NOT NULL,
  fee numeric(12, 2) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  status text NOT NULL DEFAULT 'Requested',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS appointments_branch_date_idx ON appointments(branch_id, scheduled_at);

CREATE TABLE IF NOT EXISTS referrals (
  id uuid PRIMARY KEY,
  referrer_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  referred_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS referrals_referrer_date_idx ON referrals(referrer_user_id, created_at);

CREATE TABLE IF NOT EXISTS transactions (
  reference text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id text NOT NULL REFERENCES branches(id),
  package_id text REFERENCES packages(id),
  item text NOT NULL,
  method text NOT NULL DEFAULT '',
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  status text NOT NULL DEFAULT 'Paid',
  created_at timestamptz NOT NULL DEFAULT now(),
  data jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS transactions_branch_date_idx ON transactions(branch_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id text PRIMARY KEY,
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  recipient_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  audience text NOT NULL DEFAULT 'All Users',
  title text NOT NULL,
  message text NOT NULL,
  attachment jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_recipient_date_idx ON notifications(recipient_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS redemption_claims (
  claim_code text PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  branch_id text REFERENCES branches(id),
  status text NOT NULL DEFAULT 'Pending',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS state_snapshots (
  snapshot_key text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  branch_id text REFERENCES branches(id),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_events_branch_date_idx ON audit_events(branch_id, created_at);
