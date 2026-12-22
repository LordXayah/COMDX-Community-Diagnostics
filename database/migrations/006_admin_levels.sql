ALTER TABLE users
  ADD COLUMN IF NOT EXISTS admin_level text
  CHECK (admin_level IS NULL OR admin_level IN ('main', 'secondary'));

UPDATE users
SET admin_level = 'main'
WHERE role = 'admin' AND admin_level IS NULL;

CREATE INDEX IF NOT EXISTS users_admin_level_branch_idx
  ON users(admin_level, branch_id)
  WHERE role = 'admin';
