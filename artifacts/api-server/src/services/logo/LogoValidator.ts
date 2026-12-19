import dns from "dns/promises";
import type { LookupAddress } from "dns";
import net from "net";
import crypto from "crypto";
import { logger } from "../../lib/logger";

export interface ImageValidationSuccess {
  isValid: true;
  buffer: Buffer;
  mimeType: string;
  format: string;
  width: number;
  height: number;
  sizeBytes: number;
  checksum: string;
  sourceUrl: string;
}

export interface ImageValidationFailure {
  isValid: false;
  errorReason: string;
  sourceUrl: string;
}

export type ImageValidationResult = ImageValidationSuccess | ImageValidationFailure;

const MAX_DOWNLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const NETWORK_TIMEOUT_MS = 5000; // 5 seconds
const MIN_DIMENSION = 16;
const MAX_DIMENSION = 4096;

// Known blank/1x1 transparent placeholder hashes
const KNOWN_PLACEHOLDER_HASHES = new Set<string>([
  // 1x1 transparent GIF
  "39487532d66572e424ef2899039fbcfab548d488e0ab85802d3ee42a5370d051",
  "8a2e2da19f201d4a0491ba681315579f1ec5f79a202d6b38c290a61a0ebae138",
  // 1x1 transparent PNG
  "6e77b4c6e949a2a7aa6d98c61e479c3b88b1b22e185c88b488c5ef93cb1bb6f4",
  "b872ef7f53a473e6a2b84cfbe29352c3c6f4ec6f50b8eb4ec6a2a0d16be58f22",
  // 0-byte
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
]);

/**
 * Validates whether an IP address is a private, loopback, link-local, or cloud metadata address.
 */
export function isPrivateOrBlockedIp(ip: string): boolean {
  if (!ip) return true;

  // Check IPv4 mapped in IPv6 (e.g. ::ffff:127.0.0.1)
  if (ip.startsWith("::ffff:")) {
    const v4 = ip.substring(7);
    return isPrivateOrBlockedIp(v4);
  }

  // IPv6 checks
  if (ip.includes(":")) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true; // Loopback & unspecified
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true; // Link-local (fe80::/10)
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // Unique local (fc00::/7)
    return false;
  }

  // IPv4 checks
  const parts = ip.split(".").map(p => parseInt(p, 10));
  if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) {
    return true; // Malformed IP is blocked
  }

  const [b0, b1] = parts;

  // 0.0.0.0/8 (Current network)
  if (b0 === 0) return true;
  // 10.0.0.0/8 (Private network)
  if (b0 === 10) return true;
  // 127.0.0.0/8 (Loopback)
  if (b0 === 127) return true;
  // 169.254.0.0/16 (Link-local / Cloud metadata AWS/GCP/Azure)
  if (b0 === 169 && b1 === 254) return true;
  // 172.16.0.0/12 (Private network: 172.16.0.0 - 172.31.255.255)
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;
  // 192.168.0.0/16 (Private network)
  if (b0 === 192 && b1 === 168) return true;
  // 100.64.0.0/10 (Shared address space / CGNAT)
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;
  // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved)
  if (b0 >= 224) return true;

  return false;
}

/**
 * Re-validates URL, enforces HTTPS, and checks DNS resolution against SSRF.
 */
