import type { Module } from "../permissions.ts";

// Platform tool access: which sidebar tools each account may open. A platform admin sets it per account in
// /admin; it is stored in the account's Supabase app_metadata, which users cannot change themselves.
// Pure and shared by the proxy, API routes and the browser.

export type Tool = { key: string; label: string; group: string; module: Module };

// One entry per sidebar item (components/shell/nav.ts). The key is the page's first path segment.
export const TOOLS: Tool[] = [
  { key: "command", label: "Command Center", group: "Overview", module: "command" },
  { key: "dashboard", label: "Dashboard", group: "Overview", module: "dashboard" },
  { key: "leads", label: "Lead & CRM System", group: "CRM & sales", module: "leads" },
  { key: "pipeline", label: "Sales Pipeline", group: "CRM & sales", module: "pipeline" },
  { key: "research", label: "AI Research", group: "CRM & sales", module: "research" },
  { key: "outreach", label: "Outreach", group: "CRM & sales", module: "outreach" },
  { key: "inbox", label: "Inbox", group: "CRM & sales", module: "inbox" },
  { key: "proposals", label: "Proposals", group: "CRM & sales", module: "proposals" },
  { key: "meetings", label: "Meetings", group: "CRM & sales", module: "meetings" },
  { key: "clients", label: "Clients", group: "Accounts", module: "clients" },
  { key: "onboarding", label: "Onboarding", group: "Accounts", module: "onboarding" },
  { key: "strategy", label: "Marketing Strategy", group: "Accounts", module: "strategy" },
  { key: "documents", label: "Documents & Assets", group: "Accounts", module: "documents" },
  { key: "knowledge", label: "AI Knowledge Base", group: "Accounts", module: "documents" },
  { key: "campaigns", label: "Campaigns", group: "Execution", module: "campaigns" },
  { key: "performance", label: "Performance", group: "Execution", module: "performance" },
  { key: "creative", label: "Creative", group: "Execution", module: "creative" },
  { key: "video", label: "AI Video", group: "Execution", module: "video" },
  { key: "social", label: "Social", group: "Execution", module: "social" },
  { key: "influencers", label: "Influencers", group: "Execution", module: "influencers" },
  { key: "seo", label: "SEO", group: "Execution", module: "seo" },
  { key: "india-commerce", label: "India Commerce", group: "Execution", module: "india-commerce" },
  { key: "ai-visibility", label: "AI Search Visibility", group: "Intelligence", module: "ai-visibility" },
  { key: "analytics", label: "Analytics", group: "Intelligence", module: "analytics" },
  { key: "reports", label: "Reports", group: "Intelligence", module: "reports" },
  { key: "tasks", label: "Tasks", group: "Operations", module: "tasks" },
  { key: "payments", label: "Finance", group: "Operations", module: "payments" },
  { key: "team", label: "Team", group: "Operations", module: "team" },
  { key: "automations", label: "Automations", group: "Operations", module: "automations" },
  { key: "audit", label: "AI Audit Log", group: "Operations", module: "settings" },
  { key: "approvals", label: "AI Approvals", group: "Operations", module: "automations" },
  { key: "integrations", label: "Integrations", group: "Operations", module: "integrations" },
  { key: "settings", label: "Settings", group: "Operations", module: "settings" },
];
export const TOOL_KEYS = TOOLS.map((tool) => tool.key);
/** Every account always has these, whatever the admin grants. */
export const ALWAYS_ON = ["dashboard"];

// Server routes that belong to exactly one tool. Routes shared by several tools (CRM sync, AI, media,
// approvals, automations, audit, documents, leads, outreach, reports) stay open so that removing one tool
// never breaks another; their pages are still blocked.
const API_TOOL: Record<string, string> = {
  "ai-visibility": "ai-visibility", analytics: "analytics", calendar: "meetings", "creative-reviews": "creative",
  creators: "influencers", "india-commerce": "india-commerce", influencers: "influencers", invoices: "payments",
  knowledge: "knowledge", onboarding: "onboarding", proposals: "proposals", seo: "seo", social: "social",
};

/** The tool a page or API path belongs to, or null when the path is not tied to one tool. */
export function toolForPath(path: string): string | null {
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "api") return API_TOOL[parts[1] ?? ""] ?? null;
  const key = parts[0] ?? "dashboard";
  return TOOL_KEYS.includes(key) ? key : null;
}

/** Accounts created before this moment keep every tool until an admin changes them; later signups start with the Dashboard only. */
export const DEFAULT_ACCESS_SINCE = "2026-12-13T10:02:29Z";

/** null means every tool. */
export type ToolGrant = string[] | null;

export function resolveTools(appMetadata: unknown, createdAt: string | undefined, since = DEFAULT_ACCESS_SINCE): ToolGrant {
  const saved = appMetadata && typeof appMetadata === "object" ? (appMetadata as Record<string, unknown>).adbibe_tools : undefined;
  if (saved === "all") return null;
  if (Array.isArray(saved)) return normalizeTools(saved.filter((v): v is string => typeof v === "string"));
  const created = Date.parse(createdAt ?? "");
  return Number.isFinite(created) && created < Date.parse(since) ? null : [...ALWAYS_ON];
}

/** Known tool keys only, in menu order, always including the Dashboard. */
export function normalizeTools(tools: string[]): string[] {
  const wanted = new Set([...tools, ...ALWAYS_ON]);
  return TOOL_KEYS.filter((key) => wanted.has(key));
}

export const canUseTool = (grant: ToolGrant, key: string | null) => key === null || grant === null || ALWAYS_ON.includes(key) || grant.includes(key);

/** Permission modules covered by a grant (a module is open when any of its tools is granted). */
export function grantedModules(grant: ToolGrant): Set<Module> | null {
  if (grant === null) return null;
  return new Set(TOOLS.filter((tool) => grant.includes(tool.key) || ALWAYS_ON.includes(tool.key)).map((tool) => tool.module));
}

export const toolLabel = (key: string) => TOOLS.find((tool) => tool.key === key)?.label ?? key;
