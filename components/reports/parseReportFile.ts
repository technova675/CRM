"use client";

import Papa from "papaparse";
import readExcelFile from "read-excel-file/browser";
import { strFromU8, unzipSync } from "fflate";
import { applyNumberFormats, fileKind, gridToTable, MAX_TABLES, numberFormatDecimals, numberFormatUnit, type ReportFileKind, type ReportTable } from "@/lib/domain/reportFiles";
import { worksheetIssues } from "@/lib/domain/excelDiagnostics";
import { pdfToTables, type PdfPage } from "@/lib/domain/pdfTables";

// Reads an uploaded file in the browser into tables: every Excel sheet, the CSV, or every table and
// chart in a PowerPoint deck, or every table (recovered from layout) in a PDF. Throws an Error whose message can be shown to the user as-is.

export class UnsupportedFileError extends Error {
  constructor(message: string, readonly hint: string) {
    super(message);
  }
}

export async function parseReportFile(file: File): Promise<{ kind: ReportFileKind; tables: ReportTable[]; warnings: string[] }> {
  const k = fileKind(file.name);
  if ("error" in k) throw new UnsupportedFileError(k.error, k.hint);
  const base = file.name.replace(/\.[^.]+$/, "");
  let tables: ReportTable[], warnings: string[] = [];
  if (k.kind === "excel") ({ tables, warnings } = await parseExcel(file));
  else if (k.kind === "csv") tables = await parseCsv(file, base);
  else if (k.kind === "pdf") tables = await parsePdf(file);
  else tables = await parsePptx(file);
  if (!tables.length) throw new UnsupportedFileError("No data found in this file", "The file contains no readable cells, tables or text.");
  if (tables.length > MAX_TABLES) throw new Error(`This file has more than ${MAX_TABLES} tables. Split it before uploading; no tables have been discarded.`);
  return { kind: k.kind, tables, warnings };
}

async function parseExcel(file: File) {
  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (entry) => /^xl\/worksheets\/[^/]+\.xml$/.test(entry.name) || entry.name === "xl/workbook.xml" || entry.name === "xl/_rels/workbook.xml.rels" || entry.name === "xl/styles.xml" });
  } catch {
    throw new UnsupportedFileError("Could not open this Excel workbook", "It may be damaged, encrypted or password-protected. Open it in Excel and save an unprotected .xlsx copy before uploading.");
  }
  const names = sheetNames(parts);
  const styleUnits = cellStyleUnits(parts);
  const formats = new Map<string, { row: number; col: number; raw: number; unit: string; decimals: number | null }[]>();
  const issues = Object.entries(parts).filter(([path]) => path.startsWith("xl/worksheets/")).flatMap(([path, bytes]) => {
    const doc = new DOMParser().parseFromString(strFromU8(bytes), "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new UnsupportedFileError("Could not read worksheet XML", `The worksheet ${path} is damaged. Open the original in Excel and save a new .xlsx copy.`);
    formats.set(names.get(path) ?? path, formattedCells(doc, styleUnits));
    return worksheetIssues(names.get(path) ?? path.replace(/^.*\//, ""), Array.from(doc.getElementsByTagNameNS("*", "c")).map((cell) => {
      const type = cell.getAttribute("t");
      const saved = cell.getElementsByTagNameNS("*", "v")[0];
      return {
        address: cell.getAttribute("r") ?? "unknown cell", type,
        formula: cell.getElementsByTagNameNS("*", "f").length > 0,
        value: saved && type === "str" ? saved.textContent ?? "" : saved?.textContent || null,
      };
    }));
  });
  // One #DIV/0! or an unsaved formula result should not block a whole workbook. Those cells import as
  // "Not provided" (never zero) and the review step lists them so the person decides before saving.
  const warnings = issueSummary(issues);
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readExcelFile(file)) as unknown as { sheet: string; data: unknown[][] }[];
  } catch {
    throw new UnsupportedFileError("Could not read this Excel file", "It may be damaged or password-protected. Re-save it as .xlsx and try again.");
  }
  if (!sheets.some((sheet) => sheet.data.some((row) => row.some((value) => value != null && String(value).trim() !== "")))) throw new UnsupportedFileError("No readable worksheet values found", "The workbook is empty or contains only visual objects. This importer reads worksheet cells, not text inside images or charts. Nothing has been imported.");
  return { tables: sheets.map((s) => gridToTable(s.sheet, applyNumberFormats(s.data, formats.get(s.sheet) ?? [])) ?? { name: s.sheet, columns: ["Column 1"], rows: [], rawRows: [], headerRow: null }), warnings };
}

