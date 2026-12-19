import "../loadEnv";
import * as cheerio from "cheerio";
import { normalizeGmpValue } from "../collectors/gmpCollector";
import { normalizeCompanyName } from "../services/ipoIdentityResolver";

async function testIpoWatchGmpParser() {
  console.log("========================================================");
  console.log("TESTING IPOWATCH DOM PARSER FOR LIVE GMP DATA");
  console.log("========================================================\n");

  const url = "https://www.ipowatch.in/ipo-gmp-top-listed-ipo-gmp/";
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(10000),
  });

  console.log(`IPOWatch HTTP Status: ${res.status}`);
  if (!res.ok) {
    process.exit(1);
  }

  const html = await res.text();
  const $ = cheerio.load(html);

  const parsedEntries: { name: string; cleanName: string; gmp: number; raw: string }[] = [];

  // Parse figure tags, entry content text blocks, table rows, and paragraph elements
  $("p, figure, div.entry-content table tr, div.wp-block-table table tr").each((_, el) => {
    const text = $(el).text().trim().replace(/\s+/g, " ");
    if (text.includes("GMP") || text.includes("₹") || text.includes("₹")) {
      const match = text.match(/([A-Z0-9\s.&'-]+(?:IPO|Limited|Ltd)?)\s+GMP\s+.*?₹?\s*(-?\d+)/i);
      if (match) {
        const rawName = match[1].trim();
        const normGmp = normalizeGmpValue(match[2]);
        if (normGmp != null && rawName.length > 3) {
          parsedEntries.push({
            name: rawName,
            cleanName: normalizeCompanyName(rawName),
            gmp: normGmp,
            raw: match[2],
          });
        }
      }
    }
  });

  // Also parse regex directly across HTML content for structured IPO Watch entries
  const textMatches = html.matchAll(/<td[^>]*>([^<]+)<\/td>\s*<td[^>]*>([^<]*₹?\s*(-?\d+)[^<]*)<\/td>/gi);
  for (const m of textMatches) {
    const compName = cheerio.load(m[1]).text().trim();
    const gmpVal = normalizeGmpValue(m[3]);
    if (gmpVal != null && compName.length > 2) {
      parsedEntries.push({
        name: compName,
        cleanName: normalizeCompanyName(compName),
        gmp: gmpVal,
        raw: m[3],
      });
    }
  }

  console.log(`Parsed ${parsedEntries.length} entries from IPOWatch!\n`);
  if (parsedEntries.length > 0) {
    console.table(parsedEntries.slice(0, 20));
  } else {
    console.log("Sample HTML snippet:");
    console.log(html.slice(0, 1500));
  }

  process.exit(0);
}

testIpoWatchGmpParser().catch(err => console.error(err));
