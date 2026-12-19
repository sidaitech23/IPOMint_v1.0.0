import "../loadEnv";
import { db, companiesTable, ipoGmpHistoryTable, ipoSourceDataTable, rawSourcePayloadTable } from "@workspace/db";
import { eq, or, sql } from "drizzle-orm";

async function main() {
  const targetSlugs = [
    "sme-sattva-engineering",
    "sme-globtier-infotech",
    "sme-nis-management",
    "sme-anondita-medicare",
    "sme-shivashrit-foods",
    "sme-classic-electrodes",
    "sme-arc-insulation"
  ];

  console.log("=== CHECKING INTERNAL DB AUDIT TRAILS FOR 7 HISTORICAL SMES ===");

  for (const slug of targetSlugs) {
    console.log(`\n--------------------------------------------------`);
    console.log(`SLUG: ${slug}`);
    console.log(`--------------------------------------------------`);

    // 1. Check companies table
    const compSlug = "comp-" + slug.replace(/^sme-/, "");
    const compRows = await db.select().from(companiesTable).where(
      sql`${companiesTable.id} LIKE ${'%' + slug.replace(/^sme-/, '') + '%'}`
    );
    console.log("Companies Table Match:", compRows);

    // 2. Check GMP history rows
    const gmpRows = await db.select().from(ipoGmpHistoryTable).where(
      eq(ipoGmpHistoryTable.ipoId, slug)
    );
    console.log("GMP History Rows:", gmpRows);

    // 3. Check ipo_source_data
    const srcRows = await db.select().from(ipoSourceDataTable).where(
      eq(ipoSourceDataTable.ipoId, slug)
    );
    console.log("IPO Source Data Rows:", srcRows);
  }
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
