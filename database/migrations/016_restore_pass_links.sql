-- Admin saves were removing every branch's passes (state-service.js syncBranchCatalog). Put them back.
INSERT INTO branch_packages (branch_id, package_id)
SELECT branches.id, packages.id
FROM branches CROSS JOIN packages
WHERE packages.id IN ('pkg-annual-999', 'pkg-premium-4999')
ON CONFLICT DO NOTHING;

-- An admin page opened while the passes were missing must reload before it can save again.
UPDATE state_snapshots SET updated_at = now() WHERE snapshot_key = 'admin';
