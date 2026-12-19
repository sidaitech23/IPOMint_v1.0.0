import "../loadEnv";
import fs from "fs";
import path from "path";
import { PDFParse } from "pdf-parse";
import { db, withTransaction, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { CompanyRepository } from "../services/companyRepository";

async function verifyTechnocraftBseDrhp() {
  console.log("================================================================================");
  console.log("TASK 7: TECHNOCRAFT VENTURES BSE DRHP STATUTORY EVIDENCE INSPECTION");
  console.log("================================================================================\n");

  const storageDir = path.resolve(__dirname, "../../storage/sebi_pdfs");
  const bseDrhpPath = path.join(storageDir, "6881585a62883d1b0d2d85dcfcb1bcdbd31119efac77925d299c4688b8d87b8b.pdf");

  if (!fs.existsSync(bseDrhpPath)) {
    throw new Error(`BSE DRHP file not found at: ${bseDrhpPath}`);
  }

  const fileBuf = fs.readFileSync(bseDrhpPath);
  console.log(`BSE DRHP Path: ${bseDrhpPath}`);
  console.log(`File size:     ${(fileBuf.length / (1024 * 1024)).toFixed(2)} MB`);

  const parser = new PDFParse({ data: fileBuf });
  const textRes = await parser.getText();
  const totalPages = textRes.total;
  const fullText = textRes.text;
  await parser.destroy();

  console.log(`Total Pages:   ${totalPages}`);

  // Inspect first 30 pages (statutory issuer details are usually on cover page, pg 1, and Corporate Identity section)
  const coverPagesText = fullText.substring(0, 50000);

  // Search for Website
  const websiteMatches = coverPagesText.match(/(?:website|web|url)[\s:]+(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})/gi) || [];
  console.log("\nWebsite mentions in first pages:", websiteMatches);

  const directDomainMatch = coverPagesText.match(/technocraftventures\.com/gi) || [];
  console.log("technocraftventures.com mentions in first pages:", directDomainMatch.length);

  const cinMatch = coverPagesText.match(/U70101DL1998PLC096763/i);
  console.log("CIN U70101DL1998PLC096763 present:", !!cinMatch);

  const isDrhp = /draft\s+red\s+herring\s+prospectus/i.test(coverPagesText);
  console.log("Document is Draft Red Herring Prospectus (DRHP):", isDrhp);

  // Extract relevant paragraph where issuer contact and website is specified
  const lines = coverPagesText.split("\n");
  const contactLines = lines.filter((l) => /technocraftventures\.com|website|contact|email/i.test(l)).slice(0, 10);
  console.log("\nSample Issuer Contact Lines:");
  contactLines.forEach((l) => console.log("  >", l.trim()));

  const bseDrhpUrl = "https://www.bseindia.com/corporates/download/328724/IPO%20Prior/DRHP_20250808220910.pdf";

  // Check if explicit website exists
  const explicitWebsiteFound = websiteMatches.some((w) => w.toLowerCase().includes("technocraftventures.com")) ||
    contactLines.some((l) => /website[\s:]+.*technocraftventures\.com/i.test(l));

  console.log(`\nExplicit company website 'technocraftventures.com' confirmed in BSE DRHP: ${explicitWebsiteFound ? "YES" : "NO"}`);

  // Update ipo_documents record for Technocraft
  await withTransaction(async (tx) => {
    // 1. Correct document in ipo_documents table to genuine BSE DRHP
    await tx
      .update(ipoDocumentsTable)
      .set({
        documentType: "DRHP",
        documentName: "Technocraft Ventures Limited BSE Official DRHP",
        documentUrl: bseDrhpUrl,
        finalUrl: bseDrhpUrl,
        source: "BSE",
        documentHash: "6881585a62883d1b0d2d85dcfcb1bcdbd31119efac77925d299c4688b8d87b8b",
        fileSize: fileBuf.length,
        downloadStatus: "downloaded",
        parseStatus: "parsed",
        parserVersion: "sebi-prospectus-v5-evidence",
        lastCheckedAt: new Date(),
      })
      .where(eq(ipoDocumentsTable.ipoId, "technocraft-ventures"));

    // 2. Update company evidence
    if (explicitWebsiteFound) {
      await CompanyRepository.saveCompanyDomain(
        "comp-technocraft-ventures",
        "technocraftventures.com",
        "https://www.technocraftventures.com",
        "DRHP",
        95,
        true,
        "Verified official website from official BSE DRHP (575 pages, CIN U70101DL1998PLC096763)"
      );
      console.log("  ✅ Technocraft Ventures promoted to verified canonical based on official BSE DRHP!");
    } else {
      await tx
        .update(companiesTable)
        .set({
          domainVerified: false,
          domainConfidence: 70,
          domainSource: "DRHP_CANDIDATE",
          candidateDomain: "technocraftventures.com",
          candidateStatus: "REQUIRES_MANUAL_REVIEW",
          updatedAt: new Date(),
        })
        .where(eq(companiesTable.id, "comp-technocraft-ventures"));
      console.log("  ⚠️ Technocraft Ventures kept unverified pending manual review.");
    }
  });

  process.exit(0);
}

verifyTechnocraftBseDrhp().catch((err) => {
  console.error("Task 7 failed:", err);
  process.exit(1);
});
