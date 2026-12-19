import { db, iposTable, ipoDocumentsTable, ipoSourceDataTable, companiesTable } from "@workspace/db";
import { eq, desc, and } from "drizzle-orm";
import { logger } from "../lib/logger";
import { SebiDocumentResolver } from "./SebiDocumentResolver";
import crypto from "crypto";

export interface ResolvedDocument {
  id: string;
  ipoId: string;
  documentType: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP';
  documentName: string;
  documentUrl: string;
  finalUrl: string;
  source: string;
  publishedAt?: Date;
  documentHash?: string;
  parseStatus: 'pending' | 'parsed' | 'failed' | 'empty' | 'invalid_response';
  failureReason?: string;
}

export class OfficialIpoDocumentResolver {
  /**
   * Discovers and resolves official IPO documents for a given IPO.
   * Priority Order: PROSPECTUS -> RHP -> UDRHP -> DRHP
   */
  public static async resolveOfficialIpoDocuments(
    ipoId: string,
    providedRhpUrl?: string | null,
    providedDrhpUrl?: string | null,
    companyName?: string | null,
    symbol?: string | null,
    cin?: string | null
  ): Promise<ResolvedDocument[]> {
    logger.info({ ipoId, companyName }, "[OfficialIpoDocumentResolver] Resolving official documents for IPO");

    // If company details not supplied, attempt lookup
    let activeCompanyName = companyName;
    let activeSymbol = symbol;
    let activeCin = cin;

    if (!activeCompanyName && ipoId) {
      const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, ipoId)).limit(1);
      if (ipo) {
        activeCompanyName = ipo.name;
        activeSymbol = ipo.symbol || activeSymbol;
      }
    }

    const documents: ResolvedDocument[] = [];

    // 1. Fetch existing ipo_documents table entries
    const existingDocs = await db.query.ipoDocumentsTable.findMany({
      where: eq(ipoDocumentsTable.ipoId, ipoId),
    });

    for (const doc of existingDocs) {
      if (activeCompanyName && !SebiDocumentResolver.matchDocumentToIssuer(doc.documentUrl, doc.documentName, activeCompanyName, activeSymbol, activeCin)) {
        logger.warn({ ipoId, url: doc.documentUrl }, "[OfficialIpoDocumentResolver] Skipped document due to issuer mismatch");
        continue;
      }
      const docType = this.normalizeDocType(doc.documentType, doc.documentName, doc.documentUrl);
      documents.push({
        id: doc.id,
        ipoId: doc.ipoId,
        documentType: docType,
        documentName: doc.documentName,
        documentUrl: doc.documentUrl,
        finalUrl: doc.documentUrl,
        source: doc.source || 'OFFICIAL_FILING',
        publishedAt: doc.publishedAt || undefined,
        documentHash: doc.documentHash || undefined,
        parseStatus: (doc.parseStatus as any) || 'pending',
      });
    }

    // 2. Add provided RHP / DRHP URLs if not already present and matching
    if (providedRhpUrl && !documents.some(d => d.documentUrl === providedRhpUrl)) {
      if (!activeCompanyName || SebiDocumentResolver.matchDocumentToIssuer(providedRhpUrl, "RHP", activeCompanyName, activeSymbol, activeCin)) {
        documents.push({
          id: `doc_${crypto.randomUUID()}`,
          ipoId,
          documentType: 'RHP',
          documentName: 'Red Herring Prospectus (RHP)',
          documentUrl: providedRhpUrl,
          finalUrl: providedRhpUrl,
          source: 'SEBI_RHP',
          parseStatus: 'pending',
        });
      }
    }

    if (providedDrhpUrl && !documents.some(d => d.documentUrl === providedDrhpUrl)) {
      if (!activeCompanyName || SebiDocumentResolver.matchDocumentToIssuer(providedDrhpUrl, "DRHP", activeCompanyName, activeSymbol, activeCin)) {
        documents.push({
          id: `doc_${crypto.randomUUID()}`,
          ipoId,
          documentType: 'DRHP',
          documentName: 'Draft Red Herring Prospectus (DRHP)',
          documentUrl: providedDrhpUrl,
          finalUrl: providedDrhpUrl,
          source: 'SEBI_DRHP',
          parseStatus: 'pending',
        });
      }
    }

    // 3. Scan ipoSourceDataTable field_value and source_url for prospectus / RHP URLs
    const sourceRows = await db.query.ipoSourceDataTable.findMany({
      where: eq(ipoSourceDataTable.ipoId, ipoId),
    });

    for (const sRow of sourceRows) {
      const payloadText = `${sRow.fieldValue || ""} ${sRow.sourceUrl || ""}`;
      if (payloadText) {
        const docMatches = this.extractDocumentUrlsFromRawJson(payloadText);
        for (const match of docMatches) {
          if (!documents.some(d => d.documentUrl === match.url)) {
            if (!activeCompanyName || SebiDocumentResolver.matchDocumentToIssuer(match.url, match.name, activeCompanyName, activeSymbol, activeCin)) {
              documents.push({
                id: `doc_${crypto.randomUUID()}`,
                ipoId,
                documentType: match.type,
                documentName: match.name,
                documentUrl: match.url,
                finalUrl: match.url,
                source: sRow.source || 'SOURCE_PAYLOAD',
                parseStatus: 'pending',
              });
            }
          }
        }
      }
    }

    // 4. Dynamic web probe for SEBI / Chittorgarh filing links if documents list is still empty
    if (documents.length === 0 && ipoId) {
      try {
        const targetUrls = [
          `https://www.chittorgarh.com/ipo/${ipoId}/`,
          `https://www.chittorgarh.com/ipo/${ipoId.replace(/^sme-/, "")}/`,
          `https://www.ipowatch.in/${ipoId}-ipo/`,
        ];

        for (const targetUrl of targetUrls) {
          const res = await fetch(targetUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            },
            signal: AbortSignal.timeout(5000),
          });

          if (res.ok) {
            const html = await res.text();
            const docMatches = this.extractDocumentUrlsFromRawJson(html);
            for (const match of docMatches) {
              if (!documents.some(d => d.documentUrl === match.url)) {
                documents.push({
                  id: `doc_${crypto.randomUUID()}`,
                  ipoId,
                  documentType: match.type,
                  documentName: match.name,
                  documentUrl: match.url,
                  finalUrl: match.url,
                  source: 'DYNAMIC_WEB_DISCOVERY',
                  parseStatus: 'pending',
                });
              }
            }
            if (documents.length > 0) break;
          }
        }
      } catch (err: any) {
        logger.debug({ ipoId, err: err.message }, "[OfficialIpoDocumentResolver] Dynamic document link probe skipped");
      }
    }

    // 5. Validate & sort documents by strict priority: PROSPECTUS (1) -> RHP (2) -> UDRHP (3) -> DRHP (4)
    const priorityWeight: Record<string, number> = {
      PROSPECTUS: 1,
      RHP: 2,
      UDRHP: 3,
      DRHP: 4,
    };

    const sortedDocs = documents.sort(
      (a, b) => (priorityWeight[a.documentType] || 99) - (priorityWeight[b.documentType] || 99)
    );

    // Save newly discovered documents into ipo_documents table
    for (const sDoc of sortedDocs) {
      if (!existingDocs.some(e => e.documentUrl === sDoc.documentUrl)) {
        try {
          await db.insert(ipoDocumentsTable).values({
            id: sDoc.id,
            ipoId: sDoc.ipoId,
            documentType: sDoc.documentType,
            documentName: sDoc.documentName,
            documentUrl: sDoc.documentUrl,
            source: sDoc.source,
            lastCheckedAt: new Date(),
            parseStatus: sDoc.parseStatus,
          });
        } catch (err: any) {
          // Ignore duplicate insert errors
        }
      }
    }

    return sortedDocs;
  }

  private static normalizeDocType(
    rawType: string,
    name: string,
    url: string
  ): 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP' {
    const combined = `${rawType} ${name} ${url}`.toUpperCase();
    if (combined.includes("PROSPECTUS") && !combined.includes("RED HERRING") && !combined.includes("DRAFT")) {
      return "PROSPECTUS";
    }
    if (combined.includes("UDRHP") || combined.includes("UPDATED DRAFT")) {
      return "UDRHP";
    }
    if (combined.includes("DRHP") || combined.includes("DRAFT")) {
      return "DRHP";
    }
    if (combined.includes("ANCHOR") || combined.includes("ALLOCATION")) {
      throw new Error(`Anchor-allocation letters cannot be classified as RHP: ${url}`);
    }
    return "RHP";
  }

  private static extractDocumentUrlsFromRawJson(
    jsonText: string
  ): Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; name: string }> {
    const results: Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; name: string }> = [];
    const urlRegex = /(https?:\/\/[^\s"'<>]+(?:\.pdf|rhp|drhp|prospectus)[^\s"'<>]*)/gi;

    let match;
    while ((match = urlRegex.exec(jsonText)) !== null) {
      const url = match[1].replace(/[.,;)]+$/, "");
      const lower = url.toLowerCase();
      if (lower.includes("anchor") || lower.includes("allocation")) {
        // Skip anchor-allocation letters
        continue;
      }
      try {
        const normType = this.normalizeDocType("", "", url);
        results.push({
          url,
          type: normType,
          name: `Official ${normType} Document`,
        });
      } catch {
        // Skip non-qualifying docs
      }
    }

    return results;
  }
}
