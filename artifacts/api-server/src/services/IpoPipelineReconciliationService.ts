import {
  db,
  iposTable,
  companiesTable,
  ipoDocumentsTable,
  companyLogosTable,
} from "@workspace/db";
import { eq, and, gt, sql, or, isNull, inArray } from "drizzle-orm";
import { CompanyRepository } from "./companyRepository";
import { OfficialCompanyWebsiteResolver } from "./OfficialCompanyWebsiteResolver";
import { SebiDocumentResolver } from "./SebiDocumentResolver";
import { LogoResolver } from "./logo/LogoResolver";
import { LogoStorageService } from "./logo/LogoStorageService";
import { validateDomain } from "./logo/domainUtils";
import { clearIpoCache } from "../routes/ipos";
import { withJobLock } from "../lib/jobLock";
import { logger } from "../lib/logger";
import fs from "fs";
import path from "path";

export type PipelineStageOutcome =
  | "missing_company"
  | "discovery_failed"
  | "missing_document"
  | "document_identity_mismatch"
  | "website_not_found"
  | "domain_review_required"
  | "provider_failed"
  | "storage_failed"
  | "ready";

export interface IpoReconciliationOutcome {
  ipoId: string;
  name: string;
  type: string;
  status: string;
  companyId: string | null;
  companyName: string | null;
  documentType: string | null;
  documentUrl: string | null;
  extractedDomain: string | null;
  domainVerified: boolean;
  domainConfidence: number;
  logoUrl: string | null;
  logoVerified: boolean;
  pipelineStatus: PipelineStageOutcome;
  pipelineReason: string;
}

export interface BatchReconciliationReport {
  executionMode: "DRY_RUN" | "LIVE";
  startedAt: string;
  completedAt: string;
  totalExamined: number;
  missingCompanyLinks: number;
  missingOfficialDocuments: number;
  verifiedDomains: number;
  validStoredLogos: number;
  apiVisibleLogos: number;
  unresolvedCountsGroupedByReason: Record<PipelineStageOutcome, number>;
  sampleOutcomes: IpoReconciliationOutcome[];
  nextCursor: string | null;
}

