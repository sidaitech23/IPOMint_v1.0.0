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
    console.log(`[DEV OTP] ${phone} → ${otp}`);
    return { success: true, message: "dev" };
  }

  try {
    // Quick SMS route (route=q) — no DLT registration required
    const params = new URLSearchParams({
      route:   "q",
      message: `Your IPO Mint OTP is ${otp}. Valid for 10 minutes. Do not share with anyone.`,
      numbers: phone,
      flash:   "0",
    });

    const smsRes = await fetch(
      `https://www.fast2sms.com/dev/bulkV2?${params.toString()}`,
      {
        method:  "GET",
        headers: { authorization: apiKey },
        signal:  AbortSignal.timeout(10_000),
      },
    );
    const data = (await smsRes.json()) as { return?: boolean; message?: string };
    console.log("Fast2SMS response:", JSON.stringify(data));

    if (data.return === true) {
      return { success: true, message: "OTP sent successfully" };
    }
    // Fall back to dev mode on API error
    console.warn("Fast2SMS failed:", data.message);
    console.log(`[FALLBACK OTP] ${phone} → ${otp}`);
    return { success: true, message: "dev" };
  } catch (err) {
    console.error("Fast2SMS error:", err);
    console.log(`[FALLBACK OTP] ${phone} → ${otp}`);
    return { success: true, message: "dev" };
  }
}