export async function validateUrlForSsrf(rawUrl: string): Promise<{ parsedUrl: URL; validatedIps: string[] }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL structure: ${rawUrl}`);
  }

  if (parsedUrl.protocol !== "https:") {
    throw new Error(`Forbidden protocol: '${parsedUrl.protocol}'. Only HTTPS is permitted.`);
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "169.254.169.254" ||
    hostname === "metadata.google.internal"
  ) {
    throw new Error(`Access to internal/metadata hostname '${hostname}' is prohibited.`);
  }

  // Reject non-standard IP notations (e.g. octal 0177.0.0.1, hex 0x7f.0.0.1, integer 2130706433)
  if (/^0[0-9]/.test(hostname) || /^0x/i.test(hostname) || /^[0-9]+$/.test(hostname)) {
    throw new Error(`Forbidden non-standard IP format: '${hostname}'`);
  }

  // If hostname is directly an IP address
  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error(`Access to private IP address '${hostname}' is prohibited.`);
    }
    return { parsedUrl, validatedIps: [hostname] };
  }

  // Resolve hostname DNS
  let addresses: LookupAddress[];
  try {
    addresses = await dns.lookup(hostname, { all: true });
  } catch (err: any) {
    throw new Error(`DNS resolution failed for host '${hostname}': ${err.message}`);
  }

  if (!addresses || addresses.length === 0) {
    throw new Error(`No DNS records found for host '${hostname}'.`);
  }

  const validatedIps: string[] = [];
  for (const addr of addresses) {
    if (isPrivateOrBlockedIp(addr.address)) {
      throw new Error(`Host '${hostname}' resolved to private/blocked IP '${addr.address}'. SSRF protection blocked request.`);
    }
    validatedIps.push(addr.address);
  }

  return { parsedUrl, validatedIps };
}

/**
 * Decodes image metadata and dimensions from buffer headers without external dependencies.
 */
export function decodeImageMetadata(buffer: Buffer): { mime: string; format: string; width: number; height: number } | null {
  if (!buffer || buffer.length < 8) return null;

  // 1. PNG check: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    if (buffer.length >= 24) {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      return { mime: "image/png", format: "png", width, height };
    }
  }

  // 2. JPEG check: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    let offset = 2;
    while (offset < buffer.length - 8) {
      if (buffer[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buffer[offset + 1];
      // SOF0 (0xC0), SOF1 (0xC1), SOF2 (0xC2)
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = buffer.readUInt16BE(offset + 5);
        const width = buffer.readUInt16BE(offset + 7);
        return { mime: "image/jpeg", format: "jpeg", width, height };
      }
      // Skip variable length markers
      if (marker !== 0xd8 && marker !== 0xd9 && marker !== 0x00 && marker !== 0xff) {
        const length = buffer.readUInt16BE(offset + 2);
        offset += 2 + length;
      } else {
        offset += 2;
      }
    }
    return { mime: "image/jpeg", format: "jpeg", width: 128, height: 128 }; // valid JPEG header fallback
  }

  // 3. GIF check: 47 49 46 38 ('GIF87a' or 'GIF89a')
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    buffer.length >= 10
  ) {
    const width = buffer.readUInt16LE(6);
    const height = buffer.readUInt16LE(8);
    return { mime: "image/gif", format: "gif", width, height };
  }

  // 4. WebP check: 'RIFF' .... 'WEBP'
  if (
    buffer.length >= 30 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    const vp8 = buffer.toString("ascii", 12, 16);
    if (vp8 === "VP8 " && buffer.length >= 30) {
      const width = buffer.readUInt16LE(26) & 0x3fff;
      const height = buffer.readUInt16LE(28) & 0x3fff;
      return { mime: "image/webp", format: "webp", width, height };
    } else if (vp8 === "VP8L" && buffer.length >= 25) {
      const b1 = buffer[21];
      const b2 = buffer[22];
      const b3 = buffer[23];
      const b4 = buffer[24];
      const width = 1 + (((b2 & 0x3f) << 8) | b1);
      const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
      return { mime: "image/webp", format: "webp", width, height };
    } else if (vp8 === "VP8X" && buffer.length >= 30) {
      const width = 1 + buffer.readUIntLE(24, 3);
      const height = 1 + buffer.readUIntLE(27, 3);
      return { mime: "image/webp", format: "webp", width, height };
    }
    return { mime: "image/webp", format: "webp", width: 128, height: 128 };
  }

  // 5. ICO check: 00 00 01 00 (Icon) or 00 00 02 00 (Cursor)
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && (buffer[2] === 0x01 || buffer[2] === 0x02) && buffer[3] === 0x00) {
    if (buffer.length >= 8) {
      let width = buffer[6];
      let height = buffer[7];
      if (width === 0) width = 256;
      if (height === 0) height = 256;
      return { mime: "image/x-icon", format: "ico", width, height };
    }
  }

  // 6. SVG check: XML / SVG text
  const headStr = buffer.slice(0, Math.min(buffer.length, 1024)).toString("utf8").trim().toLowerCase();
  if (headStr.includes("<svg") || (headStr.includes("<?xml") && headStr.includes("<svg"))) {
    // Try to extract viewBox or width/height attributes
    const widthMatch = headStr.match(/width=["'](\d+)(?:px)?["']/);
    const heightMatch = headStr.match(/height=["'](\d+)(?:px)?["']/);
    const viewBoxMatch = headStr.match(/viewbox=["']\d+\s+\d+\s+(\d+)\s+(\d+)["']/);

    const width = widthMatch ? parseInt(widthMatch[1], 10) : viewBoxMatch ? parseInt(viewBoxMatch[1], 10) : 128;
    const height = heightMatch ? parseInt(heightMatch[1], 10) : viewBoxMatch ? parseInt(viewBoxMatch[2], 10) : 128;

    return { mime: "image/svg+xml", format: "svg", width, height };
  }

  return null;
}

/**
 * Validates that SVG content is free of executable scripts, XXE entities, and external resource leaks.
 */
export function validateSvgSecurity(buffer: Buffer): { isSafe: boolean; reason?: string } {
  const content = buffer.toString("utf8").toLowerCase();

  const dangerousPatterns = [
    "<script",
    "javascript:",
    "onload",
    "onerror",
    "onclick",
    "onmouseover",
    "<foreignobject",
    "<!entity",
    "<!doctype",
    "system ",
    "public ",
    "<iframe",
    "<object",
    "<embed",
    "xlink:href=\"http",
    "xlink:href='http",
    "href=\"http",
    "href='http",
    "data:text/html",
  ];

  for (const pattern of dangerousPatterns) {
    if (content.includes(pattern)) {
      return { isSafe: false, reason: `UNSAFE_SVG_CONTENT: detected forbidden pattern '${pattern}'` };
    }
  }

  return { isSafe: true };
}

/**
 * Reusable backend logo validator.
 * Validates: HTTPS protocol, public IP resolution, redirect safety, size cap (5MB),
 * timeout (5s), actual MIME magic bytes, dimensions, SHA-256 deduplication, and corrupt image rejection.
 */
export class LogoValidator {
  /**
   * Safely downloads and validates an image from a candidate URL with full SSRF and format safeguards.
   */
  static async validateAndDownloadLogo(
    candidateUrl: string,
    maxRedirects = 3
  ): Promise<ImageValidationResult> {
    let currentUrl = candidateUrl;
    let redirectCount = 0;

    while (redirectCount <= maxRedirects) {
      // 1. SSRF and Protocol Guard
      let parsedUrl: URL;
      try {
        const validated = await validateUrlForSsrf(currentUrl);
        parsedUrl = validated.parsedUrl;
      } catch (err: any) {
        logger.warn({ url: currentUrl, error: err.message }, "[LogoValidator] SSRF Validation Failed");
        return {
          isValid: false,
          errorReason: `SSRF_OR_PROTOCOL_REJECTED: ${err.message}`,
          sourceUrl: candidateUrl,
        };
      }

      // 2. Fetch with Strict Timeout and Manual Redirect Handling
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);

        const response = await fetch(parsedUrl.toString(), {
          method: "GET",
          headers: {
            "User-Agent": "IPOMint-LogoPipeline/1.0 (+https://ipomint.in)",
            "Accept": "image/png,image/jpeg,image/webp,image/svg+xml,image/*;q=0.8",
          },
          redirect: "manual", // Intercept redirects for SSRF re-validation
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        // 3. Handle Redirects (301, 302, 307, 308)
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get("location");
          if (!location) {
            return {
              isValid: false,
              errorReason: "REDIRECT_MISSING_LOCATION",
              sourceUrl: candidateUrl,
            };
          }

          // Resolve relative redirect against current URL
          const resolvedRedirect = new URL(location, currentUrl).toString();
          logger.debug({ from: currentUrl, to: resolvedRedirect }, "[LogoValidator] Following validated redirect");
          currentUrl = resolvedRedirect;
          redirectCount++;
          continue;
        }

        // 4. Validate HTTP Status
        if (!response.ok) {
          return {
            isValid: false,
            errorReason: `HTTP_STATUS_${response.status}`,
            sourceUrl: candidateUrl,
          };
        }

        // 5. Check Content-Length Header if present
        const contentLengthHeader = response.headers.get("content-length");
        if (contentLengthHeader) {
          const parsedLen = parseInt(contentLengthHeader, 10);
          if (parsedLen > MAX_DOWNLOAD_SIZE_BYTES) {
            return {
              isValid: false,
              errorReason: `PAYLOAD_TOO_LARGE: ${parsedLen} bytes exceeds ${MAX_DOWNLOAD_SIZE_BYTES} max limit`,
              sourceUrl: candidateUrl,
            };
          }
          if (parsedLen < 50) {
            return {
              isValid: false,
              errorReason: `PAYLOAD_TOO_SMALL: ${parsedLen} bytes indicates empty or corrupt asset`,
              sourceUrl: candidateUrl,
            };
          }
        }

        // 6. Download Buffer with Size Cap
        const arrayBuf = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuf);

        if (buffer.length > MAX_DOWNLOAD_SIZE_BYTES) {
          return {
            isValid: false,
            errorReason: `PAYLOAD_TOO_LARGE: Downloaded ${buffer.length} bytes exceeds limit`,
            sourceUrl: candidateUrl,
          };
        }

        if (buffer.length < 50) {
          return {
            isValid: false,
            errorReason: `PAYLOAD_TOO_SMALL: Downloaded only ${buffer.length} bytes`,
            sourceUrl: candidateUrl,
          };
        }

        // 7. Calculate SHA-256 Checksum
        const checksum = crypto.createHash("sha256").update(buffer).digest("hex");
        if (KNOWN_PLACEHOLDER_HASHES.has(checksum)) {
          return {
            isValid: false,
            errorReason: "KNOWN_BLANK_OR_PLACEHOLDER_IMAGE",
            sourceUrl: candidateUrl,
          };
        }

        // 8. Magic Bytes and Dimension Inspection
        const metadata = decodeImageMetadata(buffer);
        if (!metadata) {
          return {
            isValid: false,
            errorReason: "INVALID_MIME_OR_CORRUPT_HEADER: Magic bytes do not match supported image formats",
            sourceUrl: candidateUrl,
          };
        }

        // 9. Dimension Verification & Decompression Bomb Protection
        if (
          metadata.width < MIN_DIMENSION ||
          metadata.height < MIN_DIMENSION ||
          metadata.width > MAX_DIMENSION ||
          metadata.height > MAX_DIMENSION
        ) {
          return {
            isValid: false,
            errorReason: `UNSUPPORTED_DIMENSIONS: ${metadata.width}x${metadata.height} (permitted: ${MIN_DIMENSION}x${MIN_DIMENSION} to ${MAX_DIMENSION}x${MAX_DIMENSION})`,
            sourceUrl: candidateUrl,
          };
        }

        // Decompression bomb check: suspiciously large uncompressed size relative to payload
        const uncompressedBytes = metadata.width * metadata.height * 4;
        if (uncompressedBytes > 16 * 1024 * 1024 && buffer.length < 50000) {
          return {
            isValid: false,
            errorReason: "DECOMPRESSION_BOMB_RISK: Extremely high dimension-to-compressed-size ratio",
            sourceUrl: candidateUrl,
          };
        }

        // SVG security audit
        if (metadata.format === "svg") {
          const svgAudit = validateSvgSecurity(buffer);
          if (!svgAudit.isSafe) {
            return {
              isValid: false,
              errorReason: svgAudit.reason || "UNSAFE_SVG_CONTENT",
              sourceUrl: candidateUrl,
            };
          }
        }

        // Successfully validated
        return {
          isValid: true,
          buffer,
          mimeType: metadata.mime,
          format: metadata.format,
          width: metadata.width,
          height: metadata.height,
          sizeBytes: buffer.length,
          checksum,
          sourceUrl: currentUrl,
        };
      } catch (fetchErr: any) {
        if (fetchErr.name === "AbortError") {
          return {
            isValid: false,
            errorReason: `NETWORK_TIMEOUT: Exceeded ${NETWORK_TIMEOUT_MS}ms`,
            sourceUrl: candidateUrl,
          };
        }
        return {
          isValid: false,
          errorReason: `FETCH_EXCEPTION: ${fetchErr.message}`,
          sourceUrl: candidateUrl,
        };
      }
    }

    return {
      isValid: false,
      errorReason: `EXCEEDED_MAX_REDIRECTS: ${maxRedirects}`,
      sourceUrl: candidateUrl,
    };
  }
}
