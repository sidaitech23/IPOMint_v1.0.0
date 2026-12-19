import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger";
import crypto from "crypto";

let tableEnsured = false;
async function ensureLockTable() {
  if (tableEnsured) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS job_locks (
        job_name TEXT PRIMARY KEY,
        locked_until TIMESTAMP NOT NULL,
        locked_by TEXT NOT NULL,
        owner_token TEXT,
        fencing_token BIGINT DEFAULT 1,
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `);
    // Ensure columns exist if table was created earlier without them
    await db.execute(sql`
      ALTER TABLE job_locks ADD COLUMN IF NOT EXISTS owner_token TEXT;
    `);
    await db.execute(sql`
      ALTER TABLE job_locks ADD COLUMN IF NOT EXISTS fencing_token BIGINT DEFAULT 1;
    `);
    tableEnsured = true;
  } catch (err: any) {
    logger.warn({ err: err.message }, "Could not ensure job_locks table");
  }
}

export interface JobLockContext {
  jobName: string;
  ownerToken: string;
  fencingToken: number;
  isStillOwner: () => boolean;
  renew: () => Promise<boolean>;
}

export interface JobLockResult<T> {
  ran: boolean;
  result?: T;
  skippedReason?: string;
  fencingToken?: number;
}

/**
 * Executes a function with a durable, renewable PostgreSQL-backed lease lock.
 * Features:
 * 1. Mutual exclusion across processes/instances
 * 2. Ownership tokens preventing stale workers from releasing new owner locks
 * 3. Fencing tokens (monotonically increasing counter) to detect stale writers
 * 4. Automatic background lease renewal (heartbeat) for long-running jobs
 * 5. Safe auto-expiry when workers crash
 */
export async function withJobLock<T>(
  jobName: string,
  fn: (ctx?: JobLockContext) => Promise<T>,
  ttlMs = 5 * 60 * 1000 // default 5 minutes lease
): Promise<JobLockResult<T>> {
  await ensureLockTable();

  const workerId = `worker-${process.pid}-${crypto.randomBytes(3).toString("hex")}`;
  const ownerToken = crypto.randomUUID();
  let fencingToken = 1;
  let stillOwner = true;

  try {
    // 1. Atomic acquire or take over expired lease
    const acquireRes: any = await db.execute(sql`
      INSERT INTO job_locks (job_name, locked_until, locked_by, owner_token, fencing_token, updated_at)
      VALUES (
        ${jobName},
        NOW() + (${ttlMs} || ' milliseconds')::interval,
        ${workerId},
        ${ownerToken},
        1,
        NOW()
      )
      ON CONFLICT (job_name) DO UPDATE
      SET locked_until = NOW() + (${ttlMs} || ' milliseconds')::interval,
          locked_by = ${workerId},
          owner_token = ${ownerToken},
          fencing_token = COALESCE(job_locks.fencing_token, 0) + 1,
          updated_at = NOW()
      WHERE job_locks.locked_until < NOW()
      RETURNING job_name, fencing_token, owner_token;
    `);

    const rows = acquireRes.rows || (Array.isArray(acquireRes) ? acquireRes : []);
    const acquiredRow = rows[0];

    if (!acquiredRow) {
      logger.info({ jobName }, "Job skipped: another instance holds active job lock");
      return { ran: false, skippedReason: "ACTIVE_LOCK_HELD" };
    }

    fencingToken = Number(acquiredRow.fencing_token || 1);

    // 2. Setup renewal helper and heartbeat
    const renewLock = async (): Promise<boolean> => {
      try {
        const renewRes: any = await db.execute(sql`
          UPDATE job_locks
          SET locked_until = NOW() + (${ttlMs} || ' milliseconds')::interval,
              updated_at = NOW()
          WHERE job_name = ${jobName}
            AND owner_token = ${ownerToken}
            AND locked_until > NOW()
          RETURNING job_name, fencing_token;
        `);
        const renewRows = renewRes.rows || (Array.isArray(renewRes) ? renewRes : []);
        if (renewRows.length > 0) {
          stillOwner = true;
          return true;
        } else {
          stillOwner = false;
          logger.warn({ jobName, ownerToken }, "Lease renewal failed: ownership was lost");
          return false;
        }
      } catch (err: any) {
        logger.warn({ jobName, err: err.message }, "Lease renewal network/db error");
        return false;
      }
    };

    // Auto-renew every ttlMs / 3 if the task is long-running
    const renewIntervalMs = Math.max(1000, Math.floor(ttlMs / 3));
    let renewTimer: NodeJS.Timeout | null = null;
    if (ttlMs > 2000) {
      renewTimer = setInterval(async () => {
        if (!stillOwner) {
          if (renewTimer) clearInterval(renewTimer);
          return;
        }
        await renewLock();
      }, renewIntervalMs);
    }

    const lockContext: JobLockContext = {
      jobName,
      ownerToken,
      fencingToken,
      isStillOwner: () => stillOwner,
      renew: renewLock,
    };

    try {
      const result = await fn(lockContext);
      return { ran: true, result, fencingToken };
    } finally {
      if (renewTimer) clearInterval(renewTimer);

      // 3. Safe release: ONLY release if we are STILL the recorded owner_token
      try {
        await db.execute(sql`
          UPDATE job_locks
          SET locked_until = NOW()
          WHERE job_name = ${jobName}
            AND owner_token = ${ownerToken};
        `);
      } catch (err: any) {
        logger.warn({ jobName, err: err.message }, "Job lock release warning");
      }
    }
  } catch (err: any) {
    logger.error({ jobName, err: err.message }, "Job lock execution error");
    return { ran: false, skippedReason: "EXECUTION_ERROR" };
  }
}
