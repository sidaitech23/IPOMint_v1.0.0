import dotenv from "dotenv";
import path from "path";
import { db } from "../../lib/db/src/index";
import { iposTable } from "../../lib/db/src/schema/index";
import { eq } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });
dotenv.config({ path: path.resolve(process.cwd(), "../../.env"), override: true });

const MANUAL_LOGO_MAP: Record<string, string> = {
  'sbi funds management': 'sbimf.com',
  'sbi funds management limited': 'sbimf.com',
  'amagi media labs': 'amagi.com',
  'amagi media labs limited': 'amagi.com',
  'ola electric': 'olaelectric.in',
  'ola electric mobility': 'olaelectric.in',
  'ola electric mobility limited': 'olaelectric.in',
  'zomato': 'zomato.com',
  'zomato limited': 'zomato.com',
  'swiggy': 'swiggy.com',
  'swiggy limited': 'swiggy.com',
  'turtlemint fintech': 'turtlemint.com',
  'turtlemint fintech limited': 'turtlemint.com',
  'turtlemint': 'turtlemint.com',
  'fractal analytics': 'fractal.ai',
  'aye finance': 'ayefin.com',
  'kissht': 'kissht.com',
  'shadowfax': 'shadowfax.in',
  'lic housing': 'lichousing.com',
  'lic housing finance': 'lichousing.com',
  'hdfc': 'hdfcamc.com',
  'hdfc asset management': 'hdfcamc.com',
  'tata technologies': 'tatatechnologies.com',
  'jyoti cnc': 'jyoti.co.in',
  'jyoti cnc automation': 'jyoti.co.in',
  'alpine texworld': 'alpinetexworld.com',
  'caliber mining': 'calibermining.com',
};

async function verifyImageUrl(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      console.log(`    fetch failed with status ${res.status}`);
      return false;
    }
    const contentType = res.headers.get('content-type') || '';
    const isImage = contentType.toLowerCase().startsWith('image/');
    console.log(`    fetch content-type: ${contentType}, isImage: ${isImage}`);
    return isImage;
  } catch (e: any) {
    console.log(`    fetch error: ${e.message}`);
    return false;
  }
}

async function run() {
  console.log("Starting verify and update script...");
  const ipos = await db.select().from(iposTable);
  console.log(`Found ${ipos.length} IPOs in database.`);
  
  for (const ipo of ipos) {
    const key = ipo.name.trim().toLowerCase();
    console.log(`IPOs in DB: "${ipo.name}" (ID: ${ipo.id}), current logoUrl: ${ipo.logoUrl}`);
    
    // Find matching domain from manual map
    let domain: string | undefined;
    for (const [mapKey, mapDomain] of Object.entries(MANUAL_LOGO_MAP)) {
      if (key.includes(mapKey) || mapKey.includes(key)) {
        domain = mapDomain;
        break;
      }
    }
    
    if (domain) {
      const url = `https://logo.clearbit.com/${domain}`;
      console.log(`Checking manual map match for "${ipo.name}" -> ${url}`);
      const verified = await verifyImageUrl(url);
      if (verified) {
        console.log(`  VERIFIED! Updating logoUrl in DB to ${url}`);
        await db.update(iposTable)
          .set({
            logoUrl: url,
            logoSource: 'manual',
            logoFetchedAt: new Date()
          })
          .where(eq(iposTable.id, ipo.id));
      } else {
        console.log(`  Failed to verify logo at ${url}`);
      }
    }
  }
  console.log("Finished verify and update script.");
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
