import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set before starting the server.");
}

export const databaseSchema = process.env.PG_SCHEMA?.trim() || null;
if (databaseSchema && !/^[a-z_][a-z0-9_]*$/.test(databaseSchema)) {
  throw new Error("PG_SCHEMA must be a lowercase PostgreSQL identifier.");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: databaseSchema ? `-c search_path=${databaseSchema}` : undefined,
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ssl: process.env.PGSSL === "true"
    ? {
        rejectUnauthorized: true,
        ...(process.env.PGSSL_CA ? { ca: readFileSync(process.env.PGSSL_CA, "utf8") } : {})
      }
    : undefined
});

pool.on("error", error => {
  console.error("Unexpected PostgreSQL pool error:", error);
});
