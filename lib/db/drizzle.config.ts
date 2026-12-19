import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

// Load .env from project root
dotenv.config({ path: "../../.env" });
dotenv.config({ path: ".env" });

export default defineConfig({
  schema:    "./src/schema/index.ts",
  out:       "./drizzle",
  dialect:   "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
