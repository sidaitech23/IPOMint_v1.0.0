import "../loadEnv";
import * as cheerio from "cheerio";

async function discoverIpoWatchHomepageLinks() {
  console.log("========================================================");
  console.log("DISCOVERING LIVE LINKS FROM IPOWATCH HOMEPAGE");
  console.log("========================================================\n");

  const res = await fetch("https://ipowatch.in/", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(10000),
  });

  console.log(`IPOWatch Homepage HTTP Status: ${res.status}`);
  if (!res.ok) process.exit(1);

  const html = await res.text();
  const $ = cheerio.load(html);

  const gmpLinks: { title: string; href: string }[] = [];
  $("a").each((_, el) => {
    const title = $(el).text().trim().replace(/\s+/g, " ");
    const href = $(el).attr("href") || "";
    if (href && (href.includes("gmp") || title.toLowerCase().includes("gmp"))) {
      gmpLinks.push({ title, href });
    }
  });

  console.log(`Found ${gmpLinks.length} GMP links on IPOWatch homepage:`);
  console.table(gmpLinks.slice(0, 15));

  process.exit(0);
}

discoverIpoWatchHomepageLinks().catch(err => console.error(err));
