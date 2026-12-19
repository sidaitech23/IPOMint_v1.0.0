import "../loadEnv";
import * as cheerio from "cheerio";
import { normalizeCompanyName } from "../services/ipoIdentityResolver";

async function inspectGmpHtmlTables() {
  console.log("========================================================");
  console.log("INSPECTING REAL HTML TABLES FROM INVESTORGAIN & IPOWATCH");
  console.log("========================================================\n");

  // 1. InvestorGain HTML
  console.log("--- INVESTORGAIN LIVE ROWS ---");
  try {
    const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      $("tr").each((i, row) => {
        const cells = $(row).find("td");
        if (cells.length >= 3 && i < 25) {
          const compName = $(cells[0]).text().trim().replace(/\s+/g, " ");
          const gmpStr = $(cells[2]).text().trim();
          const norm = normalizeCompanyName(compName);
          console.log(`[InvestorGain Row ${i}] Raw: "${compName}" | Clean: "${norm}" | GMP Text: "${gmpStr}"`);
        }
      });
    }
  } catch (err: any) {
    console.error("InvestorGain error:", err.message);
  }

  // 2. IPOWatch HTML
  console.log("\n--- IPOWATCH LIVE ROWS ---");
  try {
    const res = await fetch("https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/", {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      $("table tr").each((i, row) => {
        const cells = $(row).find("td");
        if (cells.length >= 2 && i < 25) {
          const compName = $(cells[0]).text().trim().replace(/\s+/g, " ");
          const gmpStr = $(cells[1]).text().trim() || $(cells[2]).text().trim();
          const norm = normalizeCompanyName(compName);
          console.log(`[IPOWatch Row ${i}] Raw: "${compName}" | Clean: "${norm}" | GMP Text: "${gmpStr}"`);
        }
      });
    }
  } catch (err: any) {
    console.error("IPOWatch error:", err.message);
  }

  process.exit(0);
}

inspectGmpHtmlTables().catch(err => console.error(err));
