import "../loadEnv";
import { LogoValidator, isPrivateOrBlockedIp, decodeImageMetadata } from "../services/logo/LogoValidator";

async function runTests() {
  console.log("=== Testing LogoValidator Guardrails ===");

  // 1. IP / SSRF tests
  const testIps = [
    { ip: "127.0.0.1", expectedBlocked: true },
    { ip: "10.0.0.5", expectedBlocked: true },
    { ip: "172.20.1.1", expectedBlocked: true },
    { ip: "192.168.1.1", expectedBlocked: true },
    { ip: "169.254.169.254", expectedBlocked: true },
    { ip: "::1", expectedBlocked: true },
    { ip: "8.8.8.8", expectedBlocked: false },
    { ip: "104.26.10.1", expectedBlocked: false },
  ];

  for (const { ip, expectedBlocked } of testIps) {
    const blocked = isPrivateOrBlockedIp(ip);
    const pass = blocked === expectedBlocked;
    console.log(`[IP Check] ${ip}: blocked=${blocked} (expected=${expectedBlocked}) -> ${pass ? "PASS" : "FAIL"}`);
    if (!pass) throw new Error(`IP check failed for ${ip}`);
  }

  // 2. SSRF URL rejection
  const ssrfUrls = [
    "http://example.com/logo.png", // Non-https
    "https://localhost/logo.png",
    "https://127.0.0.1/logo.png",
    "https://169.254.169.254/latest/meta-data/",
  ];

  for (const url of ssrfUrls) {
    const res = await LogoValidator.validateAndDownloadLogo(url);
    const pass = !res.isValid && (res as any).errorReason.includes("SSRF") || (res as any).errorReason.includes("Forbidden protocol");
    console.log(`[SSRF URL] ${url} -> rejected=${!res.isValid} reason=${(res as any).errorReason} -> ${pass ? "PASS" : "FAIL"}`);
    if (!pass) throw new Error(`SSRF check failed to reject ${url}`);
  }

  // 3. Corrupt image buffer test
  const corruptBuffer = Buffer.from("THIS_IS_NOT_AN_IMAGE_PAYLOAD_AT_ALL_1234567890");
  const corruptMeta = decodeImageMetadata(corruptBuffer);
  console.log(`[Corrupt Buffer Meta] -> ${corruptMeta === null ? "PASS (null)" : "FAIL"}`);
  if (corruptMeta !== null) throw new Error("Corrupt buffer should return null metadata");

  // 4. Valid PNG header test
  const validPngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // PNG signature
    0x00, 0x00, 0x00, 0x0d, // IHDR chunk length
    0x49, 0x48, 0x44, 0x52, // 'IHDR'
    0x00, 0x00, 0x00, 0x80, // width: 128
    0x00, 0x00, 0x00, 0x80, // height: 128
    0x08, 0x06, 0x00, 0x00, 0x00, // bit depth, color type, etc.
  ]);
  const pngMeta = decodeImageMetadata(validPngHeader);
  console.log(`[Valid PNG Meta] -> format=${pngMeta?.format} width=${pngMeta?.width} height=${pngMeta?.height}`);
  if (pngMeta?.format !== "png" || pngMeta?.width !== 128 || pngMeta?.height !== 128) {
    throw new Error("Valid PNG header decoding failed");
  }

  console.log("ALL LogoValidator TESTS PASSED!\n");
}

runTests().catch(console.error);
