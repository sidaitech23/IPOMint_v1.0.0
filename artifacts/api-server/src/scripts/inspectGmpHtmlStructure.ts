import "../loadEnv";
import * as cheerio from "cheerio";

async function main() {
  const url = "https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/";
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(10000),
  });

  console.log("IPOWatch fetch status:", res.status);
  if (!res.ok) return;

  const html = await res.text();
  const $ = cheerio.load(html);

  $("table").each((tIdx, tbl) => {
    console.log(`\n=== TABLE ${tIdx + 1} ===`);
    const headers: string[] = [];
    $(tbl).find("tr th, tr td strong").each((_, th) => {
      headers.push($(th).text().trim());
    });
    console.log("Headers / Bold cells in table:", headers.slice(0, 10));

    $(tbl).find("tr").slice(0, 5).each((rIdx, tr) => {
      const cells: string[] = [];
      $(tr).find("td").each((_, td) => {
        cells.push($(td).text().trim().replace(/\s+/g, " "));
      });
      if (cells.length > 0) {
        console.log(`Row ${rIdx}:`, cells);
      }
    });
  });
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
