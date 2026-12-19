import { drizzle } from "drizzle-orm/neon-http";
import { neon, neonConfig } from "@neondatabase/serverless";
import { Pool } from "pg";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import * as schema from "./schema/index";

if (typeof globalThis.fetch !== "function") {
  try {
    const fetchPolyfill = require("node-fetch");
    (globalThis as any).fetch = fetchPolyfill;
    (global as any).fetch = fetchPolyfill;
    neonConfig.fetchFunction = fetchPolyfill;
  } catch (e) {
    try {
      const undici = require("undici");
      (globalThis as any).fetch = undici.fetch;
      (global as any).fetch = undici.fetch;
      neonConfig.fetchFunction = undici.fetch;
    } catch (e2) {}
  }
}

const dbUrl = process.env.DATABASE_URL;

if (!dbUrl) {
  throw new Error(
    "DATABASE_URL is not set. Add it to your .env file.\n" +
    "Get it from: neon.tech → your project → Connect"
  );
}

// 1. Stateless HTTP Drizzle instance (for read-heavy serverless routes)
const sql = neon(dbUrl);
export const db = drizzle(sql, { schema });

// 2. Transaction-capable PostgreSQL connection pool (for multi-table atomic transactions)
const isSsl = dbUrl.includes("sslmode=require") || dbUrl.includes("neon.tech");
let pgPoolInstance: Pool | null = null;

export function getPgPool(): Pool {
  if (!pgPoolInstance) {
    pgPoolInstance = new Pool({
      connectionString: dbUrl,
      ssl: isSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
    });
  }
  return pgPoolInstance;
}

let txDbInstance: any = null;

export function getTxDb() {
  if (!txDbInstance) {
    txDbInstance = drizzlePg(getPgPool(), { schema });
  }
  return txDbInstance;
}

export const txDb = getTxDb();

export async function withTransaction<T>(
  callback: (tx: any) => Promise<T>
): Promise<T> {
  const client = getTxDb();
  return client.transaction(callback);
}

export * from "./schema/index";