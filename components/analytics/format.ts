import { metricDef, type MetricKey } from "@/lib/ai/analytics";
import { compact, money } from "@/lib/utils";

export function fmtVal(k: MetricKey, v: number, short = false) {
  const kind = metricDef(k).kind;
  if (!Number.isFinite(v)) return "—";
  if (kind === "money") return short && Math.abs(v) >= 1e5 ? `₹${compact(v)}` : money(v);
  if (kind === "pct") return `${v.toFixed(2)}%`;
  if (kind === "x") return `${v.toFixed(2)}x`;
  return short ? compact(v) : Math.round(v).toLocaleString("en-IN");
}
