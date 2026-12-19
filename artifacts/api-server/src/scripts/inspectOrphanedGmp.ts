import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { sql } from "drizzle-orm";

async function main() {
  const allGmp = await db.select().from(ipoGmpHistoryTable);
  const allIpos = await db.select({ id: iposTable.id, name: iposTable.name }).from(iposTable);
  const ipoIdSet = new Set(allIpos.map(i => i.id));

  const orphanedGmp = allGmp.filter(g => !ipoIdSet.has(g.ipoId));
  console.log(`Total GMP records: ${allGmp.length}`);
  console.log(`Orphaned GMP records with superseded ipoId: ${orphanedGmp.length}`);
  console.log("=== ORPHANED GMP RECORDS ===");
  console.log(JSON.stringify(orphanedGmp, null, 2));

  console.log("\n=== CANDIDATE MATCHES IN IPOS TABLE ===");
  for (const orphan of orphanedGmp) {
    const cleanId = orphan.ipoId.replace(/^sme-/, "").replace(/-/g, " ");
    const matches = allIpos.filter(i => {
      const iName = i.name.toLowerCase();
      const iId = i.id.toLowerCase();
      return iId.includes(orphan.ipoId) || orphan.ipoId.includes(iId) ||
             iName.includes(cleanId) || cleanId.includes(iName);
    });
    console.log(`Orphan ID: "${orphan.ipoId}" -> Candidates:`, matches.map(m => `(${m.id}: ${m.name})`));
  }
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
