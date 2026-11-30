// Collections and settings that used to be kept only in the browser's copy of the workspace.
// They are now saved to the account like every other record.
export const BROWSER_COLLECTIONS = ["videos", "threads", "aiTasks", "notifications", "analyticsViews"] as const;
export const BROWSER_SETTINGS = ["scoringCriteria", "qualifyThreshold"] as const;
export type BrowserCollection = (typeof BROWSER_COLLECTIONS)[number];
export type BrowserSetting = (typeof BROWSER_SETTINGS)[number];

export const BROWSER_COLLECTION_LIMITS: Record<BrowserCollection, number> = { videos: 500, threads: 300, aiTasks: 300, notifications: 100, analyticsViews: 12 };

type Item = { id: string };
type Collections = Partial<Record<BrowserCollection, Item[]>>;
type Settings = Partial<Record<BrowserSetting, unknown>>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What this browser still holds that the account has never received: records missing from the
 * saved library, and settings the library has no value for. Sample records are never uploaded.
 * Returns null when the account already has everything.
 */
export function unsavedBrowserData(input: {
  local: Collections & Settings;
  saved: Collections & Settings;
  sampleIds: ReadonlySet<string>;
  defaults: Settings;
}): { collections: Collections; settings: Settings } | null {
  const collections: Collections = {}, settings: Settings = {};
  for (const key of BROWSER_COLLECTIONS) {
    const saved = input.saved[key] ?? [];
    const known = new Set(saved.map((item) => item.id));
    const missing = (input.local[key] ?? []).filter((item) => {
      if (typeof item?.id !== "string" || !item.id || item.id.length > 150 || input.sampleIds.has(item.id) || known.has(item.id)) return false;
      known.add(item.id);
      return true;
    });
    if (missing.length) collections[key] = [...missing, ...saved].slice(0, BROWSER_COLLECTION_LIMITS[key]);
  }
  for (const key of BROWSER_SETTINGS) {
    const value = input.local[key];
    if (input.saved[key] === undefined && value !== undefined && !same(value, input.defaults[key])) settings[key] = value;
  }
  return Object.keys(collections).length || Object.keys(settings).length ? { collections, settings } : null;
}
