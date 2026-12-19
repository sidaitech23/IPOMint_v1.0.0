import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function catalogDb() {
  console.log("=== NEON POSTGRESQL CATALOG AUDIT ===");

  // 1. Table Row Counts
  const tables = [
    "ipos", "companies", "company_logos", "subscriptions", "ipo_subscription_history",
    "ipo_subscription_categories", "ipo_gmp_history", "ipo_financials", "ipo_documents",
    "ipo_reservations", "news", "listings", "users", "user_activity", "user_watchlist",
    "otp_codes", "sync_logs", "job_locks", "company_domain_history", "company_domain_candidates",
    "ipo_source_data"
  ];

  console.log("\n1. Table Row Counts:");
  const counts: Record<string, number> = {};
  for (const t of tables) {
    try {
      const res: any = await db.execute(sql.raw(`SELECT count(*)::int as c FROM "${t}"`));
      counts[t] = res.rows ? res.rows[0].c : res[0].c;
    } catch (e: any) {
      counts[t] = -1; // table missing or error
    }
  }
  console.table(counts);

  // 2. Indexes in PostgreSQL
  console.log("\n2. Indexes in Database:");
  try {
    const idxRes: any = await db.execute(sql`
      SELECT tablename, indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
      ORDER BY tablename, indexname;
    `);
    const idxRows = idxRes.rows || idxRes;
    console.log(`Total public indexes: ${idxRows.length}`);
    idxRows.slice(0, 25).forEach((r: any) => console.log(`   - [${r.tablename}] ${r.indexname}`));
  } catch (err: any) {
    console.log("Failed to query indexes:", err.message);
  }

  // 3. Foreign Keys in PostgreSQL
  console.log("\n3. Foreign Key Constraints:");
  try {
    const fkRes: any = await db.execute(sql`
      SELECT tc.table_name, kcu.column_name, ccu.table_name AS foreign_table_name, ccu.column_name AS foreign_column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage AS ccu ON ccu.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public';
    `);
    const fkRows = fkRes.rows || fkRes;
    console.log(`Total Foreign Keys: ${fkRows.length}`);
    fkRows.forEach((r: any) => console.log(`   - ${r.table_name}.${r.column_name} -> ${r.foreign_table_name}.${r.foreign_column_name}`));
  } catch (err: any) {
    console.log("Failed to query foreign keys:", err.message);
  }

  process.exit(0);
}

catalogDb().catch(e => {
  console.error("Catalog error:", e);
  process.exit(1);
});
