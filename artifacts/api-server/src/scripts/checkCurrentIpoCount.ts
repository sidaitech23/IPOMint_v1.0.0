import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

async function main() {
  const countRes: any = await db.execute(sql`SELECT count(*)::int as c FROM ipos`);
  const statusRes: any = await db.execute(sql`SELECT status, count(*)::int as c FROM ipos GROUP BY status`);
  console.log("Current total IPOs in DB:", countRes.rows ? countRes.rows[0].c : countRes[0].c);
  console.log("IPOs by status:", statusRes.rows || statusRes);
  process.exit(0);
}

main();
