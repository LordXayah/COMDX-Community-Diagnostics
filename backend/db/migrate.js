import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { databaseSchema, pool } from "./pool.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsDirectory = path.resolve(currentDirectory, "../../database/migrations");
const client = await pool.connect();

try {
  if (databaseSchema) {
    const schemaIdentifier = `"${databaseSchema}"`;
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${schemaIdentifier}`);
    await client.query(`SET search_path TO ${schemaIdentifier}`);
  }

  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const files = (await fs.readdir(migrationsDirectory))
    .filter(file => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const alreadyApplied = await client.query(
      "SELECT 1 FROM schema_migrations WHERE migration_name = $1",
      [file]
    );
    if (alreadyApplied.rowCount) continue;

    await client.query("BEGIN");
    try {
      const sql = await fs.readFile(path.join(migrationsDirectory, file), "utf8");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (migration_name) VALUES ($1)", [file]);
      await client.query("COMMIT");
      console.log(`Applied migration: ${file}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} finally {
  client.release();
  await pool.end();
}
