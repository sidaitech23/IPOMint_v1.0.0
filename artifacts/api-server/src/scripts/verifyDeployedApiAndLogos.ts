import "../loadEnv";
import assert from "node:assert/strict";
import { spawn, ChildProcess, execSync } from "node:child_process";
import path from "node:path";

const TARGET_IDS = [
  "amagi-media-labs",
  "acevector",
  "bls-polymers",
  "bombay-coated-and-specia",
  "m-k-sons-fine-jewels",
  "sme-star-imaging-path-lab",
  "sme-3b-films",
  "sme-arunaya-organics",
];

interface ManagedProcess {
  process: ChildProcess;
  baseUrl: string;
  pid: number;
}

async function spawnServerProcess(): Promise<ManagedProcess> {
  return new Promise((resolve, reject) => {
    const scriptPath = path.resolve(__dirname, "testServerProcess.ts");
    const child = spawn(
      process.execPath,
      ["-r", "tsx/cjs", scriptPath],
      {
        cwd: path.resolve(__dirname, "../.."),
        env: { ...process.env, TEST_PORT: "0" },
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    let resolved = false;
    let output = "";

    const timer = setTimeout(() => {
      if (!resolved) {
        child.kill();
        reject(new Error(`Server process timed out waiting for ready signal. Output:\n${output}`));
      }
    }, 15000);

    child.stdout.on("data", (data: Buffer) => {
      const str = data.toString();
      output += str;
      const match = str.match(/TEST_SERVER_READY:(\d+)/);
      if (match && !resolved) {
        resolved = true;
        clearTimeout(timer);
        const port = parseInt(match[1], 10);
        resolve({
          process: child,
          baseUrl: `http://127.0.0.1:${port}`,
          pid: child.pid!,
        });
      }
    });

    child.stderr.on("data", (data: Buffer) => {
      output += data.toString();
    });

    child.on("error", (err) => {
      if (!resolved) {
        clearTimeout(timer);
        reject(err);
      }
    });

    child.on("exit", (code) => {
      if (!resolved) {
        clearTimeout(timer);
        reject(new Error(`Server process exited prematurely with code ${code}. Output:\n${output}`));
      }
    });
  });
}

/**
 * Guarantees confirmed OS process termination before resolving.
 * Rejects if the operating system does not confirm the exit event.
 */
async function killProcess(managed: ManagedProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    if (managed.process.killed || managed.process.exitCode !== null) {
      return resolve();
    }

    let isExited = false;
    const onExit = (code: number | null, signal: string | null) => {
      if (!isExited) {
        isExited = true;
        resolve();
      }
    };

    managed.process.once("exit", onExit);

    // Send SIGTERM first
    try {
      managed.process.kill("SIGTERM");
    } catch {}

    // On Windows or unresponsive processes, use forced taskkill after 1s
    setTimeout(() => {
      if (!isExited) {
        try {
          if (process.platform === "win32") {
            execSync(`taskkill /pid ${managed.pid} /T /F`, { stdio: "ignore" });
          } else {
            managed.process.kill("SIGKILL");
          }
        } catch {}
      }
    }, 1000);

    // Strictly enforce confirmed exit within 6 seconds; reject if not dead
    setTimeout(() => {
      if (!isExited) {
        managed.process.removeListener("exit", onExit);
        reject(new Error(`CRITICAL: Process PID ${managed.pid} did not confirm exit within timeout.`));
      }
    }, 6000);
  });
}

