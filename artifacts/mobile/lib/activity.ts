import { apiFetch } from "./apiFetch";

export async function trackActivity(
  getToken: () => Promise<string>,
  action: string,
  meta?: object
): Promise<void> {
  try {
    const token = await getToken();
    if (!token) return;
    await apiFetch("/api/auth/activity", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, meta: meta ?? {} }),
    });
  } catch {
    // silently fail — never block the UI for analytics
  }
}
