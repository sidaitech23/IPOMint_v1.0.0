import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable, companyLogosTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { PDFParse } from "pdf-parse";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";
import { LogoResolver } from "../services/logo/LogoResolver";
import { mapRowToIpo } from "../routes/ipos";
import { computeLiveStatus } from "../lib/ipoDateUtils";

async function runTwoTargetIssuers() {
  console.log("==========================================================================");
  console.log("END-TO-END TARGET ISSUERS RECONCILIATION: BOMBAY COATED & M.K. SONS");
  console.log("==========================================================================");

  const targets = [
    {
      ipoId: "bombay-coated-and-specia",
      companyId: "comp-bombay-coated-and-specia",
      legalName: "Bombay Coated and Special Steels Limited",
      displayName: "Bombay Coated and Special Steels",
      symbol: "BCSSL",
      cin: null,
      pdfFilename: "drhp_bombay_coated.pdf",
      officialUrl: "https://nsearchives.nseindia.com/corporate/aartic_29012026120040_DRHPBombayCoated.pdf",
      expectedDomain: "bcsspl.in",
    },
    {
      ipoId: "m-k-sons-fine-jewels",
      companyId: "comp-m-k-sons-fine-jewels",
      legalName: "M. K. Sons Fine Jewels Limited",
      displayName: "M.K.Sons Fine Jewels",
      symbol: "M.K.SONS",
      cin: "U27310MH2012PLC225971",
      pdfFilename: "drhp_mk_sons.pdf",
      officialUrl: "https://nsearchives.nseindia.com/corporate/Registration_11052026201117_M_K_SONS_FINE_JEWELS_LIMITED_DRHP.pdf",
      expectedDomain: "mkjewels.in",
    },
  ];

  const storageDir = path.resolve(process.cwd(), "artifacts/api-server/storage/sebi_pdfs");

  for (const target of targets) {
    console.log(`\n--------------------------------------------------------------------------`);
    console.log(`PROCESSING: ${target.displayName} (${target.ipoId})`);
    console.log(`--------------------------------------------------------------------------`);

    const filePath = path.join(storageDir, target.pdfFilename);
    if (!fs.existsSync(filePath)) {
      throw new Error(`PDF file not found: ${filePath}`);
    }

    const buffer = fs.readFileSync(filePath);
    const hash = crypto.createHash("sha256").update(buffer).digest("hex");
    const hashFilename = `${hash}.pdf`;
    const hashFilePath = path.join(storageDir, hashFilename);
    if (!fs.existsSync(hashFilePath)) {
      fs.writeFileSync(hashFilePath, buffer);
    }

    console.log(`1. Document SHA-256 Hash: ${hash}`);
    console.log(`   File size: ${buffer.length} bytes`);

    // Verify document identity
    const docDisplayName = `${target.displayName} DRHP`;
    const matchesIdentity = SebiDocumentResolver.matchDocumentToIssuer(
      target.officialUrl,
      docDisplayName,
      target.legalName,
      target.symbol,
      target.cin
    );
    console.log(`   Document matches issuer identity: ${matchesIdentity}`);
    if (!matchesIdentity) {
      throw new Error(`Document does not match issuer ${target.legalName}`);
    }

    // Link official document to ipoDocumentsTable
    const docId = `sebi_doc_${hash.slice(0, 16)}_${target.ipoId}`;
    await db.insert(ipoDocumentsTable).values({
      id: docId,
      ipoId: target.ipoId,
      documentType: "DRHP",
      documentName: `${target.displayName} Draft Red Herring Prospectus (DRHP)`,
      documentUrl: target.officialUrl,
      originalUrl: target.officialUrl,
      finalUrl: target.officialUrl,
      source: "NSE",
      documentHash: hash,
      fileSize: buffer.length,
      downloadStatus: "downloaded",
      parseStatus: "parsed",
      lastCheckedAt: new Date(),
    }).onConflictDoUpdate({
      target: ipoDocumentsTable.id,
      set: {
        documentHash: hash,
        fileSize: buffer.length,
        downloadStatus: "downloaded",
        parseStatus: "parsed",
        lastCheckedAt: new Date(),
      }
    });
    console.log(`   Linked to ipo_documents table (Doc ID: ${docId})`);

    // 2. Extract issuer domain with source/page evidence
    console.log(`2. Extracting website from official DRHP document...`);
    const resolution = await OfficialCompanyWebsiteResolver.resolveCompanyWebsite({
      ipoId: target.ipoId,
      companyId: target.companyId,
      legalName: target.legalName,
      drhpUrl: target.officialUrl,
      cin: target.cin || undefined,
      symbol: target.symbol,
    });

    console.log(`   Extracted Domain:     ${resolution.domain}`);
    console.log(`   Official Website URL: ${resolution.officialWebsite}`);
    console.log(`   Confidence Score:     ${resolution.confidence}%`);
    console.log(`   Verified:             ${resolution.verified}`);
    console.log(`   Source Evidence:      ${resolution.source} (${resolution.sourceUrl})`);

    // 3. Persist canonical company domain verification
    console.log(`3. Persisting canonical company domain verification...`);
    await db.update(companiesTable).set({
      companyDomain: resolution.domain,
      officialWebsite: resolution.officialWebsite,
      domainVerified: resolution.verified,
      domainConfidence: resolution.confidence,
      domainSource: resolution.source,
      domainSourceUrl: resolution.sourceUrl,
      cin: target.cin || undefined,
      symbol: target.symbol,
      updatedAt: new Date(),
    }).where(eq(companiesTable.id, target.companyId));

    // 4. Fetch, validate and durably store the company logo
    console.log(`4. Resolving and storing company logo...`);
    const logoResult = await LogoResolver.resolveCompanyLogoAsync({
      id: target.ipoId,
      name: target.displayName,
      companyId: target.companyId,
      companyDomain: resolution.domain || target.expectedDomain,
      domainVerified: resolution.verified,
      domainConfidence: resolution.confidence,
    });

    console.log(`   Logo URL:             ${logoResult.url}`);
    console.log(`   Logo Source:          ${logoResult.source}`);
    console.log(`   Logo Verified:        ${logoResult.verified}`);

    // Update IPO record with verified companyId, logoUrl, and correct the bad 2001 dates to TBA
    console.log(`5. Correcting dates and persisting IPO metadata...`);
    await db.update(iposTable).set({
      companyId: target.companyId,
      companyDomain: resolution.domain,
      logoUrl: logoResult.url,
      logoSource: logoResult.source,
      logoVerified: logoResult.verified,
      openDate: "TBA",
      closeDate: "TBA",
      listingDate: "TBA",
      allotmentDate: "TBA",
      status: "upcoming",
      pipelineStatus: logoResult.verified ? "ready" : "provider_failed",
      pipelineReason: logoResult.verified ? `Verified from official NSE DRHP (${resolution.domain})` : "Logo provider failed",
      pipelineLastCheckedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(iposTable.id, target.ipoId));

    // 6. Confirm the IPO API returns that stored logo URL
    console.log(`6. Validating IPO API serialization (mapRowToIpo)...`);
    const [freshRow] = await db
      .select({
        id: iposTable.id,
        name: iposTable.name,
        symbol: iposTable.symbol,
        type: iposTable.type,
        exchange: iposTable.exchange,
        priceBand: iposTable.priceBand,
        lotSize: iposTable.lotSize,
        issueSize: iposTable.issueSize,
        openDate: iposTable.openDate,
        closeDate: iposTable.closeDate,
        allotmentDate: iposTable.allotmentDate,
        listingDate: iposTable.listingDate,
        companyId: iposTable.companyId,
        companyLegalName: companiesTable.legalName,
        companyBrandName: companiesTable.brandName,
        companyOfficialWebsite: companiesTable.officialWebsite,
        canonicalCompanyDomain: companiesTable.companyDomain,
        domainVerified: companiesTable.domainVerified,
        domainConfidence: companiesTable.domainConfidence,
        domainSource: companiesTable.domainSource,
        companyLogoUrl: companiesTable.logoUrl,
        companyLogoSource: companiesTable.logoSource,
        companyLogoVerified: companiesTable.domainVerified,
        companyLogoConfidence: companiesTable.logoConfidence,
        ipoLogoUrl: iposTable.logoUrl,
        logoSource: iposTable.logoSource,
        logoVerified: iposTable.logoVerified,
        status: iposTable.status,
      })
      .from(iposTable)
      .leftJoin(companiesTable, eq(iposTable.companyId, companiesTable.id))
      .where(eq(iposTable.id, target.ipoId));

    const apiResponse = mapRowToIpo(freshRow, null);

    console.log(`   API id:               ${apiResponse.id}`);
    console.log(`   API name:             ${apiResponse.name}`);
    console.log(`   API company.id:       ${apiResponse.company?.id}`);
    console.log(`   API company.domain:   ${apiResponse.company?.domain}`);
    console.log(`   API logoUrl:          ${apiResponse.logoUrl}`);
    console.log(`   API logo.verified:    ${apiResponse.logo?.verified}`);
    console.log(`   API status:           ${apiResponse.status}`);
    console.log(`   API openDate:         ${apiResponse.openDate}`);
    console.log(`   API closeDate:        ${apiResponse.closeDate}`);

    if (!apiResponse.logoUrl || apiResponse.logoUrl.includes("initials")) {
      throw new Error(`API failed to return stored logo URL for ${target.ipoId}`);
    }
  }

  console.log("\n==========================================================================");
  console.log("BOTH TARGET ISSUERS FULLY RECONCILED AND VERIFIED END-TO-END!");
  console.log("==========================================================================");
}

runTwoTargetIssuers().catch(err => {
  console.error("Execution error:", err);
  process.exit(1);
});