export class IpoPipelineReconciliationService {
  /**
   * Reconciles a single IPO record through all 5 sequential pipeline stages.
   * Never fabricates confidence scores or guesses websites without official documents.
   */
  public static async reconcileIpo(
    ipoId: string,
    options: { dryRun?: boolean; forceRefresh?: boolean } = {}
  ): Promise<IpoReconciliationOutcome> {
    const dryRun = Boolean(options.dryRun);

    const [ipo] = await db
      .select()
      .from(iposTable)
      .where(eq(iposTable.id, ipoId))
      .limit(1);

    if (!ipo) {
      throw new Error(`[IpoPipelineReconciliationService] IPO not found: ${ipoId}`);
    }

    // ─── STAGE 1: Canonical Company Association ──────────────────────────────
    let company: { id: string; name: string; domain: string | null; verified: boolean; confidence: number } | null = null;

    try {
      if (dryRun && !ipo.companyId) {
        // Dry-run preview: determine what canonical company would be matched/created
        const canonicalId = `comp-${ipo.id.replace(/^sme-/, "")}`;
        const [existing] = await db.select().from(companiesTable).where(eq(companiesTable.id, canonicalId)).limit(1);
        company = existing ? {
          id: existing.id,
          name: existing.displayName || existing.legalName,
          domain: existing.domainVerified ? existing.companyDomain : null,
          verified: !!existing.domainVerified,
          confidence: existing.domainConfidence ?? 0,
        } : {
          id: canonicalId,
          name: ipo.name,
          domain: null,
          verified: false,
          confidence: 0,
        };
      } else {
        company = await CompanyRepository.getOrCreateCompanyForIpo({
          id: ipo.id,
          name: ipo.name,
          symbol: ipo.symbol,
          companyId: ipo.companyId,
        });
      }
    } catch (err: any) {
      logger.warn({ ipoId, err: err.message }, "[Reconciliation] Stage 1: Failed company association");
      return this.finalizeOutcome(ipo, {
        companyId: null,
        companyName: ipo.name,
        documentType: null,
        documentUrl: null,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        logoUrl: null,
        logoVerified: false,
        pipelineStatus: "missing_company",
        pipelineReason: `Could not associate canonical company: ${err.message}`,
      }, dryRun);
    }

    // Check manual locks on company
    const [compRecord] = await db.select().from(companiesTable).where(eq(companiesTable.id, company.id)).limit(1);
    
    // 1. If manual domain is locked AND a logo is present, preserve it directly as manual_locked
    if ((compRecord?.manualDomainLocked || (compRecord as any)?.manualLogoLocked) && compRecord?.logoUrl) {
      return this.finalizeOutcome(ipo, {
        companyId: company.id,
        companyName: company.name,
        documentType: "MANUAL",
        documentUrl: null,
        extractedDomain: compRecord.manualCompanyDomain || compRecord.companyDomain,
        domainVerified: true,
        domainConfidence: 100,
        logoUrl: compRecord.logoUrl,
        logoVerified: true,
        pipelineStatus: "ready",
        pipelineReason: "manual_locked",
      }, dryRun);
    }

    const effectiveDomain = (compRecord as any)?.manualCompanyDomain || compRecord?.companyDomain;
    const isDomainLocked = !!(compRecord as any)?.manualDomainLocked;

    // 2. If domain is manually locked or verified with high confidence, retrieve missing logo
    if (
      (isDomainLocked || (compRecord?.domainVerified && (compRecord.domainConfidence ?? 0) >= 80)) &&
      effectiveDomain &&
      validateDomain(effectiveDomain)
    ) {
      const logoRes = await LogoResolver.resolveCompanyLogoAsync({
        id: ipo.id,
        name: company.name,
        companyId: company.id,
        companyDomain: effectiveDomain,
        domainVerified: true,
        domainConfidence: compRecord?.domainConfidence ?? 100,
        manualLogoLocked: (compRecord as any)?.manualLogoLocked,
        manualLogoUrl: compRecord?.logoUrl,
      }, { dryRun });

      if (logoRes.verified && logoRes.url) {
        if (!dryRun) {
          try {
            await db
              .update(companiesTable)
              .set({
                logoUrl: logoRes.url,
                logoSource: logoRes.provider || "verified_domain_retrieval",
                logoConfidence: logoRes.confidence || 90,
                updatedAt: new Date(),
              })
              .where(eq(companiesTable.id, company.id));
          } catch (err: any) {
            logger.warn({ companyId: company.id, err: err.message }, "[Reconciliation] Failed updating company logo");
          }
        }

        return this.finalizeOutcome(ipo, {
          companyId: company.id,
          companyName: company.name,
          documentType: isDomainLocked ? "MANUAL" : (compRecord?.domainSource || "REGULATORY_FILING"),
          documentUrl: compRecord?.domainSourceUrl || null,
          extractedDomain: effectiveDomain,
          domainVerified: true,
          domainConfidence: compRecord?.domainConfidence ?? 100,
          logoUrl: logoRes.url,
          logoVerified: true,
          pipelineStatus: "ready",
          pipelineReason: isDomainLocked
            ? `Manually locked domain (${effectiveDomain}) with resolved logo`
            : `Canonical domain verified (${effectiveDomain}) with valid stored logo`,
        }, dryRun);
      } else if (compRecord?.logoUrl) {
        // Keep existing valid logo if provider retrieval didn't return a newer one
        return this.finalizeOutcome(ipo, {
          companyId: company.id,
          companyName: company.name,
          documentType: isDomainLocked ? "MANUAL" : (compRecord?.domainSource || "REGULATORY_FILING"),
          documentUrl: compRecord?.domainSourceUrl || null,
          extractedDomain: effectiveDomain,
          domainVerified: true,
          domainConfidence: compRecord?.domainConfidence ?? 100,
          logoUrl: compRecord.logoUrl,
          logoVerified: true,
          pipelineStatus: "ready",
          pipelineReason: "Preserved existing stored logo on verified domain",
        }, dryRun);
      } else {
        // Domain is verified, but logo resolution failed across providers
        return this.finalizeOutcome(ipo, {
          companyId: company.id,
          companyName: company.name,
          documentType: isDomainLocked ? "MANUAL" : (compRecord?.domainSource || "REGULATORY_FILING"),
          documentUrl: compRecord?.domainSourceUrl || null,
          extractedDomain: effectiveDomain,
          domainVerified: true,
          domainConfidence: compRecord?.domainConfidence ?? 100,
          logoUrl: null,
          logoVerified: false,
          pipelineStatus: "provider_failed",
          pipelineReason: `Domain verified (${effectiveDomain}), but logo resolution failed across providers`,
        }, dryRun);
      }
    }

    // ─── STAGE 2: Official Document Discovery & Issuer Matching ─────────────
    let docRecords = await db.query.ipoDocumentsTable.findMany({
      where: eq(ipoDocumentsTable.ipoId, ipo.id),
    });

    if (docRecords.length === 0) {
      try {
        const discoveryOutcome = await SebiDocumentResolver.discoverSebiDocumentsWithStatus({
          ipoId: ipo.id,
          companyName: company.name,
          symbol: ipo.symbol,
          dryRun,
        });

        if (discoveryOutcome.discoveryStatus === "discovery_failed") {
          return this.finalizeOutcome(ipo, {
            companyId: company.id,
            companyName: company.name,
            documentType: null,
            documentUrl: null,
            extractedDomain: null,
            domainVerified: false,
            domainConfidence: 0,
            logoUrl: null,
            logoVerified: false,
            pipelineStatus: "discovery_failed",
            pipelineReason: `Document discovery failed due to network/upstream error: ${discoveryOutcome.discoveryError || "Timeout"}`,
          }, dryRun);
        }

        if (!dryRun) {
          docRecords = await db.query.ipoDocumentsTable.findMany({
            where: eq(ipoDocumentsTable.ipoId, ipo.id),
          });
        } else {
          docRecords = discoveryOutcome.documents as any;
        }
      } catch (docErr: any) {
        logger.debug({ ipoId, err: docErr.message }, "[Reconciliation] Document discovery query probe");
        return this.finalizeOutcome(ipo, {
          companyId: company.id,
          companyName: company.name,
          documentType: null,
          documentUrl: null,
          extractedDomain: null,
          domainVerified: false,
          domainConfidence: 0,
          logoUrl: null,
          logoVerified: false,
          pipelineStatus: "discovery_failed",
          pipelineReason: `Document discovery exception: ${docErr.message}`,
        }, dryRun);
      }
    }

    if (!docRecords || docRecords.length === 0) {
      return this.finalizeOutcome(ipo, {
        companyId: company.id,
        companyName: company.name,
        documentType: null,
        documentUrl: null,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        logoUrl: null,
        logoVerified: false,
        pipelineStatus: "missing_document",
        pipelineReason: "No matching filing found by configured discovery sources; further discovery required",
      }, dryRun);
    }

    // Filter by strict issuer identity matching
    const matchingDocs = docRecords.filter(d => 
      SebiDocumentResolver.matchDocumentToIssuer(d.documentUrl, d.documentName || "", company!.name, ipo.symbol)
    );

    if (matchingDocs.length === 0) {
      return this.finalizeOutcome(ipo, {
        companyId: company.id,
        companyName: company.name,
        documentType: docRecords[0]?.documentType || null,
        documentUrl: docRecords[0]?.documentUrl || null,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        logoUrl: null,
        logoVerified: false,
        pipelineStatus: "document_identity_mismatch",
        pipelineReason: "Discovered filing rejected: issuer identity mismatch with canonical company",
      }, dryRun);
    }

    // Prioritize: PROSPECTUS (1) -> RHP (2) -> UDRHP (3) -> DRHP (4)
    const priorityWeight: Record<string, number> = { PROSPECTUS: 1, RHP: 2, UDRHP: 3, DRHP: 4 };
    matchingDocs.sort((a, b) => (priorityWeight[a.documentType] || 99) - (priorityWeight[b.documentType] || 99));

    // ─── STAGE 3 & 4: Website Extraction & Domain Verification ──────────────
    // Evaluate matching documents in priority order. If a document fails download/extraction,
    // gracefully fall back to the next matching filing (e.g. RHP if Prospectus stalls).
    let activeDoc = matchingDocs[0];
    let resolutionRes: any = null;

    for (const doc of matchingDocs) {
      activeDoc = doc;
      resolutionRes = await OfficialCompanyWebsiteResolver.resolveCompanyWebsite({
        ipoId: ipo.id,
        companyId: company.id,
        legalName: company.name,
        symbol: ipo.symbol,
        rhpUrl: doc.documentUrl,
        dryRun,
      });

      if (resolutionRes.verified && (resolutionRes.confidence ?? 0) >= 80) {
        break; // Successfully resolved and verified domain
      }
    }

    if (resolutionRes.status === "NO_WEBSITE_IN_DOCUMENT" || !resolutionRes.candidateDomain) {
      return this.finalizeOutcome(ipo, {
        companyId: company.id,
        companyName: company.name,
        documentType: activeDoc.documentType,
        documentUrl: activeDoc.documentUrl,
        extractedDomain: null,
        domainVerified: false,
        domainConfidence: 0,
        logoUrl: null,
        logoVerified: false,
        pipelineStatus: "website_not_found",
        pipelineReason: resolutionRes.failureReason || "No issuer website found in statutory sections of filing",
      }, dryRun);
    }

    if (!resolutionRes.verified || (resolutionRes.confidence ?? 0) < 80) {
      return this.finalizeOutcome(ipo, {
        companyId: company.id,
        companyName: company.name,
        documentType: activeDoc.documentType,
        documentUrl: activeDoc.documentUrl,
        extractedDomain: resolutionRes.candidateDomain,
        domainVerified: false,
        domainConfidence: resolutionRes.confidence ?? 0,
        logoUrl: null,
        logoVerified: false,
        pipelineStatus: "domain_review_required",
        pipelineReason: `Candidate domain '${resolutionRes.candidateDomain}' failed reachability/confidence verification (${resolutionRes.confidence}% < 80%)`,
      }, dryRun);
    }

    // ─── STAGE 5: Logo Resolution, Validation and Storage ───────────────────
    const logoResult = await LogoResolver.resolveCompanyLogoAsync({
      id: ipo.id,
      name: company.name,
      companyId: company.id,
      companyDomain: resolutionRes.domain!,
      domainVerified: true,
      domainConfidence: resolutionRes.confidence,
    }, { forceRefresh: options.forceRefresh, dryRun });

    if (!logoResult.url) {
      return this.finalizeOutcome(ipo, {
        companyId: company.id,
        companyName: company.name,
        documentType: activeDoc.documentType,
        documentUrl: activeDoc.documentUrl,
        extractedDomain: resolutionRes.domain,
        domainVerified: true,
        domainConfidence: resolutionRes.confidence,
        logoUrl: null,
        logoVerified: false,
        pipelineStatus: "provider_failed",
        pipelineReason: "Domain verified, but external logo providers returned no valid image asset (initials fallback active)",
      }, dryRun);
    }

    // Verify storage file on disk
    if (logoResult.url.startsWith("/api/logo/files/")) {
      const storageDir = LogoStorageService.getStorageDir();
      const filename = path.basename(logoResult.url);
      const filePath = path.join(storageDir, filename);

      if (!dryRun && !fs.existsSync(filePath)) {
        return this.finalizeOutcome(ipo, {
          companyId: company.id,
          companyName: company.name,
          documentType: activeDoc.documentType,
          documentUrl: activeDoc.documentUrl,
          extractedDomain: resolutionRes.domain,
          domainVerified: true,
          domainConfidence: resolutionRes.confidence,
          logoUrl: null,
          logoVerified: false,
          pipelineStatus: "storage_failed",
          pipelineReason: `Logo file ${filename} missing from disk storage directory`,
        }, dryRun);
      }
    }

    // All stages successful: READY
    return this.finalizeOutcome(ipo, {
      companyId: company.id,
      companyName: company.name,
      documentType: activeDoc.documentType,
      documentUrl: activeDoc.documentUrl,
      extractedDomain: resolutionRes.domain,
      domainVerified: true,
      domainConfidence: resolutionRes.confidence,
      logoUrl: logoResult.url,
      logoVerified: true,
      pipelineStatus: "ready",
      pipelineReason: `Logo validated, stored, and verified via ${logoResult.provider}`,
    }, dryRun);
  }

