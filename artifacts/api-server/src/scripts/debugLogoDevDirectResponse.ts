import "../loadEnv";

async function debugLogoDevDirectResponse() {
  console.log("========================================================");
  console.log("DEBUGGING LOGO.DEV DIRECT API HEAD & GET RESPONSES");
  console.log("========================================================\n");

  const publishableKey = "pk_clCYFDHMSNOoGDqjU5Oamw";
  const domains = ["luminoindustries.com", "esds.co.in", "esdssoftware.com", "purple.style", "priorityjewels.com"];

  for (const d of domains) {
    const url = `https://img.logo.dev/${d}?token=${publishableKey}`;
    try {
      const resHead = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(5000) });
      const cTypeHead = resHead.headers.get("content-type");
      console.log(`[HEAD ${d}] Status: ${resHead.status} | Content-Type: ${cTypeHead}`);

      if (!resHead.ok || !cTypeHead?.startsWith("image/")) {
        const resGet = await fetch(url, { method: "GET", signal: AbortSignal.timeout(5000) });
        const cTypeGet = resGet.headers.get("content-type");
        console.log(`  [GET ${d}] Status: ${resGet.status} | Content-Type: ${cTypeGet} | Bytes: ${(await resGet.arrayBuffer()).byteLength}`);
      }
    } catch (err: any) {
      console.error(`[ERR ${d}]:`, err.message);
    }
  }

  process.exit(0);
}

debugLogoDevDirectResponse().catch((err) => console.error(err));
