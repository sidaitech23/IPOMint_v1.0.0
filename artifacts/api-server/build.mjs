import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import esbuildPluginPino from "esbuild-plugin-pino";
import { rm, copyFile, mkdir } from "node:fs/promises";
import fs from "node:fs";

// Plugins (e.g. 'esbuild-plugin-pino') may use `require` to resolve dependencies
globalThis.require = createRequire(import.meta.url);

const artifactDir = path.dirname(fileURLToPath(import.meta.url));

async function buildAll() {
  const distDir = path.resolve(artifactDir, "dist");
  await rm(distDir, { recursive: true, force: true });

  await esbuild({
    entryPoints: [
      path.resolve(artifactDir, "src/index.ts"),
      path.resolve(artifactDir, "src/scripts/ensureProductionTables.ts"),
      path.resolve(artifactDir, "src/scripts/repairUnresolvedCompanyDomains.ts"),
      path.resolve(artifactDir, "src/scripts/testDomainResolutionRegression.ts"),
      path.resolve(artifactDir, "src/scripts/generateDomainReport.ts"),
      path.resolve(artifactDir, "src/scripts/investigateLogoAndDomainGap.ts"),
      path.resolve(artifactDir, "src/scripts/fixPhase0Logos.ts"),
      path.resolve(artifactDir, "src/scripts/investigateIpoDocumentUrls.ts"),
      path.resolve(artifactDir, "src/scripts/repairCurrentCompanyDomains.ts"),
      path.resolve(artifactDir, "src/scripts/investigateRawIpoSources.ts"),
      path.resolve(artifactDir, "src/scripts/testIposDbQuery.ts"),
      path.resolve(artifactDir, "src/scripts/testIposCategories.ts"),
      path.resolve(artifactDir, "src/scripts/syncSebiCompanyDomains.ts"),
      path.resolve(artifactDir, "src/scripts/testSebiIngestionRegression.ts"),
      path.resolve(artifactDir, "src/scripts/generateSebiDomainVerificationAudit.ts"),
      path.resolve(artifactDir, "src/scripts/testLogoApiResponse.ts"),
      path.resolve(artifactDir, "src/scripts/repairAllCanonicalCompanyDomains.ts"),
      path.resolve(artifactDir, "src/scripts/qaCurrentIposPart54.ts"),
      path.resolve(artifactDir, "src/scripts/printPhase13RequiredLiveValidationTable.ts"),
      path.resolve(artifactDir, "src/scripts/repairUpcomingDatesAudit.ts"),
      path.resolve(artifactDir, "src/scripts/testRealFailurePaths.ts"),
      path.resolve(artifactDir, "src/scripts/generateAuditReport.ts"),
      path.resolve(artifactDir, "src/scripts/inspectTargetIssuers.ts"),
      path.resolve(artifactDir, "src/scripts/testRhpWorkflowSuite.ts"),
      path.resolve(artifactDir, "src/scripts/processRhpWorkflowAudit.ts"),
      path.resolve(artifactDir, "src/scripts/testLogoRecoveryCases.ts"),
      path.resolve(artifactDir, "src/scripts/checkPipelineDiagnostics.ts"),
      path.resolve(artifactDir, "src/scripts/inspectMissingIpos.ts"),
      path.resolve(artifactDir, "src/scripts/runPipelineMigration.ts"),
      path.resolve(artifactDir, "src/scripts/runReconciliationDryRun.ts"),
      path.resolve(artifactDir, "src/scripts/testReconciliationPipeline.ts"),
      path.resolve(artifactDir, "src/scripts/generateReconciliationData.ts"),
      path.resolve(artifactDir, "src/scripts/auditSavedPdfs.ts"),
      path.resolve(artifactDir, "src/scripts/testTwoTargetIssuers.ts"),
      path.resolve(artifactDir, "src/scripts/repair2001Dates.ts"),
      path.resolve(artifactDir, "src/scripts/runFull572PipelineReport.ts"),
      path.resolve(artifactDir, "src/query_db.ts"),
      path.resolve(artifactDir, "src/scripts/inspectIpoDocuments.ts"),
      path.resolve(artifactDir, "src/scripts/auditSavedPdfs.ts"),
      path.resolve(artifactDir, "src/scripts/reconcileSavedPdfsToDb.ts")
    ],
    platform: "node",
    bundle: true,
    format: "esm",
    outdir: distDir,
    outExtension: { ".js": ".mjs" },
    logLevel: "info",
    // Some packages may not be bundleable, so we externalize them, we can add more here as needed.
    // Some of the packages below may not be imported or installed, but we're adding them in case they are in the future.
    // Examples of unbundleable packages:
    // - uses native modules and loads them dynamically (e.g. sharp)
    // - use path traversal to read files (e.g. @google-cloud/secret-manager loads sibling .proto files)
    external: [
      "*.node",
      "sharp",
      "better-sqlite3",
      "sqlite3",
      "canvas",
      "bcrypt",
      "argon2",
      "fsevents",
      "re2",
      "farmhash",
      "xxhash-addon",
      "bufferutil",
      "utf-8-validate",
      "ssh2",
      "cpu-features",
      "dtrace-provider",
      "isolated-vm",
      "lightningcss",
      "pg-native",
      "oracledb",
      "mongodb-client-encryption",
      "nodemailer",
      "handlebars",
      "knex",
      "typeorm",
      "protobufjs",
      "onnxruntime-node",
      "@tensorflow/*",
      "@prisma/client",
      "@mikro-orm/*",
      "@grpc/*",
      "@swc/*",
      "@aws-sdk/*",
      "@azure/*",
      "@opentelemetry/*",
      "@google-cloud/*",
      "@google/*",
      "googleapis",
      "firebase-admin",
      "@parcel/watcher",
      "@sentry/profiling-node",
      "@tree-sitter/*",
      "aws-sdk",
      "classic-level",
      "dd-trace",
      "ffi-napi",
      "grpc",
      "hiredis",
      "kerberos",
      "leveldown",
      "miniflare",
      "mysql2",
      "newrelic",
      "odbc",
      "piscina",
      "realm",
      "ref-napi",
      "rocksdb",
      "sass-embedded",
      "sequelize",
      "serialport",
      "snappy",
      "tinypool",
      "usb",
      "workerd",
      "wrangler",
      "zeromq",
      "zeromq-prebuilt",
      "playwright",
      "puppeteer",
      "puppeteer-core",
      "electron",
    ],
    sourcemap: "linked",
    plugins: [
      // pino relies on workers to handle logging, instead of externalizing it we use a plugin to handle it
      esbuildPluginPino({ transports: ["pino-pretty"] })
    ],
    // Make sure packages that are cjs only (e.g. express) but are bundled continue to work in our esm output file
    banner: {
      js: `import { createRequire as __bannerCrReq } from 'node:module';
import __bannerPath from 'node:path';
import __bannerUrl from 'node:url';

globalThis.require = __bannerCrReq(import.meta.url);
globalThis.__filename = __bannerUrl.fileURLToPath(import.meta.url);
globalThis.__dirname = __bannerPath.dirname(globalThis.__filename);
var module = globalThis.module || { exports: {}, id: globalThis.__filename, loaded: true };
    `,
    },
  });

  try {
    const pdfParsePath = globalThis.require.resolve("pdf-parse");
    const workerSrc = path.resolve(path.dirname(pdfParsePath), "../../worker/pdf.worker.mjs");
    if (fs.existsSync(workerSrc)) {
      await copyFile(workerSrc, path.resolve(distDir, "pdf.worker.mjs"));
      const distScriptsDir = path.resolve(distDir, "scripts");
      if (!fs.existsSync(distScriptsDir)) {
        await mkdir(distScriptsDir, { recursive: true });
      }
      await copyFile(workerSrc, path.resolve(distScriptsDir, "pdf.worker.mjs"));
      console.log("Successfully copied pdf.worker.mjs to dist/ and dist/scripts/");
    }
  } catch (workerErr) {
    console.warn("Could not copy pdf.worker.mjs:", workerErr);
  }
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});