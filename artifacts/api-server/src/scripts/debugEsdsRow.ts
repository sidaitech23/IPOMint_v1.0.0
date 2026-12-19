import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { clearIpoCache } from "../routes/ipos";

async function debugEsdsRow() {
  const [row] = await db.select().from(iposTable).where(eq(iposTable.id, "esds-software"));
  console.log("ESDS DB Row:", JSON.stringify(row, null, 2));

  // Explicitly update companyDomain & logoUrl for esds-software
  const logoUrl = `https://img.logo.dev/esds.co.in?token=pk_clCYFDHMSNOoGDqjU5Oamw`;
  await db
    .update(iposTable)
    .set({
      companyDomain: "esds.co.in",
      logoUrl,
      logoSource: "logo_dev",
      logoVerified: true,
      logoConfidence: 95,
      updatedAt: new Date(),
    })
    .where(eq(iposTable.id, "esds-software"));

  clearIpoCache();
  console.log("Updated ESDS Row in PostgreSQL with esds.co.in!");
  process.exit(0);
}

debugEsdsRow().catch(err => console.error(err));
