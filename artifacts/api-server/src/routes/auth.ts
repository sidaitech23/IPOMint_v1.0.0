import { Router } from "express";
import { eq, and, gt } from "drizzle-orm";
import { db, usersTable, userActivityTable, userWatchlistTable, otpTable } from "@workspace/db";
import { requireAuth } from "../middlewares/authMiddleware.js";
import { generateOtp, generateJwt, sendOtpViaSms } from "../services/authService.js";
import { randomUUID } from "node:crypto";

const router = Router();

// ── In-memory OTP rate limiter (3 sends per 15 min per phone) ─────────────────
const _otpRateMap = new Map<string, { count: number; windowStart: number }>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_OTP_SENDS  = 3;

function checkOtpRateLimit(phone: string): boolean {
  const now   = Date.now();
  const entry = _otpRateMap.get(phone);
  if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
    _otpRateMap.set(phone, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= MAX_OTP_SENDS) return false;
  entry.count++;
  return true;
}

// ── POST /api/auth/check-phone ───────────────────────────────────────────────
router.post("/auth/check-phone", async (req, res) => {
  const { phone } = req.body as { phone?: string };
  const cleaned = (phone ?? "").replace(/\D/g, "");
  if (cleaned.length !== 10) {
    res.status(400).json({ error: "Invalid phone number" });
    return;
  }
  const fullPhone = `+91${cleaned}`;
  const existing = await db
    .select({ id: usersTable.id, name: usersTable.name })
    .from(usersTable)
    .where(eq(usersTable.phone, fullPhone))
    .limit(1);
  res.json({ exists: existing.length > 0, name: existing[0]?.name ?? null });
});

// ── POST /api/auth/send-otp ───────────────────────────────────────────────────
router.post("/auth/send-otp", async (req, res) => {
  const { phone, mode } = req.body as { phone?: string; mode?: "login" | "register" };
  const cleaned = (phone ?? "").replace(/\D/g, "");
  if (cleaned.length !== 10) {
    res.status(400).json({ error: "Please enter a valid 10-digit mobile number" });
    return;
  }

  const fullPhone = `+91${cleaned}`;
  const userId    = `phone_${cleaned}`;

  // ── Check phone registration status ──────────────────────────────────────
  const existing = await db.select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  const isRegistered = existing.length > 0;

  if (mode === "login" && !isRegistered) {
    res.status(404).json({
      error: "No account found with this mobile number. Please register first.",
      code:  "not_registered",
    });
    return;
  }

  if (mode === "register" && isRegistered) {
    res.status(409).json({
      error: "An account already exists with this mobile number.",
      code:  "already_registered",
    });
    return;
  }

  if (!checkOtpRateLimit(fullPhone)) {
    res.status(429).json({ error: "Too many OTP requests. Please wait 15 minutes before trying again." });
    return;
  }

  const otp       = generateOtp();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 min

  // Invalidate any previous unused OTPs for this number
  await db.update(otpTable)
    .set({ used: true })
    .where(eq(otpTable.phone, fullPhone));

  await db.insert(otpTable).values({
    id: randomUUID(),
    phone: fullPhone,
    code: otp,
    expiresAt,
    used: false,
  });

  const result = await sendOtpViaSms(cleaned, otp);
  if (!result.success) {
    res.status(500).json({ error: result.message });
    return;
  }

  const viaSms = result.message === "sms";
  res.json({
    success: true,
    message: viaSms ? "OTP sent to your mobile number" : "OTP generated (check yellow box)",
    ...(viaSms ? {} : { devOtp: otp }),
  });
});

