import "../loadEnv";
import * as cheerio from "cheerio";
import { normalizeGmpValue } from "../collectors/gmpCollector";

async function probeGmpPages() {
  console.log("=== PROBING GMP SOURCES ===");

  // 1. IPO Watch
  try {
    const res = await fetch("https://ipowatch.in/ipo-gmp-top-listed-ipo-gmp/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });
    console.log(`IPOWatch status: ${res.status}`);
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      console.log(`Total tables found: ${$("table").length}`);
      $("table").each((ti, table) => {
        const headers: string[] = [];
        $(table).find("tr:first-child th, tr:first-child td").each((_, c) => headers.push($(c).text().trim()));
        console.log(`Table ${ti} headers:`, headers);
        const sampleRow: string[] = [];
        $(table).find("tr:nth-child(2) td").each((_, c) => sampleRow.push($(c).text().trim()));
        console.log(`Table ${ti} sample row 1:`, sampleRow);
      });
    }
  } catch (e: any) {
    console.error("IPOWatch probe failed:", e.message);
  }

  // 2. InvestorGain
  try {
    const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });
    console.log(`\nInvestorGain status: ${res.status}`);
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      const rows: any[] = [];
      $("table tr").each((i, row) => {
        const cells = $(row).find("td");
        if (cells.length >= 4) {
          const name = $(cells[0]).text().trim();
          const gmpStr = $(cells[2]).text().trim();
          const parsed = normalizeGmpValue(gmpStr);
          if (name && parsed !== null) {
            rows.push({ name, raw: gmpStr, parsed });
          }
        }
      });
      console.log(`InvestorGain extracted ${rows.length} valid GMP rows. Sample 5:`, rows.slice(0, 5));
    }
  } catch (e: any) {
    console.error("InvestorGain probe failed:", e.message);
  }

  process.exit(0);
}

probeGmpPages();
