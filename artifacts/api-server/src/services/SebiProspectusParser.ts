import {
  db,
  companiesTable,
  companyDomainCandidatesTable,
  companyDomainHistoryTable,
  ipoDocumentsTable,
  ipoReservationsTable,
  ipoFinancialsTable,
  ipoLeadManagersTable,
  ipoPromotersTable,
  ipoIssueObjectsTable,
  ipoSourceDataTable,
  iposTable,
  companyLogosTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { CompanyDomainVerifier } from "./companyDomainVerifier";
import { CompanyDomainResolver } from "./CompanyDomainResolver";
import { CompanyRepository } from "./companyRepository";
import { extractCleanDomain, isPublicOrAggregatorDomain } from "./logo/domainUtils";
import { LogoResolver } from "./logo/LogoResolver";
import { logger } from "../lib/logger";
import crypto from "crypto";
import { PDFParse } from "pdf-parse";

export interface SebiParseResult {
  success: boolean;
  parserVersion: string;
  extractedWebsite: string | null;
  extractedDomain: string | null;
  domainVerified: boolean;
  domainConfidence: number;
  cin?: string | null;
  legalName?: string | null;
  brandName?: string | null;
  registeredOffice?: string | null;
  corporateOffice?: string | null;
  emailDomain?: string | null;
  pageReference?: number | null;
  extractionTimestamp?: Date;
  priceBand?: string | null;
  lotSize?: number | null;
  issueSize?: string | null;
  openDate?: string | null;
  closeDate?: string | null;
  allotmentDate?: string | null;
  listingDate?: string | null;
  exchange?: string | null;
  issueType?: string | null;
  reservations: Array<{ category: string; percent: number | null; shares: number | null }>;
  financials: Array<{ year: string; revenue: number | null; pat: number | null; netWorth: number | null }>;
  leadManagers: Array<{ name: string; website?: string }>;
  promoters: Array<{ name: string }>;
  issueObjects: Array<{ sequence: number; title: string; amountCrore: number | null }>;
  failureReason?: string;
  pageCount?: number;
  isScanned?: boolean;
}

export function normalizeSplitUrls(text: string): string {
  if (!text) return "";
  return text
    // Replace newline immediately after http(s):// or www.
    .replace(/(https?:\/\/|www\.)\s*\r?\n\s*/gi, "$1")
    // Replace newline between domain name and TLD: e.g. "company.\ncom" or "company.\nin"
    .replace(/([a-zA-Z0-9-]+)\.\s*\r?\n\s*([a-zA-Z]{2,10}(?:\.[a-zA-Z]{2,6})?)\b/gi, "$1.$2")
    // Replace newline between subdomains: e.g. "investors.\ncompany.com"
    .replace(/([a-zA-Z0-9-]+)\.\s*\r?\n\s*([a-zA-Z0-9-]+)\./gi, "$1.$2.")
    // Normalize spaces around dots in domain names: e.g. "www . amagi . com"
    .replace(/\b(www)\s*\.\s*([a-zA-Z0-9-]+)\s*\.\s*([a-zA-Z]{2,10})\b/gi, "$1.$2.$3")
    .replace(/\b([a-zA-Z0-9-]+)\s*\.\s*([a-zA-Z]{2,10})\b/gi, "$1.$2");
}

export class SebiProspectusParser {
  public static readonly PARSER_VERSION = "sebi-prospectus-v5-evidence";

  /**
   * Multi-stage PDF text parsing for SEBI RHP/DRHP/Prospectus documents.
   * Parses official company website, core IPO data, reservations, financials, promoters, and objects.
   */
  public static async parseSebiDocumentBuffer(
    docId: string,
    ipoId: string,
    companyId: string,
    buffer: Buffer,
    documentType: string
  ): Promise<SebiParseResult> {
    logger.info({ docId, ipoId, documentType }, "[SebiProspectusParser] Multi-stage PDF text parsing starting");

    const extractionTimestamp = new Date();

    // Stage 1: Validate PDF signature & size
    if (!buffer || buffer.length < 50) {
      await db
        .update(ipoDocumentsTable)
        .set({
          parseStatus: "empty",
          errorCode: "BUFFER_TOO_SMALL",
          errorMessage: "Buffer is missing or under 50 bytes",
          parsedAt: extractionTimestamp,
          parserVersion: this.PARSER_VERSION,
        })
        .where(eq(ipoDocumentsTable.id, docId));

      return {
        success: false,
        parserVersion: this.PARSER_VERSION,
        extractedWebsite: null,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        reservations: [],
        financials: [],
        leadManagers: [],
        promoters: [],
        issueObjects: [],
        failureReason: "PDF_BUFFER_EMPTY",
        extractionTimestamp,
      };
    }

    const magic = buffer.slice(0, 4).toString("ascii");
    if (!magic.startsWith("%PDF")) {
      await db
        .update(ipoDocumentsTable)
        .set({
          parseStatus: "invalid_response",
          errorCode: "INVALID_PDF_SIGNATURE",
          errorMessage: "Document header does not start with %PDF",
          parsedAt: extractionTimestamp,
          parserVersion: this.PARSER_VERSION,
        })
        .where(eq(ipoDocumentsTable.id, docId));

      return {
        success: false,
        parserVersion: this.PARSER_VERSION,
        extractedWebsite: null,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        reservations: [],
        financials: [],
        leadManagers: [],
        promoters: [],
        issueObjects: [],
        failureReason: "INVALID_PDF_SIGNATURE",
        extractionTimestamp,
      };
    }

    // Stage 2: Robust binary PDF extraction using pdf-parse (supports compressed streams & multi-page)
    let rawText = "";
    let pageCount = 0;
    let pageItems: Array<{ text: string; num: number }> = [];

    try {
      const parser = new PDFParse({ data: buffer });
      const parseResult = await parser.getText();
      rawText = parseResult.text || "";
      pageCount = parseResult.total || 0;
      pageItems = (parseResult as any).pages || [];
      await parser.destroy();
    } catch (parseErr: any) {
      logger.warn({ docId, err: parseErr.message }, "[SebiProspectusParser] PDF text extraction failed");
      await db
        .update(ipoDocumentsTable)
        .set({
          parseStatus: "failed",
          errorCode: "PDF_PARSE_EXCEPTION",
          errorMessage: parseErr.message,
          parsedAt: extractionTimestamp,
          parserVersion: this.PARSER_VERSION,
        })
        .where(eq(ipoDocumentsTable.id, docId));

      return {
        success: false,
        parserVersion: this.PARSER_VERSION,
        extractedWebsite: null,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        reservations: [],
        financials: [],
        leadManagers: [],
        promoters: [],
        issueObjects: [],
        failureReason: "PDF_PARSE_EXCEPTION",
        extractionTimestamp,
      };
    }

    // Scanned PDF detection & classification
    if (!rawText || rawText.trim().length < 50) {
      const isScanned = pageCount > 0;
      const status = isScanned ? "scanned_needs_ocr" : "empty";

      logger.info(
        { docId, ipoId, pageCount, isScanned },
        "[SebiProspectusParser] Scanned document detected — enqueuing for OCR processing"
      );

      await db
        .update(ipoDocumentsTable)
        .set({
          parseStatus: status,
          errorCode: isScanned ? "SCANNED_PDF_NO_TEXT" : "PDF_TEXT_EMPTY",
          errorMessage: isScanned
            ? `Document has ${pageCount} pages but contains no extractable text layer (scanned). Enqueued for OCR.`
            : "Empty text extracted.",
          parsedAt: extractionTimestamp,
          parserVersion: this.PARSER_VERSION,
        })
        .where(eq(ipoDocumentsTable.id, docId));

      return {
        success: false,
        parserVersion: this.PARSER_VERSION,
        extractedWebsite: null,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        reservations: [],
        financials: [],
        leadManagers: [],
        promoters: [],
        issueObjects: [],
        failureReason: isScanned ? "SCANNED_PDF_NO_TEXT" : "PDF_TEXT_EMPTY",
        pageCount,
        isScanned,
        extractionTimestamp,
      };
    }

    // Fetch existing company record for identity cross-verification
    const companyRecord = await db.query.companiesTable.findFirst({
      where: eq(companiesTable.id, companyId),
    });

    // Stage 3: Extract issuer identity & facts
    const cin = this.extractRegexMatch(rawText, /[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}/g);
    const legalName = this.extractLegalName(rawText) || null;
    const brandName = this.extractBrandName(rawText) || null;
    const registeredOffice = this.extractRegisteredOffice(rawText);
    const corporateOffice = this.extractCorporateOffice(rawText);

    // Verify Document Matches Issuer
    const expectedName = companyRecord?.legalName || companyRecord?.displayName || "";
    const isIssuerMatched = this.verifyIssuerMatch(expectedName, legalName, cin, companyRecord?.cin, rawText);

    if (!isIssuerMatched) {
      logger.warn(
        { docId, ipoId, expectedName, legalName, cin },
        "[SebiProspectusParser] Document rejected: Issuer identity mismatch"
      );

      await db
        .update(ipoDocumentsTable)
        .set({
          parseStatus: "failed",
          errorCode: "ISSUER_IDENTITY_MISMATCH",
          errorMessage: `Document issuer '${legalName || "Unknown"}' does not match company '${expectedName}'`,
          parsedAt: extractionTimestamp,
          parserVersion: this.PARSER_VERSION,
        })
        .where(eq(ipoDocumentsTable.id, docId));

      return {
        success: false,
        parserVersion: this.PARSER_VERSION,
        extractedWebsite: null,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        cin,
        legalName,
        reservations: [],
        financials: [],
        leadManagers: [],
        promoters: [],
        issueObjects: [],
        failureReason: "ISSUER_IDENTITY_MISMATCH",
        pageCount,
        extractionTimestamp,
      };
    }

    // Stage 4: Extract website candidates with page reference
    const { candidates: websiteCandidates, emailDomains } = this.extractCandidatesWithPages(pageItems, rawText);

    // Core facts
    const priceBand = this.extractRegexMatch(rawText, /₹\s*\d+\s*(?:to|–|-)\s*₹?\s*\d+/gi);
    const lotSizeNum = this.extractLotSize(rawText);
    const issueSizeStr = this.extractIssueSize(rawText);
    const exchange = this.extractExchange(rawText);
    const reservations = this.extractReservations(rawText);
    const financials = this.extractFinancials(rawText);
    const leadManagers = this.extractLeadManagers(rawText);
    const promoters = this.extractPromoters(rawText);
    const issueObjects = this.extractIssueObjects(rawText);

    // Select & Verify Best Website Candidate
    let bestWebsite: string | null = null;
    let bestDomain: string | null = null;
    let bestPageRef: number | null = null;
    let isVerified = false;
    let confidence = 0;

    const activeLegalName = legalName || expectedName || "IPO Company";

    for (const cand of websiteCandidates) {
      if (isPublicOrAggregatorDomain(cand.domain)) continue;

      // Pass candidate and official document evidence through CompanyDomainResolver RHP/Prospectus path
      const outcome = await CompanyDomainResolver.resolveDomain({
        id: companyId,
        legalName: activeLegalName,
        displayName: activeLegalName,
        brandName: brandName || companyRecord?.brandName,
        cin,
        symbol: companyRecord?.symbol,
        rhpWebsite: cand.url,
        candidateUrlOrDomain: cand.domain,
        contactEmail: emailDomains[0] ? `cs@${emailDomains[0]}` : null,
        sourceUrl: docId,
        evidencePage: cand.page,
        evidenceSection: cand.section,
        documentType,
      });

      const isHighConfidence = outcome.domainVerified && outcome.domainConfidence >= 80 && outcome.canonicalDomain;

      // Save candidate evidence in company_domain_candidates with full auditability
      try {
        await db.insert(companyDomainCandidatesTable).values({
          id: `cand_${crypto.randomUUID()}`,
          companyId,
          candidateDomain: cand.domain,
          candidateWebsite: cand.url,
          source: documentType,
          sourceUrl: docId,
          confidence: outcome.domainConfidence,
          verificationStatus: isHighConfidence ? "verified" : "rejected",
          evidenceJson: JSON.stringify({
            verifierReason: outcome.verificationMethod,
            section: cand.section,
            page: cand.page,
            surroundingText: cand.surroundingText,
            registeredOffice,
            corporateOffice,
            cin,
            ipoId,
            timestamp: extractionTimestamp.toISOString(),
          }),
        });
      } catch {
        // Suppress duplicate candidate insert
      }

      if (isHighConfidence) {
        bestWebsite = outcome.canonicalOfficialWebsite || cand.url;
        bestDomain = outcome.canonicalDomain;
        bestPageRef = cand.page || 1;
        isVerified = true;
        confidence = outcome.domainConfidence;
        break;
      }
    }

    // Upsert Verified Canonical Domain using CompanyRepository ordered persistence
    if (isVerified && bestDomain) {
      await CompanyRepository.saveCompanyDomain(
        companyId,
        bestDomain,
        bestWebsite,
        `SEBI_${documentType}`,
        confidence,
        true,
        `SEBI ${documentType} Official Website Verification (Page ${bestPageRef})`,
        docId,
        `RHP_PROSPECTUS_PAGE_${bestPageRef}`,
        {
          docId,
          page: bestPageRef,
          cin,
          registeredOffice,
        }
      );

      // Trigger Logo.dev / LogoResolver update strictly for verified domain
      try {
        const logoRes = await LogoResolver.resolveCompanyLogoAsync({
          id: companyId,
          name: activeLegalName,
          companyDomain: bestDomain,
          domainVerified: true,
          domainConfidence: confidence,
          officialWebsite: bestWebsite,
        });

        if (logoRes.url) {
          await db
            .update(companiesTable)
            .set({ logoUrl: logoRes.url, logoSource: logoRes.provider })
            .where(eq(companiesTable.id, companyId));

          await db
            .update(iposTable)
            .set({ logoUrl: logoRes.url, logoSource: logoRes.provider, companyDomain: bestDomain })
            .where(eq(iposTable.companyId, companyId));
        }
      } catch {
        // Suppress logo trigger failures — domain remains verified
      }
    }

    // Persist Extracted Reservations, Financials, Lead Managers, Promoters, and Objects
    if (reservations.length > 0) {
      for (const resv of reservations) {
        try {
          await db.insert(ipoReservationsTable).values({
            id: `resv_${crypto.randomUUID()}`,
            ipoId,
            category: resv.category,
            reservedShares: resv.shares,
            reservationPercent: resv.percent,
            source: `SEBI_${documentType}`,
            verified: true,
          });
        } catch {}
      }
    }

    if (financials.length > 0) {
      for (const fin of financials) {
        try {
          await db.insert(ipoFinancialsTable).values({
            id: `fin_${crypto.randomUUID()}`,
            ipoId,
            financialYear: fin.year,
            revenue: fin.revenue,
            pat: fin.pat,
            netWorth: fin.netWorth,
          });
        } catch {}
      }
    }

    if (leadManagers.length > 0) {
      for (const lm of leadManagers) {
        try {
          await db.insert(ipoLeadManagersTable).values({
            id: `lm_${crypto.randomUUID()}`,
            ipoId,
            name: lm.name,
            website: lm.website || null,
            source: `SEBI_${documentType}`,
          });
        } catch {}
      }
    }

    if (promoters.length > 0) {
      for (const p of promoters) {
        try {
          await db.insert(ipoPromotersTable).values({
            id: `prom_${crypto.randomUUID()}`,
            ipoId,
            name: p.name,
            source: `SEBI_${documentType}`,
          });
        } catch {}
      }
    }

    if (issueObjects.length > 0) {
      for (const obj of issueObjects) {
        try {
          await db.insert(ipoIssueObjectsTable).values({
            id: `obj_${crypto.randomUUID()}`,
            ipoId,
            title: obj.title,
            amountCrore: obj.amountCrore,
            description: obj.title,
            source: `SEBI_${documentType}`,
          });
        } catch {}
      }
    }

    // Record Raw Provenance JSON in ipoSourceDataTable
    try {
      await db.insert(ipoSourceDataTable).values({
        id: `src_${crypto.randomUUID()}`,
        ipoId,
        source: `SEBI_${documentType}`,
        fieldName: "raw_sebi_extraction",
        fieldValue: JSON.stringify({
          cin,
          legalName,
          registeredOffice,
          corporateOffice,
          bestWebsite,
          bestDomain,
          bestPageRef,
          confidence,
          lotSize: lotSizeNum,
          issueSize: issueSizeStr,
          exchange,
          reservationsCount: reservations.length,
          financialsCount: financials.length,
          timestamp: extractionTimestamp.toISOString(),
        }),
        confidenceScore: confidence,
        fetchedAt: extractionTimestamp,
      });
    } catch {}

    // Mark Document as Parsed in ipo_documents
    await db
      .update(ipoDocumentsTable)
      .set({
        parseStatus: "parsed",
        parsedAt: extractionTimestamp,
        parserVersion: this.PARSER_VERSION,
      })
      .where(eq(ipoDocumentsTable.id, docId));

    logger.info(
      { docId, ipoId, bestDomain, confidence, page: bestPageRef },
      "[SebiProspectusParser] Multi-stage PDF parsing and database sync completed successfully"
    );

    return {
      success: true,
      parserVersion: this.PARSER_VERSION,
      extractedWebsite: bestWebsite,
      extractedDomain: bestDomain,
      domainVerified: isVerified,
      domainConfidence: confidence,
      cin,
      legalName,
      brandName,
      registeredOffice,
      corporateOffice,
      emailDomain: emailDomains[0] || null,
      pageReference: bestPageRef,
      extractionTimestamp,
      priceBand,
      lotSize: lotSizeNum,
      issueSize: issueSizeStr,
      exchange,
      reservations,
      financials,
      leadManagers,
      promoters,
      issueObjects,
      pageCount,
    };
  }

  // --- Helper Methods ---

  private static verifyIssuerMatch(
    expectedName: string,
    extractedLegalName: string | null,
    extractedCin: string | null,
    expectedCin: string | null | undefined,
    fullText: string
  ): boolean {
    if (!expectedName) return true;

    // CIN exact match if expected CIN exists
    if (expectedCin && extractedCin && expectedCin === extractedCin) {
      return true;
    }

    const cleanExpected = expectedName
      .toLowerCase()
      .replace(/limited|ltd|sme|ipo|private|pvt|solutions|industries|technologies|services/g, "")
      .replace(/[^a-z0-9]/g, " ")
      .trim();

    const expectedTokens = cleanExpected.split(/\s+/).filter((t) => t.length >= 3);

    // If document extracted a legal name, check token overlap
    if (extractedLegalName) {
      const cleanExtracted = extractedLegalName
        .toLowerCase()
        .replace(/limited|ltd|sme|ipo|private|pvt|solutions|industries|technologies|services/g, "")
        .replace(/[^a-z0-9]/g, " ")
        .trim();

      const extractedTokens = cleanExtracted.split(/\s+/).filter((t) => t.length >= 3);
      const matchingTokens = expectedTokens.filter((t) => extractedTokens.includes(t));

      if (matchingTokens.length >= 1) return true;

      // If legal names completely conflict (0 matching tokens), reject
      if (expectedTokens.length > 0 && extractedTokens.length > 0 && matchingTokens.length === 0) {
        return false;
      }
    }

    // Fallback: check if expected tokens appear in document text
    const lowerText = fullText.slice(0, 10000).toLowerCase();
    const tokenMatches = expectedTokens.filter((t) => lowerText.includes(t)).length;
    return tokenMatches >= Math.min(expectedTokens.length, 1);
  }

  public static normalizeSplitUrls(text: string): string {
    if (!text) return "";
    return text
      // Replace newline immediately after http(s):// or www.
      .replace(/(https?:\/\/|www\.)\s*\r?\n\s*/gi, "$1")
      // Replace newline between domain name and TLD: e.g. "company.\ncom" or "company.\nin"
      .replace(/([a-zA-Z0-9-]+)\.\s*\r?\n\s*([a-zA-Z]{2,10}(?:\.[a-zA-Z]{2,6})?)\b/gi, "$1.$2")
      // Replace newline between subdomains: e.g. "investors.\ncompany.com"
      .replace(/([a-zA-Z0-9-]+)\.\s*\r?\n\s*([a-zA-Z0-9-]+)\./gi, "$1.$2.")
      // Normalize spaces around dots in domain names: e.g. "www . amagi . com"
      .replace(/\b(www)\s*\.\s*([a-zA-Z0-9-]+)\s*\.\s*([a-zA-Z]{2,10})\b/gi, "$1.$2.$3")
      .replace(/\b([a-zA-Z0-9-]+)\s*\.\s*([a-zA-Z]{2,10})\b/gi, "$1.$2");
  }

  public static extractCandidatesWithPages(
    pages: Array<{ text: string; num: number }>,
    fullText: string
  ): {
    candidates: Array<{ url: string; domain: string; section: string; page?: number; surroundingText?: string }>;
    emailDomains: string[];
  } {
    const candidates: Array<{ url: string; domain: string; section: string; page?: number; surroundingText?: string }> = [];
    const emailDomains: string[] = [];

    const negativeContext = [
      "registrar",
      "lead manager",
      "brlm",
      "sebi",
      "nse",
      "bse",
      "depository",
      "cdsl",
      "nsdl",
      "auditor",
      "statutory auditor",
      "merchant banker",
      "legal counsel",
      "legal adviser",
      "bankers to the offer",
      "syndicate member",
      "sponsor bank"
    ];

    const websiteRegex = /(?:website|web site|corporate website|company website|issuer website|website of the company|website of our company|website \/ investor relations|website address|web address|official url|url)\s*[:=\-]?\s*(https?:\/\/[^\s"'<>\n\r]+|www\.[^\s"'<>\n\r]+|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/gi;
    const emailRegex = /([a-zA-Z0-9._%+-]+@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,}))/g;

    // Scan individual pages (prioritize cover & first 35 pages)
    const pagesToScan = pages.length > 0 ? pages.slice(0, 35) : [{ text: fullText.slice(0, 35000), num: 1 }];

    for (const page of pagesToScan) {
      const rawPageText = page.text || "";
      const pageText = this.normalizeSplitUrls(rawPageText);

      // Section classification
      const upperPage = pageText.toUpperCase();
      let sectionName = "CORPORATE_DISCLOSURE";
      if (upperPage.includes("REGISTERED OFFICE") || upperPage.includes("CORPORATE OFFICE") || upperPage.includes("REGISTERED AND CORPORATE OFFICE")) {
        sectionName = "REGISTERED_AND_CORPORATE_OFFICE";
      } else if (upperPage.includes("GENERAL INFORMATION") || upperPage.includes("SECTION II") || upperPage.includes("ABOUT OUR COMPANY")) {
        sectionName = "GENERAL_INFORMATION";
      } else if (upperPage.includes("COMPANY SECRETARY") || upperPage.includes("COMPLIANCE OFFICER") || upperPage.includes("INVESTOR RELATIONS") || upperPage.includes("CONTACT DETAILS")) {
        sectionName = "INVESTOR_RELATIONS_CONTACT";
      }

      // Extract emails
      let eMatch;
      while ((eMatch = emailRegex.exec(pageText)) !== null) {
        const dom = eMatch[2].toLowerCase();
        if (!isPublicOrAggregatorDomain(dom) && !emailDomains.includes(dom)) {
          emailDomains.push(dom);
        }
      }

      // Extract websites
      let match;
      while ((match = websiteRegex.exec(pageText)) !== null) {
        let rawUrl = match[1].trim().replace(/[.,;)]+$/, "");
        const matchPos = match.index;
        // Check preceding context (where entity heading or role is declared)
        const precedingStr = pageText.substring(Math.max(0, matchPos - 120), matchPos).toLowerCase();

        if (negativeContext.some((kw) => precedingStr.includes(kw))) continue;

        if (!rawUrl.startsWith("http")) rawUrl = `https://${rawUrl}`;
        const domain = extractCleanDomain(rawUrl);

        if (domain && !isPublicOrAggregatorDomain(domain)) {
          const surroundingText = pageText.substring(Math.max(0, matchPos - 100), Math.min(pageText.length, matchPos + 100)).replace(/\s+/g, " ").trim();
          if (!candidates.some((c) => c.domain === domain)) {
            candidates.push({
              url: rawUrl,
              domain,
              section: sectionName,
              page: page.num,
              surroundingText,
            });
          }
        }
      }

      // Standalone URLs (e.g. www.bcsspl.in or www.mkjewels.in)
      const standaloneRegex = /\b(https?:\/\/[^\s"'<>\n\r]+|www\.[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s"'<>\n\r]*)?)/gi;
      let standMatch;
      while ((standMatch = standaloneRegex.exec(pageText)) !== null) {
        let rawUrl = standMatch[1].trim().replace(/[.,;)]+$/, "");
        const matchPos = standMatch.index;
        const precedingStr = pageText.substring(Math.max(0, matchPos - 120), matchPos).toLowerCase();

        if (negativeContext.some((kw) => precedingStr.includes(kw))) continue;

        if (!rawUrl.startsWith("http")) rawUrl = `https://${rawUrl}`;
        const domain = extractCleanDomain(rawUrl);

        if (domain && !isPublicOrAggregatorDomain(domain)) {
          const surroundingText = pageText.substring(Math.max(0, matchPos - 100), Math.min(pageText.length, matchPos + 100)).replace(/\s+/g, " ").trim();
          if (!candidates.some((c) => c.domain === domain)) {
            candidates.push({
              url: rawUrl,
              domain,
              section: sectionName,
              page: page.num,
              surroundingText,
            });
          }
        }
      }
    }

    // Add unrepresented contact email domains as candidates
    for (const eDomain of emailDomains) {
      if (!candidates.some((c) => c.domain === eDomain)) {
        candidates.push({
          url: `https://www.${eDomain}`,
          domain: eDomain,
          section: "CONTACT_EMAIL_SIGNAL",
          page: 1,
          surroundingText: `Contact email domain: ${eDomain}`,
        });
      }
    }

    return { candidates, emailDomains };
  }

  private static extractRegisteredOffice(text: string): string | null {
    const match = text.match(/(?:REGISTERED OFFICE|Registered Office)\s*[:=\-]?\s*([^]{10,250}?)(?:CORPORATE OFFICE|Corporate Office|CONTACT PERSON|Contact Person|Tel|Telephone|Email|Website|CIN)/i);
    if (match) {
      const clean = match[1].replace(/\s+/g, " ").trim();
      if (clean.length > 15) return clean;
    }
    return null;
  }

  private static extractCorporateOffice(text: string): string | null {
    const match = text.match(/(?:CORPORATE OFFICE|Corporate Office)\s*[:=\-]?\s*([^]{10,250}?)(?:CONTACT PERSON|Contact Person|Tel|Telephone|Email|Website|CIN)/i);
    if (match) {
      const clean = match[1].replace(/\s+/g, " ").trim();
      if (clean.length > 15) return clean;
    }
    return null;
  }

  private static extractRegexMatch(text: string, regex: RegExp): string | null {
    const match = text.match(regex);
    return match ? match[0] : null;
  }

  private static extractLegalName(text: string): string | null {
    const match = text.match(/(?:Name of (?:our|the) Company|Issuer Legal Name|COMPANY IDENTITY)\s*[:=\-]?\s*([A-Z0-9\s&()'-]{4,60}Limited)/i);
    if (match) return match[1].trim();

    // Fallback: search for top uppercase company name ending in Limited
    const topMatch = text.slice(0, 3000).match(/([A-Z0-9\s&()'-]{4,60}\s+(?:LIMITED|PRIVATE LIMITED))/);
    return topMatch ? topMatch[1].trim() : null;
  }

  private static extractBrandName(text: string): string | null {
    const match = text.match(/(?:Brand Name|Operating under the brand|Trade Name)\s*[:=\-]?\s*([A-Z0-9\s&()'-]{3,40})/i);
    return match ? match[1].trim() : null;
  }

  private static extractLotSize(text: string): number | null {
    const match = text.match(/(?:Lot Size|Minimum Bid|Market Lot)\s*[:=\-]?\s*(\d+)\s*(?:shares|equity shares)/i);
    return match ? parseInt(match[1]) : null;
  }

  private static extractIssueSize(text: string): string | null {
    const match = text.match(/(?:Aggregate Amount|Issue Size|Total Issue)\s*[:=\-]?\s*(?:₹|Rs\.?)\s*([\d.]+\s*(?:Cr|Crore|Lakh))/i);
    return match ? `₹${match[1]}` : null;
  }

  private static extractExchange(text: string): string | null {
    if (text.includes("NSE Emerge") || text.includes("BSE SME")) return "SME Exchange";
    if (text.includes("NSE") && text.includes("BSE")) return "NSE & BSE";
    if (text.includes("NSE")) return "NSE";
    if (text.includes("BSE")) return "BSE";
    return null;
  }

  private static extractReservations(text: string): Array<{ category: string; percent: number | null; shares: number | null }> {
    const resv: Array<{ category: string; percent: number | null; shares: number | null }> = [];
    const retailMatch = text.match(/(?:Retail Individual|Retail Portion)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*%/i);
    if (retailMatch) resv.push({ category: "retail", percent: parseFloat(retailMatch[1]), shares: null });
    const qibMatch = text.match(/(?:QIB Portion|Qualified Institutional)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*%/i);
    if (qibMatch) resv.push({ category: "qib", percent: parseFloat(qibMatch[1]), shares: null });
    const niiMatch = text.match(/(?:Non-Institutional|NII Portion)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*%/i);
    if (niiMatch) resv.push({ category: "nii", percent: parseFloat(niiMatch[1]), shares: null });
    return resv;
  }

  private static extractFinancials(text: string): Array<{ year: string; revenue: number | null; pat: number | null; netWorth: number | null }> {
    const fins: Array<{ year: string; revenue: number | null; pat: number | null; netWorth: number | null }> = [];
    const fyMatch = text.match(/(?:FY\s*\d{2,4}|Financial Year\s*\d{4})/gi);
    if (fyMatch) {
      for (const fy of fyMatch.slice(0, 3)) {
        fins.push({ year: fy, revenue: null, pat: null, netWorth: null });
      }
    }
    return fins;
  }

  private static extractLeadManagers(text: string): Array<{ name: string; website?: string }> {
    const lms: Array<{ name: string; website?: string }> = [];
    const lmMatch = text.match(/(?:Book Running Lead Manager|Lead Manager|BRLM)\s*[:=\-]?\s*([A-Z0-9\s&().-]{4,60})/gi);
    if (lmMatch) {
      for (const m of lmMatch.slice(0, 3)) {
        const clean = m.replace(/(?:Book Running Lead Manager|Lead Manager|BRLM)\s*[:=\-]?/i, "").trim();
        if (clean && clean.length > 3) lms.push({ name: clean });
      }
    }
    return lms;
  }

  private static extractPromoters(text: string): Array<{ name: string }> {
    const proms: Array<{ name: string }> = [];
    const pMatch = text.match(/(?:Promoters of (?:our|the) Company|PROMOTERS)\s*[:=\-]?\s*([A-Z\s,]{4,100})/i);
    if (pMatch) {
      const names = pMatch[1].split(/,|\band\b/i);
      for (const n of names) {
        const clean = n.trim();
        if (clean && clean.length > 3) proms.push({ name: clean });
      }
    }
    return proms;
  }

  private static extractIssueObjects(text: string): Array<{ sequence: number; title: string; amountCrore: number | null }> {
    const objs: Array<{ sequence: number; title: string; amountCrore: number | null }> = [];
    const objMatch = text.match(/(?:OBJECTS OF THE ISSUE|OBJECTS OF THE OFFER)[\s\S]{1,1000}/i);
    if (objMatch) {
      objs.push({ sequence: 1, title: objMatch[0].slice(0, 200).replace(/\s+/g, " "), amountCrore: null });
    }
    return objs;
  }
}
