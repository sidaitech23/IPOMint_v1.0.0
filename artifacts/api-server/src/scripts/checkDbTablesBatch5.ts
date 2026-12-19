import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function checkTables() {
  const res = await db.execute(sql`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    ORDER BY table_name;
  `);
  console.log("Existing tables in DB:");
  const tables = (res.rows || res).map((r: any) => r.table_name);
  console.log(tables.join(", "));
}

checkTables().catch(console.error);
