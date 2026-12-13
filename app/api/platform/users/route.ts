import { z } from "zod";
import { sameOrigin, sessionIdentity } from "@/lib/auth/server";
import { AuthenticationRequiredError, AuthenticationUnavailableError } from "@/lib/auth/identity";
import { staffOwner } from "@/lib/auth/staffIdentity";
import { AuthAdminError, getAuthUser, isPlatformAdmin, listAuthUsers, setUserTools, toolsOf } from "@/lib/auth/toolAccessServer";
import { TOOL_KEYS } from "@/lib/domain/toolAccess";

// Platform admin: every account on Adbibe OS and the tools each may use. Only confirmed accounts whose
// email is in ADMIN_EMAILS get past requireAdmin; everyone else receives 401 or 403.

const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
const input = z.object({ userId: z.string().uuid(), tools: z.union([z.literal("all"), z.array(z.enum(TOOL_KEYS as [string, ...string[]])).max(TOOL_KEYS.length)]) });

async function requireAdmin(req: Request) {
  const session = await sessionIdentity(req);
  if (session.staffOwner) return null;
  const me = await getAuthUser(session.userId);
  return isPlatformAdmin(me) ? me : null;
}

function failure(error: unknown) {
  if (error instanceof AuthenticationRequiredError) return reply({ error: "Sign in to continue.", code: "auth_required" }, 401);
  if (error instanceof AuthenticationUnavailableError || error instanceof AuthAdminError) return reply({ error: "Could not reach the account service. Please retry." }, 503);
  return reply({ error: "Something went wrong. Please retry." }, 500);
}

export async function GET(req: Request) {
  try {
    const me = await requireAdmin(req);
    if (!me) return reply({ error: "This account is not a platform admin.", code: "not_admin" }, 403);
    const users = (await listAuthUsers()).map((user) => ({
      id: user.id, email: user.email ?? "", createdAt: user.created_at ?? null, lastSignInAt: user.last_sign_in_at ?? null,
      confirmed: Boolean(user.email_confirmed_at), provider: typeof user.app_metadata?.provider === "string" ? user.app_metadata.provider : "email",
      staff: Boolean(staffOwner(user.app_metadata)), admin: isPlatformAdmin(user),
      // "all" = every tool (also tools added later); otherwise the granted keys. Missing = never set by an admin.
      tools: toolsOf(user) ?? "all", custom: user.app_metadata?.adbibe_tools !== undefined,
    }));
    return reply({ me: { id: me.id, email: me.email }, users });
  } catch (error) { return failure(error); }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return reply({ error: "Request origin is not allowed." }, 403);
  try {
    const me = await requireAdmin(req);
    if (!me) return reply({ error: "This account is not a platform admin.", code: "not_admin" }, 403);
    const parsed = input.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return reply({ error: "Choose a valid account and tools." }, 400);
    const target = await getAuthUser(parsed.data.userId).catch(() => null);
    if (!target) return reply({ error: "Account not found." }, 404);
    if (isPlatformAdmin(target)) return reply({ error: "Admins always have every tool." }, 400);
    if (staffOwner(target.app_metadata)) return reply({ error: "Staff logins are managed by their workspace owner in Team." }, 400);
    const saved = await setUserTools(target.id, parsed.data.tools === "all" ? null : parsed.data.tools);
    return reply({ ok: true, tools: toolsOf(saved) ?? "all" });
  } catch (error) { return failure(error); }
}
