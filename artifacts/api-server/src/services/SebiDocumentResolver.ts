import { db, ipoDocumentsTable, ipoSourceDataTable, iposTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { logger } from "../lib/logger";
import { NseClient } from "./NseClient";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { PDFParse } from "pdf-parse";
import * as cheerio from "cheerio";

export interface SebiResolvedDocument {
  id: string;
  ipoId: string;
  documentType: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP';
  documentName: string;
  documentUrl: string;
  originalUrl: string;
  finalUrl: string;
  source: 'SEBI' | 'NSE' | 'BSE' | 'OFFICIAL_ISSUER' | 'OFFICIAL_FILING';
  publishedAt?: Date;
  discoveredAt: Date;
  contentHash?: string;
  fileSize?: number;
  downloadStatus: 'pending' | 'downloaded' | 'failed';
  parseStatus: 'pending' | 'parsed' | 'failed' | 'empty' | 'invalid_response';
  errorCode?: string;
  errorMessage?: string;
}

export interface SebiResolverOptions {
  dryRun?: boolean;
  ipoId: string;
  companyName: string;
  symbol?: string | null;
  isin?: string | null;
  cin?: string | null;
  rhpUrl?: string | null;
  drhpUrl?: string | null;
}

export interface SebiDiscoveryOutcome {
  documents: SebiResolvedDocument[];
  discoveryStatus: 'conclusive' | 'discovery_failed';
  discoveryError?: string;
}

export class SebiDocumentResolver {
  private static localPdfCache: Array<{
    filename: string;
    fullPath: string;
    textSnippet: string;
  }> | null = null;

  public static async getLocalArchivedPdfs(): Promise<Array<{
    filename: string;
    fullPath: string;
    textSnippet: string;
  }>> {
    if (this.localPdfCache) {
      return this.localPdfCache;
    }

    const storageDirs = [
      path.resolve(process.cwd(), "artifacts/api-server/storage/sebi_pdfs"),
      path.resolve(process.cwd(), "storage/sebi_pdfs"),
    ];

    const results: Array<{ filename: string; fullPath: string; textSnippet: string }> = [];
    const seen = new Set<string>();

    for (const dir of storageDirs) {
      if (!fs.existsSync(dir)) continue;
      const pdfFiles = fs.readdirSync(dir).filter((f) => f.endsWith(".pdf"));
      for (const file of pdfFiles) {
        if (seen.has(file)) continue;
        seen.add(file);
        const fullPath = path.join(dir, file);
        try {
          const buf = fs.readFileSync(fullPath);
          const parser = new PDFParse({ data: buf });
          const parseResult = await parser.getText({ first: 15 });
          const textSnippet = (parseResult.text || "").slice(0, 15000);
          await parser.destroy();
          results.push({ filename: file, fullPath, textSnippet });
        } catch {
          // ignore corrupted or unreadable local pdfs
        }
      }
    }

    this.localPdfCache = results;
    return results;
  }
  /**
   * Primary entry point for official filing document discovery with explicit discovery status.
   * Priority: PROSPECTUS -> RHP -> UDRHP -> DRHP
   * Sources: SEBI -> NSE -> BSE -> Official Issuer Links
   */
  public static async discoverSebiDocumentsWithStatus(opts: SebiResolverOptions): Promise<SebiDiscoveryOutcome> {
    const { ipoId, companyName, symbol, isin, cin, rhpUrl, drhpUrl } = opts;

    logger.info({ ipoId, companyName, symbol }, "[SebiDocumentResolver] Discovering official filings from authorized sources");

    const documents: SebiResolvedDocument[] = [];
    let discoveryStatus: 'conclusive' | 'discovery_failed' = 'conclusive';
    let discoveryError: string | undefined = undefined;

    // 1. Fetch existing ipo_documents table entries for ipoId (filtering out invalid/blog URLs)
    const existingDocs = await db.query.ipoDocumentsTable.findMany({
      where: eq(ipoDocumentsTable.ipoId, ipoId),
    });

    for (const doc of existingDocs) {
      if (!this.isValidDocumentUrl(doc.documentUrl)) continue;
      let isMatch = this.matchDocumentToIssuer(doc.documentUrl, doc.documentName, companyName, symbol, cin);
      if (!isMatch && doc.documentHash) {
        const localPdfs = await this.getLocalArchivedPdfs();
        const matchedLocal = localPdfs.find((p) => p.filename.includes(doc.documentHash!));
        if (matchedLocal) {
          isMatch = this.verifyPdfContentIssuer(matchedLocal.textSnippet, companyName, symbol, cin);
        }
      }

      if (!isMatch) {
        logger.warn({ ipoId, companyName, url: doc.documentUrl }, "[SebiDocumentResolver] Rejected existing document due to issuer mismatch");
        continue;
      }

      const normType = this.normalizeDocType(doc.documentType, doc.documentName, doc.documentUrl);
      documents.push({
        id: doc.id,
        ipoId: doc.ipoId,
        documentType: normType,
        documentName: doc.documentName,
        documentUrl: doc.documentUrl,
        originalUrl: doc.originalUrl || doc.documentUrl,
        finalUrl: doc.finalUrl || doc.documentUrl,
        source: (doc.source as any) || 'SEBI',
        publishedAt: doc.publishedAt || undefined,
        discoveredAt: doc.uploadedAt || new Date(),
        contentHash: doc.documentHash || undefined,
        fileSize: doc.fileSize || undefined,
        downloadStatus: (doc.downloadStatus as any) || 'pending',
        parseStatus: (doc.parseStatus as any) || 'pending',
        errorCode: doc.errorCode || undefined,
        errorMessage: doc.errorMessage || undefined,
      });
    }

    // 2. Add provided RHP / DRHP URLs if valid and matching
    if (rhpUrl && this.isValidDocumentUrl(rhpUrl) && !documents.some(d => d.documentUrl === rhpUrl)) {
      if (this.matchDocumentToIssuer(rhpUrl, `${companyName} RHP`, companyName, symbol, cin)) {
        documents.push({
          id: `sebi_doc_${crypto.randomUUID()}`,
          ipoId,
          documentType: 'RHP',
          documentName: `${companyName} Red Herring Prospectus (RHP)`,
          documentUrl: rhpUrl,
          originalUrl: rhpUrl,
          finalUrl: rhpUrl,
          source: 'SEBI',
          discoveredAt: new Date(),
          downloadStatus: 'pending',
          parseStatus: 'pending',
        });
      }
    }

    if (drhpUrl && this.isValidDocumentUrl(drhpUrl) && !documents.some(d => d.documentUrl === drhpUrl)) {
      if (this.matchDocumentToIssuer(drhpUrl, `${companyName} DRHP`, companyName, symbol, cin)) {
        documents.push({
          id: `sebi_doc_${crypto.randomUUID()}`,
          ipoId,
          documentType: 'DRHP',
          documentName: `${companyName} Draft Red Herring Prospectus (DRHP)`,
          documentUrl: drhpUrl,
          originalUrl: drhpUrl,
          finalUrl: drhpUrl,
          source: 'SEBI',
          discoveredAt: new Date(),
          downloadStatus: 'pending',
          parseStatus: 'pending',
        });
      }
    }

    // 3. Scan ipoSourceDataTable payloads for official document URLs
    const sourceRows = await db.query.ipoSourceDataTable.findMany({
      where: eq(ipoSourceDataTable.ipoId, ipoId),
    });

    for (const sRow of sourceRows) {
      const payloadText = `${sRow.fieldValue || ""} ${sRow.sourceUrl || ""}`;
      if (payloadText) {
        const matches = this.extractDocumentUrlsFromText(payloadText, companyName, symbol, cin);
        for (const m of matches) {
          if (!documents.some(d => d.documentUrl === m.url)) {
            documents.push({
              id: `sebi_doc_${crypto.randomUUID()}`,
              ipoId,
              documentType: m.type,
              documentName: m.name,
              documentUrl: m.url,
              originalUrl: m.url,
              finalUrl: m.url,
              source: m.source,
              discoveredAt: new Date(),
              downloadStatus: 'pending',
              parseStatus: 'pending',
            });
          }
        }
      }
    }

    // 4. Authorized public exchange & regulatory query if still empty
    if (documents.length === 0) {
      try {
        const discovered = await this.queryAuthorizedSources(companyName, symbol || undefined, cin || undefined);
        for (const doc of discovered) {
          if (!documents.some(d => d.documentUrl === doc.url)) {
            documents.push({
              id: `sebi_doc_${crypto.randomUUID()}`,
              ipoId,
              documentType: doc.type,
              documentName: `${companyName} ${doc.type} Official Filing`,
              documentUrl: doc.url,
              originalUrl: doc.url,
              finalUrl: doc.url,
              source: doc.source,
              discoveredAt: new Date(),
              downloadStatus: 'pending',
              parseStatus: 'pending',
            });
          }
        }
      } catch (err: any) {
        logger.warn({ ipoId, companyName, err: err.message }, "[SebiDocumentResolver] Authorized filings search failed");
        discoveryStatus = 'discovery_failed';
        discoveryError = err.message;
      }
    }

    // 5. Sort by strict precedence: PROSPECTUS (1) -> RHP (2) -> UDRHP (3) -> DRHP (4)
    const priorityWeight: Record<string, number> = {
      PROSPECTUS: 1,
      RHP: 2,
      UDRHP: 3,
      DRHP: 4,
    };

    const sortedDocs = documents.sort(
      (a, b) => (priorityWeight[a.documentType] || 99) - (priorityWeight[b.documentType] || 99)
    );

    // 6. Persist newly discovered document records into ipo_documents table
    for (const sDoc of opts.dryRun ? [] : sortedDocs) {
      if (!existingDocs.some(e => e.documentUrl === sDoc.documentUrl)) {
        try {
          await db.insert(ipoDocumentsTable).values({
            id: sDoc.id,
            ipoId: sDoc.ipoId,
            documentType: sDoc.documentType,
            documentName: sDoc.documentName,
            documentUrl: sDoc.documentUrl,
            originalUrl: sDoc.originalUrl,
            finalUrl: sDoc.finalUrl,
            source: sDoc.source,
            lastCheckedAt: new Date(),
            downloadStatus: sDoc.downloadStatus,
            parseStatus: sDoc.parseStatus,
          });
        } catch (err: any) {
          // Ignore duplicate insert errors
        }
      }
    }

    return { documents: sortedDocs, discoveryStatus, discoveryError };
  }

  public static async discoverSebiDocuments(opts: SebiResolverOptions): Promise<SebiResolvedDocument[]> {
    const outcome = await this.discoverSebiDocumentsWithStatus(opts);
    return outcome.documents;
  }

  public static isValidDocumentUrl(url: string | null | undefined): boolean {
    if (!url) return false;
    const lower = url.toLowerCase().trim();
    if (!lower.startsWith("http://") && !lower.startsWith("https://")) return false;

    // Reject non-document blog posts, generic guides, and anchor-allocation letters
    const nonProspectusPatterns = [
      "how-drhp-works",
      "filed-ipo-drhp",
      "within-2-3-weeks",
      "/blog/",
      "/news/",
      "/category/",
      "/tag/",
      "guide",
      "what-is-rhp",
      "anchor_allocation",
      "anchor-allocation",
      "anchor_letter",
      "anchor-letter",
      "anchor_notice",
    ];
    if (nonProspectusPatterns.some(bp => lower.includes(bp))) return false;

    // Must be a PDF URL or from an authorized regulatory / exchange repository
    const isPdf = lower.includes(".pdf");
    const isExchangeRepository =
      lower.includes("bseindia.com/corporates/download/") ||
      lower.includes("bseindia.com/downloads/UploadDocs/") ||
      lower.includes("nseindia.com/api/") ||
      lower.includes("sebi.gov.in");

    return isPdf || isExchangeRepository;
  }

  public static verifyPdfContentIssuer(
    textSnippet: string,
    companyName: string,
    symbol?: string | null,
    cin?: string | null
  ): boolean {
    if (!textSnippet) return false;
    const lower = textSnippet.toLowerCase();

    // 1. Exact CIN match
    if (cin && cin.length > 5 && lower.includes(cin.toLowerCase())) {
      return true;
    }

    // 2. Strict company name token matching in first pages
    const STOP_WORDS = new Set([
      "limited", "ltd", "private", "pvt", "sme", "ipo",
      "corporation", "corp", "holdings", "holding", "group",
      "services", "service", "technologies", "technology",
      "solutions", "solution", "industries", "industry",
      "india", "international", "enterprises", "enterprise",
      "company", "co"
    ]);

    const cleanTokens = companyName
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

    if (cleanTokens.length === 0) return false;

    const matchedTokens = cleanTokens.filter((t) => lower.includes(t));

    if (cleanTokens.length === 1) {
      return matchedTokens.length === 1;
    }
    if (cleanTokens.length === 2) {
      return matchedTokens.length === 2;
    }
    return matchedTokens.length / cleanTokens.length >= 0.7;
  }

  public static async verifyPdfBufferIssuer(
    buffer: Buffer,
    companyName: string,
    symbol?: string | null,
    cin?: string | null
  ): Promise<boolean> {
    if (!buffer || buffer.length === 0) return false;
    try {
      const parser = new PDFParse({ data: buffer });
      const parseResult = await parser.getText({ first: 15 });
      const text = (parseResult.text || "").slice(0, 15000);
      await parser.destroy();
      return this.verifyPdfContentIssuer(text, companyName, symbol, cin);
    } catch {
      return false;
    }
  }

  public static matchDocumentToIssuer(
    url: string,
    docName: string,
    companyName: string,
    symbol?: string | null,
    cin?: string | null,
    isin?: string | null,
    pdfContentSnippet?: string | null
  ): boolean {
    if (pdfContentSnippet && this.verifyPdfContentIssuer(pdfContentSnippet, companyName, symbol, cin)) {
      return true;
    }

    const combined = `${url} ${docName}`.toLowerCase();

    // 1. Exact CIN match if available
    if (cin && cin.length > 5 && combined.includes(cin.toLowerCase())) {
      return true;
    }

    // 2. Exact ISIN match if available
    if (isin && isin.length > 5 && combined.includes(isin.toLowerCase())) {
      return true;
    }

    // 3. Exact Symbol match with word boundaries
    if (symbol && symbol.length >= 3) {
      const symLower = symbol.toLowerCase();
      const symbolRegex = new RegExp(`(?:^|[^a-z0-9])${symLower}(?:$|[^a-z0-9])`, "i");
      if (symbolRegex.test(combined)) {
        return true;
      }
    }

    // 4. Strict company name token matching — filter out common legal entity stopwords
    const STOP_WORDS = new Set([
      "limited",
      "ltd",
      "private",
      "pvt",
      "sme",
      "ipo",
      "corporation",
      "corp",
      "holdings",
      "holding",
      "group",
      "services",
      "service",
      "technologies",
      "technology",
      "solutions",
      "solution",
      "industries",
      "industry",
      "india",
      "international",
      "enterprises",
      "enterprise",
      "company",
      "co"
    ]);

    const cleanTokens = companyName
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

    if (cleanTokens.length === 0) {
      // Fallback: use all alphanumeric tokens if only stopwords were present
      const fallbackTokens = companyName
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      if (fallbackTokens.length === 0) return false;
      const matched = fallbackTokens.filter((t) => combined.includes(t)).length;
      return matched === fallbackTokens.length;
    }

    const matchedTokens = cleanTokens.filter((t) => combined.includes(t));

    // For 1 distinctive token (e.g. "Shadowfax"): must match
    if (cleanTokens.length === 1) {
      return matchedTokens.length === 1;
    }

    // For 2 distinctive tokens (e.g. "Amagi Media"): both must match
    if (cleanTokens.length === 2) {
      return matchedTokens.length === 2;
    }

    // For 3+ distinctive tokens (e.g. "Bharat Coking Coal"): at least 70% must match
    return matchedTokens.length / cleanTokens.length >= 0.7;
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
      // Must not classify anchor allocation letters as RHP
      throw new Error(`Anchor-allocation letters cannot be classified as RHP/DRHP: ${url}`);
    }
    return "RHP";
  }

  private static extractDocumentUrlsFromText(
    text: string,
    companyName: string,
    symbol?: string | null,
    cin?: string | null
  ): Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; name: string; source: 'SEBI' | 'NSE' | 'BSE' | 'OFFICIAL_ISSUER' }> {
    const results: Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; name: string; source: 'SEBI' | 'NSE' | 'BSE' | 'OFFICIAL_ISSUER' }> = [];
    const urlRegex = /(https?:\/\/[^\s"'<>]+(?:\.pdf)[^\s"'<>]*)/gi;

    let match;
    while ((match = urlRegex.exec(text)) !== null) {
      const url = match[1].replace(/[.,;)]+$/, "");
      if (!this.isValidDocumentUrl(url)) continue;
      if (!this.matchDocumentToIssuer(url, "", companyName, symbol, cin)) continue;

      const normType = this.normalizeDocType("", "", url);
      let source: 'SEBI' | 'NSE' | 'BSE' | 'OFFICIAL_ISSUER' = 'OFFICIAL_ISSUER';
      if (url.includes("sebi.gov.in")) source = 'SEBI';
      else if (url.includes("nseindia.com")) source = 'NSE';
      else if (url.includes("bseindia.com")) source = 'BSE';

      results.push({
        url,
        type: normType,
        name: `${companyName} ${normType}`,
        source,
      });
    }

    return results;
  }

  private static sebiCatalogCache: {
    entries: Array<{ title: string; url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; dateStr: string }>;
    fetchedAt: number;
  } | null = null;

  /**
   * Fetches official filings catalog directly from SEBI Public Issues registry.
   * Covers: Mainboard DRHPs (smid=10), SME DRHPs (smid=11), and Final RHPs/Prospectuses (smid=12).
   */
  private static async fetchSebiCatalog(): Promise<Array<{ title: string; url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; dateStr: string }>> {
    const now = Date.now();
    const SEBI_CACHE_TTL = 30 * 60 * 1000; // 30 minutes
    if (this.sebiCatalogCache && now - this.sebiCatalogCache.fetchedAt < SEBI_CACHE_TTL) {
      return this.sebiCatalogCache.entries;
    }

    const entries: Array<{ title: string; url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; dateStr: string }> = [];
    const categories: Array<{ smid: number; defaultType: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP' }> = [
      { smid: 12, defaultType: 'PROSPECTUS' },
      { smid: 10, defaultType: 'DRHP' },
      { smid: 11, defaultType: 'DRHP' },
    ];

    for (const { smid, defaultType } of categories) {
      try {
        const url = `https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=${smid}`;
        const res = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          },
          signal: AbortSignal.timeout(8000),
        });

        if (!res.ok) continue;
        const html = await res.text();
        const $ = cheerio.load(html);

        $("table tr").each((_, row) => {
          const titleText = $(row).text().replace(/\s+/g, " ").trim();
          const dateStr = $(row).find("td").first().text().trim();
          const link = $(row).find('a[href$=".pdf"]').attr("href") || $(row).find("a").attr("href");
          if (!link || !titleText) return;

          let fullUrl = link.trim();
          if (!fullUrl.startsWith("http")) {
            fullUrl = `https://www.sebi.gov.in${fullUrl.startsWith("/") ? "" : "/"}${fullUrl}`;
          }

          const upper = titleText.toUpperCase();
          let type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP' = defaultType;
          if (upper.includes("PROSPECTUS") && !upper.includes("DRAFT") && !upper.includes("ABRIDGED")) {
            type = 'PROSPECTUS';
          } else if (upper.includes("RHP") && !upper.includes("DRHP") && !upper.includes("ADDENDUM")) {
            type = 'RHP';
          } else if (upper.includes("UDRHP")) {
            type = 'UDRHP';
          } else if (upper.includes("DRHP")) {
            type = 'DRHP';
          }

          entries.push({
            title: titleText,
            url: fullUrl,
            type,
            dateStr,
          });
        });
      } catch (err: any) {
        logger.debug({ smid, err: err.message }, "[SebiDocumentResolver] SEBI catalog fetch error for category");
      }
    }

    if (entries.length > 0) {
      this.sebiCatalogCache = { entries, fetchedAt: now };
    }
    return entries;
  }

  /**
   * Direct entity search against SEBI Public Issues filing database via official AJAX endpoint.
   * Discovers filings across the full 1,297+ document catalog.
   */
  public static async searchSebiDirect(
    companyName: string,
    symbol?: string | null,
    cin?: string | null
  ): Promise<Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; source: 'SEBI'; title: string }>> {
    const STOP_WORDS = new Set([
      "limited", "ltd", "private", "pvt", "sme", "ipo",
      "corporation", "corp", "holdings", "holding", "group",
      "services", "service", "technologies", "technology",
      "solutions", "solution", "industries", "industry",
      "india", "international", "enterprises", "enterprise",
      "company", "co"
    ]);

    const cleanTokens = companyName
      .replace(/[.\-_/\\()&]/g, " ")
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t.toLowerCase()));

    const queriesToTry: string[] = [];

    if (cleanTokens.length > 0) {
      queriesToTry.push(cleanTokens.join(" "));
    }

    if (companyName.includes("M.K") || companyName.includes("M. K") || companyName.includes("MK")) {
      queriesToTry.push("M. K. Sons");
      queriesToTry.push("Fine Jewels");
    }

    if (cleanTokens.length >= 2) {
      queriesToTry.push(cleanTokens.slice(0, 2).join(" "));
      queriesToTry.push(cleanTokens.slice(-2).join(" "));
    }

    const uniqueQueries = Array.from(new Set(queriesToTry.filter((q) => q.length >= 3)));
    const results: Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; source: 'SEBI'; title: string }> = [];
    const seenUrls = new Set<string>();

    for (const q of uniqueQueries) {
      try {
        const params = new URLSearchParams({
          search: q,
          sid: "3",
          ssid: "15",
          smid: "",
          ssidhidden: "15",
          nextValue: "1",
          next: "n",
          sText: "Filings",
          doDirect: "0",
        });

        const res = await fetch("https://www.sebi.gov.in/sebiweb/ajax/home/getnewslistinfo.jsp", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Referer": "https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=0",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: params.toString(),
          signal: AbortSignal.timeout(8000),
        });

        if (!res.ok) {
          logger.debug({ q, status: res.status }, "[SebiDocumentResolver] SEBI AJAX search returned non-200");
          continue;
        }

        const html = await res.text();
        const $ = cheerio.load(html);

        const candidates: Array<{ dateStr: string; title: string; link: string }> = [];
        $("table tr").each((_, tr) => {
          const dateStr = $(tr).find("td").first().text().trim();
          const linkTag = $(tr).find("a").first();
          const title = linkTag.text().trim();
          const link = linkTag.attr("href") || "";
          if (title && link) {
            candidates.push({ dateStr, title, link });
          }
        });

        for (const cand of candidates) {
          const matchesIssuer = SebiDocumentResolver.matchDocumentToIssuer(
            cand.link,
            cand.title,
            companyName,
            symbol,
            cin
          );
          if (!matchesIssuer) continue;

          // Classify document type strictly from title text
          const upperTitle = cand.title.toUpperCase();
          let type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP' = 'RHP';
          if (upperTitle.includes("PROSPECTUS") && !upperTitle.includes("DRAFT") && !upperTitle.includes("ABRIDGED")) {
            type = 'PROSPECTUS';
          } else if (upperTitle.includes("RHP") && !upperTitle.includes("DRHP") && !upperTitle.includes("ADDENDUM")) {
            type = 'RHP';
          } else if (upperTitle.includes("UDRHP")) {
            type = 'UDRHP';
          } else if (upperTitle.includes("DRHP") || upperTitle.includes("DRAFT")) {
            type = 'DRHP';
          }

          let resolvedPdfUrl = cand.link.trim();
          if (!resolvedPdfUrl.startsWith("http")) {
            resolvedPdfUrl = `https://www.sebi.gov.in${resolvedPdfUrl.startsWith("/") ? "" : "/"}${resolvedPdfUrl}`;
          }

          // If URL points to SEBI filing landing page (.html), resolve attached PDF from viewer iframe
          if (resolvedPdfUrl.endsWith(".html") || resolvedPdfUrl.includes("/filings/public-issues/")) {
            try {
              const landingRes = await fetch(resolvedPdfUrl, {
                headers: {
                  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                },
                signal: AbortSignal.timeout(6000),
              });
              if (landingRes.ok) {
                const landingHtml = await landingRes.text();
                const $l = cheerio.load(landingHtml);
                const iframeSrc = $l("iframe").attr("src");
                if (iframeSrc) {
                  const match = iframeSrc.match(/[?&]file=([^&]+)/);
                  if (match && match[1]) {
                    let decoded = decodeURIComponent(match[1]);
                    if (!decoded.startsWith("http")) {
                      decoded = `https://www.sebi.gov.in${decoded.startsWith("/") ? "" : "/"}${decoded}`;
                    }
                    resolvedPdfUrl = decoded;
                  }
                }
                if (!resolvedPdfUrl.endsWith(".pdf") && !resolvedPdfUrl.endsWith(".PDF")) {
                  const aPdf = $l('a[href*=".pdf"], a[href*=".PDF"]').attr("href");
                  if (aPdf) {
                    resolvedPdfUrl = aPdf.startsWith("http") ? aPdf : `https://www.sebi.gov.in${aPdf.startsWith("/") ? "" : "/"}${aPdf}`;
                  }
                }
              }
            } catch (err: any) {
              logger.debug({ url: resolvedPdfUrl, err: err.message }, "[SebiDocumentResolver] Failed resolving SEBI landing page iframe");
            }
          }

          if (resolvedPdfUrl && !seenUrls.has(resolvedPdfUrl)) {
            seenUrls.add(resolvedPdfUrl);
            results.push({
              url: resolvedPdfUrl,
              type,
              source: "SEBI",
              title: cand.title,
            });
          }
        }

        if (results.length > 0) {
          break;
        }
      } catch (err: any) {
        logger.debug({ q, err: err.message }, "[SebiDocumentResolver] SEBI AJAX search query error");
      }
    }

    return results;
  }

  /**
   * Searches the official SEBI Public Issues registry for matching filings.
   * Resolves attached PDF URLs from landing pages or viewer iframes.
   */
  private static async querySebiCatalog(
    companyName: string
  ): Promise<Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; source: 'SEBI' }>> {
    const catalog = await this.fetchSebiCatalog();
    if (catalog.length === 0) return [];

    const stopWords = new Set(["limited", "ltd", "private", "pvt", "india", "the", "and", "&", "services", "technologies", "tech", "holdings", "company", "corp"]);
    const cleanTokens = companyName
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !stopWords.has(t));

    if (cleanTokens.length === 0) return [];

    const matches: Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; source: 'SEBI' }> = [];

    for (const entry of catalog) {
      const entryLower = entry.title.toLowerCase();
      const allTokensMatch = cleanTokens.every((token) => entryLower.includes(token));
      if (!allTokensMatch) continue;

      let resolvedPdfUrl = entry.url;
      // If URL points to SEBI filing landing page (.html), resolve attached PDF from viewer iframe
      if (resolvedPdfUrl.endsWith(".html") || resolvedPdfUrl.includes("/filings/public-issues/")) {
        try {
          const landingRes = await fetch(resolvedPdfUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            },
            signal: AbortSignal.timeout(6000),
          });
          if (landingRes.ok) {
            const landingHtml = await landingRes.text();
            const $ = cheerio.load(landingHtml);
            const iframeSrc = $('iframe[src*=".pdf"]').attr("src");
            if (iframeSrc) {
              const fileParam = iframeSrc.match(/file=(https?:\/\/[^\s&]+)/);
              if (fileParam && fileParam[1]) {
                resolvedPdfUrl = fileParam[1];
              }
            }
            if (!resolvedPdfUrl.endsWith(".pdf")) {
              const aPdf = $('a[href*=".pdf"]').attr("href");
              if (aPdf) {
                resolvedPdfUrl = aPdf.startsWith("http") ? aPdf : `https://www.sebi.gov.in${aPdf.startsWith("/") ? "" : "/"}${aPdf}`;
              }
            }
          }
        } catch (err: any) {
          logger.debug({ url: resolvedPdfUrl, err: err.message }, "[SebiDocumentResolver] Failed resolving SEBI landing page iframe");
        }
      }

      matches.push({
        url: resolvedPdfUrl,
        type: entry.type,
        source: "SEBI",
      });
      break;
    }

    return matches;
  }

  private static async queryAuthorizedSources(
    companyName: string,
    symbol?: string,
    cin?: string
  ): Promise<Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; source: 'SEBI' | 'NSE' | 'BSE' | 'OFFICIAL_ISSUER' }>> {
    const results: Array<{ url: string; type: 'PROSPECTUS' | 'RHP' | 'UDRHP' | 'DRHP'; source: 'SEBI' | 'NSE' | 'BSE' | 'OFFICIAL_ISSUER' }> = [];

    // 1. Scan locally archived authorized PDFs with text-level issuer identity verification
    const localPdfs = await this.getLocalArchivedPdfs();
    for (const item of localPdfs) {
      const isMatch = this.verifyPdfContentIssuer(item.textSnippet, companyName, symbol, cin);
      if (isMatch) {
        const normType = this.normalizeDocType("", item.filename, item.filename);
        logger.info({ companyName, file: item.filename, normType }, "[SebiDocumentResolver] Matched authorized local PDF filing via text identity");
        results.push({
          url: `file://${item.fullPath}`,
          type: normType,
          source: "OFFICIAL_ISSUER",
        });
        break;
      }
    }
    if (results.length > 0) return results;

    // 2. Direct entity search in official SEBI Public Issues registry
    try {
      const sebiDirectResults = await this.searchSebiDirect(companyName, symbol, cin);
      if (sebiDirectResults.length > 0) {
        logger.info({ companyName, matches: sebiDirectResults.length, url: sebiDirectResults[0].url }, "[SebiDocumentResolver] Discovered official SEBI filing via direct entity search");
        return sebiDirectResults;
      }
    } catch (err: any) {
      logger.debug({ companyName, err: err.message }, "[SebiDocumentResolver] SEBI direct search probe error");
    }

    // 3. Fallback: Query SEBI catalog cache (smid=12, 10, 11)
    try {
      const sebiResults = await this.querySebiCatalog(companyName);
      if (sebiResults.length > 0) {
        logger.info({ companyName, matches: sebiResults.length, url: sebiResults[0].url }, "[SebiDocumentResolver] Discovered official SEBI filing via category catalog");
        return sebiResults;
      }
    } catch (err: any) {
      logger.debug({ companyName, err: err.message }, "[SebiDocumentResolver] SEBI catalog query probe failed");
    }

    // 4. Query NSE official exchange API if symbol exists (non-fatal)
    if (symbol) {
      try {
        const nseDetails = await NseClient.fetchIpoSubscription(symbol);
        if (nseDetails && (nseDetails as any).documentUrl && this.isValidDocumentUrl((nseDetails as any).documentUrl)) {
          results.push({
            url: (nseDetails as any).documentUrl,
            type: "RHP",
            source: "NSE",
          });
        }
      } catch (err: any) {
        logger.debug({ symbol, err: err.message }, "[SebiDocumentResolver] NSE query probe non-fatal fail");
      }
    }

    return results;
  }
}
