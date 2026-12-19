import http from "node:http";
import https from "node:https";
import dotenv from "dotenv";
import path from "path";

if (typeof globalThis.ReadableStream === "undefined") {
  try {
    const { ReadableStream, TransformStream, WritableStream } = require("node:stream/web");
    (globalThis as any).ReadableStream = ReadableStream;
    (globalThis as any).TransformStream = TransformStream;
    (globalThis as any).WritableStream = WritableStream;
  } catch (e) {}
}

if (typeof globalThis.Blob === "undefined") {
  try {
    const { Blob } = require("node:buffer");
    (globalThis as any).Blob = Blob;
  } catch (e) {}
}

if (typeof globalThis.File === "undefined") {
  class File extends (globalThis as any).Blob {
    name: string;
    constructor(parts: any[], name: string, options: any = {}) {
      super(parts, options);
      this.name = name;
    }
  }
  (globalThis as any).File = File;
}

if (typeof globalThis.DOMException === "undefined") {
  class DOMException extends Error {
    constructor(message?: string, name?: string) {
      super(message);
      this.name = name || "DOMException";
    }
  }
  (globalThis as any).DOMException = DOMException;
}

if (typeof (globalThis as any).DOMMatrix === "undefined") {
  class DOMMatrix {
    a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
    m11 = 1; m12 = 0; m13 = 0; m14 = 0;
    m21 = 0; m22 = 1; m23 = 0; m24 = 0;
    m31 = 0; m32 = 0; m33 = 1; m34 = 0;
    m41 = 0; m42 = 0; m43 = 0; m44 = 1;
    is2D = true;
    isIdentity = true;
    scale(x = 1, y = x) { return this; }
    translate(x = 0, y = 0) { return this; }
    multiply(other: any) { return this; }
    transformPoint(point: any) { return point; }
    inverse() { return this; }
  }
  (globalThis as any).DOMMatrix = DOMMatrix;
}

if (typeof (globalThis as any).Path2D === "undefined") {
  class Path2D {}
  (globalThis as any).Path2D = Path2D;
}

if (typeof (globalThis as any).ImageData === "undefined") {
  class ImageData {
    width: number;
    height: number;
    data: Uint8ClampedArray;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
      this.data = new Uint8ClampedArray(width * height * 4);
    }
  }
  (globalThis as any).ImageData = ImageData;
}

dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });
dotenv.config({ path: path.resolve(process.cwd(), "../../.env"), override: true });
dotenv.config({ path: path.resolve(process.cwd(), "../../../.env"), override: true });

if (typeof globalThis.fetch !== "function") {
  const customFetch = (url: string | URL, options: any = {}) => {
    return new Promise((resolve, reject) => {
      const urlObj = typeof url === "string" ? new URL(url) : url;
      const client = urlObj.protocol === "https:" ? https : http;
      const method = (options.method || "GET").toUpperCase();

      const reqHeaders: Record<string, string> = {};
      const headers = options.headers;
      if (headers) {
        if (typeof headers.forEach === "function") {
          headers.forEach((v: string, k: string) => { reqHeaders[k.toLowerCase()] = v; });
        } else if (typeof headers === "object") {
          for (const [k, v] of Object.entries(headers)) {
            reqHeaders[k.toLowerCase()] = String(v);
          }
        }
      }

      let payload: Buffer | null = null;
      if (options.body != null) {
        if (typeof options.body === "string") payload = Buffer.from(options.body, "utf8");
        else if (Buffer.isBuffer(options.body)) payload = options.body;
        else if (options.body instanceof Uint8Array) payload = Buffer.from(options.body);
        else payload = Buffer.from(String(options.body), "utf8");

        reqHeaders["content-length"] = String(payload.length);
      }

      const req = client.request(urlObj, { method, headers: reqHeaders }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const buffer = Buffer.concat(chunks);
          const text = buffer.toString("utf8");
          const responseObj = {
            ok: (res.statusCode ?? 500) >= 200 && (res.statusCode ?? 500) < 300,
            status: res.statusCode ?? 500,
            statusText: res.statusMessage ?? "",
            headers: {
              get: (headerName: string) => {
                const val = res.headers[headerName.toLowerCase()];
                return Array.isArray(val) ? val.join(", ") : val || null;
              },
            },
            text: async () => text,
            json: async () => JSON.parse(text),
            arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
          };
          resolve(responseObj);
        });
      });

      req.on("error", reject);

      if (options.signal) {
        options.signal.addEventListener?.("abort", () => {
          req.destroy(new Error("Aborted"));
        });
      }

      if (payload) {
        req.write(payload);
      }
      req.end();
    });
  };

  (globalThis as any).fetch = customFetch;
  (global as any).fetch = customFetch;
}

// ─── Environment Variable Validation (Phase 28) ──────────────────────────────
export interface ValidatedEnv {
  DATABASE_URL: string;
  PORT: number;
  JWT_SECRET: string;
  API_BASE_URL: string;
  LOGO_DEV_TOKEN?: string;
  FINNHUB_TOKEN?: string;
  USE_MOCK_DATA: boolean;
}

export function validateEnvironment(): ValidatedEnv {
  const missingCritical: string[] = [];

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl || !dbUrl.startsWith("postgres")) {
    missingCritical.push("DATABASE_URL (must be a valid postgres:// connection string)");
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  if (isNaN(port) || port <= 0) {
    missingCritical.push("PORT (must be a positive integer)");
  }

  if (missingCritical.length > 0) {
    console.error("=================================================");
    console.error("CRITICAL CONFIGURATION ERROR: Missing required env vars:");
    missingCritical.forEach((m) => console.error(`  - ${m}`));
    console.error("=================================================");
    process.exit(1);
  }

  // Classify optional providers
  const hasLogoDev = Boolean(process.env.LOGO_DEV_TOKEN || process.env.LOGO_DEV_SECRET_KEY);
  const hasFinnhub = Boolean(process.env.FINNHUB_TOKEN);

  return {
    DATABASE_URL: dbUrl!,
    PORT: port,
    JWT_SECRET: process.env.JWT_SECRET || "ipomint_super_secret_jwt_key_2026",
    API_BASE_URL: process.env.API_BASE_URL || `http://localhost:${port}`,
    LOGO_DEV_TOKEN: process.env.LOGO_DEV_TOKEN || process.env.LOGO_DEV_SECRET_KEY,
    FINNHUB_TOKEN: process.env.FINNHUB_TOKEN,
    USE_MOCK_DATA: process.env.USE_MOCK_DATA === "true",
  };
}

export const env = validateEnvironment();

