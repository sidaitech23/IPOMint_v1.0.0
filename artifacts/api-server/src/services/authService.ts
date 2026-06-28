import jwt from "jsonwebtoken";

const JWT_SECRET  = process.env.JWT_SECRET ?? "dev_secret_change_in_prod";
const JWT_EXPIRES = "30d";

export interface JwtPayload {
  userId: string;
  phone?: string;
  email?: string;
  role:   string;
}

export function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export function generateJwt(payload: JwtPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES });
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }
}

export async function sendOtpViaSms(
  phone: string,
  otp:   string,
): Promise<{ success: boolean; message: string }> {
  const apiKey = process.env.FAST2SMS_API_KEY;

  if (!apiKey || apiKey === "mock") {
    return { success: true, message: "dev" };
  }

  // ── Try OTP route first (dedicated route, bypasses DND) ──────────────────
  try {
    const res = await fetch(
      `https://www.fast2sms.com/dev/bulkV2?route=otp&variables_values=${otp}&numbers=${phone}&flash=0`,
      {
        method:  "GET",
        headers: { authorization: apiKey },
        signal:  AbortSignal.timeout(12_000),
      },
    );
    const data = await res.json() as { return?: boolean; message?: string[] | string };
    if (data.return === true) {
      return { success: true, message: "sms" };
    }
  } catch {
    // fall through to next route
  }

  // ── Try Quick SMS route as fallback ───────────────────────────────────────
  try {
    const message = encodeURIComponent(
      `${otp} is your IPO Mint OTP. Valid for 5 minutes. Do not share.`,
    );
    const res = await fetch(
      `https://www.fast2sms.com/dev/bulkV2?route=q&message=${message}&numbers=${phone}&flash=0`,
      {
        method:  "GET",
        headers: { authorization: apiKey },
        signal:  AbortSignal.timeout(12_000),
      },
    );
    const data = await res.json() as { return?: boolean; message?: string[] | string };
    if (data.return === true) {
      return { success: true, message: "sms" };
    }
  } catch {
    // fall through to dev fallback
  }

  // ── Both routes failed — dev fallback ─────────────────────────────────────
  return { success: true, message: "dev" };
}
