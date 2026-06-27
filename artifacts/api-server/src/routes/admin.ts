import { Router, type Request, type Response, type NextFunction } from "express";
import { eq, ilike, and, sql, gte, lte, count, desc, or } from "drizzle-orm";
import { db, usersTable, userActivityTable, userWatchlistTable, iposTable } from "@workspace/db";
import { requireAuth } from "../middlewares/authMiddleware.js";

const router = Router();

// requireAdmin middleware
async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  const [user] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user || user.role !== "admin") { res.status(403).json({ error: "Forbidden" }); return; }
  next();
}

// GET /api/admin/stats
router.get("/admin/stats", requireAuth, requireAdmin, async (_req, res) => {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [totalUsersRow] = await db.select({ c: count() }).from(usersTable);
  const [usersTodayRow] = await db.select({ c: count() }).from(usersTable).where(gte(usersTable.createdAt, startOfDay));
  const [activeTodayRow] = await db.select({ c: count() }).from(usersTable).where(gte(usersTable.lastSeenAt, startOfDay));
  const [totalLoginsRow] = await db.select({ c: count() }).from(userActivityTable).where(eq(userActivityTable.action, "login"));
  const [loginsTodayRow] = await db.select({ c: count() }).from(userActivityTable).where(and(eq(userActivityTable.action, "login"), gte(userActivityTable.createdAt, startOfDay)));
  const [phoneRow] = await db.select({ c: count() }).from(usersTable).where(eq(usersTable.authProvider, "phone"));
  const [googleRow] = await db.select({ c: count() }).from(usersTable).where(eq(usersTable.authProvider, "google"));

  const topActions = await db
    .select({ action: userActivityTable.action, count: count() })
    .from(userActivityTable)
    .groupBy(userActivityTable.action)
    .orderBy(desc(count()))
    .limit(5);

  // Daily signups last 30 days
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const dailySignupsRaw = await db
    .select({
      date: sql<string>`DATE(${usersTable.createdAt})`.as("date"),
      count: count(),
    })
    .from(usersTable)
    .where(gte(usersTable.createdAt, thirtyDaysAgo))
    .groupBy(sql`DATE(${usersTable.createdAt})`)
    .orderBy(sql`DATE(${usersTable.createdAt})`);

  res.json({
    totalUsers: Number(totalUsersRow.c),
    usersToday: Number(usersTodayRow.c),
    activeToday: Number(activeTodayRow.c),
    totalLogins: Number(totalLoginsRow.c),
    loginsToday: Number(loginsTodayRow.c),
    phoneUsers: Number(phoneRow.c),
    googleUsers: Number(googleRow.c),
    topActions: topActions.map((r) => ({ action: r.action, count: Number(r.count) })),
    dailySignups: dailySignupsRaw.map((r) => ({ date: r.date, count: Number(r.count) })),
  });
});

// GET /api/admin/users
router.get("/admin/users", requireAuth, requireAdmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;
  const search = req.query.search as string | undefined;
  const provider = req.query.provider as string | undefined;
  const blocked = req.query.blocked as string | undefined;

  const conditions = [];
  if (search) conditions.push(or(ilike(usersTable.phone, `%${search}%`), ilike(usersTable.email, `%${search}%`)));
  if (provider) conditions.push(eq(usersTable.authProvider, provider));
  if (blocked !== undefined) conditions.push(eq(usersTable.isBlocked, blocked === "true" ? "true" : "false"));

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalRow] = await db.select({ c: count() }).from(usersTable).where(where);
  const total = Number(totalRow.c);

  const users = await db
    .select()
    .from(usersTable)
    .where(where)
    .orderBy(desc(usersTable.createdAt))
    .limit(limit)
    .offset(offset);

  // Activity count per user
  const userIds = users.map((u) => u.id);
  const activityCounts = userIds.length > 0
    ? await db
        .select({ userId: userActivityTable.userId, count: count() })
        .from(userActivityTable)
        .where(sql`${userActivityTable.userId} = ANY(${sql.raw(`ARRAY[${userIds.map((id) => `'${id.replace(/'/g, "''")}'`).join(",")}]`)})`)
        .groupBy(userActivityTable.userId)
    : [];
  const activityMap = new Map(activityCounts.map((r) => [r.userId, Number(r.count)]));

  res.json({
    users: users.map((u) => ({ ...u, activityCount: activityMap.get(u.id) ?? 0 })),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
});

// GET /api/admin/users/:userId
router.get("/admin/users/:userId", requireAuth, requireAdmin, async (req, res) => {
  const userId = req.params.userId as string;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  const activities = await db
    .select()
    .from(userActivityTable)
    .where(eq(userActivityTable.userId, userId))
    .orderBy(desc(userActivityTable.createdAt))
    .limit(50);

  const watchlistRows = await db
    .select({ ipoId: userWatchlistTable.ipoId })
    .from(userWatchlistTable)
    .where(eq(userWatchlistTable.userId, userId));

  const ipoIds = watchlistRows.map((r) => r.ipoId);
  const ipoDetails = ipoIds.length > 0
    ? await db.select({ id: iposTable.id, name: iposTable.name, status: iposTable.status })
        .from(iposTable)
        .where(sql`${iposTable.id} = ANY(${sql.raw(`ARRAY[${ipoIds.map((id) => `'${id.replace(/'/g, "''")}'`).join(",")}]`)})`)
    : [];

  res.json({ user, activities, watchlist: ipoDetails });
});

// PATCH /api/admin/users/:userId
router.patch("/admin/users/:userId", requireAuth, requireAdmin, async (req, res) => {
  const userId = req.params.userId as string;
  const { role, isBlocked } = req.body as { role?: "user" | "admin"; isBlocked?: boolean };

  const updates: Partial<{ role: string; isBlocked: string }> = {};
  if (role !== undefined) updates.role = role;
  if (isBlocked !== undefined) updates.isBlocked = isBlocked ? "true" : "false";

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No fields to update" });
    return;
  }

  await db.update(usersTable).set(updates).where(eq(usersTable.id, userId));
  const [updated] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  res.json(updated);
});

// GET /api/admin/activity
router.get("/admin/activity", requireAuth, requireAdmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;
  const userId = req.query.userId as string | undefined;
  const action = req.query.action as string | undefined;
  const dateFrom = req.query.dateFrom as string | undefined;
  const dateTo = req.query.dateTo as string | undefined;

  const conditions = [];
  if (userId) conditions.push(eq(userActivityTable.userId, userId));
  if (action) conditions.push(eq(userActivityTable.action, action));
  if (dateFrom) conditions.push(gte(userActivityTable.createdAt, new Date(dateFrom)));
  if (dateTo) conditions.push(lte(userActivityTable.createdAt, new Date(dateTo)));

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const [totalRow] = await db.select({ c: count() }).from(userActivityTable).where(where);
  const total = Number(totalRow.c);

  const activities = await db
    .select({
      id: userActivityTable.id,
      userId: userActivityTable.userId,
      action: userActivityTable.action,
      meta: userActivityTable.meta,
      createdAt: userActivityTable.createdAt,
      userName: usersTable.name,
      userPhone: usersTable.phone,
    })
    .from(userActivityTable)
    .leftJoin(usersTable, eq(userActivityTable.userId, usersTable.id))
    .where(where)
    .orderBy(desc(userActivityTable.createdAt))
    .limit(limit)
    .offset(offset);

  res.json({ activities, total, page, totalPages: Math.ceil(total / limit) });
});

export default router;
