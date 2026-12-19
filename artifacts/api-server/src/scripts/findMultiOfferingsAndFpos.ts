import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { sql } from "drizzle-orm";

async function main() {
  const fpos = await db.execute(sql`
    SELECT id, name, type, status, open_date, close_date, source 
    FROM ipos 
    WHERE name ILIKE '%fpo%' OR name ILIKE '%rights%' OR name ILIKE '%re-issue%' OR id ILIKE '%fpo%'
  `);
  console.log("FPO / Follow-on Offerings in DB:");
  console.table(fpos.rows || fpos);

  // Check issuers that share similar names
  const similar = await db.execute(sql`
    SELECT a.id as id1, a.name as name1, b.id as id2, b.name as name2, a.status as status1, b.status as status2
    FROM ipos a
    JOIN ipos b ON a.id < b.id AND (
      lower(regexp_replace(a.name, '[^a-zA-Z0-9]', '', 'g')) = lower(regexp_replace(b.name, '[^a-zA-Z0-9]', '', 'g'))
      OR (
        length(a.name) > 8 AND lower(b.name) LIKE '%' || lower(substr(a.name, 1, 8)) || '%'
        AND abs(length(a.name) - length(b.name)) > 3
      )
    )
    LIMIT 20;
  `);
  console.log("\nSimilar / Related Issuer Offerings in DB:");
  console.table(similar.rows || similar);

  process.exit(0);
}

main().catch(console.error);
