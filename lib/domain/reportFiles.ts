// Uploaded report files (Excel / CSV / PowerPoint / PDF) turned into plain tables.
// Shared by the browser (parsing, display) and the API routes (validation, storage). Pure: no DOM or DB access.

export type Cell = string | number | null;
export type ReportFileKind = "excel" | "csv" | "pptx" | "pdf";
export type ColumnType = "number" | "date" | "text";

export interface ReportTable {
  name: string; // sheet name, "Slide 3 · Table 1" for presentations, "Page 2 · Table" for PDFs
  columns: string[];
  rows: Cell[][];
  rawRows?: Cell[][];
  headerRow?: number | null;
}

export interface ReportFileMeta {
  id: string;
  clientId: string;
  companyName: string;
  name: string;
  kind: ReportFileKind;
  size: number;
  uploadedBy: string;
  createdAt: string;
}

export interface ReportFileSummary extends ReportFileMeta {
  tables: { id: string; name: string; rowCount: number; columnCount: number }[];
}

export interface ReportFileDetail extends ReportFileMeta {
  tables: (ReportTable & { id: string; chunked?: boolean; rowParts?: number; rawParts?: number })[];
}

// A report_files row (snake_case, as stored in Postgres) → the API shape.
export type ReportFileRow = { id: string; client_id: string; company_name?: string; name: string; kind: ReportFileKind; size: number; uploaded_by: string; created_at: string | Date };
export const fileRowToMeta = (f: ReportFileRow): ReportFileMeta => ({ id: f.id, clientId: f.client_id, companyName: f.company_name ?? "Unassigned", name: f.name, kind: f.kind, size: f.size, uploadedBy: f.uploaded_by, createdAt: new Date(f.created_at).toISOString() });

// Legacy single-request API cap. The current uploader uses reportTransfer.ts for 200 MB files in small chunks.
export const MAX_PAYLOAD_BYTES = 4_000_000;
export const MAX_TABLES = 60;
export const MAX_COLUMNS = 200;
export const MAX_ROWS = 50_000;

const KIND_BY_EXT: Record<string, ReportFileKind> = { xlsx: "excel", csv: "csv", pptx: "pptx", pdf: "pdf" };
export const ACCEPTED_EXTENSIONS = ".xlsx,.csv,.pptx,.pdf";

// Which parser to use for a file name, or why it can't be read.
export function fileKind(name: string): { kind: ReportFileKind } | { error: string; hint: string } {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const kind = KIND_BY_EXT[ext];
  if (kind) return { kind };
  if (ext === "xls") return { error: "Old Excel format (.xls) isn't supported", hint: "Open it in Excel and save it as .xlsx, then upload again." };
  if (ext === "ppt") return { error: "Old PowerPoint format (.ppt) isn't supported", hint: "Open it in PowerPoint and save it as .pptx, then upload again." };
  return { error: "Unsupported file type", hint: "Upload an Excel (.xlsx), CSV, PowerPoint (.pptx) or PDF file." };
}

const pad = (n: number) => String(n).padStart(2, "0");

