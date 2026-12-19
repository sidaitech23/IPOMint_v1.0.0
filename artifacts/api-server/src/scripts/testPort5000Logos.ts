import "../loadEnv";

async function testPort5000Logos() {
  console.log("========================================================");
  console.log("TESTING FRESH PORT 5000 API LOGO DTO RESPONSES");
  console.log("========================================================\n");

  const res = await fetch("http://localhost:5000/api/ipos");
  console.log(`HTTP Status: ${res.status}`);
  const list = (await res.json()) as any[];

  const targets = ["lumino-industries", "esds-software", "priority-jewels", "purple-style-labs", "sme-phychem-technologies"];

  for (const t of targets) {
    const found = list.find((i) => i.id === t);
    if (found) {
      console.log(`\n[IPO: ${found.name} (${found.id})]`);
      console.log(`  logoUrl: ${found.logoUrl}`);
      console.log(`  logo.url: ${found.logo?.url}`);
      console.log(`  logo.source: ${found.logo?.source}`);
      console.log(`  gmpValue: ₹${found.gmpValue}`);
    } else {
      console.log(`\n[IPO NOT FOUND: ${t}]`);
    }
  }

  console.log("\n========================================================");
  process.exit(0);
}

testPort5000Logos().catch((err) => console.error(err));
