import "../loadEnv";
import { db, iposTable, companiesTable } from "@workspace/db";
import { sql, desc, eq, asc } from "drizzle-orm";
import * as fs from "fs";
import * as path from "path";

interface IpoAuditRecord {
  id: string;
  issuer: string;
  exchange: string;
  type: string;
  status: string;
  priceBand: string;
  lotSize: number | null;
  issueSize: string;
  openDate: string;
  closeDate: string;
  allotmentDate: string;
  listingDate: string;
  source: string;
  updatedAt: string;
  companyId: string | null;
  domainVerified: boolean;
  categoryTimeline: "LIVE" | "UPCOMING" | "CLOSED" | "LISTED" | "DATES_TBA";
  validation: "VALID_HISTORICAL" | "VALID_ACTIVE" | "VALID_UPCOMING" | "NEEDS_ATTENTION";
  dataIssues: string[];
}

async function runComprehensiveAudit() {
  console.log("=== EXECUTING COMPLETE AUDIT OF ALL IPOS IN NEON DB ===");

  const allIpos = await db
    .select()
    .from(iposTable)
    .orderBy(asc(iposTable.name));

  console.log(`Total IPO records retrieved from database: ${allIpos.length}`);

  const allCompanies = await db.select().from(companiesTable);
  const companyById = new Map<string, any>();
  const companyByName = new Map<string, any>();
  for (const c of allCompanies) {
    if (c.id) companyById.set(c.id, c);
    if (c.name) companyByName.set(c.name.toLowerCase().trim(), c);
  }

  // Detect multiple offerings for same issuer
  const issuerCount = new Map<string, number>();
  for (const ipo of allIpos) {
    const clean = (ipo.name || "").toLowerCase().replace(/\b(sme|fpo|ipo|limited|ltd|pvt)\b/gi, "").trim();
    issuerCount.set(clean, (issuerCount.get(clean) || 0) + 1);
  }

  const auditRecords: IpoAuditRecord[] = [];
  const summary = {
    total: allIpos.length,
    mainboard: 0,
    sme: 0,
    live: 0,
    upcoming: 0,
    closed: 0,
    listed: 0,
    datesTba: 0,
    priceTba: 0,
    withMultipleOfferings: 0,
    withVerifiedDomain: 0,
    issuesFound: 0,
  };

  const issuersWithMultiples = new Set<string>();

  for (const ipo of allIpos) {
    const issues: string[] = [];
    const type = ipo.type || "Mainboard";
    if (type === "SME") summary.sme++;
    else summary.mainboard++;

    // Company relationship
    const comp = (ipo.id ? companyById.get(ipo.id) : null) || (ipo.name ? companyByName.get(ipo.name.toLowerCase().trim()) : null);
    const hasVerifiedDomain = comp?.domainVerified === true;
    if (hasVerifiedDomain) summary.withVerifiedDomain++;

    // Data completeness validation
    if (!ipo.priceBand || ipo.priceBand === "TBA" || ipo.priceBand.trim() === "") {
      issues.push("PRICE_TBA");
      summary.priceTba++;
    }
    if (!ipo.lotSize || ipo.lotSize <= 0) {
      issues.push("LOT_SIZE_MISSING");
    }
    if (!ipo.openDate || ipo.openDate === "TBA") {
      issues.push("OPEN_DATE_TBA");
      summary.datesTba++;
    }
    if (!ipo.closeDate || ipo.closeDate === "TBA") {
      issues.push("CLOSE_DATE_TBA");
    }

    // Check multiple offerings
    const cleanIssuer = (ipo.name || "").toLowerCase().replace(/\b(sme|fpo|ipo|limited|ltd|pvt)\b/gi, "").trim();
    if ((issuerCount.get(cleanIssuer) || 0) > 1) {
      issues.push("MULTIPLE_OFFERINGS_DETECTED");
      issuersWithMultiples.add(ipo.name);
    }

    // Category timeline
    let timeline: IpoAuditRecord["categoryTimeline"] = "LISTED";
    let status = ipo.status || "listed";

    if (status === "live") {
      timeline = "LIVE";
      summary.live++;
    } else if (status === "upcoming") {
      timeline = (ipo.openDate && ipo.openDate !== "TBA") ? "UPCOMING" : "DATES_TBA";
      summary.upcoming++;
    } else if (status === "closed") {
      timeline = "CLOSED";
      summary.closed++;
    } else {
      timeline = "LISTED";
      summary.listed++;
    }

    let validation: IpoAuditRecord["validation"] = "VALID_HISTORICAL";
    if (timeline === "LIVE") validation = "VALID_ACTIVE";
    else if (timeline === "UPCOMING" || timeline === "DATES_TBA") validation = "VALID_UPCOMING";

    if (issues.length > 0) {
      summary.issuesFound++;
    }

    auditRecords.push({
      id: ipo.id,
      issuer: ipo.name,
      exchange: ipo.exchange || (type === "SME" ? "BSE SME / NSE Emerge" : "NSE/BSE"),
      type,
      status,
      priceBand: ipo.priceBand || "TBA",
      lotSize: ipo.lotSize,
      issueSize: ipo.issueSize || "TBA",
      openDate: ipo.openDate || "TBA",
      closeDate: ipo.closeDate || "TBA",
      allotmentDate: ipo.allotmentDate || "TBA",
      listingDate: ipo.listingDate || "TBA",
      source: ipo.source || "IPO Watch",
      updatedAt: ipo.updatedAt ? ipo.updatedAt.toISOString().slice(0, 19).replace("T", " ") : "N/A",
      companyId: comp ? comp.id : null,
      domainVerified: hasVerifiedDomain,
      categoryTimeline: timeline,
      validation,
      dataIssues: issues,
    });
  }

  summary.withMultipleOfferings = issuersWithMultiples.size;

  console.log("\n=== AUDIT SUMMARY METRICS ===");
  console.log(JSON.stringify(summary, null, 2));

  console.log(`\nIssuers with multiple offerings/FPOs (${issuersWithMultiples.size}):`);
  console.log(Array.from(issuersWithMultiples).slice(0, 20));

  // Generate complete markdown audit document
  const docsDir = path.resolve(process.cwd(), "docs");
  if (!fs.existsSync(docsDir)) {
    fs.mkdirSync(docsDir, { recursive: true });
  }

  let md = `# IPO MINT v1.0 — COMPLETE DATABASE AUDIT MANIFEST\n\n`;
  md += `**Total Records Audited:** ${summary.total}\n`;
  md += `**Audit Timestamp:** ${new Date().toISOString()}\n`;
  md += `**Neon PostgreSQL Database Catalog Integrity Check**\n\n`;

  md += `## 1. Summary Statistics\n\n`;
  md += `| Metric | Count | Percentage |\n`;
  md += `| :--- | :--- | :--- |\n`;
  md += `| **Total IPO Offerings in Database** | **${summary.total}** | 100.0% |\n`;
  md += `| Mainboard Offerings | ${summary.mainboard} | ${(summary.mainboard / summary.total * 100).toFixed(1)}% |\n`;
  md += `| SME Offerings | ${summary.sme} | ${(summary.sme / summary.total * 100).toFixed(1)}% |\n`;
  md += `| Live Bidding Offerings | ${summary.live} | ${(summary.live / summary.total * 100).toFixed(1)}% |\n`;
  md += `| Upcoming Pipeline Offerings | ${summary.upcoming} | ${(summary.upcoming / summary.total * 100).toFixed(1)}% |\n`;
  md += `| Closed / Awaiting Allotment | ${summary.closed} | ${(summary.closed / summary.total * 100).toFixed(1)}% |\n`;
  md += `| Successfully Listed Offerings | ${summary.listed} | ${(summary.listed / summary.total * 100).toFixed(1)}% |\n`;
  md += `| Offerings with Verified Company Domain | ${summary.withVerifiedDomain} | ${(summary.withVerifiedDomain / summary.total * 100).toFixed(1)}% |\n`;
  md += `| Issuers with Multiple Offerings / FPOs | ${summary.withMultipleOfferings} | — |\n\n`;

  md += `## 2. Active Offerings (Live & Upcoming Pipeline)\n\n`;
  md += `| IPO ID | Issuer Name | Exchange | Type | Status | Price Band | Lot Size | Open Date | Close Date | Source | Validation |\n`;
  md += `| :--- | :--- | :--- | :---: | :---: | :--- | :---: | :--- | :--- | :--- | :---: |\n`;

  const activeRecords = auditRecords.filter(r => r.status === "live" || r.status === "upcoming");
  for (const r of activeRecords) {
    md += `| \`${r.id}\` | ${r.issuer} | ${r.exchange} | ${r.type} | \`${r.status}\` | ${r.priceBand} | ${r.lotSize ?? "TBA"} | ${r.openDate} | ${r.closeDate} | ${r.source} | **${r.validation}** |\n`;
  }

  md += `\n## 3. Issuers with Multiple Distinct Offerings or FPOs\n\n`;
  md += `| Clean Name | Records Count | Examples in DB |\n`;
  md += `| :--- | :---: | :--- |\n`;
  for (const [name, count] of issuerCount.entries()) {
    if (count > 1 && name.length > 2) {
      const matches = allIpos.filter(i => (i.name || "").toLowerCase().replace(/\b(sme|fpo|ipo|limited|ltd|pvt)\b/gi, "").trim() === name);
      md += `| ${name} | ${count} | ${matches.map(m => `\`${m.id}\` (${m.name})`).join(", ")} |\n`;
    }
  }

  md += `\n## 4. Complete Audit Table (${summary.total} Records)\n\n`;
  md += `| IPO ID | Issuer | Exchange | Type | Status | Source | Validation | Data Issues |\n`;
  md += `| :--- | :--- | :--- | :---: | :---: | :--- | :---: | :--- |\n`;

  for (const r of auditRecords) {
    const issuesStr = r.dataIssues.length > 0 ? r.dataIssues.join(", ") : "None";
    md += `| \`${r.id}\` | ${r.issuer} | ${r.exchange} | ${r.type} | \`${r.status}\` | ${r.source} | ${r.validation} | ${issuesStr} |\n`;
  }

  const manifestPath = path.resolve(docsDir, "ALL_IPOS_AUDIT_MANIFEST.md");
  fs.writeFileSync(manifestPath, md, "utf-8");
  console.log(`\nSuccessfully generated complete manifest at: ${manifestPath}`);

  process.exit(0);
}

runComprehensiveAudit().catch(console.error);
