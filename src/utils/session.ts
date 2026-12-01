import { apiFetch } from "@/utils/api";
import { resetTo } from "@/utils/nav";
import { clearToken, getToken } from "@/utils/storage";
import { router } from "expo-router";

/** What the saved login token says, read on the phone (no server needed). */
function readToken(token: string): { role?: string; exp?: number } | null {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
  } catch {
    return null;
  }
}

/**
 * Is a user signed in, going by the token on this phone? Instant, so the app
 * can open straight away. The server still checks the token on every request.
 */
export async function hasSavedSession(): Promise<boolean> {
  const token = await getToken();
  if (!token) return false;
  const info = readToken(token);
  const expired = !info?.exp || info.exp * 1000 <= Date.now();
  // Organizers sign in each time the app starts, as before.
  if (!info || expired || info.role !== "user") {
    await clearToken();
    return false;
  }
  return true;
}

/**
 * Ask the server, in the background, whether the session is still good.
 * Only a clear "no" signs the user out; a slow, sleeping or unreachable
 * server leaves them where they are.
 */
export async function verifySessionInBackground(): Promise<void> {
  const token = await getToken();
  if (!token) return;
  try {
    const res = await apiFetch("/api/auth/me");
    // 401 = invalid or expired. A 404 counts only when it's our API saying the
    // account is gone (the host also answers 404 when the server is down).
    const gone = res.status === 404 && (await res.json().catch(() => ({}))).message === "User not found";
    if (res.status !== 401 && !gone) return;
    if ((await getToken()) !== token) return; // signed out or switched account meanwhile
    await clearToken();
    resetTo(router, "/login");
  } catch {
    // No connection: keep the session.
  }
}
