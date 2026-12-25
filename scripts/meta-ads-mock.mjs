// Preloaded into a local test server only (NODE_OPTIONS=--import). Answers Meta sign-in and Marketing API calls with fixed data,
// so the connect, sync and display path can be checked without a real ad account. Every other request goes to the network.
const real = globalThis.fetch;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const fail = (code, message = "x", status = 400) => json({ error: { code, message } }, status);
globalThis.fetch = async function (input, init) {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url), q = url.searchParams;
  if (url.host !== "graph.facebook.com") return real(input, init);
  const path = url.pathname.replace(/^\/v[\d.]+\//, ""), auth = new Headers(init?.headers).get("authorization") ?? "";
  if (path === "oauth/access_token") return q.get("code") === "bad" ? fail(100, "bad code") : json({ access_token: q.get("code") === "noscope" ? "mock-noscope" : "mock-meta-token" });
  if (path === "debug_token") return json({ data: { app_id: process.env.META_APP_ID.trim(), is_valid: true, type: "SYSTEM_USER", expires_at: 0, scopes: q.get("input_token") === "mock-noscope" ? ["public_profile"] : ["ads_read"] } });
  if (auth !== "Bearer mock-meta-token" || !/^[0-9a-f]{64}$/.test(q.get("appsecret_proof") ?? "")) return fail(190, "bad token", 401);
  if (path === "me") return json({ id: "1", name: "Glowleaf Business" });
  // Two pages, to prove the cursor is followed.
  if (path === "me/adaccounts") return q.get("after") ? json({ data: [{ account_id: "222", name: "Dollar account", currency: "USD" }] }) : json({ data: [{ account_id: "111", name: "Glowleaf Ads", currency: "INR" }], paging: { next: "https://graph.facebook.com/next", cursors: { after: "c1" } } });
  if (path === "act_111") return json({ account_id: "111", name: "Glowleaf Ads", currency: "INR" });
  if (path === "act_222") return json({ account_id: "222", name: "Dollar account", currency: "USD" });
  if (/^act_(111|222)\/campaigns$/.test(path)) return json({ data: [{ id: "701", name: "Diwali Sale", effective_status: "ACTIVE" }, { id: "702", name: "Reach", effective_status: "CAMPAIGN_PAUSED" }] });
  if (path === "701/insights") {
    const range = JSON.parse(q.get("time_range"));
    // One purchase is reported under two names, and quiet days leave the action out.
    return json({ data: [
      { date_start: day(2), spend: "1500.50", impressions: "20000", reach: "15000", clicks: "400", actions: [{ action_type: "omni_purchase", value: "12" }, { action_type: "purchase", value: "12" }], action_values: [{ action_type: "omni_purchase", value: "9000" }] },
      { date_start: day(1), spend: "500", impressions: "10000", reach: "8000", clicks: "100" },
    ].filter((r) => r.date_start >= range.since && r.date_start <= range.until) });
  }
  return fail(200, "no access", 403);
};
