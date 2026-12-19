import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { inArray } from "drizzle-orm";

async function main() {
  const ids = [
    "amagi-media-labs",
    "acevector",
    "bls-polymers",
    "bombay-coated-and-specia",
    "sme-star-imaging-path-lab",
    "m-k-sons-fine-jewels",
  ];
  const rows = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      type: iposTable.type,
      status: iposTable.status,
      exchange: iposTable.exchange,
    })
    .from(iposTable)
    .where(inArray(iposTable.id, ids));

  console.log("Record types in database:");
  for (const r of rows) {
    console.log(`  [${r.id}] type=${r.type}, exchange=${r.exchange}, status=${r.status}, name="${r.name}"`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