  private static async finalizeOutcome(
    ipo: any,
    outcome: Omit<IpoReconciliationOutcome, "ipoId" | "name" | "type" | "status">,
    dryRun: boolean
  ): Promise<IpoReconciliationOutcome> {
    const fullOutcome: IpoReconciliationOutcome = {
      ipoId: ipo.id,
      name: ipo.name,
      type: ipo.type || "Mainboard",
      status: ipo.status || "closed",
      ...outcome,
    };

    if (!dryRun) {
      try {
        await db
          .update(iposTable)
          .set({
            companyId: fullOutcome.companyId || undefined,
            companyDomain: fullOutcome.extractedDomain || undefined,
            logoUrl: fullOutcome.logoVerified && fullOutcome.logoUrl ? fullOutcome.logoUrl : undefined,
            logoVerified: fullOutcome.logoVerified && fullOutcome.logoUrl ? true : undefined,
            pipelineStatus: fullOutcome.pipelineStatus,
            pipelineReason: fullOutcome.pipelineReason,
            pipelineLastCheckedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(iposTable.id, ipo.id));

        if (fullOutcome.pipelineStatus === "ready") {
          clearIpoCache();
        }
      } catch (err: any) {
        logger.error({ ipoId: ipo.id, err: err.message }, "[Reconciliation] Failed updating iposTable status");
      }
    }

    return fullOutcome;
  }

  /**
   * Runs keyset-paginated background reconciliation across Mainboard & SME IPOs.
   * Guaranteed to avoid starvation and protect against concurrent execution with job locks.
   */
  public static async runBatchReconciliation(options: {
    dryRun?: boolean;
    limit?: number;
    cursor?: string;
    forceRefresh?: boolean;
    specificIpoIds?: string[];
  } = {}): Promise<BatchReconciliationReport> {
    const dryRun = options.dryRun ?? true; // Defaults safely to DRY-RUN mode
    const limit = options.limit || 50;
    const startedAt = new Date().toISOString();

    const lockRes = await withJobLock("ipo_pipeline_reconciliation", async () => {
      logger.info(
        { dryRun, limit, cursor: options.cursor, specificCount: options.specificIpoIds?.length },
        "[ReconciliationService] Starting batch pipeline reconciliation"
      );

      // Keyset query
      let baseQuery = db.select().from(iposTable);
      let rows: any[] = [];

      if (options.specificIpoIds && options.specificIpoIds.length > 0) {
        rows = await db
          .select()
          .from(iposTable)
          .where(inArray(iposTable.id, options.specificIpoIds))
          .orderBy(iposTable.id);
      } else {
        rows = await db
          .select()
          .from(iposTable)
          .where(options.cursor ? gt(iposTable.id, options.cursor) : undefined)
          .orderBy(iposTable.id)
          .limit(limit);
      }

      const nextCursor = rows.length === limit ? rows[rows.length - 1].id : null;
      const results: IpoReconciliationOutcome[] = [];

      const reasonCounts: Record<PipelineStageOutcome, number> = {
        missing_company: 0,
        discovery_failed: 0,
        missing_document: 0,
        document_identity_mismatch: 0,
        website_not_found: 0,
        domain_review_required: 0,
        provider_failed: 0,
        storage_failed: 0,
        ready: 0,
      };

      for (const row of rows) {
        try {
          const outcome = await this.reconcileIpo(row.id, { dryRun, forceRefresh: options.forceRefresh });
          results.push(outcome);
          reasonCounts[outcome.pipelineStatus] = (reasonCounts[outcome.pipelineStatus] || 0) + 1;
        } catch (err: any) {
          logger.error({ id: row.id, err: err.message }, "[ReconciliationService] Item reconciliation failed");
          results.push({
            ipoId: row.id,
            name: row.name,
            type: row.type || "Mainboard",
            status: row.status || "closed",
            companyId: row.companyId || null,
            companyName: row.name,
            documentType: null,
            documentUrl: null,
            extractedDomain: null,
            domainVerified: false,
            domainConfidence: 0,
            logoUrl: null,
            logoVerified: false,
            pipelineStatus: "discovery_failed",
            pipelineReason: `Execution error: ${err.message}`,
          });
          reasonCounts.discovery_failed++;
        }
      }

      const report: BatchReconciliationReport = {
        executionMode: dryRun ? "DRY_RUN" : "LIVE",
        startedAt,
        completedAt: new Date().toISOString(),
        totalExamined: results.length,
        missingCompanyLinks: results.filter(r => !r.companyId || r.pipelineStatus === "missing_company").length,
        missingOfficialDocuments: results.filter(r => r.pipelineStatus === "missing_document" || r.pipelineStatus === "document_identity_mismatch").length,
        verifiedDomains: results.filter(r => r.domainVerified).length,
        validStoredLogos: results.filter(r => r.pipelineStatus === "ready").length,
        apiVisibleLogos: results.filter(r => r.logoVerified && r.logoUrl != null).length,
        unresolvedCountsGroupedByReason: reasonCounts,
        sampleOutcomes: results.slice(0, 15),
        nextCursor,
      };

      logger.info(
        {
          total: report.totalExamined,
          ready: report.validStoredLogos,
          missingDocs: report.missingOfficialDocuments,
          nextCursor,
        },
        "[ReconciliationService] Batch reconciliation completed"
      );

      return report;
    });

    if (lockRes.ran && lockRes.result) {
      return lockRes.result;
    }

    return {
      executionMode: dryRun ? "DRY_RUN" : "LIVE",
      startedAt,
      completedAt: new Date().toISOString(),
      totalExamined: 0,
      missingCompanyLinks: 0,
      missingOfficialDocuments: 0,
      verifiedDomains: 0,
      validStoredLogos: 0,
      apiVisibleLogos: 0,
      unresolvedCountsGroupedByReason: {
        missing_company: 0,
        discovery_failed: 0,
        missing_document: 0,
        document_identity_mismatch: 0,
        website_not_found: 0,
        domain_review_required: 0,
        provider_failed: 0,
        storage_failed: 0,
        ready: 0,
      },
      sampleOutcomes: [],
      nextCursor: null,
    };
  }
}