/** Style index → "%" or a currency symbol, from the workbook's cell formats; styles without a unit are left out. */
function cellStyleUnits(parts: Record<string, Uint8Array>) {
  const units = new Map<number, { unit: string; decimals: number | null }>();
  if (!parts["xl/styles.xml"]) return units;
  const doc = new DOMParser().parseFromString(strFromU8(parts["xl/styles.xml"]), "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return units;
  const codes = new Map(Array.from(doc.getElementsByTagNameNS("*", "numFmt")).map((fmt) => [Number(fmt.getAttribute("numFmtId")), fmt.getAttribute("formatCode") ?? ""]));
  const cellXfs = doc.getElementsByTagNameNS("*", "cellXfs")[0];
  Array.from(cellXfs?.getElementsByTagNameNS("*", "xf") ?? []).forEach((xf, index) => {
    const id = Number(xf.getAttribute("numFmtId") ?? 0);
    const unit = numberFormatUnit(id, codes.get(id));
    if (unit) units.set(index, { unit, decimals: numberFormatDecimals(id, codes.get(id)) });
  });
  return units;
}

/** Numeric cells whose style carries a unit, with their zero-based position and saved value. */
function formattedCells(doc: Document, units: Map<number, { unit: string; decimals: number | null }>) {
  if (!units.size) return [];
  return Array.from(doc.getElementsByTagNameNS("*", "c")).flatMap((cell) => {
    const style = units.get(Number(cell.getAttribute("s") ?? -1));
    const type = cell.getAttribute("t");
    const saved = cell.getElementsByTagNameNS("*", "v")[0]?.textContent;
    const match = /^([A-Z]+)(\d+)$/.exec(cell.getAttribute("r") ?? "");
    if (!style || (type && type !== "n") || !saved || !match) return [];
    const col = [...match[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const raw = Number(saved);
    return Number.isFinite(raw) ? [{ row: Number(match[2]) - 1, col, raw, ...style }] : [];
  });
}

/** Worksheet part path → the sheet name people see on the tab, from the workbook and its relationships. */
function sheetNames(parts: Record<string, Uint8Array>) {
  const names = new Map<string, string>();
  if (!parts["xl/workbook.xml"] || !parts["xl/_rels/workbook.xml.rels"]) return names;
  const read = (path: string) => new DOMParser().parseFromString(strFromU8(parts[path]), "application/xml");
  const targets = new Map(Array.from(read("xl/_rels/workbook.xml.rels").getElementsByTagNameNS("*", "Relationship")).map((rel) => [rel.getAttribute("Id") ?? "", (rel.getAttribute("Target") ?? "").replace(/^\/?(xl\/)?/, "xl/")]));
  for (const sheet of Array.from(read("xl/workbook.xml").getElementsByTagNameNS("*", "sheet"))) {
    const id = sheet.getAttribute("r:id") ?? Array.from(sheet.attributes).find((attr) => attr.localName === "id")?.value ?? "";
    const target = targets.get(id);
    if (target) names.set(target, sheet.getAttribute("name") ?? target);
  }
  return names;
}

/** "Sheet 'Monthly Summary': 6 formulas without a saved result (C10, D10, E10…)" per sheet and reason. */
function issueSummary(issues: { sheet: string; cell: string; reason: string }[]) {
  const groups = new Map<string, string[]>();
  for (const issue of issues) {
    const reason = issue.reason === "Formula has no saved result" ? "formula without a saved result" : issue.reason.replace(/^Excel error /, "error ");
    const key = JSON.stringify([issue.sheet, reason.startsWith("error") ? "error" : reason]);
    groups.set(key, [...(groups.get(key) ?? []), issue.cell]);
  }
  return [...groups].map(([key, cells]) => {
    const [sheet, reason] = JSON.parse(key) as [string, string];
    const label = reason === "error" ? `cell${cells.length === 1 ? "" : "s"} with an Excel error such as #DIV/0!` : `${reason}${cells.length === 1 ? "" : "s"}`.replace("formula without a saved results", "formulas without a saved result");
    return `Sheet "${sheet}": ${cells.length} ${label} (${cells.slice(0, 6).join(", ")}${cells.length > 6 ? "…" : ""}) will show as Not provided.`;
  });
}

function parseCsv(file: File, name: string) {
  return new Promise<ReportTable[]>((resolve, reject) => {
    Papa.parse<string[]>(file, {
      skipEmptyLines: false,
      complete: (res) => {
        if (res.errors.length) return reject(new UnsupportedFileError("CSV contains parsing errors", `${res.errors.slice(0, 3).map((error) => `Row ${error.row == null ? "unknown" : error.row + 1}: ${error.message}`).join("; ")}. Fix the CSV and upload again. Nothing has been imported.`));
        try {
          const t = gridToTable(name, res.data);
          resolve(t ? [t] : []);
        } catch (error) {
          reject(error);
        }
      },
      error: () => reject(new UnsupportedFileError("Could not read this CSV file", "Check that it is a plain comma-separated text file.")),
    });
  });
}

// ---------- PowerPoint (.pptx = a zip of XML parts) ----------
const NS = {
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  p: "http://schemas.openxmlformats.org/presentationml/2006/main",
  c: "http://schemas.openxmlformats.org/drawingml/2006/chart",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  rel: "http://schemas.openxmlformats.org/package/2006/relationships",
};

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const all = (el: Document | Element, ns: string, tag: string) => Array.from(el.getElementsByTagNameNS(ns, tag));
const first = (el: Document | Element, ns: string, tag: string) => el.getElementsByTagNameNS(ns, tag)[0];
// Text of a shape/cell: runs joined, paragraphs separated by a space.
const text = (el: Element) => all(el, NS.a, "p").map((p) => all(p, NS.a, "t").map((t) => t.textContent ?? "").join("")).filter(Boolean).join(" ").trim();

// "../charts/chart1.xml" relative to "ppt/slides/slide1.xml" → "ppt/charts/chart1.xml".
function resolvePath(from: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

function rels(files: Record<string, Uint8Array>, part: string): Record<string, string> {
  const relPath = part.replace(/([^/]+)$/, "_rels/$1.rels");
  const raw = files[relPath];
  if (!raw) return {};
  return Object.fromEntries(all(xml(strFromU8(raw)), NS.rel, "Relationship").map((r) => [r.getAttribute("Id") ?? "", resolvePath(part, r.getAttribute("Target") ?? "")]));
}

// Slides in presentation order (presentation.xml), falling back to file-name order.
function slideOrder(files: Record<string, Uint8Array>) {
  const pres = files["ppt/presentation.xml"];
  if (pres) {
    const map = rels(files, "ppt/presentation.xml");
    const ordered = all(xml(strFromU8(pres)), NS.p, "sldId").map((s) => map[s.getAttributeNS(NS.r, "id") ?? ""]).filter((p): p is string => !!p && !!files[p]);
    if (ordered.length) return ordered;
  }
  const num = (p: string) => Number(p.match(/slide(\d+)\.xml$/)?.[1] ?? 0);
  return Object.keys(files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => num(a) - num(b));
}

// A chart's cached data → Category | Series 1 | Series 2 …
function chartTable(doc: Document, name: string): ReportTable | null {
  const series = all(doc, NS.c, "ser");
  if (!series.length) return null;
  const points = (el: Element | undefined) => {
    const out = new Map<number, string>();
    if (el) for (const pt of all(el, NS.c, "pt")) out.set(Number(pt.getAttribute("idx") ?? 0), first(pt, NS.c, "v")?.textContent ?? "");
    return out;
  };
  const cats = points(first(series[0]!, NS.c, "cat") ?? first(series[0]!, NS.c, "xVal"));
  const vals = series.map((s) => points(first(s, NS.c, "val") ?? first(s, NS.c, "yVal")));
  const count = Math.max(cats.size, ...vals.map((v) => v.size), 0);
  if (!count) return null;
  const names = series.map((s, i) => {
    const tx = first(s, NS.c, "tx");
    return (tx && (first(tx, NS.c, "v")?.textContent ?? text(tx))) || `Series ${i + 1}`;
  });
  const grid: unknown[][] = [["Category", ...names]];
  for (let i = 0; i < count; i++) grid.push([cats.get(i) ?? `${i + 1}`, ...vals.map((v) => (v.has(i) && v.get(i) !== "" ? Number(v.get(i)) : null))]);
  return gridToTable(name, grid);
}

async function parsePptx(file: File): Promise<ReportTable[]> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => /^ppt\/(presentation\.xml|_rels\/|slides\/|charts\/chart\d+\.xml$)/.test(f.name) });
  } catch {
    throw new UnsupportedFileError("Could not read this PowerPoint file", "It may be damaged or password-protected. Re-save it as .pptx and try again.");
  }
  const tables: ReportTable[] = [];
  const slideText: unknown[][] = [["Slide", "Title", "Text"]];
  slideOrder(files).forEach((path, si) => {
    const doc = xml(strFromU8(files[path]!));
    const n = si + 1;
    const shapes = all(doc, NS.p, "sp");
    const titleShape = shapes.find((sp) => ["title", "ctrTitle"].includes(first(sp, NS.p, "ph")?.getAttribute("type") ?? ""));
    const title = titleShape ? text(titleShape) : "";
    const label = (what: string, i: number, total: number) => `Slide ${n}${title ? ` · ${title.slice(0, 60)}` : ""}${total > 1 ? ` · ${what} ${i + 1}` : ""}`;

    const tbls = all(doc, NS.a, "tbl");
    tbls.forEach((tbl, i) => {
      const grid = all(tbl, NS.a, "tr").map((tr) => all(tr, NS.a, "tc").map((tc) => text(tc)));
      const t = gridToTable(label("Table", i, tbls.length), grid);
      if (t) tables.push(t);
    });

    const slideRels = rels(files, path);
    const charts = all(doc, NS.c, "chart");
    charts.forEach((ch, i) => {
      const target = slideRels[ch.getAttributeNS(NS.r, "id") ?? ""];
      const raw = target && files[target];
      if (!raw) return;
      const t = chartTable(xml(strFromU8(raw)), `${label("Chart", i, charts.length)}${charts.length > 1 ? "" : " · Chart"}`);
      if (t) tables.push(t);
    });

    const body = shapes.filter((sp) => sp !== titleShape).map(text).filter(Boolean).join(" · ");
    if (title || body) slideText.push([n, title, body]);
  });
  // A deck with no tables or charts still has its slide text, so show that rather than nothing.
  if (!tables.length) {
    const t = gridToTable("Slide text", slideText);
    if (t && t.rows.length) tables.push(t);
  }
  return tables;
}

