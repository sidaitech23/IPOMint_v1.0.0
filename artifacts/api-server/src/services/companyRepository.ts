import { db, withTransaction, companiesTable, companyDomainHistoryTable, companyLogosTable, iposTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { logger } from "../lib/logger";

export function isNameCompatible(name1: string | null | undefined, name2: string | null | undefined): boolean {
  if (!name1 || !name2) return false;
  const clean1 = name1.toLowerCase().replace(/\b(limited|ltd|pvt|private|corporation|corp|inc|ipo|industries|industry|holdings|services|solutions)\b/gi, "").replace(/[^a-z0-9]/g, "").trim();
  const clean2 = name2.toLowerCase().replace(/\b(limited|ltd|pvt|private|corporation|corp|inc|ipo|industries|industry|holdings|services|solutions)\b/gi, "").replace(/[^a-z0-9]/g, "").trim();
  if (!clean1 || !clean2) return false;
  if (clean1 === clean2) return true;
  if (clean1.length >= 4 && clean2.length >= 4 && (clean1.includes(clean2) || clean2.includes(clean1))) return true;
  return false;
}

export class CompanyRepository {
  /**
   * Retrieves or creates a canonical company record linked to an IPO.
   * Matches by companyId, CIN, symbol, or canonical ID.
   * Enforces strict name compatibility to prevent erroneous mergers.
   */
  static async getOrCreateCompanyForIpo(ipo: {
    id: string;
    name: string;
    symbol?: string | null;
    cin?: string | null;
    companyId?: string | null;
  }): Promise<{ id: string; name: string; domain: string | null; verified: boolean; confidence: number }> {
    // 1. If already linked by company_id
    if (ipo.companyId) {
      const [existing] = await db.select().from(companiesTable).where(eq(companiesTable.id, ipo.companyId)).limit(1);
      if (existing) {
        return {
          id: existing.id,
          name: existing.displayName || existing.legalName,
          domain: existing.domainVerified && (existing.domainConfidence ?? 0) >= 80 ? existing.companyDomain : null,
          verified: !!existing.domainVerified,
          confidence: existing.domainConfidence ?? 0,
        };
      }
    }

    // 2. Lookup by CIN if available
    if (ipo.cin && ipo.cin.trim().length > 5) {
      const [existingByCin] = await db.select().from(companiesTable).where(eq(companiesTable.cin, ipo.cin.trim())).limit(1);
      if (existingByCin) {
        await db.update(iposTable).set({ companyId: existingByCin.id }).where(eq(iposTable.id, ipo.id));
        return {
          id: existingByCin.id,
          name: existingByCin.displayName || existingByCin.legalName,
          domain: existingByCin.domainVerified && (existingByCin.domainConfidence ?? 0) >= 80 ? existingByCin.companyDomain : null,
          verified: !!existingByCin.domainVerified,
          confidence: existingByCin.domainConfidence ?? 0,
        };
      }
    }

    // 3. Lookup by exchange symbol if available (strictly validating name compatibility)
    if (ipo.symbol && ipo.symbol.trim().length > 0) {
      const [existingBySymbol] = await db.select().from(companiesTable).where(eq(companiesTable.symbol, ipo.symbol.trim())).limit(1);
      if (existingBySymbol && isNameCompatible(existingBySymbol.displayName || existingBySymbol.legalName, ipo.name)) {
        await db.update(iposTable).set({ companyId: existingBySymbol.id }).where(eq(iposTable.id, ipo.id));
        return {
          id: existingBySymbol.id,
          name: existingBySymbol.displayName || existingBySymbol.legalName,
          domain: existingBySymbol.domainVerified && (existingBySymbol.domainConfidence ?? 0) >= 80 ? existingBySymbol.companyDomain : null,
          verified: !!existingBySymbol.domainVerified,
          confidence: existingBySymbol.domainConfidence ?? 0,
        };
      }
    }

    // 4. Lookup by deterministic canonical ID (strictly validating name compatibility)
    let canonicalId = `comp-${ipo.id.replace(/^sme-/, "")}`;
    const [existingByCanonical] = await db.select().from(companiesTable).where(eq(companiesTable.id, canonicalId)).limit(1);

    if (existingByCanonical) {
      if (isNameCompatible(existingByCanonical.displayName || existingByCanonical.legalName, ipo.name)) {
        await db.update(iposTable).set({ companyId: existingByCanonical.id }).where(eq(iposTable.id, ipo.id));
        return {
          id: existingByCanonical.id,
          name: existingByCanonical.displayName || existingByCanonical.legalName,
          domain: existingByCanonical.domainVerified && (existingByCanonical.domainConfidence ?? 0) >= 80 ? existingByCanonical.companyDomain : null,
          verified: !!existingByCanonical.domainVerified,
          confidence: existingByCanonical.domainConfidence ?? 0,
        };
      } else {
        // Disallow merging different companies due to stripped prefix collision
        canonicalId = `comp-${ipo.id}`;
      }
    }

    // 5. Create new canonical company record
    const normName = ipo.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    try {
      await db.insert(companiesTable).values({
        id: canonicalId,
        legalName: ipo.name,
        displayName: ipo.name,
        normalizedName: normName,
        companyDomain: null,
        symbol: ipo.symbol && ipo.symbol.trim().length > 0 ? ipo.symbol.trim() : null,
        cin: ipo.cin && ipo.cin.trim().length > 0 ? ipo.cin.trim() : null,
        domainVerified: false,
        domainConfidence: 0,
        domainSource: "discovery",
        createdAt: new Date(),
        updatedAt: new Date(),
      }).onConflictDoNothing();
    } catch (insertErr: any) {
      logger.debug({ canonicalId, err: insertErr.message }, "[CompanyRepository] Duplicate or concurrent insert handled");
    }

    await db.update(iposTable).set({ companyId: canonicalId }).where(eq(iposTable.id, ipo.id));

    return {
      id: canonicalId,
      name: ipo.name,
      domain: null,
      verified: false,
      confidence: 0,
    };
  }

  /**
   * Returns verified domain ONLY if domainVerified = true AND domainConfidence >= 80.
   * Otherwise returns null.
   */
  static async getVerifiedDomain(companyId: string): Promise<string | null> {
    const [company] = await db.select().from(companiesTable).where(eq(companiesTable.id, companyId)).limit(1);
    if (!company) return null;

    if (company.manualDomainLocked && company.manualCompanyDomain) {
      return company.manualCompanyDomain;
    }

    if (company.domainVerified && (company.domainConfidence ?? 0) >= 80 && company.companyDomain) {
      return company.companyDomain;
    }

    return null;
  }

  /**
   * Updates company domain with genuine ACID transaction:
   * 1. Validates company exists (locks row for update)
   * 2. Overwrite guard check
   * 3. Domain history insert (if domain changed)
   * 4. Invalidate stale automatic logos (if domain changed)
   * 5. Canonical company update
   * 6. Linked IPOs update
   * All executed atomically with automatic rollback on error.
   */
  static async saveCompanyDomain(
    companyId: string,
    domain: string | null,
    officialWebsite: string | null,
    source: string,
    confidence: number,
    verified: boolean,
    reason: string = "Automated Domain Verification",
    sourceUrl?: string | null,
    verificationMethod?: string | null,
    provenance?: Record<string, any>
  ): Promise<void> {
    await withTransaction(async (tx) => {
      // 1. Validate company exists and acquire lock
      const [existing] = await tx
        .select()
        .from(companiesTable)
        .where(eq(companiesTable.id, companyId))
        .for("update");

      if (!existing) {
        throw new Error(`[CompanyRepository] Company record not found: ${companyId}`);
      }

      if (existing.manualDomainLocked) {
        logger.info({ companyId }, "CompanyRepository: keeping manual domain lock — skipping auto overwrite");
        return;
      }

      const oldDomain = existing.companyDomain ?? null;
      const isExistingVerified = existing.domainVerified === true && (existing.domainConfidence ?? 0) >= 80;

      // Conflict Guard: If already verified with a DIFFERENT domain, flag for review rather than silently overwriting
      if (isExistingVerified && oldDomain && domain && oldDomain !== domain) {
        logger.warn(
          { companyId, existingDomain: oldDomain, newDomain: domain, source },
          "[CompanyRepository] Conflicting domain detected against existing verified domain; flagging for manual review"
        );
        await tx
          .update(companiesTable)
          .set({
            candidateDomain: domain,
            candidateSource: source,
            candidateConfidence: confidence,
            candidateStatus: "CONFLICT_REVIEW",
            updatedAt: new Date(),
          })
          .where(eq(companiesTable.id, companyId));
        return;
      }

      // Fallback Overwrite Guard: Never overwrite existing high-confidence verified domain with weak candidate
      if (isExistingVerified) {
        const isStrongerSource = source === "MANUAL" || source === "RHP" || source === "PROSPECTUS";
        if (!verified || confidence < 80 || (confidence < (existing.domainConfidence ?? 0) && !isStrongerSource)) {
          logger.info(
            { companyId, existingDomain: oldDomain, candidateDomain: domain, confidence, source },
            "[CompanyRepository] Guard blocked overwriting existing verified domain with weaker candidate"
          );
          if (domain && domain !== oldDomain) {
            await tx
              .update(companiesTable)
              .set({
                candidateDomain: domain,
                candidateSource: source,
                candidateConfidence: confidence,
                candidateStatus: "GUARD_BLOCKED",
                updatedAt: new Date(),
              })
              .where(eq(companiesTable.id, companyId));
          }
          return;
        }
      }

      // Canonical Write Rule: Only write company_domain if verified === true AND confidence >= 80
      const isCanonical = verified && confidence >= 80 && !!domain;
      const finalCanonicalDomain = isCanonical ? domain : (isExistingVerified ? oldDomain : null);

      // Check if domain change actually occurred
      const domainChanged = oldDomain !== finalCanonicalDomain;

      // 2. Audit domain history if canonical domain changed
      if (domainChanged) {
        await tx.insert(companyDomainHistoryTable).values({
          id: `dom-hist-${companyId}-${Date.now()}`,
          companyId,
          oldDomain,
          newDomain: finalCanonicalDomain,
          oldSource: existing.domainSource ?? null,
          newSource: source,
          confidence,
          changedAt: new Date(),
          changedBy: "CompanyRepository",
          reason,
        });

        // 3. Invalidate stale automatic logos
        await tx
          .update(companyLogosTable)
          .set({
            verificationStatus: "stale",
            updatedAt: new Date(),
          })
          .where(eq(companyLogosTable.companyId, companyId));
      }

      // 4. Update canonical company record with full evidence provenance
      await tx
        .update(companiesTable)
        .set({
          companyDomain: finalCanonicalDomain,
          officialWebsite: finalCanonicalDomain ? (officialWebsite ?? `https://${finalCanonicalDomain}`) : null,
          domainVerified: isCanonical ? true : (isExistingVerified ? true : false),
          domainConfidence: isCanonical ? confidence : (isExistingVerified ? existing.domainConfidence! : 0),
          domainSource: isCanonical ? source : (isExistingVerified ? existing.domainSource! : "REJECTED_GUESS"),
          domainSourceUrl: isCanonical ? (sourceUrl ?? existing.domainSourceUrl) : existing.domainSourceUrl,
          domainVerificationMethod: isCanonical ? (verificationMethod ?? reason) : existing.domainVerificationMethod,
          domainLastCheckedAt: new Date(),
          candidateDomain: !isCanonical ? domain : null,
          candidateSource: !isCanonical ? source : null,
          candidateConfidence: !isCanonical ? confidence : 0,
          candidateStatus: !isCanonical ? "GUESSED_DOMAIN_REJECTED" : "CANONICAL_SAVED",
          updatedAt: new Date(),
        })
        .where(eq(companiesTable.id, companyId));

      // 5. Update linked ipos if canonical domain changed
      if (isCanonical && finalCanonicalDomain) {
        await tx
          .update(iposTable)
          .set({
            companyDomain: finalCanonicalDomain,
            companyId,
          })
          .where(eq(iposTable.companyId, companyId));
      }

      if (domainChanged) {
        logger.info(
          { companyId, oldDomain, newDomain: finalCanonicalDomain, confidence, source, reason },
          "[DomainHistory] Recorded canonical domain change in atomic transaction"
        );
      }
    });
  }

  /**
   * Sets manual domain lock for a company.
   */
  static async setManualDomainOverride(companyId: string, domain: string, officialWebsite?: string): Promise<void> {
    const [existing] = await db.select().from(companiesTable).where(eq(companiesTable.id, companyId)).limit(1);
    const oldDomain = existing?.companyDomain ?? null;

    if (oldDomain !== domain) {
      await db.insert(companyDomainHistoryTable).values({
        id: `dom-hist-${companyId}-${Date.now()}`,
        companyId,
        oldDomain,
        newDomain: domain,
        oldSource: existing?.domainSource ?? null,
        newSource: "MANUAL_LOCK",
        confidence: 100,
        changedAt: new Date(),
        changedBy: "admin",
        reason: "Manual Admin Domain Lock",
      });

      await db
        .update(companyLogosTable)
        .set({
          verificationStatus: "stale",
          updatedAt: new Date(),
        })
        .where(eq(companyLogosTable.companyId, companyId));
    }

    await db
      .update(companiesTable)
      .set({
        companyDomain: domain,
        officialWebsite: officialWebsite || `https://${domain}`,
        manualDomainLocked: true,
        manualCompanyDomain: domain,
        manualOfficialWebsite: officialWebsite || `https://${domain}`,
        domainVerified: true,
        domainConfidence: 100,
        domainSource: "MANUAL_LOCK",
        domainLastCheckedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(companiesTable.id, companyId));

    await db
      .update(iposTable)
      .set({
        companyDomain: domain,
        companyId,
      })
      .where(eq(iposTable.companyId, companyId));
  }
}
