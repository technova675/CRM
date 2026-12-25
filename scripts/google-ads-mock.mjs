// Preloaded into a local test server only (NODE_OPTIONS=--import). Answers Google sign-in and Google Ads calls with fixed data,
// so the connect, sync and display path can be checked without a real ad account. Every other request goes to the network.
const real = globalThis.fetch;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
globalThis.fetch = async function (input, init) {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.host === "oauth2.googleapis.com") return url.pathname === "/revoke" ? json({}) : json({ access_token: "mock-access", refresh_token: "mock-refresh", expires_in: 3600, scope: "openid email https://www.googleapis.com/auth/adwords" });
  if (url.host === "openidconnect.googleapis.com") return json({ email: "ads-owner@example.com" });
  if (url.host !== "googleads.googleapis.com") return real(input, init);
  if (new Headers(init?.headers).get("authorization") !== "Bearer mock-access") return json({ error: { message: "bad token" } }, 401);
  if (url.pathname.endsWith("customers:listAccessibleCustomers")) return json({ resourceNames: ["customers/1112223333", "customers/9998887777"] });
  const customer = url.pathname.match(/customers\/(\d+)\/googleAds:search$/)?.[1], query = JSON.parse(init.body).query;
  if (customer === "9998887777") return json({ error: { status: "PERMISSION_DENIED", details: [{ errors: [{ errorCode: { authorizationError: "CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION" }, message: "x" }] }] } }, 403);
  if (query.includes("FROM customer")) return json({ results: [{ customer: { descriptiveName: "Mock Ads", currencyCode: "INR" } }] });
  if (query.includes("segments.date")) {
    const [, start, end] = query.match(/BETWEEN '(.+?)' AND '(.+?)'/);
    // Google leaves zero-valued metrics out of its replies; the second day has no conversions.
    return json({ results: [{ segments: { date: day(2) }, metrics: { costMicros: "1500500000", impressions: "20000", clicks: "400", conversions: 12.5, conversionsValue: 9000 } }, { segments: { date: day(1) }, metrics: { costMicros: "500000000", impressions: "10000", clicks: "100" } }].filter((r) => r.segments.date >= start && r.segments.date <= end) });
  }
  return json({ results: [{ campaign: { id: "501", name: "Search - Brand", status: "ENABLED", advertisingChannelType: "SEARCH" } }, { campaign: { id: "502", name: "Performance Max", status: "PAUSED", advertisingChannelType: "PERFORMANCE_MAX" } }] });
};
