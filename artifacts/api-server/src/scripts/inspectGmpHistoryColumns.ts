import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function inspectGmpColumns() {
  const res = await db.execute(sql`
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'ipo_gmp_history'
    ORDER BY ordinal_position;
  `);
  console.log("Columns in ipo_gmp_history:");
  console.table(res.rows || res);
}

inspectGmpColumns().catch(console.error);
