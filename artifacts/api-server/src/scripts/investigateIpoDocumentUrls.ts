import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { sql } from "drizzle-orm";

export async function checkDocUrls() {
  console.log("========================================================");
  console.log("INVESTIGATING RHP / DRHP URL AVAILABILITY IN IPOS TABLE");
  console.log("========================================================\n");

  const ipoCols = await db.execute(sql`
    SELECT column_name 
    FROM information_schema.columns 
    WHERE table_name = 'ipos';
  `);
  console.log("IPOS table columns:", ipoCols.rows.map(r => r.column_name));

  const totalIpos = await db.execute(sql`SELECT COUNT(*)::int as count FROM ipos;`);
  console.log(`Total IPOs in DB: ${totalIpos.rows[0].count}`);

  const gatedWithComp = await db.execute(sql`
    SELECT 
      COUNT(*)::int as total_gated,
      COUNT(i.id)::int as gated_with_ipo_record
    FROM companies c
    LEFT JOIN ipos i ON i.company_id = c.id
    WHERE c.domain_verified = false OR c.domain_confidence < 85 OR c.company_domain IS NULL;
  `);
  console.table(gatedWithComp.rows);
}

if (process.env.IS_SCRIPT === "true") {
  checkDocUrls()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
