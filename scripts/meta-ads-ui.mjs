// Drives Meta Ads connect, sync and display in the running app with a disposable account.
// The app must be started with the simulated Meta replies in scripts/meta-ads-mock.mjs; no real ad account is used.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createTestAccount, TestBrowser } from "./reportAuthFixture.mjs";
import { campaignBrowser } from "./campaignBrowser.mjs";
let account, browser;
const URL_ = "/api/integrations/meta-ads";
const post = (api, body) => api.request(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const connect = async (api, clientId, code) => {
  const start = new URL((await api.request(`${URL_}/start?clientId=${clientId}`)).headers.get("location"));
  return { start, back: (await api.request(`${URL_}/callback?code=${code}&state=${encodeURIComponent(start.searchParams.get("state"))}`)).headers.get("location") };
};
try {
  account = await createTestAccount(); const api = new TestBrowser(); await api.signIn(account);
  const library = await (await api.request("/api/crm/library")).json(), at = new Date().toISOString();
  const client = (id, company) => ({ id, company, industry: "Other", location: "Pune", contacts: [], services: ["Meta Ads"], retainer: 0, contractStart: "", contractEnd: "", accountManagerId: account.id, health: "Healthy", onboarding: [], createdAt: at, documents: [] });
  const campaign = (id, clientId, name) => ({ id, name, clientId, service: "Meta Ads", platform: "Meta", objective: "Sales", budget: 10000, startDate: at.slice(0, 10), endDate: new Date(Date.now() + 30 * 86400000).toISOString(), teamIds: [account.id], ownerId: account.id, status: "Active", kpis: [], metrics: [], influencerIds: [] });
  library.data.clients = [client("m-one", "Glowleaf"), client("m-two", "Other Client")];
  library.data.campaigns = [campaign("mc-one", "m-one", "Festive sale"), campaign("mc-two", "m-two", "Not theirs")];
  assert.equal((await api.request("/api/crm/library", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...library, operationId: crypto.randomUUID() }) })).status, 200);

  assert.match((await api.request(`${URL_}/callback?code=x&state=a.b`)).headers.get("location"), /meta_ads=invalid/);
  assert.match((await api.request(`${URL_}/start?clientId=nobody`)).headers.get("location"), /meta_ads=no-client/);
  assert.match((await connect(api, "m-one", "noscope")).back, /meta_ads=no-scope/);
  assert.match((await connect(api, "m-one", "bad")).back, /meta_ads=failed/);
  const { start, back } = await connect(api, "m-one", "good");
  assert.equal(start.host, "www.facebook.com"); assert.ok(start.searchParams.get("config_id")); assert.equal(start.searchParams.get("scope"), null); assert.match(back, /meta_ads=connected&client=m-one/);
  const status = await (await api.request(URL_)).text(); assert.match(status, /Glowleaf Business/); assert.doesNotMatch(status, /ciphertext|mock-meta-token|m-two/);
  assert.doesNotMatch(await (await api.request("/api/crm/library")).text(), /metaAdsLinks|mock-meta-token/);
  assert.equal((await post(api, { action: "accounts", clientId: "m-two" })).status, 409);
  const usd = await post(api, { action: "sync", clientId: "m-one", campaignId: "mc-one", adAccountId: "222", metaCampaignId: "701", days: 30 }); assert.equal(usd.status, 400); assert.match((await usd.json()).error, /USD/);
  // One client's connection must not write into another client's campaign.
  assert.equal((await post(api, { action: "sync", clientId: "m-one", campaignId: "mc-two", adAccountId: "111", metaCampaignId: "701", days: 30 })).status, 404);

  browser = await campaignBrowser(); await browser.command("Network.enable");
  await browser.command("Network.setCookies", { cookies: [...api.cookies].map(([name, value]) => ({ name, value, url: api.base })) });
  await browser.command("Page.enable");
  await browser.command("Page.addScriptToEvaluateOnNewDocument", { source: `const get=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return /tour/i.test(k)?"1":get.call(this,k)}` });
  await browser.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const text = (value) => browser.wait(`document.body.innerText.replace(/\\s+/g," ").includes(${JSON.stringify(value)})`, 20000);
  await browser.command("Page.navigate", { url: api.base + "/performance?meta_ads=connected&client=m-one" });
  await text("Connected as Glowleaf Business"); await browser.click("Load ad accounts");
  await browser.wait(`[...document.querySelectorAll('option')].some(o=>o.textContent.includes('Dollar account'))`, 20000);
  await browser.fill("Ad account", "111"); await text("Sync a campaign");
  await browser.fill("Adbibe campaign", "mc-one"); await browser.fill("Meta campaign", "701");
  await browser.click("Sync now"); await text('Synced 2 days of "Diwali Sale"');
  await mkdir("artifacts", { recursive: true }); await browser.screenshot("artifacts/meta-ads-connect.png");
  await browser.click("Got it");
  for (const value of ["₹2,000.5", "30,000", "₹9,000", "Platform sync", "Connected · 1 client"]) await text(value);

  assert.equal((await post(api, { action: "sync", clientId: "m-one", campaignId: "mc-one", adAccountId: "111", metaCampaignId: "701", days: 30 })).status, 200);
  const rows = (await (await api.request("/api/crm/library")).json()).data.campaigns.find((c) => c.id === "mc-one").performanceRows;
  assert.equal(rows.length, 2); assert.equal(rows.reduce((n, r) => n + r.spend, 0), 2000.5);
  assert.deepEqual(rows.map((r) => r.conversions).sort((a, b) => a - b), [0, 12]); assert.ok(rows.every((r) => r.leads === null));

  await browser.command("Page.navigate", { url: api.base + "/integrations" }); await text("Manage and sync"); await browser.screenshot("artifacts/meta-ads-integrations.png");
  assert.equal((await post(api, { action: "disconnect", clientId: "m-one" })).status, 200);
  assert.deepEqual((await (await api.request(URL_)).json()).links, {});
  await browser.command("Page.navigate", { url: api.base + "/performance?meta_ads=manage" }); await text("Choose a client");
  await browser.fill("Client to connect", "m-one"); await browser.click("Connect Meta Ads");
  await browser.wait(`location.host.endsWith("facebook.com")`, 20000);
  console.log("PASS: sign-in checks, missing permission, per-client separation, paging, currency check, sync without double counting, display, disconnect, Connect button reaches Facebook.");
} catch (error) {
  if (browser) { await mkdir("artifacts", { recursive: true }); await browser.screenshot("artifacts/meta-ads-failure.png").catch(() => {}); }
  throw error;
} finally { await browser?.close(); if (account) await account.remove(); }
