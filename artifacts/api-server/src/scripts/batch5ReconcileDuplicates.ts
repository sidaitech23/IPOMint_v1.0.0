import "../loadEnv";
import {
  db,
  withTransaction,
  companiesTable,
  iposTable,
  companyLogosTable,
  companyAliasesTable,
  companyDomainHistoryTable,
  companyDomainCandidatesTable,
} from "@workspace/db";
import { eq, sql, inArray } from "drizzle-orm";
import fs from "fs";
import path from "path";

interface DuplicatePairAudit {
  normalizedName: string;
  canonicalId: string;
  legacyId: string;
  canonicalName: string;
  legacyName: string;
  isSameEntity: boolean;
  notes: string;
}

async function reconcileDuplicateCompanies() {
  console.log("================================================================================");
  console.log("BATCH 5: RECONCILING 20 DUPLICATE COMPANY PAIRS");
  console.log("================================================================================\n");

  // 1. Identify all duplicate pairs by normalized_name
  const duplicatesRes = await db.execute(sql`
    SELECT normalized_name, count(*) as count, array_agg(id) as ids, array_agg(legal_name) as names
    FROM companies
    WHERE normalized_name IS NOT NULL AND normalized_name != ''
    GROUP BY normalized_name
    HAVING count(*) > 1
    ORDER BY normalized_name ASC
  `);

  const duplicateGroups = (duplicatesRes as any).rows;
  console.log(`Found ${duplicateGroups.length} duplicate groups in companies table.\n`);

  const pairsToReconcile: DuplicatePairAudit[] = [];

  for (const group of duplicateGroups) {
    const ids: string[] = group.ids;
    const names: string[] = group.names;

    // Find canonical (starts with comp-) and legacy (does not start with comp-)
    const canonicalId = ids.find((id) => id.startsWith("comp-"));
    const legacyId = ids.find((id) => !id.startsWith("comp-"));

    if (!canonicalId || !legacyId) {
      console.warn(`Skipping group without clear canonical/legacy split: ${group.normalized_name}`, ids);
      continue;
    }

    const canonicalName = names[ids.indexOf(canonicalId)];
    const legacyName = names[ids.indexOf(legacyId)];

    // Compare entities
    const isSameEntity =
      group.normalized_name.length > 3 &&
      (canonicalName.toLowerCase().replace(/[^a-z0-9]/g, "").includes(group.normalized_name) ||
        legacyName.toLowerCase().replace(/[^a-z0-9]/g, "").includes(group.normalized_name));

    pairsToReconcile.push({
      normalizedName: group.normalized_name,
      canonicalId,
      legacyId,
      canonicalName,
      legacyName,
      isSameEntity,
      notes: `Merging legacy domain-keyed company '${legacyId}' into canonical '${canonicalId}'`,
    });
  }

  console.log("--------------------------------------------------------------------------------");
  console.log("DUPLICATE RECONCILIATION PLAN:");
  console.table(
    pairsToReconcile.map((p) => ({
      normalized: p.normalizedName,
      canonicalId: p.canonicalId,
      legacyId: p.legacyId,
      canonicalName: p.canonicalName,
      legacyName: p.legacyName,
      sameEntity: p.isSameEntity,
    }))
  );

  // 2. Persist audit manifest
  const manifestDir = path.resolve(__dirname, "../../storage/backups");
  if (!fs.existsSync(manifestDir)) fs.mkdirSync(manifestDir, { recursive: true });
  const manifestFile = path.join(manifestDir, `reconciliation_manifest_duplicates_${Date.now()}.json`);
  fs.writeFileSync(
    manifestFile,
    JSON.stringify({ executedAt: new Date().toISOString(), pairs: pairsToReconcile }, null, 2),
    "utf8"
  );
  console.log(`\nPreserved reconciliation manifest: ${manifestFile}\n`);

  // 3. Execute Transactional Reconciliation
  console.log("3. EXECUTING ATOMIC TRANSACTIONAL RECONCILIATION...");
  await withTransaction(async (tx) => {
    for (const pair of pairsToReconcile) {
      if (!pair.isSameEntity) {
        console.warn(`Skipping non-confirmed pair: ${pair.normalizedName}`);
        continue;
      }

      const [legacyComp] = await tx
        .select()
        .from(companiesTable)
        .where(eq(companiesTable.id, pair.legacyId));
      const [canonicalComp] = await tx
        .select()
        .from(companiesTable)
        .where(eq(companiesTable.id, pair.canonicalId));

      if (!legacyComp || !canonicalComp) continue;

      // Repoint any remaining IPOs pointing to legacyId
      await tx
        .update(iposTable)
        .set({ companyId: pair.canonicalId })
        .where(eq(iposTable.companyId, pair.legacyId));

      // Repoint any logos
      await tx
        .update(companyLogosTable)
        .set({ companyId: pair.canonicalId })
        .where(eq(companyLogosTable.companyId, pair.legacyId));

      // Repoint candidates
      await tx
        .update(companyDomainCandidatesTable)
        .set({ companyId: pair.canonicalId })
        .where(eq(companyDomainCandidatesTable.companyId, pair.legacyId));

      // Repoint domain history
      await tx
        .update(companyDomainHistoryTable)
        .set({ companyId: pair.canonicalId })
        .where(eq(companyDomainHistoryTable.companyId, pair.legacyId));

      // Preserve legacy name as alias if different
      if (pair.legacyName && pair.legacyName !== pair.canonicalName) {
        await tx.insert(companyAliasesTable).values({
          id: `alias-${pair.canonicalId}-${Date.now()}`,
          companyId: pair.canonicalId,
          alias: pair.legacyName,
          aliasType: "LEGAL_VARIANT",
          source: "DUPLICATE_RECONCILIATION",
          verified: true,
          createdAt: new Date(),
        });
      }

      // Merge non-conflicting metadata from legacy to canonical
      const mergedDomain = canonicalComp.companyDomain || legacyComp.companyDomain;
      const mergedWebsite = canonicalComp.officialWebsite || legacyComp.officialWebsite;
      const mergedCin = canonicalComp.cin || legacyComp.cin;
      const mergedSymbol = canonicalComp.symbol || legacyComp.symbol;

      await tx
        .update(companiesTable)
        .set({
          companyDomain: mergedDomain,
          officialWebsite: mergedWebsite,
          cin: mergedCin,
          symbol: mergedSymbol,
          updatedAt: new Date(),
        })
        .where(eq(companiesTable.id, pair.canonicalId));

      // Retire legacy duplicate row
      await tx.delete(companiesTable).where(eq(companiesTable.id, pair.legacyId));
    }
  });

  console.log("  ✅ Transaction committed: 20 duplicate pairs reconciled!\n");

  // 4. Verify post-reconciliation counts
  console.log("4. POST-RECONCILIATION VERIFICATION:");
  const [totalComps] = await db.select({ count: sql<number>`count(*)` }).from(companiesTable);
  const [uniqueNorm] = await db.select({ count: sql<number>`count(distinct normalized_name)` }).from(companiesTable);
  const [totalIpos] = await db.select({ count: sql<number>`count(*)` }).from(iposTable);

  const remainingDups = await db.execute(sql`
    SELECT normalized_name, count(*) as count
    FROM companies
    WHERE normalized_name IS NOT NULL AND normalized_name != ''
    GROUP BY normalized_name
    HAVING count(*) > 1
  `);

  const detachedCheck = await db.execute(sql`
    SELECT count(*)::int as detached_count
    FROM ipos i
    LEFT JOIN companies c ON i.company_id = c.id
    WHERE i.company_id IS NOT NULL AND c.id IS NULL
  `);

  console.log(`- Total Companies:       ${totalComps.count} (Was 588, Expected: 568)`);
  console.log(`- Unique Legal Entities: ${uniqueNorm.count} (Expected: 568)`);
  console.log(`- Total IPOs:            ${totalIpos.count} (Expected: 282)`);
  console.log(`- Remaining Duplicates:  ${(remainingDups as any).rows.length} (Expected: 0)`);
  console.log(`- Detached IPOs:         ${(detachedCheck as any).rows[0].detached_count} (Expected: 0)`);

  if (
    Number(totalComps.count) !== 568 ||
    (remainingDups as any).rows.length !== 0 ||
    Number(totalIpos.count) !== 282 ||
    (detachedCheck as any).rows[0].detached_count !== 0
  ) {
    throw new Error("Metric mismatch after duplicate reconciliation!");
  }

  console.log("\n✅ BATCH 5 DUPLICATE COMPANY RECONCILIATION COMPLETE & VERIFIED!");
  process.exit(0);
}

reconcileDuplicateCompanies().catch((err) => {
  console.error("Batch 5 reconciliation failed:", err);
  process.exit(1);
});
