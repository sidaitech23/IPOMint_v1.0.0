import "../loadEnv";
import {
  db,
  withTransaction,
  companiesTable,
  iposTable,
} from "@workspace/db";
import { eq, sql, inArray } from "drizzle-orm";
import fs from "fs";
import path from "path";

interface DetachedAudit {
  ipoId: string;
  ipoName: string;
  currentCompanyId: string;
  targetCanonicalCompanyId: string | null;
  targetCompanyName: string | null;
  matchMethod: string;
  verified: boolean;
}

async function auditAndRepairDetachedIpos() {
  console.log("================================================================================");
  console.log("BATCH 4: AUDIT AND TRANSACTIONAL REPAIR OF DETACHED IPO RELATIONSHIPS");
  console.log("================================================================================\n");

  // 1. Fetch all companies and all IPOs
  const allCompanies = await db.select().from(companiesTable);
  const companyMapById = new Map<string, typeof allCompanies[0]>();
  const companyMapByNormName = new Map<string, typeof allCompanies[0]>();
  const companyMapByCin = new Map<string, typeof allCompanies[0]>();

  for (const c of allCompanies) {
    companyMapById.set(c.id, c);
    if (c.normalizedName) companyMapByNormName.set(c.normalizedName, c);
    if (c.cin) companyMapByCin.set(c.cin, c);
  }

  const allIpos = await db.select().from(iposTable);
  console.log(`Total IPO records audited: ${allIpos.length}`);

  const detachedList: DetachedAudit[] = [];

  for (const ipo of allIpos) {
    const compId = ipo.companyId;
    if (!compId || !companyMapById.has(compId)) {
      // Detached!
      let targetComp: typeof allCompanies[0] | null = null;
      let matchMethod = "NONE";

      // Explicit verified match 1: moneyview
      if (ipo.id === "moneyview") {
        targetComp = companyMapById.get("comp-moneyview") || null;
        matchMethod = "EXPLICIT_VERIFIED_ISSUER_IDENTITY";
      }
      // Explicit verified match 2: sme-acme-india-industries
      else if (ipo.id === "sme-acme-india-industries") {
        targetComp = companyMapById.get("comp-acme-india-industries") || null;
        matchMethod = "EXPLICIT_VERIFIED_ISSUER_IDENTITY";
      }

      // Check deterministic canonical ID
      if (!targetComp) {
        const canonicalId = `comp-${ipo.id.replace(/^sme-/, "")}`;
        if (companyMapById.has(canonicalId)) {
          targetComp = companyMapById.get(canonicalId)!;
          matchMethod = "CANONICAL_ID_MATCH";
        }
      }

      // Check normalized name
      if (!targetComp) {
        const norm = ipo.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (companyMapByNormName.has(norm)) {
          targetComp = companyMapByNormName.get(norm)!;
          matchMethod = "NORMALIZED_LEGAL_NAME_MATCH";
        }
      }

      // Check legacy domain-style ID stripped
      if (!targetComp && compId) {
        const cleanSlug = compId.replace(/\.(com|co\.in|in|co|org|net|io|co\.za)$/i, "").replace(/[^a-z0-9]/g, "");
        if (companyMapByNormName.has(cleanSlug)) {
          targetComp = companyMapByNormName.get(cleanSlug)!;
          matchMethod = "LEGACY_DOMAIN_SLUG_MATCH";
        }
      }

      detachedList.push({
        ipoId: ipo.id,
        ipoName: ipo.name,
        currentCompanyId: compId || "NULL",
        targetCanonicalCompanyId: targetComp?.id || null,
        targetCompanyName: targetComp?.displayName || null,
        matchMethod,
        verified: !!targetComp,
      });
    }
  }

  console.log(`\nIdentified ${detachedList.length} detached IPO records.`);
  console.log("--------------------------------------------------------------------------------");
  console.log("DETACHED IPO AUDIT LIST:");
  console.table(
    detachedList.map((d) => ({
      ipoId: d.ipoId,
      ipoName: d.ipoName,
      oldCompanyId: d.currentCompanyId,
      newCompanyId: d.targetCanonicalCompanyId || "UNRESOLVED",
      method: d.matchMethod,
      verified: d.verified,
    }))
  );

  const resolvable = detachedList.filter((d) => d.verified && d.targetCanonicalCompanyId);
  const unresolvable = detachedList.filter((d) => !d.verified);

  console.log(`\nResolvable with verified canonical companies:   ${resolvable.length}`);
  console.log(`Unresolvable (requiring manual review / create): ${unresolvable.length}\n`);

  if (unresolvable.length > 0) {
    console.warn("Unresolvable IPOs details:", unresolvable);
  }

  // 2. Persist audit manifest
  const manifestDir = path.resolve(__dirname, "../../storage/backups");
  if (!fs.existsSync(manifestDir)) fs.mkdirSync(manifestDir, { recursive: true });
  const manifestFile = path.join(manifestDir, `repair_manifest_ipos_${Date.now()}.json`);
  fs.writeFileSync(manifestFile, JSON.stringify({ executedAt: new Date().toISOString(), resolvable, unresolvable }, null, 2), "utf8");
  console.log(`Preserved repair manifest: ${manifestFile}\n`);

  // 3. Execute Transactional Repair for resolvable IPOs
  console.log("3. EXECUTING TRANSACTIONAL REPAIR FOR VERIFIED DETACHED IPOS...");
  await withTransaction(async (tx) => {
    for (const item of resolvable) {
      await tx
        .update(iposTable)
        .set({
          companyId: item.targetCanonicalCompanyId!,
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, item.ipoId));
    }
  });

  console.log(`  ✅ Transaction committed: ${resolvable.length} IPO relationships repaired!\n`);

  // 4. Verify post-repair counts
  const postAuditIpos = await db.execute(sql`
    SELECT count(*)::int as detached_count
    FROM ipos i
    LEFT JOIN companies c ON i.company_id = c.id
    WHERE i.company_id IS NOT NULL AND c.id IS NULL
  `);

  const remainingDetached = (postAuditIpos.rows[0] as any).detached_count;
  console.log(`4. POST-REPAIR VERIFICATION:`);
  console.log(`- Detached IPO Count Before: ${detachedList.length}`);
  console.log(`- Repaired in Transaction:  ${resolvable.length}`);
  console.log(`- Detached IPO Count After:  ${remainingDetached}`);

  // Confirm Moneyview and Acme India Industries
  const [mv] = await db.select().from(iposTable).where(eq(iposTable.id, "moneyview"));
  const [acme] = await db.select().from(iposTable).where(eq(iposTable.id, "sme-acme-india-industries"));
  console.log(`- Moneyview IPO companyId:     ${mv.companyId} (Expected: comp-moneyview)`);
  console.log(`- Acme India IPO companyId:    ${acme.companyId} (Expected: comp-acme-india-industries)`);

  if (mv.companyId !== "comp-moneyview" || acme.companyId !== "comp-acme-india-industries") {
    throw new Error("Moneyview or Acme India Industries failed to link properly!");
  }

  console.log("\n✅ BATCH 4 IPO RELATIONSHIP REPAIR COMPLETE & VERIFIED!");
  process.exit(0);
}

auditAndRepairDetachedIpos().catch((err) => {
  console.error("Batch 4 repair failed:", err);
  process.exit(1);
});
