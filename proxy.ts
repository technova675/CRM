import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { requestOrigin } from "@/lib/auth/origin";
import { staffOwner } from "@/lib/auth/staffIdentity";
import { resilientFetch } from "@/lib/auth/resilientFetch";
import { userTools } from "@/lib/auth/toolAccessServer";
import { canUseTool, toolForPath } from "@/lib/domain/toolAccess";

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  // Legal pages are public: Google's OAuth review and signed-out visitors must be able to read them.
  // The google….html file proves site ownership to Google Search Console, which re-checks it; keep it in place.
  if (path === "/google48166dd5cc72865a.html" || path === "/privacy" || path === "/terms" || path === "/admin/login" || path === "/staff/join" || path === "/api/staff/join" || path === "/api/workspace/summary" || path === "/login" || path.startsWith("/auth/") || path === "/api/auth" || path === "/api/outreach/webhook" || path === "/api/automations/tick" || path === "/api/automations/cron") return NextResponse.next();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return new NextResponse("Supabase authentication is not configured.", { status: 503 });
  let response = NextResponse.next({ request: req });
  const client = createServerClient(url, key, {
    global: { fetch: resilientFetch },
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: requestOrigin(req).startsWith("https:") },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (items) => {
        items.forEach(({ name, value }) => req.cookies.set(name, value));
        response = NextResponse.next({ request: req });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  try {
    const { data, error } = await client.auth.getClaims();
    if (error?.name === "AuthRetryableFetchError") return NextResponse.json({ error: "Authentication is temporarily unavailable. Please retry." }, { status: 503 });
    if (error || !data?.claims?.sub || data.claims.role !== "authenticated") {
      // Signed-out visitors, including Google's and Meta's app reviewers, get the public home page.
      if (path === "/") return response;
      const denied = path.startsWith("/api/")
        ? NextResponse.json({ error: "Sign in to continue.", code: "auth_required" }, { status: 401 })
        : NextResponse.redirect(new URL(path === "/admin" || path.startsWith("/admin/") ? "/admin/login" : `/login?next=${encodeURIComponent(path + req.nextUrl.search)}`, requestOrigin(req)));
      response.cookies.getAll().forEach((cookie) => denied.cookies.set(cookie));
      denied.headers.set("Cache-Control", "private, no-store");
      return denied;
    }
    const staff=staffOwner(data.claims.app_metadata);
    if (path === "/") {
      const home = NextResponse.redirect(new URL(staff ? "/staff" : "/dashboard", requestOrigin(req)));
      response.cookies.getAll().forEach((cookie) => home.cookies.set(cookie));
      home.headers.set("Cache-Control", "private, no-store");
      return home;
    }
    const staffPage=path==="/staff";
    const staffApi=path==="/api/staff/workspace";
    // Every signed-in session sends a presence heartbeat; staff are blocked from it otherwise and always show as offline.
    const shared=path==="/api/presence";
    if(!shared&&(staff&&!staffPage&&!staffApi || !staff&&(staffPage||staffApi))){
      const denied=path.startsWith("/api/")?NextResponse.json({error:"This session cannot access that workspace."},{status:403}):
        NextResponse.redirect(new URL(staff?"/staff":"/dashboard",requestOrigin(req)));
      response.cookies.getAll().forEach(cookie=>denied.cookies.set(cookie));
      denied.headers.set("Cache-Control","private, no-store");
      return denied;
    }
    // Tools a platform admin has not granted this account are closed on the server too, not only hidden.
    const tool = staff ? null : toolForPath(path);
    if (tool) {
      const grant = await userTools(data.claims.sub);
      if (!canUseTool(grant, tool)) {
        const denied = path.startsWith("/api/")
          ? NextResponse.json({ error: "Your account does not have access to this tool. Ask your admin.", code: "tool_access" }, { status: 403 })
          : NextResponse.redirect(new URL(`/dashboard?locked=${encodeURIComponent(tool)}`, requestOrigin(req)));
        response.cookies.getAll().forEach(cookie => denied.cookies.set(cookie));
        denied.headers.set("Cache-Control", "private, no-store");
        return denied;
      }
    }
  } catch { return NextResponse.json({ error: "Could not verify your session. Please retry." }, { status: 503 }); }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/api/:path*", "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2)$).*)"] };
