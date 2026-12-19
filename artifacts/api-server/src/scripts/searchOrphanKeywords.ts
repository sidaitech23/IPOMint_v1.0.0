import "../loadEnv";
import { db, iposTable, companiesTable } from "@workspace/db";
import { ilike, or } from "drizzle-orm";

async function main() {
  const allIpos = await db.select().from(iposTable);
  const allComps = await db.select().from(companiesTable);

  const keywords = ["sattva", "globtier", "nis", "anondita", "shivashrit", "classic", "arc"];
  for (const kw of keywords) {
    const ipos = allIpos.filter(i => (i.id && i.id.toLowerCase().includes(kw)) || (i.name && i.name.toLowerCase().includes(kw)));
    const comps = allComps.filter(c => (c.id && c.id.toLowerCase().includes(kw)) || (c.name && c.name.toLowerCase().includes(kw)));
    console.log(`Keyword "${kw}":`);
    console.log("  IPOs:", ipos.map(i => ({ id: i.id, name: i.name })));
    console.log("  Companies:", comps.map(c => ({ id: c.id, name: c.name })));
  }
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
