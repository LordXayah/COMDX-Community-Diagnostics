-- Referral points are now paid when the referred person's pass is activated.
-- Referrals that already exist were settled under the old rule, so they are never paid again.
ALTER TABLE referrals ADD COLUMN IF NOT EXISTS points_awarded_at timestamptz;
UPDATE referrals SET points_awarded_at = created_at WHERE points_awarded_at IS NULL;

UPDATE branches SET hours = 'Monday–Friday, 6:00 AM–4:00 PM; Saturday, 6:00 AM–6:00 PM; Sunday, 7:00 AM–11:00 AM'
  WHERE id = 'baguio';

-- Only two subscription packages are offered. The others are kept, but no longer sold at any branch.
DELETE FROM branch_packages WHERE package_id NOT IN ('pkg-annual-999', 'pkg-premium-4999');
UPDATE state_snapshots SET data = jsonb_set(data, '{packageBranches}', (
  SELECT coalesce(jsonb_object_agg(key, CASE WHEN key IN ('pkg-annual-999', 'pkg-premium-4999') THEN value ELSE '[]'::jsonb END), '{}'::jsonb)
  FROM jsonb_each(data->'packageBranches')
)) WHERE jsonb_typeof(data->'packageBranches') = 'object';
