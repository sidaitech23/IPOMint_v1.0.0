import { db, ipoDocumentsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import crypto from "crypto";
import fs from "fs";
import path from "path";

export interface SebiDownloadResult {
  success: boolean;
  documentHash?: string;
  fileSize?: number;
  localPath?: string;
  originalUrl: string;
  finalUrl: string;
  errorCode?: string;
  errorMessage?: string;
  buffer?: Buffer;
}

export class SebiDocumentCacheService {
  public static getStorageDirs(): string[] {
    const dirs: string[] = [];
    if (process.env.SEBI_PDF_STORAGE_DIR) {
      dirs.push(path.resolve(process.env.SEBI_PDF_STORAGE_DIR));
    }
    dirs.push(path.resolve(process.cwd(), "artifacts/api-server/storage/sebi_pdfs"));
    dirs.push(path.resolve(process.cwd(), "storage/sebi_pdfs"));
    return Array.from(new Set(dirs));
  }

  public static getPrimaryStorageDir(): string {
    const dirs = this.getStorageDirs();
    for (const d of dirs) {
      if (fs.existsSync(d)) return d;
    }
    return dirs[0];
  }

  private static ensureStorageDir(): void {
    const primary = this.getPrimaryStorageDir();
    if (!fs.existsSync(primary)) {
      fs.mkdirSync(primary, { recursive: true });
    }
  }

  /**
   * Downloads PDF once, respects rate limits, validates %PDF magic bytes, follows redirects, and caches locally.
   * If document content_hash already exists, skips re-downloading.
   */
  public static async downloadAndCacheDocument(
    docId: string,
    documentUrl: string,
    existingHash?: string
  ): Promise<SebiDownloadResult> {
    this.ensureStorageDir();

    let targetHash = existingHash;
    if (!targetHash) {
      try {
        const [doc] = await db
          .select({ hash: ipoDocumentsTable.documentHash })
          .from(ipoDocumentsTable)
          .where(eq(ipoDocumentsTable.documentUrl, documentUrl))
          .limit(1);
        if (doc?.hash) {
          targetHash = doc.hash;
        }
      } catch {}
    }

    // Check if cached file already exists by URL hash or content hash across candidate dirs
    const urlHash = crypto.createHash("md5").update(documentUrl).digest("hex");
    for (const dir of this.getStorageDirs()) {
      const urlFilePath = path.join(dir, `url_${urlHash}.pdf`);
      if (fs.existsSync(urlFilePath)) {
        const buffer = fs.readFileSync(urlFilePath);
        const contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
        logger.info({ docId, urlHash, urlFilePath }, "[SebiDocumentCacheService] Cache hit: reusing cached SEBI document by URL hash");
        return {
          success: true,
          documentHash: contentHash,
          fileSize: buffer.length,
          localPath: urlFilePath,
          originalUrl: documentUrl,
          finalUrl: documentUrl,
          buffer,
        };
      }
    }

    if (targetHash) {
      for (const dir of this.getStorageDirs()) {
        const localFilePath = path.join(dir, `${targetHash}.pdf`);
        if (fs.existsSync(localFilePath)) {
          const buffer = fs.readFileSync(localFilePath);
          logger.info({ docId, targetHash, localFilePath }, "[SebiDocumentCacheService] Cache hit: reusing cached SEBI document");
          return {
            success: true,
            documentHash: targetHash,
            fileSize: buffer.length,
            localPath: localFilePath,
            originalUrl: documentUrl,
            finalUrl: documentUrl,
            buffer,
          };
        }
      }
    }

    let finalUrl = documentUrl;
    let res: Response | null = null;
    let lastErr: string | null = null;

    // Bounded retry schedule: single retry with 2s delay
    const retryDelays = [2000];

    const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB max guard

    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      try {
        res = await fetch(documentUrl, {
          method: "GET",
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept": "application/pdf,application/octet-stream;q=0.9,*/*;q=0.8",
            "Accept-Encoding": "gzip, deflate, br",
          },
          signal: AbortSignal.timeout(90000), // 90s timeout per attempt to accommodate SEBI Apache throttling
          redirect: "follow",
        });

        finalUrl = res.url || documentUrl;

        if (res.status === 404) {
          return this.recordFailure(docId, documentUrl, finalUrl, "DOCUMENT_DOWNLOAD_404", "SEBI document URL returned 404 Not Found");
        }
        if (res.status === 403) {
          return this.recordFailure(docId, documentUrl, finalUrl, "DOCUMENT_DOWNLOAD_403", "SEBI document access forbidden (HTTP 403)");
        }
        if (!res.ok) {
          lastErr = `HTTP_${res.status}`;
        } else {
          // Check Content-Length header if present
          const contentLength = res.headers.get("content-length");
          if (contentLength && parseInt(contentLength, 10) > MAX_FILE_SIZE) {
            return this.recordFailure(docId, documentUrl, finalUrl, "FILE_TOO_LARGE", `File size ${contentLength} bytes exceeds 100MB limit`);
          }
          break; // Successful HTTP response
        }
      } catch (err: any) {
        lastErr = err.name === "AbortError" ? "TIMEOUT" : (err.message || "CONNECTION_RESET");
      }

      if (attempt < retryDelays.length) {
        logger.debug({ docId, attempt, delay: retryDelays[attempt] }, "[SebiDocumentCacheService] Retrying SEBI download with backoff");
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
      }
    }

    if (!res || !res.ok) {
      const errCode = lastErr || "DOCUMENT_DOWNLOAD_FAILED";
      return this.recordFailure(docId, documentUrl, finalUrl, errCode, `Failed to download SEBI document: ${errCode}`);
    }

    // Read arrayBuffer & validate %PDF magic bytes
    try {
      const buffer = Buffer.from(await res.arrayBuffer());
      const headerMagic = buffer.slice(0, 4).toString("ascii");

      if (!headerMagic.startsWith("%PDF")) {
        return this.recordFailure(
          docId,
          documentUrl,
          finalUrl,
          "DOCUMENT_RESPONSE_NOT_PDF",
          "SEBI returned HTML or non-PDF response instead of valid %PDF binary"
        );
      }

      // Compute SHA-256 hash & file size
      const contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
      const fileSize = buffer.length;

      // Save to local cache directory (by content hash and by url hash)
      const localPath = path.join(this.getPrimaryStorageDir(), `${contentHash}.pdf`);
      fs.writeFileSync(localPath, buffer);
      try {
        const urlFilePath = path.join(this.getPrimaryStorageDir(), `url_${urlHash}.pdf`);
        if (!fs.existsSync(urlFilePath)) {
          fs.writeFileSync(urlFilePath, buffer);
        }
      } catch {}

      // Update ipo_documents table with cache & metadata
      await db
        .update(ipoDocumentsTable)
        .set({
          originalUrl: documentUrl,
          finalUrl,
          documentHash: contentHash,
          fileSize,
          downloadStatus: "downloaded",
          downloadedAt: new Date(),
          lastCheckedAt: new Date(),
          errorCode: null,
          errorMessage: null,
        })
        .where(eq(ipoDocumentsTable.id, docId));

      logger.info({ docId, contentHash, fileSize }, "[SebiDocumentCacheService] SEBI document downloaded, validated, and cached successfully");

      return {
        success: true,
        documentHash: contentHash,
        fileSize,
        localPath,
        originalUrl: documentUrl,
        finalUrl,
        buffer,
      };
    } catch (err: any) {
      const isTimeout = err.name === "AbortError" || err.message?.includes("timeout");
      const errCode = isTimeout ? "DOCUMENT_DOWNLOAD_TIMEOUT" : "PDF_CORRUPTED";
      return this.recordFailure(docId, documentUrl, finalUrl, errCode, `Failed to parse buffer: ${err.message}`);
    }
  }

  private static async recordFailure(
    docId: string,
    originalUrl: string,
    finalUrl: string,
    errorCode: string,
    errorMessage: string
  ): Promise<SebiDownloadResult> {
    logger.warn({ docId, errorCode, errorMessage }, "[SebiDocumentCacheService] SEBI document download failed");

    try {
      await db
        .update(ipoDocumentsTable)
        .set({
          originalUrl,
          finalUrl,
          downloadStatus: "failed",
          errorCode,
          errorMessage,
          lastCheckedAt: new Date(),
        })
        .where(eq(ipoDocumentsTable.id, docId));
    } catch {
      // Ignore update error
    }

    return {
      success: false,
      originalUrl,
      finalUrl,
      errorCode,
      errorMessage,
    };
  }
}
