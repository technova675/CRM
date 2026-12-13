// Server only. Reads and writes platform tool access through the Supabase Auth admin API, and checks
// platform admins (the emails listed in the ADMIN_EMAILS environment variable).
import { resilientFetch } from "./resilientFetch.ts";
import { DEFAULT_ACCESS_SINCE, normalizeTools, resolveTools, type ToolGrant } from "../domain/toolAccess.ts";

export type AuthUser = {
  id: string; email?: string; created_at?: string; last_sign_in_at?: string | null; email_confirmed_at?: string | null;
  app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown>; banned_until?: string | null;
};

export class AuthAdminError extends Error {}

const accessSince = () => process.env.TOOL_ACCESS_SINCE || DEFAULT_ACCESS_SINCE;

export function adminEmails() {
  return new Set((process.env.ADMIN_EMAILS ?? "").split(/[,\s]+/).map((email) => email.trim().toLowerCase()).filter(Boolean));
}
/** A platform admin is a confirmed account whose email is on the ADMIN_EMAILS list. */
export const isPlatformAdmin = (user: Pick<AuthUser, "email" | "email_confirmed_at">) =>
  Boolean(user.email && user.email_confirmed_at && adminEmails().has(user.email.toLowerCase()));

async function authAdmin<T>(path: string, init: { method?: "GET" | "PUT"; body?: unknown } = {}): Promise<T> {
  const base = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!base || !key) throw new AuthAdminError("Supabase server configuration is missing.");
  const headers: Record<string, string> = { apikey: key, Accept: "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await resilientFetch(new URL(`/auth/v1/admin/${path}`, base), {
      method: init.method ?? "GET", headers, cache: "no-store", signal: AbortSignal.timeout(15_000),
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
  } catch { throw new AuthAdminError("Could not reach Supabase."); }
  if (!response.ok) throw new AuthAdminError(`Supabase admin request failed (${response.status}).`);
  return response.json() as Promise<T>;
}

export const getAuthUser = (id: string) => authAdmin<AuthUser>(`users/${encodeURIComponent(id)}`);

/** Every account, newest first (paged through the admin API; stops at 10,000). */
export async function listAuthUsers(): Promise<AuthUser[]> {
  const users: AuthUser[] = [];
  for (let page = 1; page <= 100; page++) {
    const batch = await authAdmin<{ users: AuthUser[] }>(`users?page=${page}&per_page=100`);
    users.push(...batch.users);
    if (batch.users.length < 100) break;
  }
  return users.sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? ""));
}

export const toolsOf = (user: AuthUser): ToolGrant => isPlatformAdmin(user) ? null : resolveTools(user.app_metadata, user.created_at, accessSince());

// Short cache so the proxy does not ask Supabase on every request. A change made in /admin reaches the
// instance that saved it at once and every other instance within CACHE_MS.
const CACHE_MS = 20_000;
const cache = new Map<string, { grant: ToolGrant; at: number }>();

export async function userTools(userId: string): Promise<ToolGrant> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.grant;
  const grant = toolsOf(await getAuthUser(userId));
  if (cache.size > 5000) cache.clear();
  cache.set(userId, { grant, at: Date.now() });
  return grant;
}

/** Saves a grant; null gives every tool, including tools added to the product later. */
export async function setUserTools(userId: string, grant: ToolGrant) {
  const user = await getAuthUser(userId);
  // app_metadata is replaced as a whole, so keep every other key (such as the staff link and provider).
  const app_metadata = { ...(user.app_metadata ?? {}), adbibe_tools: grant === null ? "all" : normalizeTools(grant) };
  const saved = await authAdmin<AuthUser>(`users/${encodeURIComponent(userId)}`, { method: "PUT", body: { app_metadata } });
  cache.set(userId, { grant: toolsOf(saved), at: Date.now() });
  return saved;
}
