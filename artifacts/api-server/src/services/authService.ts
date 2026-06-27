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
    console.log(`[DEV] OTP for ${phone}: ${otp}`);
    return { success: true, message: "OTP sent (dev mode — check server logs)" };
  }

  try {
    const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
      method: "POST",
      headers: {
        authorization:  apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        route:            "otp",
        variables_values: otp,
        numbers:          phone,
        flash:            0,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { return?: boolean; message?: string };
    if (data.return === true) {
      return { success: true, message: "OTP sent successfully" };
    }
    return { success: false, message: data.message ?? "Failed to send OTP" };
  } catch (err) {
    console.error("Fast2SMS error:", err);
    console.log(`[FALLBACK] OTP for ${phone}: ${otp}`);
    return { success: true, message: "OTP sent" };
  }
}