// Spreadsheet values → storable cells. Dates become YYYY-MM-DD (or a full ISO time when they carry one).
export function toCell(v: unknown): Cell {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    const date = `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
    return v.getUTCHours() || v.getUTCMinutes() || v.getUTCSeconds() ? v.toISOString() : date;
  }
  const s = String(v);
  return s === "" ? null : s;
}

// Preserve the raw grid and suggest headers. Empty rows/cells stay in storage; reportView handles display cleanup.
// Blank headers become "Column N" and repeated ones get a " (2)" suffix. Returns null for an empty grid.
export function gridToTable(name: string, grid: unknown[][], header?: number | null): ReportTable | null {
  const rawRows = grid.map((r) => r.map(toCell));
  const width = rawRows.reduce((n, r) => Math.max(n, r.length), 0);
  if (!width || !rawRows.some((r) => r.some((v) => v !== null))) return null;
  if (width > MAX_COLUMNS || rawRows.length > MAX_ROWS) throw new Error(`Sheet "${name}" exceeds ${MAX_ROWS} rows or ${MAX_COLUMNS} columns. Split it before uploading; no data has been saved.`);
  const headerRow = header === undefined ? detectHeader(rawRows) : header;
  const seen = new Map<string, number>();
  const used = new Set<string>();
  const columns = Array.from({ length: width }, (_, i) => {
    const base = headerRow == null || rawRows[headerRow]?.[i] == null ? `Column ${i + 1}` : String(rawRows[headerRow][i]).trim() || `Column ${i + 1}`;
    let count = (seen.get(base.toLowerCase()) ?? 0) + 1;
    while (used.has((count > 1 ? `${base} (${count})` : base).toLowerCase())) count++;
    seen.set(base.toLowerCase(), count);
    const label = count > 1 ? `${base} (${count})` : base;
    used.add(label.toLowerCase());
    return label;
  });
  const body = rawRows.slice(headerRow == null ? 0 : headerRow + 1).map((r) => columns.map((_, i) => r[i] ?? null));
  return { name: name.trim() || "Table", columns, rows: body, rawRows, headerRow };
}

// Conservative guess only; the upload preview always lets the user choose a different row or no headers.
export function detectHeader(rows: Cell[][]): number | null {
  const candidates = rows.slice(0, 40).map((r, i) => ({ i, filled: r.filter((v) => v != null), r }));
  const width = Math.max(0, ...candidates.map((x) => x.filled.length));
  const match = candidates.find((x) => x.filled.length >= Math.max(1, width * 0.7) && x.filled.every((v) => typeof v === "string" && toNumber(v) === null && !/^\d{4}-\d{2}-\d{2}/.test(v)));
  return match?.i ?? null;
}

export function detectCompany(tables: ReportTable[]): string {
  const names = new Set<string>();
  for (const t of tables) {
    const i = t.columns.findIndex((c) => /^(company|company name|client|client name|business name|advertiser|account name)$/i.test(c.trim()));
    if (i >= 0) for (const r of t.rows) if (typeof r[i] === "string" && String(r[i]).trim()) names.add(String(r[i]).trim());
  }
  return names.size === 1 ? [...names][0] : "";
}

// "₹1,23,456.50", "$1,200", "12.5%", "(300)", "1.2e3" → number. Anything else → null.
const NUMERIC = /^\(?\s*[-+]?\s*[₹$€£¥]?\s*[-+]?(\d[\d,]*)?(\.\d+)?([eE][-+]?\d+)?\s*%?\s*\)?$/;
export function toNumber(v: Cell): number | null {
  if (typeof v === "number") return v;
  if (v == null) return null;
  const s = v.trim();
  if (!/\d/.test(s) || !NUMERIC.test(s)) return null;
  const n = Number(s.replace(/[^0-9.eE+-]/g, ""));
  if (!Number.isFinite(n)) return null;
  return /^\(.*\)$/.test(s) ? -Math.abs(n) : n;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;

// A column is numeric/date when at least 90% of its filled cells read as one (totals rows and notes are tolerated).
export function columnType(rows: Cell[][], i: number): ColumnType {
  let filled = 0;
  let nums = 0;
  let dates = 0;
  for (const r of rows) {
    const v = r[i];
    if (v == null || r.some(isTotalLabel) || (typeof v === "string" && /^(?:-+|—|–|n\/?a|not provided|not available|none|null|\s*)$/i.test(v.trim()))) continue;
    filled++;
    if (typeof v === "string" && ISO_DATE.test(v)) dates++;
    else if (toNumber(v) !== null) nums++;
  }
  if (!filled) return "text";
  if (dates / filled >= 0.9) return "date";
  if (nums / filled >= 0.9) return "number";
  return "text";
}

// Is the column a percentage ("12.5%") or a currency amount ("₹1,200")? Returns "%", the currency symbol, or "".
// Used only for formatting totals; percentages are averaged rather than summed.
export function columnUnit(rows: Cell[][], i: number): string {
  const sample = rows.map((r) => r[i]).find((v): v is string => typeof v === "string" && /\d/.test(v));
  if (!sample) return "";
  if (/%\s*\)?$/.test(sample)) return "%";
  return sample.match(/[₹$€£¥]/)?.[0] ?? "";
}

// "Total", "Grand total", "Totals" rows are skipped when the app computes its own totals and charts, and so are
// Google Ads summary rows such as "Total: Account" or "Total: Search campaigns".
export const isTotalLabel = (v: Cell) => typeof v === "string" && /^(?:(?:grand|sub)\s*)?totals?\s*(?::.*)?$/i.test(v.trim());

export type Aggregation = "sum" | "average" | "min" | "max";
export const isIdentifier = (name: string) => /(^|[\s_])(id|phone|mobile|zip|postcode|year)([\s_]|$)/i.test(name);
export function defaultAggregation(name: string, unit: string): Aggregation {
  return unit === "%" || /\b(ctr|cpc|cpm|cpa|cpl|roas|roi|rate|ratio|average|avg|frequency|cost per|price)\b|%|\w\s*\/\s*\w/i.test(name) ? "average" : "sum";
}
export function aggregateValues(values: number[], mode: Aggregation): number | null {
  if (!values.length) return null;
  if (mode === "min") return values.reduce((a, b) => Math.min(a, b));
  if (mode === "max") return values.reduce((a, b) => Math.max(a, b));
  const sum = values.reduce((a, b) => a + b, 0);
  return mode === "average" ? sum / values.length : sum;
}

// CSV text for one table (download / export).
export function tableToCSV(t: ReportTable): string {
  const esc = (v: Cell) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [t.columns.map(esc).join(","), ...t.rows.map((r) => r.map(esc).join(","))].join("\n");
}

// Excel stores 13.59% as 0.1359 and ₹4,12,000 as 412000; the unit lives only in the cell's number format.
// Returns "%" or a currency symbol for a format code (or built-in format id 9/10 for percent), else "".
export function numberFormatUnit(id: number, code = ""): string {
  if (id === 9 || id === 10) return "%";
  const visible = code.replace(/"[^"]*"/g, "").replace(/\\./g, "");
  const currency = visible.match(/\[\$([₹$€£¥])/)?.[1] ?? visible.replace(/\[[^\]]*\]/g, "").match(/[₹€£¥]/)?.[0];
  if (/%/.test(visible.replace(/\[[^\]]*\]/g, ""))) return "%";
  return currency ?? "";
}

/** Decimal places a format code shows ("0.00%" → 2), or null when it does not fix them (General). */
export function numberFormatDecimals(id: number, code = ""): number | null {
  if (id === 9) return 0;
  if (id === 10) return 2;
  const visible = code.split(";")[0].replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "");
  const match = visible.match(/[0#?]\.([0#?]+)/);
  return /[0#?]/.test(visible) ? (match ? match[1].length : 0) : null;
}

// Shows a stored number the way the workbook does, so totals, averages and labels keep their unit. Percentages
// are rounded to the decimals the cell displays (11.02%, not 11.0209424084%).
export function formatWithUnit(value: number, unit: string, decimals: number | null = null): Cell {
  if (unit === "%") return `${decimals === null ? Number((value * 100).toPrecision(12)) : Number((value * 100).toFixed(decimals))}%`;
  return unit ? `${unit}${value}` : value;
}

// Applies number-format units to a sheet grid. A cell changes only when the grid still holds the exact value
// saved in the worksheet XML at that address, so a reader that shifted or skipped cells can never mislabel one.
export function applyNumberFormats(grid: unknown[][], formats: { row: number; col: number; raw: number; unit: string; decimals?: number | null }[]) {
  for (const { row, col, raw, unit, decimals } of formats) {
    const value = grid[row]?.[col];
    if (typeof value === "number" && Math.abs(value - raw) <= Math.abs(raw) * 1e-12) grid[row][col] = formatWithUnit(value, unit, decimals ?? null);
  }
  return grid;
}

/** What a Meta "Results" number counts, from its result indicator; null for reach, views and engagement. */
export function metaResultKind(indicator: string): "leads" | "conversions" | null {
  const text = indicator.toLowerCase();
  if (/lead/.test(text)) return "leads";
  if (/purchase|conversion|registration|subscribe|start_trial|add_to_cart|initiate_checkout|app_install|schedule|contact|submit_application/.test(text)) return "conversions";
  return null;
}

const CURRENCY_CODES: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", JPY: "¥" };
/** "Amount spent (INR)", "Spend (₹)" or a "Currency code" column with one value → the currency symbol, else "". */
export function headerCurrency(columns: string[], rows: Cell[][]): string {
  for (const name of columns) {
    const symbol = name.match(/[₹$€£¥]/)?.[0] ?? CURRENCY_CODES[name.match(/\b(INR|USD|EUR|GBP|JPY)\b/)?.[1] ?? ""];
    if (symbol && /\b(cost|spend|spent|amount|budget|revenue|value|sales|cpc|cpm|cpa|cpl)\b/i.test(name)) return symbol;
  }
  const code = columns.findIndex((name) => /^currency( code)?$/i.test(name.trim()));
  if (code >= 0) {
    const values = new Set(rows.map((row) => String(row[code] ?? "").trim().toUpperCase()).filter((v) => /^[A-Z]{3}$/.test(v)));
    if (values.size === 1) return CURRENCY_CODES[[...values][0]] ?? "";
  }
  return "";
}

const METRIC_WORD = /\b(spend|spent|cost|revenue|roas|roi|ctr|cpc|cpm|cpa|cpl|cac|aov|clicks?|impressions?|reach|leads?|conversions?|orders?|sales|purchases?|followers?|engagement|sessions?|users?|visitors?|bounce|rate|budget|profit|margin|frequency|views?|subscribers?|installs?|calls?|visits?|signups?|sign-ups?|posts?|likes?|shares?|comments?|traffic|ranking|keywords?|backlinks?)\b|\(([₹$€£¥%]|inr|usd)\)|%/i;
const CHANGE_COLUMN = /\b(change|diff(erence)?|variance|growth|delta|vs\.?|mom|yoy|wow)\b|%/i;

/**
 * A summary sheet that lists one metric per row ("Total ad spend", "ROAS", "Leads"...) with a column per period.
 * Adding such a column up mixes rupees, ratios and counts, so these sheets are compared period against period
 * instead. Returns the label column and the period columns (oldest first), or null for ordinary tables.
 */
export function metricListLayout(columns: string[], rows: Cell[][]): { label: number; periods: number[] } | null {
  if (rows.length < 3) return null;
  const types = columns.map((_, i) => columnType(rows, i));
  const label = types.indexOf("text");
  if (label < 0) return null;
  const labels = rows.map((row) => row[label]).filter((v): v is string => typeof v === "string" && v.trim() !== "").map((v) => v.trim());
  if (labels.length < 3 || new Set(labels.map((v) => v.toLowerCase())).size !== labels.length) return null;
  if (labels.some((v) => v.length > 48 || v.includes("|"))) return null;
  if (labels.filter((v) => METRIC_WORD.test(v)).length / labels.length < 0.6) return null;
  const periods = types.flatMap((type, i) => type === "number" && !CHANGE_COLUMN.test(columns[i]) && !isIdentifier(columns[i]) ? [i] : []);
  return periods.length ? { label, periods } : null;
}

export type MetricComparison = { label: string; unit: string; current: number | null; previous: number | null; change: number | null };
/** One entry per metric row: the latest period, the one before it, and the change between them (null when not computable). */
export function metricComparisons(rows: Cell[][], layout: { label: number; periods: number[] }): MetricComparison[] {
  const [prevColumn, curColumn] = layout.periods.length > 1 ? layout.periods.slice(-2) : [-1, layout.periods[0]];
  return rows.flatMap((row) => {
    const name = row[layout.label];
    if (typeof name !== "string" || !name.trim()) return [];
    const cells = [row[curColumn], prevColumn >= 0 ? row[prevColumn] : null];
    const unitFromCell = cells.map((v) => typeof v === "string" ? (/%\s*$/.test(v) ? "%" : v.match(/[₹$€£¥]/)?.[0] ?? "") : "").find(Boolean) ?? "";
    const unitFromLabel = name.match(/\(([₹$€£¥%])\)/)?.[1] ?? (/\((inr)\)/i.test(name) ? "₹" : "");
    const current = toNumber(cells[0] ?? null), previous = toNumber(cells[1] ?? null);
    return [{ label: name.trim(), unit: unitFromCell || unitFromLabel, current, previous,
      change: current !== null && previous !== null && previous !== 0 ? (current - previous) / Math.abs(previous) * 100 : null }];
  });
}

const NOT_A_COMPANY = /report|performance|summary|prepared|dashboard|overview|analytics|period|\b(19|20)\d{2}\b|\bweek|\bmonth|quarter|\bq[1-4]\b|\b(meta|google|facebook|instagram|linkedin|tiktok|youtube|ads?|campaigns?|export|data|sheet\d*|table|untitled|copy)\b/i;
/**
 * A company name suggested for a new account that has no clients yet: the first title cell above the table
 * ("Glowleaf Skincare") or the first part of a file name such as "Glowleaf Skincare - Monthly Report.xlsx".
 * Report titles, platform names and dates are never suggested. The person always confirms it before saving.
 */
export function guessCompany(fileName: string, tables: ReportTable[]): string {
  const ok = (v: string) => v.length >= 2 && v.length <= 60 && /\p{L}/u.test(v) && !NOT_A_COMPANY.test(v);
  for (const t of tables) {
    for (const row of (t.rawRows ?? []).slice(0, Math.max(0, t.headerRow ?? 0))) {
      const first = row.find((v) => typeof v === "string" && v.trim());
      if (typeof first === "string" && ok(first.trim())) return first.trim();
    }
  }
  const base = fileName.replace(/\.[^.]+$/, "");
  const head = base.split(/\s+[-–—|]\s+|_-_|\s*·\s*/)[0]?.trim() ?? "";
  return head !== base.trim() && ok(head) ? head : "";
}