// ── POST /api/auth/register-new ──────────────────────────────────────────────
router.post("/auth/register-new", async (req, res) => {
  const { phone, otp, name } = req.body as { phone?: string; otp?: string; name?: string };

  const trimmedName = (name ?? "").trim();
  if (trimmedName.length < 2) {
    res.status(400).json({ error: "Please enter your full name (minimum 2 characters)" });
    return;
  }
  if (trimmedName.length > 50) {
    res.status(400).json({ error: "Name must be under 50 characters" });
    return;
  }

  const cleaned = (phone ?? "").replace(/\D/g, "");
  if (cleaned.length !== 10) {
    res.status(400).json({ error: "Enter a valid 10-digit mobile number" });
    return;
  }
  const fullPhone = `+91${cleaned}`;
  const userId    = `phone_${cleaned}`;

  // Must NOT already exist
  const existing = await db.select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  if (existing.length) {
    res.status(409).json({
      error: "An account already exists with this number. Please login instead.",
      code:  "already_registered",
    });
    return;
  }

  // Verify OTP
  const records = await db.select().from(otpTable)
    .where(
      and(
        eq(otpTable.phone, fullPhone),
        eq(otpTable.used,  false),
        gt(otpTable.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!records.length || records[0]!.code !== (otp ?? "").trim()) {
    res.status(400).json({ error: "Incorrect OTP. Please try again." });
    return;
  }

  // Mark OTP used
  await db.update(otpTable)
    .set({ used: true })
    .where(eq(otpTable.id, records[0]!.id));

  // Create user
  await db.insert(usersTable).values({
    id:           userId,
    phone:        fullPhone,
    email:        null,
    name:         trimmedName,
    photoUrl:     "",
    authProvider: "phone",
    role:         "user",
    isBlocked:    "false",
    fcmToken:     "",
    lastSeenAt:   new Date(),
    createdAt:    new Date(),
  });

  await db.insert(userActivityTable).values({
    id:        randomUUID(),
    userId,
    action:    "register",
    meta:      JSON.stringify({ provider: "phone" }),
    createdAt: new Date(),
  }).catch(() => {});

  const token = generateJwt({ userId, phone: fullPhone, role: "user" });

  res.json({
    token,
    user: { id: userId, phone: fullPhone, name: trimmedName, role: "user" },
  });
});

// ── POST /api/auth/verify-otp  (login only — existing accounts) ──────────────
router.post("/auth/verify-otp", async (req, res) => {
  const { phone, otp } = req.body as { phone?: string; otp?: string };
  const cleaned = (phone ?? "").replace(/\D/g, "");
  if (cleaned.length !== 10) {
    res.status(400).json({ error: "Invalid phone number" });
    return;
  }
  const fullPhone = `+91${cleaned}`;
  const userId    = `phone_${cleaned}`;

  // Must be an existing user
  const existing = await db.select().from(usersTable)
    .where(eq(usersTable.id, userId)).limit(1);

  if (!existing.length) {
    res.status(404).json({
      error: "No account found with this number. Please register first.",
      code:  "not_registered",
    });
    return;
  }

  if (existing[0]!.isBlocked === "true") {
    res.status(403).json({
      error: "Your account has been suspended. Please contact support at support@ipomint.in",
      code:  "account_blocked",
    });
    return;
  }

  // Verify OTP
  const records = await db.select().from(otpTable)
    .where(
      and(
        eq(otpTable.phone,     fullPhone),
        eq(otpTable.used,      false),
        gt(otpTable.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!records.length || records[0]!.code !== (otp ?? "").trim()) {
    res.status(400).json({ error: "Incorrect OTP. Please try again." });
    return;
  }

  // Mark OTP used + update lastSeenAt
  await db.update(otpTable)
    .set({ used: true })
    .where(eq(otpTable.id, records[0]!.id));

  await db.update(usersTable)
    .set({ lastSeenAt: new Date() })
    .where(eq(usersTable.id, userId));

  await db.insert(userActivityTable).values({
    id:        randomUUID(),
    userId,
    action:    "login",
    meta:      JSON.stringify({ provider: "phone" }),
    createdAt: new Date(),
  }).catch(() => {});

  const dbUser = existing[0]!;
  const token  = generateJwt({ userId, phone: fullPhone, role: dbUser.role ?? "user" });

  res.json({
    token,
    user: {
      id:       userId,
      phone:    fullPhone,
      email:    dbUser.email,
      name:     dbUser.name ?? "",
      photoUrl: dbUser.photoUrl ?? "",
      role:     dbUser.role ?? "user",
    },
  });
});

// ── GET /api/auth/google ──────────────────────────────────────────────────────
router.get("/auth/google", (_req, res) => {
  const clientId   = process.env["GOOGLE_CLIENT_ID"] ?? "";
  const baseUrl    = process.env["API_BASE_URL"]
    ?? "https://7523aa98-1431-46ef-bd39-e109234293e9-00-bvf6vwfaxvfg.sisko.replit.dev";
  const redirectUri = encodeURIComponent(`${baseUrl}/api/auth/google/callback`);
  const scope       = encodeURIComponent("openid email profile");

  if (!clientId) {
    res.status(500).send(`
      <h2>Google Sign-In Not Configured</h2>
      <p>GOOGLE_CLIENT_ID secret is missing in Replit.</p>
      <p>Go to: Google Cloud Console → APIs &amp; Services → Credentials → Create OAuth 2.0 Client ID</p>
    `);
    return;
  }

  const url = [
    "https://accounts.google.com/o/oauth2/v2/auth",
    `?client_id=${clientId}`,
    `&redirect_uri=${redirectUri}`,
    `&response_type=code`,
    `&scope=${scope}`,
    `&access_type=offline`,
    `&prompt=select_account`,
  ].join("");

  res.redirect(url);
});

// ── GET /api/auth/google/callback ─────────────────────────────────────────────
router.get("/auth/google/callback", async (req, res) => {
  const { code, error } = req.query as Record<string, string>;

  if (error || !code) {
    console.error("Google OAuth error:", error);
    res.redirect("ipomint://auth?error=google_cancelled");
    return;
  }

  const clientId     = process.env["GOOGLE_CLIENT_ID"]     ?? "";
  const clientSecret = process.env["GOOGLE_CLIENT_SECRET"] ?? "";
  const baseUrl      = process.env["API_BASE_URL"]
    ?? "https://7523aa98-1431-46ef-bd39-e109234293e9-00-bvf6vwfaxvfg.sisko.replit.dev";
  const redirectUri  = `${baseUrl}/api/auth/google/callback`;

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method:  "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id:     clientId,
        client_secret: clientSecret,
        redirect_uri:  redirectUri,
        grant_type:    "authorization_code",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const tokens = (await tokenRes.json()) as { access_token?: string; id_token?: string; error?: string; error_description?: string };
    console.log("Google token exchange:", tokenRes.status, tokens.error ?? "ok");

    if (!tokens.id_token) {
      throw new Error(tokens.error_description ?? "No ID token received");
    }

    const userRes    = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const googleUser = (await userRes.json()) as {
      id: string; email: string; name: string; picture?: string;
    };
    console.log("Google user:", googleUser.email);

    const userId   = `google_${googleUser.id}`;
    const existing = await db.select().from(usersTable)
      .where(eq(usersTable.id, userId)).limit(1);

    if (existing.length) {
      await db.update(usersTable)
        .set({ lastSeenAt: new Date(), name: googleUser.name, photoUrl: googleUser.picture ?? "" })
        .where(eq(usersTable.id, userId));
    } else {
      await db.insert(usersTable).values({
        id:           userId,
        phone:        null,
        email:        googleUser.email,
        name:         googleUser.name    ?? "",
        photoUrl:     googleUser.picture ?? "",
        authProvider: "google",
        role:         "user",
        isBlocked:    "false",
        fcmToken:     "",
        lastSeenAt:   new Date(),
        createdAt:    new Date(),
      });
    }

    await db.insert(userActivityTable).values({
      id:        randomUUID(),
      userId,
      action:    "login",
      meta:      JSON.stringify({ provider: "google" }),
      createdAt: new Date(),
    }).catch(() => {});

    const dbUser   = existing[0];
    const jwtToken = generateJwt({
      userId,
      email: googleUser.email,
      role:  dbUser?.role ?? "user",
    });

    const deepLink = [
      "ipomint://auth",
      `?token=${encodeURIComponent(jwtToken)}`,
      `&uid=${encodeURIComponent(userId)}`,
      `&name=${encodeURIComponent(googleUser.name ?? "")}`,
      `&email=${encodeURIComponent(googleUser.email ?? "")}`,
      `&photo=${encodeURIComponent(googleUser.picture ?? "")}`,
    ].join("");
    res.redirect(deepLink);
  } catch (err: any) {
    console.error("Google callback error:", err.message);
    res.redirect(`ipomint://auth?error=${encodeURIComponent(err.message ?? "google_failed")}`);
  }
});

// ── GET /api/auth/test-sms ────────────────────────────────────────────────────
router.get("/auth/test-sms", async (req, res) => {
  const { phone } = req.query as { phone?: string };
  const apiKey    = process.env["FAST2SMS_API_KEY"];

  if (!apiKey) {
    res.json({ error: "FAST2SMS_API_KEY not set in Replit Secrets" });
    return;
  }

  const testOtp = "123456";
  const target  = (phone ?? "9999999999").replace(/\D/g, "");

  let otpRoute: unknown   = null;
  let quickRoute: unknown = null;

  try {
    const r = await fetch(
      `https://www.fast2sms.com/dev/bulkV2?route=otp&variables_values=${testOtp}&numbers=${target}&flash=0`,
      { method:"GET", headers:{ authorization: apiKey }, signal: AbortSignal.timeout(12_000) },
    );
    otpRoute = await r.json();
  } catch (err: any) {
    otpRoute = { fetchError: err.message };
  }

  try {
    const msg = encodeURIComponent(`${testOtp} is your IPO Mint OTP. Valid for 5 minutes. Do not share.`);
    const r = await fetch(
      `https://www.fast2sms.com/dev/bulkV2?route=q&message=${msg}&numbers=${target}&flash=0`,
      { method:"GET", headers:{ authorization: apiKey }, signal: AbortSignal.timeout(12_000) },
    );
    quickRoute = await r.json();
  } catch (err: any) {
    quickRoute = { fetchError: err.message };
  }

  res.json({ phone: target, testOtp, apiKeySet: true, otpRoute, quickRoute });
});

// ── GET /api/auth/config-check ────────────────────────────────────────────────
router.get("/auth/config-check", (_req, res) => {
  res.json({
    jwt_secret:           !!process.env["JWT_SECRET"],
    firebase_project_id:  !!process.env["FIREBASE_PROJECT_ID"],
    google_client_id:     !!process.env["GOOGLE_CLIENT_ID"],
    google_client_secret: !!process.env["GOOGLE_CLIENT_SECRET"],
    fast2sms_api_key:     !!process.env["FAST2SMS_API_KEY"],
    api_base_url:         process.env["API_BASE_URL"] ?? "NOT SET",
    google_oauth_url:     process.env["GOOGLE_CLIENT_ID"]
      ? `${process.env["API_BASE_URL"] ?? "NOT SET"}/api/auth/google`
      : "NOT CONFIGURED",
  });
});

// ── GET /api/auth/me ──────────────────────────────────────────────────────────
router.get("/auth/me", requireAuth, async (req, res) => {
  const user = await db.select().from(usersTable)
    .where(eq(usersTable.id, req.user!.userId)).limit(1);
  if (!user.length) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const u = user[0]!;
  res.json({ id: u.id, phone: u.phone, email: u.email, name: u.name, photoUrl: u.photoUrl, role: u.role });
});

// ── POST /api/auth/activity ───────────────────────────────────────────────────
router.post("/auth/activity", requireAuth, async (req, res) => {
  const { action, meta = {} } = req.body as { action?: string; meta?: object };
  await db.insert(userActivityTable).values({
    id:        randomUUID(),
    userId:    req.user!.userId,
    action:    action ?? "unknown",
    meta:      JSON.stringify(meta),
    createdAt: new Date(),
  }).catch(() => {});
  res.json({ ok: true });
});

// ── POST /api/auth/watchlist/sync ─────────────────────────────────────────────
router.post("/auth/watchlist/sync", requireAuth, async (req, res) => {
  const { ipoIds = [] } = req.body as { ipoIds?: string[] };

  await db.delete(userWatchlistTable)
    .where(eq(userWatchlistTable.userId, req.user!.userId));

  if (ipoIds.length > 0) {
    await db.insert(userWatchlistTable).values(
      ipoIds.map((ipoId) => ({
        id: randomUUID(), userId: req.user!.userId, ipoId, addedAt: new Date(),
      })),
    );
  }

  res.json({ synced: ipoIds.length });
});

// ── GET /api/auth/watchlist ───────────────────────────────────────────────────
router.get("/auth/watchlist", requireAuth, async (req, res) => {
  const rows = await db
    .select({ ipoId: userWatchlistTable.ipoId })
    .from(userWatchlistTable)
    .where(eq(userWatchlistTable.userId, req.user!.userId));
  res.json({ ipoIds: rows.map((r) => r.ipoId) });
});

// ── POST /api/auth/logout ─────────────────────────────────────────────────────
router.post("/auth/logout", requireAuth, async (req, res) => {
  await db.insert(userActivityTable).values({
    id:        randomUUID(),
    userId:    req.user!.userId,
    action:    "logout",
    meta:      "{}",
    createdAt: new Date(),
  }).catch(() => {});
  res.json({ ok: true });
});

export default router;
