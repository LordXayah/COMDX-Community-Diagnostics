-- Every branch sells both Health Care Passes. Without these rows a subscription payment is refused.
INSERT INTO branch_packages (branch_id, package_id)
SELECT branches.id, packages.id
FROM branches CROSS JOIN packages
WHERE packages.id IN ('pkg-annual-999', 'pkg-premium-4999')
ON CONFLICT DO NOTHING;
