-- The archive functions name every table with its schema, so they need no search path of their own.
ALTER FUNCTION archive_deleted_row() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION archive_removed_package() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION archive_removed_items() SET search_path = pg_catalog, pg_temp;
