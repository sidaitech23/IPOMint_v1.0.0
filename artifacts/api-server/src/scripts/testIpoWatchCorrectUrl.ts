import "../loadEnv";
import * as cheerio from "cheerio";
import { normalizeGmpValue } from "../collectors/gmpCollector";
import { normalizeCompanyName } from "../services/ipoIdentityResolver";

async function testIpoWatchCorrectUrl() {
  console.log("========================================================");
  console.log("TESTING CORRECT IPOWATCH URL (https://ipowatch.in/ipo-gmp-today/)");
  console.log("========================================================\n");

  const url = "https://ipowatch.in/ipo-gmp-today/";
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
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

  $("table tr").each((i, row) => {
    const cells = $(row).find("td");
    if (cells.length >= 2) {
      const compName = $(cells[0]).text().trim();
      const gmpText = $(cells[1]).text().trim() || $(cells[2]).text().trim();
      const normGmp = normalizeGmpValue(gmpText);

      if (normGmp != null && compName.length > 2) {
        parsedEntries.push({
          name: compName,
          cleanName: normalizeCompanyName(compName),
          gmp: normGmp,
          raw: gmpText,
        });
      }
    }
  });

  console.log(`Parsed ${parsedEntries.length} live GMP entries from IPOWatch!\n`);
  if (parsedEntries.length > 0) {
    console.table(parsedEntries.slice(0, 25));
  }

  process.exit(0);
}

testIpoWatchCorrectUrl().catch(err => console.error(err));
