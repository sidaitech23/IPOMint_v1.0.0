import "../loadEnv";
import { db, companyLogosTable, ipoGmpHistoryTable, iposTable } from "@workspace/db";
import { sql } from "drizzle-orm";

async function debug() {
  console.log("=== DEBUG TEST 13 & 18 ===");

  // Test 13: Orphaned GMP
  const orphaned = await db.execute(sql`
    SELECT g.id, g.ipo_id, g.source, g.recorded_at 
    FROM ipo_gmp_history g 
    LEFT JOIN ipos i ON g.ipo_id = i.id 
    WHERE i.id IS NULL
    LIMIT 10;
  `);
  console.log("Orphaned GMP rows:", orphaned.rows || orphaned);

  // Test 18: Logo columns
  const sampleLogo = await db.execute(sql`SELECT * FROM company_logos LIMIT 2`);
  console.log("Sample logo rows:", sampleLogo.rows || sampleLogo);

  process.exit(0);
}

debug().catch(console.error);
