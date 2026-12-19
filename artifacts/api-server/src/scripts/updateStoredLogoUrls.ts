import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { eq } from "drizzle-orm";

async function main() {
  const updates = [
    { id: "bls-polymers", logoUrl: "/api/logo/files/comp-bls-polymers_6be36baa61.webp" },
    { id: "bombay-coated-and-specia", logoUrl: "/api/logo/files/comp-bombay-coated-and-specia_22c1b9dd17.webp" },
    { id: "m-k-sons-fine-jewels", logoUrl: "/api/logo/files/comp-m-k-sons-fine-jewels_327cd698b6.webp" },
  ];

  for (const u of updates) {
    await db.update(iposTable).set({ logoUrl: u.logoUrl, logoVerified: true }).where(eq(iposTable.id, u.id));
    console.log(`Updated [${u.id}] logoUrl -> ${u.logoUrl}`);
  }
}

main().then(() => process.exit(0)).catch(console.error);

