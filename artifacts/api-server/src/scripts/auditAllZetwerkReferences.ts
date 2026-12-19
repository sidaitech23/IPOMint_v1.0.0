import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function main() {
  console.log("=== CHECKING ALL TABLES FOR ZETWERK REFERENCES ===");

  // Find all tables in public schema with ipo_id column or text columns
  const tablesWithIpoId = await db.execute(sql`
    SELECT table_name, column_name 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND (column_name = 'ipo_id' OR column_name = 'id')
  `);

  for (const row of tablesWithIpoId.rows as any[]) {
    const tbl = row.table_name;
    const col = row.column_name;
    try {
      const q = await db.execute(sql.raw(`SELECT count(*) as cnt FROM "${tbl}" WHERE "${col}" LIKE '%zetwerk%'`));
      const cnt = Number((q.rows[0] as any).cnt);
      if (cnt > 0) {
        console.log(`Table "${tbl}"."${col}": ${cnt} rows matching '%zetwerk%'`);
        const sample = await db.execute(sql.raw(`SELECT * FROM "${tbl}" WHERE "${col}" LIKE '%zetwerk%'`));
        console.log(`  Sample:`, sample.rows);
      }
    } catch (e: any) {
      // ignore
    }
  }
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
