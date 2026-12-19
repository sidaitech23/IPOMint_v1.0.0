import "../loadEnv";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { db, iposTable } from "@workspace/db";
import { eq } from "drizzle-orm";

async function main() {
  const smes = await db
    .select({ id: iposTable.id, name: iposTable.name, symbol: iposTable.symbol })
    .from(iposTable)
    .where(eq(iposTable.type, "SME"))
    .limit(40);

  for (const s of smes) {
    try {
      const docs = await SebiDocumentResolver.searchSebiDirect(s.name, s.symbol);
      if (docs.length > 0) {
        console.log(`[${s.id}] "${s.name}": Found ${docs.length} docs -> ${docs[0].url}`);
      }
    } catch {}
  }
}

main().then(() => process.exit(0));

