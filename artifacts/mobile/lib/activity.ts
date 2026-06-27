const API_BASE = process.env.EXPO_PUBLIC_DOMAIN
  ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
  : "";

export async function trackActivity(
  getToken: () => Promise<string>,
  action: string,
  meta?: object
): Promise<void> {
  try {
    const token = await getToken();
    if (!token) return;
    await fetch(`${API_BASE}/api/auth/activity`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, meta: meta ?? {} }),
    });
  } catch {
    // silently fail — never block the UI for analytics
  }
}
