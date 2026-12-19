import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

const router: IRouter = Router();

router.get("/healthz", async (_req, res) => {
  let dbStatus = "connected";
  let dbLatencyMs = 0;

  try {
    const pingStart = Date.now();
    await db.execute(sql`SELECT 1`);
    dbLatencyMs = Date.now() - pingStart;
  } catch {
    dbStatus = "disconnected";
  }

  const isHealthy = dbStatus === "connected";
  return res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? "ok" : "degraded",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database: {
      status: dbStatus,
      latencyMs: dbLatencyMs,
    },
  });
});

export default router;