async function main() {
  console.log("================================================================================");
  console.log("   DEPLOYED EXPRESS API, LOGO ROUTE & OS PROCESS-RESTART PERSISTENCE            ");
  console.log("================================================================================\n");

  const session1LogoBytes = new Map<string, Buffer>();

  // ─────────────────────────────────────────────────────────────────────────────
  // SESSION 1: FIRST OS PROCESS
  // ─────────────────────────────────────────────────────────────────────────────
  console.log("1. Spawning Backend Server (OS Process Session 1)...");
  let session = await spawnServerProcess();
  console.log(`   Session 1 OS PID: ${session.pid} running at ${session.baseUrl}`);

  try {
    // Test 1.1: GET /api/ipos (List endpoint)
    console.log("\n2. Testing GET /api/ipos (List endpoint)...");
    const listRes = await fetch(`${session.baseUrl}/api/ipos`);
    assert.equal(listRes.status, 200, "GET /api/ipos must return HTTP 200");
    const iposList = await listRes.json();
    assert.ok(Array.isArray(iposList), "GET /api/ipos must return array of IPOs");
    console.log(`   List returned ${iposList.length} IPOs.`);

    const foundTargetMap = new Map<string, any>();
    for (const ipo of iposList) {
      if (TARGET_IDS.includes(ipo.id)) {
        foundTargetMap.set(ipo.id, ipo);
      }
    }

    assert.equal(
      foundTargetMap.size,
      TARGET_IDS.length,
      `All ${TARGET_IDS.length} target records must be present in GET /api/ipos`
    );

    // Test 1.2: GET /api/ipos/:id (Detail endpoint) & Non-blocking latency
    console.log("\n3. Testing GET /api/ipos/:id (Detail endpoint & latency)...");
    for (const id of TARGET_IDS) {
      const startMs = Date.now();
      const detailRes = await fetch(`${session.baseUrl}/api/ipos/${id}`);
      const durationMs = Date.now() - startMs;

      assert.equal(detailRes.status, 200, `GET /api/ipos/${id} must return HTTP 200`);
      const detail = await detailRes.json();

      assert.equal(detail.id, id, `Detail ID must match ${id}`);
      assert.ok(detail.logoUrl, `detail.logoUrl must be non-null for ${id}`);
      assert.ok(detail.logoUrl.startsWith("/api/logo/files/"), `detail.logoUrl must use canonical storage path`);
      assert.equal(detail.logo?.verified, true, `detail.logo.verified must be true`);
      assert.ok(detail.logo.confidence >= 80, `detail.logo.confidence must be >= 80 (got ${detail.logo.confidence})`);

      console.log(`   [${id.padEnd(26)}] ${detailRes.status} in ${durationMs}ms -> logoUrl: ${detail.logoUrl}`);
      assert.ok(durationMs < 500, `Detail route must return fast and not block on external Yahoo (<500ms, took ${durationMs}ms)`);
    }

    // Test 1.3: GET /api/logo/files/:filename (Deployed Logo Asset Route)
    console.log("\n4. Testing GET /api/logo/files/:filename (Deployed Static Asset Route)...");
    for (const id of TARGET_IDS) {
      const item = foundTargetMap.get(id);
      const relativeLogoUrl = item.logoUrl;
      const logoRes = await fetch(`${session.baseUrl}${relativeLogoUrl}`);

      assert.equal(logoRes.status, 200, `GET ${relativeLogoUrl} must return HTTP 200`);
      const contentType = logoRes.headers.get("content-type");
      assert.ok(
        contentType === "image/webp" || contentType === "image/png",
        `Content-Type must be image/webp or image/png, got ${contentType}`
      );

      const cacheControl = logoRes.headers.get("cache-control");
      assert.ok(
        cacheControl?.includes("immutable") || cacheControl?.includes("public"),
        `Cache-Control header must be configured for durable caching`
      );

      const bytes = Buffer.from(await logoRes.arrayBuffer());
      assert.ok(bytes.length > 500, `Logo file must be non-empty image bytes (got ${bytes.length} bytes)`);

      // Verify binary magic bytes
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
      const isWebp = bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
      assert.ok(isPng || isWebp, `Magic bytes must match PNG or WEBP for ${id}`);

      // Save exact bytes for equality assertion in Session 2
      session1LogoBytes.set(id, bytes);

      console.log(`   [${id.padEnd(26)}] HTTP 200 -> Type: ${contentType}, Size: ${bytes.length} B, MagicBytes: ${isPng ? "PNG" : "WEBP"}`);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // SESSION 2: COMPLETE OS PROCESS TERMINATION & REBOOT PERSISTENCE
    // ─────────────────────────────────────────────────────────────────────────
    console.log(`\n5. Terminating Backend OS Process (PID: ${session.pid})...`);
    await killProcess(session);
    console.log("   Process confirmed dead at OS level.");

    console.log("\n6. Spawning Fresh Independent Backend (OS Process Session 2)...");
    session = await spawnServerProcess();
    console.log(`   Session 2 OS PID: ${session.pid} running at ${session.baseUrl}`);

    console.log("\n7. Re-verifying Exact Binary Equality Across Restart for all 8 Records...");
    for (const id of TARGET_IDS) {
      const detailRes = await fetch(`${session.baseUrl}/api/ipos/${id}`);
      assert.equal(detailRes.status, 200, `Detail route must work after OS process restart for ${id}`);
      const detail = await detailRes.json();
      assert.ok(detail.logoUrl, `Logo URL must persist after OS process restart for ${id}`);

      const logoRes = await fetch(`${session.baseUrl}${detail.logoUrl}`);
      assert.equal(logoRes.status, 200, `Logo asset route must return HTTP 200 after OS process restart for ${id}`);
      const session2Bytes = Buffer.from(await logoRes.arrayBuffer());

      const expectedBytes = session1LogoBytes.get(id);
      assert.ok(expectedBytes, `Expected bytes for ${id} must exist from Session 1`);
      assert.equal(
        session2Bytes.length,
        expectedBytes.length,
        `Downloaded logo byte length for ${id} after restart must equal Session 1 (${expectedBytes.length} B)`
      );
      assert.ok(
        session2Bytes.equals(expectedBytes),
        `Downloaded logo binary bytes for ${id} after restart must EXACTLY match Session 1 download`
      );

      console.log(`   Restart Verified: [${id.padEnd(26)}] -> ${detail.logoUrl} (${session2Bytes.length} B, 100% binary equality confirmed)`);
    }

    console.log("\n================================================================================");
    console.log("   DEPLOYED API & TRUE OS PROCESS-RESTART PERSISTENCE: 8/8 LOGOS EXACT MATCH    ");
    console.log("================================================================================");
  } finally {
    await killProcess(session);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("FAILURE in verifyDeployedApiAndLogos:", err);
    process.exit(1);
  });
