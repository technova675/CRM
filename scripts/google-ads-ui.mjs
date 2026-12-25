// Drives Google Ads connect, sync and display in the running app with a disposable account.
// The app must be started with the simulated Google replies in scripts/google-ads-mock.mjs; no real ad account is used.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createTestAccount, TestBrowser } from "./reportAuthFixture.mjs";
import { campaignBrowser } from "./campaignBrowser.mjs";
let account, browser;
const post = (api, body) => api.request("/api/integrations/google-ads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
try {
  account = await createTestAccount(); const api = new TestBrowser(); await api.signIn(account);
  const library = await (await api.request("/api/crm/library")).json(), at = new Date().toISOString();
  library.data.clients = [{ id: "g-client", company: "Glowleaf", industry: "Other", location: "Pune", contacts: [], services: ["Google Ads"], retainer: 0, contractStart: "", contractEnd: "", accountManagerId: account.id, health: "Healthy", onboarding: [], createdAt: at, documents: [] }];
  const campaign = (id, name) => ({ id, name, clientId: "g-client", service: "Google Ads", platform: "Google", objective: "Sales", budget: 10000, startDate: at.slice(0, 10), endDate: new Date(Date.now() + 30 * 86400000).toISOString(), teamIds: [account.id], ownerId: account.id, status: "Active", kpis: [], metrics: [], influencerIds: [] });
  library.data.campaigns = [campaign("g-one", "Brand search"), campaign("g-two", "Second campaign")];
  assert.equal((await api.request("/api/crm/library", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...library, operationId: crypto.randomUUID() }) })).status, 200);

  // Sign-in: forged state is refused; the genuine one connects.
  const forged = await api.request("/api/integrations/google-ads/callback?code=x&state=a.b"); assert.match(forged.headers.get("location"), /google_ads=invalid/);
  const start = new URL((await api.request("/api/integrations/google-ads/start")).headers.get("location"));
  assert.equal(start.host, "accounts.google.com"); assert.match(start.searchParams.get("scope"), /adwords/);
  const back = await api.request(`/api/integrations/google-ads/callback?code=mock&state=${encodeURIComponent(start.searchParams.get("state"))}`);
  assert.match(back.headers.get("location"), /google_ads=connected/);
  const status = await (await api.request("/api/integrations/google-ads")).text(); assert.match(status, /ads-owner@example\.com/); assert.doesNotMatch(status, /ciphertext|mock-refresh/);
  assert.doesNotMatch(await (await api.request("/api/crm/library")).text(), /googleAdsLink|mock-refresh/);
  const refused = await post(api, { action: "campaigns", customerId: "999-888-7777" }); assert.equal(refused.status, 403); assert.match((await refused.json()).error, /Explorer access/);

  browser = await campaignBrowser(); await browser.command("Network.enable");
  await browser.command("Network.setCookies", { cookies: [...api.cookies].map(([name, value]) => ({ name, value, url: api.base })) });
  await browser.command("Page.enable");
  await browser.command("Page.addScriptToEvaluateOnNewDocument", { source: `const get=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return /tour/i.test(k)?"1":get.call(this,k)}` });
  await browser.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const text = (value) => browser.wait(`document.body.innerText.replace(/\\s+/g," ").includes(${JSON.stringify(value)})`, 20000);
  await browser.command("Page.navigate", { url: api.base + "/performance?google_ads=connected" });
  await text("Connected as ads-owner@example.com");
  await browser.click("Find my ad accounts"); await text("111-222-3333"); await browser.click("111-222-3333"); await browser.click("Save"); await text("Ad account saved.");
  await browser.click("Load Google Ads campaigns"); await text("Mock Ads · INR · 2 campaigns");
  await browser.fill("Adbibe campaign", "g-one"); await browser.fill("Google Ads campaign", "501");
  await browser.click("Sync now"); await text('Synced 2 days of "Search - Brand"');
  // Switching campaign must not keep the earlier Google campaign selected.
  await browser.fill("Adbibe campaign", "g-two");
  assert.equal(await browser.evaluate(`[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.value==='501')).value`), "");
  await browser.click("Got it");
  for (const value of ["₹2,000.5", "30,000", "₹9,000", "Platform sync", "4.50x", "Connected · 111-222-3333"]) await text(value);
  await mkdir("artifacts", { recursive: true }); await browser.screenshot("artifacts/google-ads-performance.png");

  // Syncing again replaces the same days instead of adding them.
  assert.equal((await post(api, { action: "sync", campaignId: "g-one", customerId: "111-222-3333", googleCampaignId: "501", days: 30 })).status, 200);
  const rows = (await (await api.request("/api/crm/library")).json()).data.campaigns.find((c) => c.id === "g-one").performanceRows;
  assert.equal(rows.length, 2); assert.equal(rows.reduce((n, r) => n + r.spend, 0), 2000.5); assert.equal(rows.reduce((n, r) => n + r.conversions, 0), 12.5);

  await browser.command("Page.navigate", { url: api.base + "/campaigns?c=g-one" }); await text("Results data"); await text("Connect or sync"); await text("Platform sync");
  await browser.command("Page.navigate", { url: api.base + "/integrations" }); await text("Manage and sync"); await browser.screenshot("artifacts/google-ads-integrations.png");
  await browser.click("Manage and sync"); await text("Connected as ads-owner@example.com");
  assert.equal((await post(api, { action: "account", customerId: "111-222-3333", loginCustomerId: "" })).status, 200);
  assert.equal((await post(api, { action: "disconnect" })).status, 200);
  assert.equal((await (await api.request("/api/integrations/google-ads")).json()).link, null);
  // The Connect button must reach Google's own sign-in page; nothing is entered there.
  await browser.command("Page.navigate", { url: api.base + "/performance?google_ads=manage" }); await text("Sign in with the Google account"); await browser.click("Connect with Google");
  await browser.wait(`location.host==="accounts.google.com"&&!/oauth\\/error/.test(location.pathname)`, 20000);
  console.log("PASS: sign-in checks, account choice, campaign sync, no double counting, results on Performance and Campaigns, Integrations status, disconnect, Connect button reaches Google.");
} catch (error) {
  if (browser) { await mkdir("artifacts", { recursive: true }); await browser.screenshot("artifacts/google-ads-failure.png").catch(() => {}); }
  throw error;
} finally { await browser?.close(); if (account) await account.remove(); }
