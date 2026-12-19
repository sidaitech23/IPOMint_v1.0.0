import { ocrIssuerPdf } from "./IssuerPdfOcr";
import {
  db,
  companiesTable,
  companyDomainCandidatesTable,
  ipoDocumentsTable,
  ipoSourceDataTable,
  companyDomainHistoryTable,
  iposTable,
  companyLogosTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { CompanyDomainVerifier, DomainVerificationResult } from "./companyDomainVerifier";
import { CompanyRepository } from "./companyRepository";
import { extractCleanDomain, isPublicOrAggregatorDomain } from "./logo/domainUtils";
import { LogoResolver } from "./logo/LogoResolver";
import { NseClient } from "./NseClient";
import { logger } from "../lib/logger";
import crypto from "crypto";
import fs from "fs";
import { fileURLToPath } from "url";
import { PDFParse } from "pdf-parse";
import { SebiDocumentCacheService } from "./SebiDocumentCacheService";
import { SebiDocumentResolver } from "./SebiDocumentResolver";

export interface OfficialWebsiteResolutionOptions {
  ipoId?: string;
  companyId: string;
  legalName: string;
  brandName?: string | null;
  cin?: string | null;
  isin?: string | null;
  symbol?: string | null;
  exchange?: string | null;
  rhpUrl?: string | null;
  drhpUrl?: string | null;
  dryRun?: boolean;
}

export interface OfficialWebsiteResolutionResult {
  officialWebsite: string | null;
  domain: string | null;
  source: 'RHP' | 'DRHP' | 'SEBI' | 'NSE_BSE' | 'VERIFIED_CORPORATE_SITE' | 'MANUAL' | 'NONE';
  sourceUrl: string | null;
  confidence: number;
  verified: boolean;
  evidence: Record<string, any>;
  failureReason?: string;
  candidateDomain?: string | null;
  status:
    | 'RESOLVED_RHP'
    | 'RESOLVED_DRHP'
    | 'RESOLVED_EXCHANGE'
    | 'RESOLVED_MANUAL'
    | 'NO_DOCUMENT'
    | 'NO_WEBSITE_IN_DOCUMENT'
    | 'DOMAIN_UNREACHABLE'
    | 'IDENTITY_MISMATCH'
    | 'AMBIGUOUS'
    | 'MANUAL_REVIEW';
}

export class OfficialCompanyWebsiteResolver {
  /**
   * Main entry point to resolve an official company website and domain.
   */
  public static async resolveCompanyWebsite(
    opts: OfficialWebsiteResolutionOptions
  ): Promise<OfficialWebsiteResolutionResult> {
    const { companyId, legalName, brandName, rhpUrl, drhpUrl, cin, isin, symbol, exchange, ipoId } = opts;

    logger.info(
      { companyId, legalName, brandName, rhpUrl, drhpUrl },
      "[OfficialCompanyWebsiteResolver] Resolving website for company"
    );

    // 1. Check existing canonical record in DB first
    const existingCompany = await db.query.companiesTable.findFirst({
      where: eq(companiesTable.id, companyId),
    });

    if (existingCompany?.manualDomainLocked && existingCompany.companyDomain) {
      return {
        officialWebsite: existingCompany.officialWebsite || `https://${existingCompany.companyDomain}`,
        domain: existingCompany.companyDomain,
        source: 'MANUAL',
        sourceUrl: existingCompany.domainSourceUrl || null,
        confidence: 100,
        verified: true,
        evidence: { manualLock: true },
        status: 'RESOLVED_MANUAL',
      };
    }

    const candidates: Array<{
      url: string;
      domain: string;
      source: 'RHP' | 'DRHP' | 'SEBI' | 'NSE_BSE' | 'VERIFIED_CORPORATE_SITE';
      sourceUrl?: string;
      extractedEmailDomains: string[];
    }> = [];

    let lastDownloadError: string | null = null;

    // 2. Parse RHP/DRHP documents or stored document records if present
    if (ipoId) {
      let docRecords = await db.query.ipoDocumentsTable.findMany({
        where: eq(ipoDocumentsTable.ipoId, ipoId),
      });

      // If no stored documents found, trigger official regulatory document discovery
      if (docRecords.length === 0) {
        logger.info({ ipoId, legalName }, "[OfficialCompanyWebsiteResolver] Stored documents empty; discovering official filings");
        try {
          await SebiDocumentResolver.discoverSebiDocuments({
            ipoId,
            companyName: legalName,
            symbol: symbol || undefined,
            cin: cin || undefined,
            rhpUrl: rhpUrl || undefined,
            drhpUrl: drhpUrl || undefined,
          });
          docRecords = await db.query.ipoDocumentsTable.findMany({
            where: eq(ipoDocumentsTable.ipoId, ipoId),
          });
        } catch (discErr: any) {
          logger.debug({ ipoId, err: discErr.message }, "[OfficialCompanyWebsiteResolver] Official document discovery failed");
        }
      }

      for (const doc of docRecords) {
        if (doc.documentUrl && !doc.documentUrl.includes("how-drhp-works") && !doc.documentUrl.includes("filed-ipo-drhp")) {
          const isRhp = doc.documentType === 'RHP' || /rhp/i.test(doc.documentName || "") || /rhp/i.test(doc.documentUrl);
          const isDrhp = doc.documentType === 'DRHP' || /drhp/i.test(doc.documentName || "") || /drhp/i.test(doc.documentUrl);
          
          const extracted = await this.extractWebsiteFromUrlOrPdf(doc.documentUrl, isRhp ? 'RHP' : isDrhp ? 'DRHP' : 'SEBI');
          candidates.push(...extracted.candidates);
          if (extracted.downloadError) lastDownloadError = extracted.downloadError;
        }
      }
    }

    if (rhpUrl && !rhpUrl.includes("how-drhp-works")) {
      const extracted = await this.extractWebsiteFromUrlOrPdf(rhpUrl, 'RHP');
      candidates.push(...extracted.candidates);
      if (extracted.downloadError) lastDownloadError = extracted.downloadError;
    }
    if (drhpUrl && !drhpUrl.includes("how-drhp-works")) {
      const extracted = await this.extractWebsiteFromUrlOrPdf(drhpUrl, 'DRHP');
      candidates.push(...extracted.candidates);
      if (extracted.downloadError) lastDownloadError = extracted.downloadError;
    }

    // 3. Active NSE / BSE Fallback API call if candidate list is empty
    if (candidates.length === 0 && symbol) {
      try {
        const nseRes = await NseClient.fetchIpoSubscription(symbol);
        if (nseRes && nseRes.companyName) {
          const nseCandidates = this.extractWebsiteFromRawText(JSON.stringify(nseRes), 'NSE_BSE');
          candidates.push(...nseCandidates);
        }
      } catch (err: any) {
        logger.debug({ symbol, err: err.message }, "[OfficialCompanyWebsiteResolver] NSE issuer fallback fetch failed");
      }
    }

    // Filter out public/aggregator domains (like nseindia.com, chittorgarh.com, gmail.com)
    const validCandidates = candidates.filter((c) => !isPublicOrAggregatorDomain(c.domain));

    if (validCandidates.length === 0) {
      const status = (rhpUrl || drhpUrl) ? 'NO_WEBSITE_IN_DOCUMENT' : 'NO_DOCUMENT';
      const failureReason = lastDownloadError || ((rhpUrl || drhpUrl) ? "WEBSITE_LABEL_NOT_FOUND" : "NO_RHP_REFERENCE");
      
      logger.info(
        { companyId, legalName, status, failureReason },
        "[OfficialCompanyWebsiteResolver] No valid candidate extracted from official documents."
      );

      return {
        officialWebsite: null,
        domain: null,
        source: 'NONE',
        sourceUrl: null,
        confidence: 0,
        verified: false,
        evidence: { candidatesFound: 0 },
        failureReason,
        status,
      };
    }

    // 4. Verify each candidate using CompanyDomainVerifier
    let bestResult: OfficialWebsiteResolutionResult | null = null;

    for (const cand of validCandidates) {
      const verResult: DomainVerificationResult = await CompanyDomainVerifier.verifyDomain(
        legalName,
        cand.domain,
        cand.source,
        cand.sourceUrl || null,
        cin || null,
        symbol || null,
        brandName || null,
        cand.extractedEmailDomains[0] ? `cs@${cand.extractedEmailDomains[0]}` : null
      );

      const candId = `cand_${crypto.randomUUID()}`;
      const isVerified = verResult.verified && verResult.confidence >= 80;
      const status = isVerified
        ? (cand.source === 'RHP' ? 'RESOLVED_RHP' : cand.source === 'DRHP' ? 'RESOLVED_DRHP' : 'RESOLVED_EXCHANGE')
        : verResult.confidence < 30 ? 'IDENTITY_MISMATCH' : 'AMBIGUOUS';

      // Persist candidate to company_domain_candidates table for full auditability
      try {
        if (!opts.dryRun) await db.insert(companyDomainCandidatesTable).values({
          id: candId,
          companyId,
          candidateDomain: cand.domain,
          candidateWebsite: cand.url,
          source: cand.source,
          sourceUrl: cand.sourceUrl || cand.url,
          confidence: Math.round(verResult.confidence),
          verificationStatus: isVerified ? 'verified' : 'rejected',
          evidenceJson: JSON.stringify({
            verifierReason: verResult.failureReason || verResult.verificationMethod,
            emailDomains: cand.extractedEmailDomains,
          }),
          failureReason: isVerified ? undefined : (verResult.failureReason || verResult.verificationMethod),
        });
      } catch (err: any) {
        logger.warn({ err: err.message }, "[OfficialCompanyWebsiteResolver] Failed to write candidate record");
      }

      if (isVerified) {
        bestResult = {
          officialWebsite: cand.url,
          domain: cand.domain,
          source: cand.source,
          sourceUrl: cand.sourceUrl || cand.url,
          confidence: Math.round(verResult.confidence),
          verified: true,
          evidence: {
            verResultReason: verResult.verificationMethod,
            evidence: verResult.source,
          },
          candidateDomain: cand.domain,
          status,
        };
        break; // Stop at first verified high-confidence domain
      }
    }

    if (bestResult && bestResult.verified) {
      if (!opts.dryRun) {
        // Update canonical company record via atomic transaction
        await CompanyRepository.saveCompanyDomain(
          companyId,
          bestResult.domain,
          bestResult.officialWebsite,
          bestResult.source,
          bestResult.confidence,
          true,
          `Verified official website from ${bestResult.source}`
        );

        // Auto-trigger immediate Logo resolution for verified canonical domain
        try {
          const logoRes = await LogoResolver.resolveCompanyLogoAsync({
            id: ipoId || companyId,
            companyId,
            name: legalName,
            companyDomain: bestResult.domain,
            domainVerified: true,
            domainConfidence: bestResult.confidence,
            officialWebsite: bestResult.officialWebsite,
          });

          if (!logoRes.verified || !logoRes.url) {
            return bestResult; // Keep last known good logo on transient failure.
          }
          const logoUrl = logoRes.url;
        const logoSource = logoRes.provider;

        // Update companiesTable with resolved logo
        await db
          .update(companiesTable)
          .set({
            logoUrl,
            logoSource,
            logoConfidence: logoRes.confidence,
            updatedAt: new Date(),
          })
          .where(eq(companiesTable.id, companyId));

        // Update linked iposTable records
        await db
          .update(iposTable)
          .set({
            logoUrl,
            logoSource,
            companyDomain: bestResult.domain,
            updatedAt: new Date(),
          })
          .where(eq(iposTable.companyId, companyId));

        // Audit log in companyLogosTable
        await db.insert(companyLogosTable).values({
          id: `logo_${crypto.randomUUID()}`,
          companyId,
          ipoId: ipoId || companyId,
          companyDomain: bestResult.domain,
          logoUrl,
          source: logoSource,
          verificationStatus: logoRes.verified ? 'verified' : 'unverified',
          confidenceScore: logoRes.confidence,
          lastCheckedAt: new Date(),
        });
      } catch (logoErr: any) {
        logger.warn({ companyId, err: logoErr.message }, "[OfficialCompanyWebsiteResolver] Auto logo resolution post-verification failed");
      }
    }

    return bestResult;
  }

    return {
      officialWebsite: null,
      domain: null,
      source: 'NONE',
      sourceUrl: null,
      confidence: 0,
      verified: false,
      evidence: { candidatesEvaluated: validCandidates.length },
      failureReason: "WEBSITE_CANDIDATE_FOUND_BUT_REJECTED",
      candidateDomain: validCandidates[0]?.domain || null,
      status: 'IDENTITY_MISMATCH',
    };
  }

  /**
   * Helper to extract website URLs and email signals from text content or document URLs
   */
  private static async extractWebsiteFromUrlOrPdf(
    urlOrText: string,
    source: 'RHP' | 'DRHP' | 'SEBI' | 'NSE_BSE'
  ): Promise<{ candidates: Array<{ url: string; domain: string; source: 'RHP' | 'DRHP' | 'SEBI' | 'NSE_BSE'; sourceUrl?: string; extractedEmailDomains: string[] }>; downloadError?: string }> {
    const candidates: Array<{ url: string; domain: string; source: 'RHP' | 'DRHP' | 'SEBI' | 'NSE_BSE'; sourceUrl?: string; extractedEmailDomains: string[] }> = [];

    // If it's a local file URL or file path
    const isLocalFile = urlOrText.startsWith("file://") || (urlOrText.toLowerCase().includes(".pdf") && fs.existsSync(urlOrText));
    if (isLocalFile) {
      try {
        let localPath = urlOrText.startsWith("file://")
          ? (process.platform === "win32" ? urlOrText.replace(/^file:\/\/\/?/, "") : fileURLToPath(urlOrText))
          : urlOrText;
        if (!fs.existsSync(localPath)) {
          return { candidates, downloadError: "FILE_NOT_FOUND" };
        }
        const buffer = fs.readFileSync(localPath);
        const headerMagic = buffer.slice(0, 4).toString("ascii");
        if (!headerMagic.startsWith("%PDF")) {
          return { candidates, downloadError: "DOCUMENT_RESPONSE_NOT_PDF" };
        }

        let rawText = "";
        try {
          const parser = new PDFParse({ data: buffer });
          const parseResult = await parser.getText({ first: 100 });
          rawText = parseResult.text || "";
          await parser.destroy();
        } catch (pdfErr: any) {
          logger.warn({ path: localPath, err: pdfErr.message }, "[OfficialCompanyWebsiteResolver] Local PDF text parse error");
          return { candidates, downloadError: "PDF_PARSE_EXCEPTION" };
        }

        if ((!rawText || rawText.trim().length < 50) && process.env.ISSUER_OCR_ENABLED === "true") {
          try { rawText = await ocrIssuerPdf(buffer); }
          catch (error: any) {
            return { candidates, downloadError: `OCR_FAILED: ${error.message}` };
          }
        }
        if (!rawText || rawText.trim().length < 50) {
          return { candidates, downloadError: "PDF_EXTRACTED_TEXT_EMPTY" };
        }

        const extractedTextCandidates = this.extractWebsiteFromRawText(rawText, source, urlOrText);
        candidates.push(...extractedTextCandidates);
        return { candidates };
      } catch (err: any) {
        return { candidates, downloadError: "LOCAL_FILE_READ_ERROR" };
      }
    }

    // If it's a direct URL string
    if (urlOrText.startsWith("http://") || urlOrText.startsWith("https://")) {
      const extractedDomain = extractCleanDomain(urlOrText);
      
      // If it's a PDF link, attempt cached download and binary text extraction
      if (urlOrText.toLowerCase().includes(".pdf") || urlOrText.toLowerCase().includes("rhp") || urlOrText.toLowerCase().includes("drhp")) {
        try {
          const docHash = crypto.createHash("md5").update(urlOrText).digest("hex");
          const downloadRes = await SebiDocumentCacheService.downloadAndCacheDocument(`doc_${docHash}`, urlOrText);

          if (!downloadRes.success || !downloadRes.buffer) {
            return { candidates, downloadError: downloadRes.errorCode || "DOCUMENT_DOWNLOAD_FAILED" };
          }

          const buffer = downloadRes.buffer;
          const headerMagic = buffer.slice(0, 4).toString("ascii");

          if (!headerMagic.startsWith("%PDF")) {
            return { candidates, downloadError: "DOCUMENT_RESPONSE_NOT_PDF" };
          }

          // Parse text from PDF buffer using robust binary parser (bounded first 100 pages include later corporate contact sections; deeper/scanned documents may still need review)
          let rawText = "";
          try {
            const parser = new PDFParse({ data: buffer });
            const parseResult = await parser.getText({ first: 100 });
            rawText = parseResult.text || "";
            await parser.destroy();
          } catch (pdfErr: any) {
            logger.warn({ url: urlOrText, err: pdfErr.message }, "[OfficialCompanyWebsiteResolver] PDF text parse error");
            return { candidates, downloadError: "PDF_PARSE_EXCEPTION" };
          }

          if ((!rawText || rawText.trim().length < 50) && process.env.ISSUER_OCR_ENABLED === "true") {
          try { rawText = await ocrIssuerPdf(buffer); }
          catch (error: any) {
            return { candidates, downloadError: `OCR_FAILED: ${error.message}` };
          }
        }
        if (!rawText || rawText.trim().length < 50) {
            return { candidates, downloadError: "PDF_EXTRACTED_TEXT_EMPTY" };
          }

          const extractedTextCandidates = this.extractWebsiteFromRawText(rawText, source, urlOrText);
          candidates.push(...extractedTextCandidates);
          return { candidates };
        } catch (err: any) {
          const isTimeout = err.name === "AbortError" || err.message?.includes("timeout");
          return { candidates, downloadError: isTimeout ? "DOCUMENT_DOWNLOAD_TIMEOUT" : "OFFICIAL_DOCUMENT_URL_NOT_FOUND" };
        }
      }

      if (extractedDomain && !isPublicOrAggregatorDomain(extractedDomain)) {
        candidates.push({
          url: urlOrText,
          domain: extractedDomain,
          source,
          sourceUrl: urlOrText,
          extractedEmailDomains: [],
        });
      }
      return { candidates };
    }

    // Otherwise treat as raw text snippet
    const rawCandidates = this.extractWebsiteFromRawText(urlOrText, source);
    return { candidates: rawCandidates };
  }

  /**
   * Robust Regex extraction of website and email domain signals from document raw text
   * Filters out negative context (BRLM, Lead Manager, Registrar, SEBI, NSE, BSE, Depository).
   */
  private static extractWebsiteFromRawText(
    rawText: string,
    source: 'RHP' | 'DRHP' | 'SEBI' | 'NSE_BSE',
    sourceUrl?: string
  ): Array<{ url: string; domain: string; source: 'RHP' | 'DRHP' | 'SEBI' | 'NSE_BSE'; sourceUrl?: string; extractedEmailDomains: string[] }> {
    const results: Array<{ url: string; domain: string; source: 'RHP' | 'DRHP' | 'SEBI' | 'NSE_BSE'; sourceUrl?: string; extractedEmailDomains: string[] }> = [];

    // Normalize split URLs across line breaks
    const text = rawText
      .replace(/(https?:\/\/|www\.)\s*\r?\n\s*/gi, "$1")
      .replace(/([a-zA-Z0-9-]+)\.\s*\r?\n\s*([a-zA-Z]{2,10}(?:\.[a-zA-Z]{2,6})?)\b/gi, "$1.$2")
      .replace(/\b(www)\s*\.\s*([a-zA-Z0-9-]+)\s*\.\s*([a-zA-Z]{2,10})\b/gi, "$1.$2.$3");

    // Negative context keywords to reject non-issuer domains
    const negativeContextKeywords = [
      "registrar",
      "lead manager",
      "brlm",
      "sebi",
      "nse",
      "bse",
      "depository",
      "cdsl",
      "nsdl",
      "merchant banker",
      "legal counsel",
      "legal adviser",
      "statutory auditor",
      "auditor",
      "bankers to the offer",
      "syndicate member",
      "sponsor bank"
    ];

    // 1. Extract Email signals (e.g. cs@momsbelief.com)
    const emailRegex = /([a-zA-Z0-9._%+-]+@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,}))/g;
    const emailDomains: string[] = [];
    let emailMatch;
    while ((emailMatch = emailRegex.exec(text)) !== null) {
      const eDomain = emailMatch[2].toLowerCase();
      if (!isPublicOrAggregatorDomain(eDomain) && !emailDomains.includes(eDomain)) {
        emailDomains.push(eDomain);
      }
    }

    // 2. Extract Website fields (e.g. Website: www.momsbelief.com or Corporate Website: https://momsbelief.com)
    const websiteRegex = /(?:website|web site|corporate website|company website|issuer website|website of the company|website of our company|website \/ investor relations|website address|web address|official url|url)\s*[:=\-]?\s*(https?:\/\/[^\s"'<>\n\r]+|www\.[^\s"'<>\n\r]+|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/gi;
    let webMatch;
    while ((webMatch = websiteRegex.exec(text)) !== null) {
      let rawUrl = webMatch[1].trim().replace(/[.,;)]+$/, "");
      const matchPos = webMatch.index;
      const surroundingRegion = text.substring(Math.max(0, matchPos - 350), Math.min(text.length, matchPos + rawUrl.length + 80)).toLowerCase();

      // Skip match if negative context keywords surround it (registrar, lead manager, auditor, etc.)
      const hasNegativeContext = negativeContextKeywords.some((kw) => surroundingRegion.includes(kw));
      if (hasNegativeContext) {
        continue;
      }

      if (!rawUrl.startsWith("http")) {
        rawUrl = `https://${rawUrl}`;
      }
      const domain = extractCleanDomain(rawUrl);
      if (domain && !isPublicOrAggregatorDomain(domain)) {
        results.push({
          url: rawUrl,
          domain,
          source,
          sourceUrl: sourceUrl || undefined,
          extractedEmailDomains: emailDomains,
        });
      }
    }

    // 3. Extract Standalone URLs (e.g. www.bcsspl.in or www.mkjewels.in appearing directly in contact/office sections)
    const standaloneRegex = /\b(https?:\/\/[^\s"'<>\n\r]+|www\.[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s"'<>\n\r]*)?)/gi;
    let standMatch;
    while ((standMatch = standaloneRegex.exec(text)) !== null) {
      let rawUrl = standMatch[1].trim().replace(/[.,;)]+$/, "");
      const matchPos = standMatch.index;
      const surroundingRegion = text.substring(Math.max(0, matchPos - 350), Math.min(text.length, matchPos + rawUrl.length + 80)).toLowerCase();

      const hasNegativeContext = negativeContextKeywords.some((kw) => surroundingRegion.includes(kw));
      if (hasNegativeContext) {
        continue;
      }

      if (!rawUrl.startsWith("http")) {
        rawUrl = `https://${rawUrl}`;
      }
      const domain = extractCleanDomain(rawUrl);
      if (domain && !isPublicOrAggregatorDomain(domain) && !results.some(r => r.domain === domain)) {
        results.push({
          url: rawUrl,
          domain,
          source,
          sourceUrl: sourceUrl || undefined,
          extractedEmailDomains: emailDomains,
        });
      }
    }

    // 4. Contact email domain signals (e.g. compliance@bcsspl.in -> www.bcsspl.in)
    for (const eDomain of emailDomains) {
      if (!results.some(r => r.domain === eDomain)) {
        results.push({
          url: `https://www.${eDomain}`,
          domain: eDomain,
          source,
          sourceUrl: sourceUrl || undefined,
          extractedEmailDomains: emailDomains,
        });
      }
    }

    return results;
  }

  public static async resolveOfficialDomain(
    opts: OfficialWebsiteResolutionOptions
  ): Promise<OfficialWebsiteResolutionResult> {
    return this.resolveCompanyWebsite(opts);
  }

  public static async setOfficialCompanyDomain(opts: {
    companyId: string;
    officialWebsite: string;
    companyDomain: string;
    reason?: string;
  }): Promise<void> {
    const { companyId, officialWebsite, companyDomain, reason } = opts;

    await db
      .update(companiesTable)
      .set({
        officialWebsite,
        companyDomain,
        domainVerified: true,
        domainConfidence: 100,
        domainSource: 'MANUAL',
        manualDomainLocked: true,
        manualDomainReason: reason || 'Manual Admin Override',
        manualOfficialWebsite: officialWebsite,
        manualCompanyDomain: companyDomain,
        updatedAt: new Date(),
      })
      .where(eq(companiesTable.id, companyId));

    await db.insert(companyDomainHistoryTable).values({
      id: `hist_${crypto.randomUUID()}`,
      companyId,
      newDomain: companyDomain,
      newSource: 'MANUAL',
      confidence: 100,
      reason: reason || 'Manual Admin Override',
    });
  }
}
