import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { TOOLS, TOOL_KEYS, canUseTool, grantedModules, normalizeTools, resolveTools, toolForPath } from "../lib/domain/toolAccess.ts";

const SINCE = "2026-12-13T10:00:00Z";

test("existing accounts keep every tool; new signups start with the Dashboard only", () => {
  assert.equal(resolveTools({}, "2026-11-01T00:00:00Z", SINCE), null);
  assert.deepEqual(resolveTools({}, "2026-12-13T10:00:01Z", SINCE), ["dashboard"]);
  assert.deepEqual(resolveTools(undefined, undefined, SINCE), ["dashboard"]);
});

test("an admin's saved grant wins over the signup date", () => {
  assert.equal(resolveTools({ adbibe_tools: "all" }, "2026-12-20T00:00:00Z", SINCE), null);
  assert.deepEqual(resolveTools({ adbibe_tools: ["video", "social", "bogus"] }, "2026-01-01T00:00:00Z", SINCE), ["dashboard", "video", "social"]);
  assert.deepEqual(resolveTools({ adbibe_tools: [] }, "2026-01-01T00:00:00Z", SINCE), ["dashboard"]);
  assert.deepEqual(normalizeTools(["social", "leads", "leads"]), ["dashboard", "leads", "social"]);
});

test("pages and single-tool APIs map to their tool; shared routes stay open", () => {
  assert.equal(toolForPath("/social"), "social");
  assert.equal(toolForPath("/clients/cl_1"), "clients");
  assert.equal(toolForPath("/"), "dashboard");
  assert.equal(toolForPath("/api/social/publish"), "social");
  assert.equal(toolForPath("/api/invoices"), "payments");
  for (const shared of ["/api/crm", "/api/ai/chat", "/api/auth", "/api/media", "/api/reports/uploads", "/api/approvals", "/admin", "/privacy"]) assert.equal(toolForPath(shared), null, shared);
});

test("grants decide what can be used", () => {
  const grant = ["dashboard", "social", "knowledge"];
  assert.ok(canUseTool(grant, "social"));
  assert.ok(canUseTool(grant, "dashboard"));
  assert.ok(!canUseTool(grant, "video"));
  assert.ok(canUseTool(null, "video"));
  assert.ok(canUseTool(grant, null));
  const modules = grantedModules(grant);
  assert.ok(modules.has("social") && modules.has("documents") && modules.has("dashboard") && !modules.has("video"));
  assert.equal(grantedModules(null), null);
});

test("every sidebar item has a tool switch", async () => {
  const nav = await readFile(new URL("../components/shell/nav.ts", import.meta.url), "utf8");
  const hrefs = [...nav.matchAll(/href: "\/([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, TOOL_KEYS);
  assert.equal(new Set(TOOLS.map((t) => t.key)).size, TOOLS.length);
});
