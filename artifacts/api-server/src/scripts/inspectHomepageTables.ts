import "../loadEnv";
import { retryFetch } from "../lib/retryFetch";
import * as cheerio from "cheerio";

async function inspectHomepageTables() {
  const res = await retryFetch("https://ipowatch.in/", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    },
  });
  const html = await res.text();
  const $ = cheerio.load(html);
  console.log(`Tables on homepage: ${$("table").length}`);
  $("table").each((i, table) => {
    const headers: string[] = [];
    $(table).find("th").each((_, th) => headers.push($(th).text().trim()));
    console.log(`Table ${i} headers:`, headers);
    const rows: any[] = [];
    $(table).find("tr").each((ri, row) => {
      const cells: string[] = [];
      $(row).find("td").each((_, td) => cells.push($(td).text().trim()));
      if (cells.length > 0) rows.push(cells);
    });
    console.log(`Table ${i} total rows: ${rows.length}. Sample 3:`, rows.slice(0, 3));
  });
  process.exit(0);
}

inspectHomepageTables();
