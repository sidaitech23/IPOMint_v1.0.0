import "../loadEnv";
import { db } from "@db";
import { iposTable, companiesTable, companyLogosTable } from "@db/schema";
import { eq, or, ilike, sql } from "drizzle-orm";
import { logger } from "../lib/logger";

const FORBIDDEN_COMPANY_NAMES = [
  "NSE",
  "BSE",
  "SEBI",
  "MAINBOARD",
  "SME",
  "IPO",
  "EXCHANGE",
  "NULL",
  "UNKNOWN",
  "N/A",
];

export async function auditAndCleanContaminatedIpos() {
  console.log("=============================================================");
  console.log("STARTING IPO DATA CONTAMINATION AUDIT & CLEANUP");
  console.log("=============================================================\n");

  const allIpos = await db.query.iposTable.findMany();
  const allCompanies = await db.query.companiesTable.findMany();

  console.log(`Auditing ${allIpos.length} IPO records and ${allCompanies.length} company records...`);

  let removedFakeRows = 0;
  let repairedHostnames = 0;
  let repairedCompanyLinks = 0;

  // 1. Purge exchange / provider name contamination (e.g. name = "NSE", "BSE")
  for (const ipo of allIpos) {
    const normName = (ipo.companyName || "").trim().toUpperCase();
    if (FORBIDDEN_COMPANY_NAMES.includes(normName)) {
      console.log(`[CONTAMINATION DETECTED] Removing fake IPO record ID: ${ipo.id}, name: "${ipo.companyName}"`);
      await db.delete(iposTable).where(eq(iposTable.id, ipo.id));
      removedFakeRows++;
    }
  }

  // 2. Repair hostname-like company names (e.g. BCCLWEB.IN, MOTHERNUTRIFOODS.COM)
  for (const comp of allCompanies) {
    const rawLegal = (comp.legalName || "").trim();
    const rawDisplay = (comp.displayName || "").trim();
    const isHostnameSuspect = 
      /\.(com|in|io|co\.in|org|net)$/i.test(rawLegal) ||
      /\.(com|in|io|co\.in|org|net)$/i.test(rawDisplay) ||
      /^(MOTHERNUTRIFOODS|BCCLWEB|DACHEPALLI|RIDDHIDISPLAY|LOGICIEL|JAYESHLOGISTICS|VALPLASTECH|ASHWINIMOVERS|SUBAHOTELS|OMPOWERTRANSMISSION)$/i.test(rawDisplay);

    if (isHostnameSuspect) {
      console.log(`[HOSTNAME NAME SUSPECT] Company ID ${comp.id} has legalName "${rawLegal}", displayName "${rawDisplay}"`);
      const targetStr = rawLegal.includes(".") ? rawLegal : rawDisplay.includes(".") ? rawDisplay : comp.id;

      const cleanName = targetStr
        .replace(/\.(com|in|io|co\.in|org|net)$/i, "")
        .split(/[-_]+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ") + " Limited";

      console.log(` -> Repairing company name to "${cleanName}"`);
      await db
        .update(companiesTable)
        .set({
          legalName: cleanName,
          displayName: cleanName,
          companyDomain: comp.domainVerified ? comp.companyDomain : null,
          updatedAt: new Date(),
        })
        .where(eq(companiesTable.id, comp.id));

      repairedHostnames++;
    }
  }

  // 3. Audit company linking
  for (const ipo of allIpos) {
    if (!ipo.companyId) {
      // Find matching company by legal name or create clean link
      const match = allCompanies.find(
        (c) => (c.displayName || c.legalName).toLowerCase() === ipo.companyName.toLowerCase() || c.legalName?.toLowerCase() === ipo.companyName.toLowerCase()
      );
      if (match) {
        console.log(`[LINK REPAIRED] Linking IPO ${ipo.id} to company ${match.id}`);
        await db.update(iposTable).set({ companyId: match.id }).where(eq(iposTable.id, ipo.id));
        repairedCompanyLinks++;
      }
    }
  }

  console.log("\n=============================================================");
  console.log("CONTAMINATION AUDIT SUMMARY");
  console.log("=============================================================");
  console.log(`Fake Provider/Exchange Rows Purged: ${removedFakeRows}`);
  console.log(`Hostname Company Names Repaired:    ${repairedHostnames}`);
  console.log(`IPO->Company Links Repaired:       ${repairedCompanyLinks}`);
  console.log("=============================================================\n");
}

if (process.argv[1]?.includes("auditAndCleanContaminatedIpos")) {
  auditAndCleanContaminatedIpos()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Audit failed:", err);
      process.exit(1);
    });
}
