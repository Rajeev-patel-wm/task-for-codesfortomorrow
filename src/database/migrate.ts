import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool, closePool } from "./pool.js";

async function migrate(): Promise<void> {
  const migrationsDirectory = path.dirname(fileURLToPath(import.meta.url));
  const files = (await readdir(path.join(migrationsDirectory, "migrations"))).filter((file) => file.endsWith(".sql")).sort();
  const pool = getPool();
  await pool.query("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
  for (const file of files) {
    const applied = await pool.query<{ name: string }>("SELECT name FROM schema_migrations WHERE name = $1", [file]);
    if (applied.rowCount) continue;
    const sql = await readFile(path.join(migrationsDirectory, "migrations", file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(name) VALUES($1)", [file]);
      await client.query("COMMIT");
      console.info(`Applied migration: ${file}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  console.info("Database migrations are up to date.");
}

void migrate().finally(closePool);
