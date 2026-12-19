import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { computeLiveStatus } from "../lib/ipoDateUtils";

export async function testCategoryMapping() {
  console.log("Checking IPO category values...");
  const rows = await db.select().from(iposTable);

  const categories: Record<string, number> = {};
  for (const r of rows) {
    const category = r.type?.toLowerCase() === "sme" ? "sme" : "mainboard";
    categories[category] = (categories[category] || 0) + 1;
  }

  console.log("Category counts:");
  console.table(categories);
}

if (process.env.IS_SCRIPT === "true") {
  testCategoryMapping()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
