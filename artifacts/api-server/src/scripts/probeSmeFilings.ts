import "../loadEnv";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";

async function probeSme(name: string, symbol?: string) {
  console.log(`\nProbing SEBI for SME: "${name}"...`);
  try {
    const results = await SebiDocumentResolver.searchSebiDirect(name, symbol);
    console.log(`Found ${results.length} filings for "${name}":`);
    for (const r of results.slice(0, 3)) {
      console.log(`  - [${r.type}] ${r.title} -> ${r.url}`);
    }
    return results;
  } catch (err: any) {
    console.error(`Error probing "${name}":`, err.message);
    return [];
  }
}

async function main() {
  const candidates = [
    { name: "Cash Ur Drive Marketing", symbol: "CASHURDRIVE" },
    { name: "Infinity Infoway", symbol: "INFINITY" },
    { name: "Sheel Biotech", symbol: "SHEEL" },
    { name: "Sunsky Logistics", symbol: "SUNSKY" },
    { name: "Shlokka Dyes", symbol: "SHLOKKA" },
    { name: "Munish Forge", symbol: "MUNISH" },
    { name: "Valplast Technologies", symbol: "VALPLAST" },
    { name: "BAG Convergence", symbol: "BAGCONV" },
    { name: "3B Films", symbol: "3BFILMS" },
    { name: "Greenleaf Envirotech", symbol: "GREENLEAF" },
    { name: "Modern Diagnostic", symbol: "MODERNDIAG" },
  ];

  for (const c of candidates) {
    const res = await probeSme(c.name, c.symbol);
    if (res.length > 0) {
      console.log(`>>> MATCH for ${c.name}!`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

