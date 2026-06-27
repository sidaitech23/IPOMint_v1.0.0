import { Router } from "express";
import { eq, and } from "drizzle-orm";
import { db, usersTable, userActivityTable, userWatchlistTable } from "@workspace/db";
import { requireAuth } from "../middlewares/authMiddleware.js";
import { randomUUID } from "node:crypto";

const router = Router();

const ALLOWED_ACTIONS = new Set([
  "login", "logout", "view_ipo", "add_watchlist", "remove_watchlist",
  "apply_filter", "search", "open_news", "check_allotment", "view_buyback",
]);

// POST /api/auth/register
router.post("/auth/register", requireAuth, async (req, res) => {
  const user = req.user!;
  const { fcmToken = "" } = req.body as { fcmToken?: string };
  const provider = user.phone_number ? "phone" : "google";
  const now = new Date();

  const existing = await db.select().from(usersTable).where(eq(usersTable.id, user.uid)).limit(1);

  if (existing.length > 0) {
    await db
      .update(usersTable)
      .set({ lastSeenAt: now, fcmToken: fcmToken || existing[0].fcmToken || "" })
      .where(eq(usersTable.id, user.uid));
  } else {
    await db.insert(usersTable).values({
      id: user.uid,
      phone: user.phone_number ?? null,
      email: user.email ?? null,
      name: user.name ?? "",
      photoUrl: user.picture ?? "",
      authProvider: provider,
      fcmToken,
      lastSeenAt: now,
      createdAt: now,
    });
  }

  await db.insert(userActivityTable).values({
    id: randomUUID(),
    userId: user.uid,
    action: "login",
    meta: JSON.stringify({ provider, platform: "android" }),
    createdAt: now,
  });

  const [dbUser] = await db.select().from(usersTable).where(eq(usersTable.id, user.uid)).limit(1);

  res.json({
    user: {
      id: dbUser.id,
      phone: dbUser.phone,
      email: dbUser.email,
      name: dbUser.name,
      photoUrl: dbUser.photoUrl,
      role: dbUser.role,
      createdAt: dbUser.createdAt,
    },
  });
});

// POST /api/auth/activity
router.post("/auth/activity", requireAuth, async (req, res) => {
  const user = req.user!;
  const { action, meta = {} } = req.body as { action: string; meta?: object };

  if (!ALLOWED_ACTIONS.has(action)) {
    res.status(400).json({ error: `Invalid action. Must be one of: ${[...ALLOWED_ACTIONS].join(", ")}` });
    return;
  }

  await db.insert(userActivityTable).values({
    id: randomUUID(),
    userId: user.uid,
    action,
    meta: JSON.stringify(meta),
    createdAt: new Date(),
  });

  res.json({ ok: true });
});

// POST /api/auth/watchlist/sync
router.post("/auth/watchlist/sync", requireAuth, async (req, res) => {
  const user = req.user!;
  const { ipoIds = [] } = req.body as { ipoIds?: string[] };

  await db.delete(userWatchlistTable).where(eq(userWatchlistTable.userId, user.uid));

  if (ipoIds.length > 0) {
    await db.insert(userWatchlistTable).values(
      ipoIds.map((ipoId) => ({
        id: randomUUID(),
        userId: user.uid,
        ipoId,
        addedAt: new Date(),
      }))
    );
  }

  res.json({ synced: ipoIds.length });
});

// GET /api/auth/watchlist
router.get("/auth/watchlist", requireAuth, async (req, res) => {
  const user = req.user!;
  const rows = await db
    .select({ ipoId: userWatchlistTable.ipoId })
    .from(userWatchlistTable)
    .where(eq(userWatchlistTable.userId, user.uid));
  res.json({ ipoIds: rows.map((r) => r.ipoId) });
});

// POST /api/auth/logout
router.post("/auth/logout", requireAuth, async (req, res) => {
  const user = req.user!;
  await db.insert(userActivityTable).values({
    id: randomUUID(),
    userId: user.uid,
    action: "logout",
    meta: "{}",
    createdAt: new Date(),
  });
  res.json({ ok: true });
});

export default router;
