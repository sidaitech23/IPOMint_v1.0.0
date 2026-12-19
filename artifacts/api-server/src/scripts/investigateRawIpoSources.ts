import "../loadEnv";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

export async function checkRawSources() {
  console.log("========================================================");
  console.log("DIAGNOSING RAW IPO SOURCE DATA IN NEON POSTGRESQL");
  console.log("========================================================\n");

  const sourceDataCols = await db.execute(sql`
    SELECT column_name 
    FROM information_schema.columns 
    WHERE table_name = 'ipo_source_data';
  `);
  console.log("ipo_source_data columns:", sourceDataCols.rows.map(r => r.column_name));

  const snapshotsCols = await db.execute(sql`
    SELECT column_name 
    FROM information_schema.columns 
    WHERE table_name = 'ipo_source_snapshots';
  `);
  console.log("ipo_source_snapshots columns:", snapshotsCols.rows.map(r => r.column_name));

  const fieldNames = await db.execute(sql`
    SELECT field_name, COUNT(*)::int as count 
    FROM ipo_source_data 
    GROUP BY field_name 
    ORDER BY count DESC 
    LIMIT 20;
  `);
  console.log("\nTop field_names in ipo_source_data:");
  console.table(fieldNames.rows);

  const rhpFieldRows = await db.execute(sql`
    SELECT ipo_id, source, field_name, field_value 
    FROM ipo_source_data 
    WHERE LOWER(field_name) LIKE '%rhp%' OR LOWER(field_name) LIKE '%doc%' OR LOWER(field_name) LIKE '%url%' OR LOWER(field_name) LIKE '%web%'
    LIMIT 20;
  `);
  console.log("\nSample RHP / Website / Document field values in ipo_source_data:");
  console.table(rhpFieldRows.rows);

  const snapshotRows = await db.execute(sql`
    SELECT ipo_id, provider, data_type, request_url, parsed_payload 
    FROM ipo_source_snapshots 
    LIMIT 10;
  `);
  console.log("\nSample ipo_source_snapshots:");
  console.table(snapshotRows.rows.map(r => ({
    ipo_id: r.ipo_id,
    provider: r.provider,
    data_type: r.data_type,
    request_url: r.request_url,
    payload_preview: String(r.parsed_payload).substring(0, 100)
  })));
}

if (process.env.IS_SCRIPT === "true") {
  checkRawSources()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
