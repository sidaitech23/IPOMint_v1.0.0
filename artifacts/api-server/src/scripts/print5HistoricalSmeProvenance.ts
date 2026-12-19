import "../loadEnv";
import { db, ipoSourceDataTable } from "@workspace/db";
import { inArray } from "drizzle-orm";

async function main() {
  const slugs = [
    "sme-sattva-engineering",
    "sme-globtier-infotech",
    "sme-nis-management",
    "sme-anondita-medicare",
    "sme-shivashrit-foods"
  ];

  const rows = await db.select().from(ipoSourceDataTable).where(inArray(ipoSourceDataTable.ipoId, slugs));
  
  for (const slug of slugs) {
    const slugRows = rows.filter(r => r.ipoId === slug);
    console.log(`\n=== PROVENANCE FOR ${slug} (${slugRows.length} fields) ===`);
    const mapped: Record<string, any> = {};
    for (const r of slugRows) {
      mapped[r.fieldName] = r.fieldValue;
    }
    console.log(JSON.stringify(mapped, null, 2));
  }
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