// ---------- PDF ----------
const MAX_PDF_PAGES = 500;

async function parsePdf(file: File): Promise<ReportTable[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc ||= new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PDF_PAGES) throw new UnsupportedFileError(`This PDF has ${doc.numPages} pages`, `Split it into files of ${MAX_PDF_PAGES} pages or fewer. Nothing has been imported.`);
    const pages: PdfPage[] = [];
    for (let number = 1; number <= doc.numPages; number++) {
      const content = await (await doc.getPage(number)).getTextContent();
      pages.push({ number, items: content.items.flatMap((item) => "str" in item ? [{ str: item.str, x: item.transform[4], y: item.transform[5], w: item.width, h: item.height || Math.abs(item.transform[3]) }] : []) });
    }
    if (!pages.some((page) => page.items.some((item) => item.str.trim()))) throw new UnsupportedFileError("No readable text found in this PDF", "It looks like a scanned or image-only PDF. Text recognition (OCR) is not supported. Export a text-based PDF from the original document and upload that.");
    return pdfToTables(pages);
  } catch (error) {
    if (error instanceof UnsupportedFileError) throw error;
    if ((error as { name?: string })?.name === "PasswordException") throw new UnsupportedFileError("This PDF is password-protected", "Remove the password in your PDF viewer, save a copy and upload that.");
    throw new UnsupportedFileError("Could not read this PDF", "It may be damaged. Re-export it from the original document and try again.");
  } finally {
    void task.destroy();
  }
}
