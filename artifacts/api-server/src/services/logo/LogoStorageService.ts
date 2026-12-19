import fs from "fs";
import path from "path";
import { logger } from "../../lib/logger";

export interface StoredLogoMetadata {
  companyId: string;
  canonicalDomain: string;
  filename: string;
  filePath: string;
  publicUrl: string;
  checksum: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  source: string;
  createdAt: string;
  version: number;
}

export interface StorageBackendConfig {
  type: "filesystem" | "s3_compatible";
  bucketName?: string;
  endpoint?: string;
  publicBaseUrl?: string;
}

export class LogoStorageService {
  /**
   * Deterministic, configurable storage location shared by storage and serving.
   * Can be overridden via LOGO_STORAGE_DIR in production environments.
   * In local development, resolves canonically to artifacts/api-server/storage/logos.
   */
  private static resolveStorageDir(): string {
    if (process.env.LOGO_STORAGE_DIR) {
      return path.resolve(process.env.LOGO_STORAGE_DIR);
    }
    const relativeToDistOrSrc = __dirname.includes("dist")
      ? path.resolve(__dirname, "../storage/logos")
      : path.resolve(__dirname, "../../storage/logos");

    if (fs.existsSync(relativeToDistOrSrc)) {
      return relativeToDistOrSrc;
    }

    const relativeToCwd = path.resolve(process.cwd(), "artifacts/api-server/storage/logos");
    if (fs.existsSync(relativeToCwd)) {
      return relativeToCwd;
    }

    return relativeToDistOrSrc;
  }

  private static storageDir: string = LogoStorageService.resolveStorageDir();

  static getStorageConfig(): StorageBackendConfig {
    const bucket = process.env.R2_BUCKET_NAME || process.env.S3_BUCKET_NAME || process.env.AWS_S3_BUCKET;
    const endpoint = process.env.R2_ENDPOINT || process.env.S3_ENDPOINT;
    const publicUrl = process.env.R2_PUBLIC_URL || process.env.S3_PUBLIC_URL;

    if (bucket && endpoint) {
      return {
        type: "s3_compatible",
        bucketName: bucket,
        endpoint,
        publicBaseUrl: publicUrl,
      };
    }

    return { type: "filesystem" };
  }

  static isS3Configured(): boolean {
    return this.getStorageConfig().type === "s3_compatible";
  }

  static initStorage(): void {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  static getStorageDir(): string {
    this.initStorage();
    return this.storageDir;
  }

  private static sanitizeCompanyId(companyId: string): string {
    return companyId.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  }

  private static getExtensionForMime(mimeType: string, format: string): string {
    if (format) {
      if (format === "jpeg") return "jpg";
      return format.toLowerCase();
    }
    if (mimeType.includes("png")) return "png";
    if (mimeType.includes("webp")) return "webp";
    if (mimeType.includes("svg")) return "svg";
    if (mimeType.includes("ico") || mimeType.includes("icon")) return "ico";
    if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
    return "png";
  }

  /**
   * Looks up existing stored logo by SHA-256 checksum (content deduplication).
   */
  static lookupByChecksum(checksum: string): StoredLogoMetadata | null {
    this.initStorage();
    try {
      const files = fs.readdirSync(this.storageDir);
      for (const file of files) {
        if (file.endsWith(".meta.json")) {
          const metaPath = path.join(this.storageDir, file);
          const meta: StoredLogoMetadata = JSON.parse(fs.readFileSync(metaPath, "utf8"));
          if (meta.checksum === checksum && fs.existsSync(path.join(this.storageDir, path.basename(meta.filename)))) {
            return meta;
          }
        }
      }
    } catch (err: any) {
      logger.debug({ err: err.message, checksum }, "[LogoStorageService] Lookup by checksum error");
    }
    return null;
  }

  /**
   * Looks up latest stored logo for a company.
   */
  static lookupByCompanyId(companyId: string): StoredLogoMetadata | null {
    this.initStorage();
    const cleanId = this.sanitizeCompanyId(companyId);
    try {
      const files = fs.readdirSync(this.storageDir);
      const matches = files.filter(f => f.startsWith(`${cleanId}_`) && f.endsWith(".meta.json"));
      if (matches.length === 0) return null;

      const candidates = matches.flatMap(file => {
        try {
          const meta: StoredLogoMetadata = JSON.parse(fs.readFileSync(path.join(this.storageDir, file), "utf8"));
          return meta.companyId === companyId && meta.filename &&
            fs.existsSync(path.join(this.storageDir, path.basename(meta.filename))) ? [meta] : [];
        } catch { return []; }
      });
      candidates.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
      return candidates[0] ?? null;
    } catch (err: any) {
      logger.debug({ err: err.message, companyId }, "[LogoStorageService] Lookup by company ID error");
      return null;
    }
  }

  /**
   * Atomically saves validated logo buffer and persists metadata.
   */
  static async storeLogo(params: {
    companyId: string;
    canonicalDomain: string;
    buffer: Buffer;
    checksum: string;
    mimeType: string;
    format: string;
    width: number;
    height: number;
    source: string;
  }): Promise<StoredLogoMetadata> {
    this.initStorage();
    const { companyId, canonicalDomain, buffer, checksum, mimeType, format, width, height, source } = params;

    // 1. Content deduplication check: if identical checksum already saved for this company, return it
    const existingForCompany = this.lookupByCompanyId(companyId);
    if (existingForCompany && existingForCompany.checksum === checksum) {
      logger.info({ companyId, checksum }, "[LogoStorageService] Duplicate checksum detected; reusing stored asset");
      return existingForCompany;
    }

    const cleanId = this.sanitizeCompanyId(companyId);
    const ext = this.getExtensionForMime(mimeType, format);
    const hashShort = checksum.slice(0, 10);
    const filename = `${cleanId}_${hashShort}.${ext}`;
    const filePath = path.join(this.storageDir, filename);
    const metaPath = path.join(this.storageDir, `${cleanId}_${hashShort}.meta.json`);

    // Atomic write using temporary file to prevent partial file corruption
    const tempFilePath = `${filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tempFilePath, buffer);
    fs.renameSync(tempFilePath, filePath);

    const publicUrl = `/api/logo/files/${filename}`;

    const metadata: StoredLogoMetadata = {
      companyId,
      canonicalDomain,
      filename,
      filePath,
      publicUrl,
      checksum,
      mimeType,
      width,
      height,
      sizeBytes: buffer.length,
      source,
      createdAt: new Date().toISOString(),
      version: 1,
    };

    fs.writeFileSync(metaPath, JSON.stringify(metadata, null, 2), "utf8");
    logger.info({ companyId, filename, publicUrl }, "[LogoStorageService] Successfully stored logo asset");

    return metadata;
  }

  /**
   * Invalidates cached files for a company when canonical domain changes.
   */
  static invalidateCompanyLogos(companyId: string): void {
    this.initStorage();
    const cleanId = this.sanitizeCompanyId(companyId);
    try {
      const files = fs.readdirSync(this.storageDir);
      for (const file of files) {
        if (file.startsWith(`${cleanId}_`)) {
          const fullPath = path.join(this.storageDir, file);
          fs.unlinkSync(fullPath);
        }
      }
      logger.info({ companyId }, "[LogoStorageService] Invalidated logo cache for company");
    } catch (err: any) {
      logger.warn({ err: err.message, companyId }, "[LogoStorageService] Failed to invalidate logo cache");
    }
  }
}
