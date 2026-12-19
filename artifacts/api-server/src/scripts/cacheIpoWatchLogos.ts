import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { and, eq, or, isNull, ne } from "drizzle-orm";
import path from "path";
import fs from "fs";
import { LogoValidator } from "../services/logo/LogoValidator";
import { LogoStorageService } from "../services/logo/LogoStorageService";
import { retryFetch } from "../lib/retryFetch";

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Referer": "https://ipowatch.in/",
};

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd\.?|private|pvt\.?|inc\.?|corp\.?|ipo|details)\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

const KNOWN_ALIASES: Record<string, string> = {
  nationalstockexchangeofindia: "nse",
  bagmaneprimeofficereit: "bagmane-reit",
  onemitechnology: "kissht",
  onemitechnologysolutions: "kissht",
  propertyshareinvestmenttrust: "propshare-celestia",
  citiustransnetinvestmenttrust: "citius-transnet-invit",
};

interface IpoWatchEntry {
  sourceName: string;
  sourceUrl: string;
  slug?: string;
  type?: string;
}

async function fetchAllIpoWatchEntries(): Promise<IpoWatchEntry[]> {
  const map = new Map<string, IpoWatchEntry>();

  // 1. Fetch active listings
  try {
    const res = await retryFetch("https://ipowatch.in/api/ipo/GetIpoListing", {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const json = (await res.json()) as any;
      const list = json.data || json.result || [];
      for (const item of list) {
        if (!item.name || !item.logo || !String(item.logo).startsWith("http")) continue;
        map.set(item.slug || item.name, {
          sourceName: item.name,
          sourceUrl: String(item.logo).trim(),
          slug: item.slug,
          type: item.type,
        });
      }
    }
  } catch (err: any) {
    console.warn(`[IpoWatch] Warning fetching GetIpoListing: ${err.message}`);
  }

  // 2. Fetch monthly archives for 2026
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    const url = `https://ipowatch.in/api/ipo/GetAllIpoListing/${mm}/2026/`;
    try {
      const res = await retryFetch(url, {
        headers: FETCH_HEADERS,
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as any;
      const list = json.result || json.data || [];
      for (const item of list) {
        if (!item.name || !item.logo || !String(item.logo).startsWith("http")) continue;
        const key = item.slug || item.name;
        if (!map.has(key)) {
          map.set(key, {
            sourceName: item.name,
            sourceUrl: String(item.logo).trim(),
            slug: item.slug,
            type: item.type,
          });
        }
      }
    } catch {
      // Continue next month
    }
  }

  return Array.from(map.values());
}

async function asyncPool<T>(concurrency: number, items: T[], fn: (item: T) => Promise<void>) {
  const executing = new Set<Promise<void>>();
  for (const item of items) {
    const p = Promise.resolve().then(() => fn(item));
    executing.add(p);
    const clean = () => executing.delete(p);
    p.then(clean, clean);
    if (executing.size >= concurrency) {
      await Promise.race(executing);
    }
  }
  await Promise.all(executing);
}

async function main() {
  const apply = process.argv.includes("--apply");
  console.log(`Starting IPOWatch logo cache workflow (${apply ? "APPLY mode" : "PREVIEW mode"})...`);

  const storageDir = LogoStorageService.getStorageDir();
  const dbRows = await db.select().from(iposTable);
  console.log(`Loaded ${dbRows.length} IPO records from database.`);

  const dbIdMap = new Map<string, typeof dbRows[0]>();
  const dbNameMap = new Map<string, typeof dbRows[0]>();

  for (const row of dbRows) {
    dbIdMap.set(row.id, row);
    dbNameMap.set(normalizeName(row.name), row);
  }

  // Collect candidate pairs: ipoRow -> sourceLogoUrl
  const candidates = new Map<string, { row: typeof dbRows[0]; sourceUrl: string }>();

  // Pass A: URLs already stored on DB row
  for (const row of dbRows) {
    if (row.logoVerified || row.logoSource === "manual") continue;
    if (!row.logoUrl) continue;
    let url: URL;
    try {
      url = new URL(row.logoUrl);
    } catch {
      continue;
    }
    if (
      url.protocol === "https:" &&
      url.hostname === "ipowatch.in" &&
      /^\/documents\/+CompanyLogo\/\d+\//i.test(url.pathname)
    ) {
      candidates.set(row.id, { row, sourceUrl: url.href });
    }
  }

  // Pass B: Ingest from IPOWatch live & archive endpoints
  console.log("Fetching live & archive endpoints from IPOWatch...");
  const ipoWatchEntries = await fetchAllIpoWatchEntries();
  console.log(`Discovered ${ipoWatchEntries.length} unique entries with logo URLs from IPOWatch.`);

  for (const entry of ipoWatchEntries) {
    const rawName = entry.sourceName;
    const cleanName = normalizeName(rawName);
    const isSme =
      String(entry.type || "").toUpperCase().includes("SME") ||
      String(entry.type || "").toUpperCase().includes("EMERGE");

    const candidateIdBase = rawName
      .toLowerCase()
      .replace(/\b(limited|ltd\.?|pvt\.?|inc\.?|corp\.?)\b/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24);

    const candidateIdSme = `sme-${candidateIdBase}`;

    let matchedRow =
      (isSme ? dbIdMap.get(candidateIdSme) : undefined) ||
      dbIdMap.get(candidateIdBase) ||
      dbIdMap.get(candidateIdSme) ||
      dbNameMap.get(cleanName);

    if (!matchedRow && KNOWN_ALIASES[cleanName]) {
      matchedRow = dbIdMap.get(KNOWN_ALIASES[cleanName]);
    }

    if (!matchedRow) {
      for (const [k, v] of dbNameMap.entries()) {
        if (k.length >= 6 && (cleanName === k || cleanName.startsWith(k) || k.startsWith(cleanName))) {
          matchedRow = v;
          break;
        }
      }
    }

    if (matchedRow) {
      // Guard: Never touch verified or manually locked logos
      if (matchedRow.logoVerified || matchedRow.logoSource === "manual") continue;

      // Check if already assigned or already cached on disk
      if (!candidates.has(matchedRow.id)) {
        candidates.set(matchedRow.id, { row: matchedRow, sourceUrl: entry.sourceUrl });
      }
    }
  }

  console.log(`Total candidate IPOs eligible for IPOWatch logo processing: ${candidates.size}`);

  let successCount = 0;
  let alreadyCachedCount = 0;
  let failureCount = 0;
  let skippedCount = 0;

  const candidateList = Array.from(candidates.entries());

  if (!apply) {
    for (const [ipoId, { row, sourceUrl }] of candidateList) {
      if (
        row.logoSource === "ipowatch" &&
        row.logoUrl &&
        row.logoUrl.startsWith("/api/logo/files/ipowatch-")
      ) {
        const existingFilename = path.basename(row.logoUrl);
        const existingFilePath = path.join(storageDir, existingFilename);
        if (fs.existsSync(existingFilePath) && fs.statSync(existingFilePath).size > 0) {
          alreadyCachedCount++;
          console.log(
            JSON.stringify({
              id: ipoId,
              name: row.name,
              status: "already_cached",
              localUrl: row.logoUrl,
            })
          );
          continue;
        }
      }
      console.log(
        JSON.stringify({
          id: ipoId,
          name: row.name,
          sourceUrl,
          action: "cache_provider_logo",
        })
      );
    }
  } else {
    // Apply mode with concurrency 5
    await asyncPool(5, candidateList, async ([ipoId, { row, sourceUrl }]) => {
      // If already cached on disk and in DB, skip
      if (
        row.logoSource === "ipowatch" &&
        row.logoUrl &&
        row.logoUrl.startsWith("/api/logo/files/ipowatch-")
      ) {
        const existingFilename = path.basename(row.logoUrl);
        const existingFilePath = path.join(storageDir, existingFilename);
        if (fs.existsSync(existingFilePath) && fs.statSync(existingFilePath).size > 0) {
          alreadyCachedCount++;
          return;
        }
      }

      try {
        const image = await LogoValidator.validateAndDownloadLogo(sourceUrl, 0);
        if (
          !image.isValid ||
          !image.buffer ||
          !image.checksum ||
          !image.mimeType ||
          !image.format ||
          !image.width ||
          !image.height
        ) {
          failureCount++;
          return;
        }

        // Store in persistent local storage
        const stored = await LogoStorageService.storeLogo({
          companyId: `ipowatch-${ipoId}`,
          canonicalDomain: "",
          buffer: image.buffer,
          checksum: image.checksum,
          mimeType: image.mimeType,
          format: image.format,
          width: image.width,
          height: image.height,
          source: `ipowatch:${sourceUrl}`,
        });

        // Compare-and-set database write
        const updated = await db
          .update(iposTable)
          .set({
            logoUrl: stored.publicUrl,
            logoSource: "ipowatch",
            logoVerified: false,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(iposTable.id, ipoId),
              or(eq(iposTable.logoVerified, false), isNull(iposTable.logoVerified)),
              or(ne(iposTable.logoSource, "manual"), isNull(iposTable.logoSource))
            )
          )
          .returning({ id: iposTable.id });

        if (updated.length > 0) {
          successCount++;
          console.log(
            JSON.stringify({
              id: ipoId,
              name: row.name,
              outcome: "cached",
              url: stored.publicUrl,
              width: image.width,
              height: image.height,
              sizeBytes: image.buffer.length,
            })
          );
        } else {
          skippedCount++;
        }
      } catch (err: any) {
        failureCount++;
      }
    });
  }

  console.log("\n================ IPOWatch Logo Ingestion Summary ================");
  console.log(`Eligible candidates identified: ${candidates.size}`);
  console.log(`Already cached on disk:         ${alreadyCachedCount}`);
  if (apply) {
    console.log(`Successfully downloaded & saved: ${successCount}`);
    console.log(`Failures/unreachable:           ${failureCount}`);
    console.log(`Skipped by concurrency guard:   ${skippedCount}`);
    console.log(`Total active in database now:   ${alreadyCachedCount + successCount}`);
  }
  console.log("=================================================================\n");
}

main().catch((error) => {
  console.error("Fatal error in cacheIpoWatchLogos:", error);
  process.exitCode = 1;
});
