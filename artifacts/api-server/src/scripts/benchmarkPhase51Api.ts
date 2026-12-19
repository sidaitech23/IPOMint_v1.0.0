import "../loadEnv";
import app from "../app";
import { Server } from "http";
import { clearIpoCache } from "../routes/ipos";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

function calculatePercentiles(latencies: number[]) {
  if (latencies.length === 0) return { p50: 0, p95: 0, p99: 0, avg: 0, min: 0, max: 0 };
  const sorted = [...latencies].sort((a, b) => a - b);
  const p50 = sorted[Math.floor(sorted.length * 0.50)];
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  const p99 = sorted[Math.floor(sorted.length * 0.99)];
  const avg = Math.round(sorted.reduce((acc, v) => acc + v, 0) / sorted.length);
  return { p50, p95, p99, avg, min: sorted[0], max: sorted[sorted.length - 1] };
}

async function runBenchmarks() {
  console.log("=== PHASE 5.1 TASK 5: API BENCHMARK & PERFORMANCE AUDIT ===\n");

  // 1. Database Query Explain Plans
  console.log("1. PostgreSQL EXPLAIN (ANALYZE, BUFFERS) Profiling:");
  try {
    const explainList: any = await db.execute(sql`
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT i.id, i.name, i.symbol, i.type, i.exchange, i.status, i.price_band, i.lot_size, i.gmp, i.gmp_percent,
             c.id as company_id, c.legal_name, c.company_domain, c.domain_verified, c.logo_url
      FROM ipos i
      LEFT JOIN companies c ON i.company_id = c.id
      ORDER BY i.name ASC;
    `);
    const planLines = explainList.rows ? explainList.rows.map((r: any) => r["QUERY PLAN"]) : [];
    console.log("   --- Query Plan for IPO List + Companies Join ---");
    planLines.slice(0, 6).forEach((l: string) => console.log(`   ${l}`));
  } catch (err: any) {
    console.log("   Explain plan failed:", err.message);
  }

  try {
    const explainGmp: any = await db.execute(sql`
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT * FROM ipo_gmp_history
      WHERE ipo_id = 'clean-max-enviro'
      ORDER BY recorded_at DESC;
    `);
    const planLines = explainGmp.rows ? explainGmp.rows.map((r: any) => r["QUERY PLAN"]) : [];
    console.log("\n   --- Query Plan for GMP History Lookup ---");
    planLines.slice(0, 5).forEach((l: string) => console.log(`   ${l}`));
  } catch (err: any) {
    console.log("   GMP explain plan failed:", err.message);
  }

  // 2. HTTP Endpoint Benchmarks
  console.log("\n2. HTTP Endpoint Latency Benchmarks (p50, p95, p99)");
  const server: Server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://localhost:${port}`;

  const endpoints = [
    { name: "GET /api/ipos (Cold DB Fetch)", url: `${baseUrl}/api/ipos`, coldFirst: true, iterations: 1 },
    { name: "GET /api/ipos (Warm Cache)", url: `${baseUrl}/api/ipos`, coldFirst: false, iterations: 20 },
    { name: "GET /api/ipos/:id (clean-max-enviro)", url: `${baseUrl}/api/ipos/clean-max-enviro`, coldFirst: false, iterations: 20 },
    { name: "GET /api/ipos/:id/gmp-history", url: `${baseUrl}/api/ipos/clean-max-enviro/gmp-history`, coldFirst: false, iterations: 15 },
    { name: "GET /api/ipos/:id/subscription-history", url: `${baseUrl}/api/ipos/clean-max-enviro/subscription-history`, coldFirst: false, iterations: 15 },
    { name: "GET /api/ipos/:id/financials", url: `${baseUrl}/api/ipos/clean-max-enviro/financials`, coldFirst: false, iterations: 15 },
    { name: "GET /api/ipos/:id/documents", url: `${baseUrl}/api/ipos/esds-software/documents`, coldFirst: false, iterations: 15 },
  ];

  const results: any[] = [];

  try {
    for (let idx = 0; idx < endpoints.length; idx++) {
      const ep = endpoints[idx];
      const clientIp = `192.168.10.${10 + idx}`;

      if (ep.coldFirst) {
        clearIpoCache();
      }

      const latencies: number[] = [];
      for (let i = 0; i < ep.iterations; i++) {
        const start = performance.now();
        const res = await fetch(ep.url, {
          headers: {
            "x-forwarded-for": clientIp,
          },
        });
        const duration = performance.now() - start;
        if (res.status === 200) {
          latencies.push(Math.round(duration));
        }
      }

      const stats = calculatePercentiles(latencies);
      results.push({
        endpoint: ep.name,
        requests: ep.iterations,
        ...stats,
      });

      console.log(`   ⚡ ${ep.name}`);
      console.log(`      p50: ${stats.p50}ms | p95: ${stats.p95}ms | p99: ${stats.p99}ms | avg: ${stats.avg}ms`);
    }
  } finally {
    server.close();
  }

  console.log("\n==========================================================================================");
  console.log("BENCHMARK SUMMARY TABLE:");
  console.log("==========================================================================================");
  console.table(results);

  process.exit(0);
}

runBenchmarks().catch((err) => {
  console.error("Benchmark failed:", err);
  process.exit(1);
});
