import { Pool } from "pg";
import { requireDatabaseUrl } from "../config/env.js";

let pool: Pool | undefined;

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({ connectionString: requireDatabaseUrl(), max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
