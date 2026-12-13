import test from "node:test";
import assert from "node:assert/strict";
import { applyNumberFormats, gridToTable, guessCompany, headerCurrency, isTotalLabel, metricComparisons, metricListLayout, numberFormatUnit } from "../lib/domain/reportFiles.ts";
import { overviewModel, overviewData } from "../lib/domain/marketingOverview.ts";
import { dashboardSheet } from "../lib/domain/workbookDashboard.ts";

test("Excel number formats keep percent and rupee units", () => {
  assert.equal(numberFormatUnit(10), "%");
  assert.equal(numberFormatUnit(164, "0.00%"), "%");
  assert.equal(numberFormatUnit(165, '[$₹-4009]\\ #,##0.00'), "₹");
  assert.equal(numberFormatUnit(166, '"₹"#,##0'), "");
  assert.equal(numberFormatUnit(167, "₹#,##0"), "₹");
  assert.equal(numberFormatUnit(168, "#,##0.00"), "");
  assert.equal(numberFormatUnit(14, "mm-dd-yy"), "");
  const grid = [["CTR", "Cost"], [0.1102, 186000], [0.0256, 999]];
  applyNumberFormats(grid, [{ row: 1, col: 0, raw: 0.1102, unit: "%" }, { row: 1, col: 1, raw: 186000, unit: "₹" }, { row: 2, col: 1, raw: 1, unit: "₹" }]);
  assert.deepEqual(grid, [["CTR", "Cost"], ["11.02%", "₹186000"], [0.0256, 999]]);
});

test("Google Ads summary rows count as totals, campaign names do not", () => {
  for (const label of ["Total", "Grand total", "Total:", "Total: Account", "Total: Search campaigns", "Totals"]) assert.ok(isTotalLabel(label), label);
  for (const label of ["Total Wellness Brand", "Subtotal shop", "GLW - Search - Brand"]) assert.ok(!isTotalLabel(label), label);
});

const summary = gridToTable("Summary", [
  ["Glowleaf Skincare"], ["Monthly Performance Report — November 2026"], [], 
  ["Metric", "October 2026", "November 2026", "Change %"],
  ["Total ad spend (₹)", 412000, 468000, "13.59%"],
  ["Revenue attributed (₹)", 1320000, 1610000, "21.97%"],
  ["ROAS", 3.2, 3.44, "7.5%"],
  ["Leads", 410, 455, "10.98%"],
  ["Followers gained", 1200, 1650, "37.5%"],
]);

test("a one-metric-per-row sheet is compared by period, never summed", () => {
  const layout = metricListLayout(summary.columns, summary.rows);
  assert.deepEqual(layout, { label: 0, periods: [1, 2] });
  const items = metricComparisons(summary.rows, layout);
  assert.equal(items[0].unit, "₹");
  assert.equal(items[0].current, 468000);
  assert.equal(items[0].previous, 412000);
  assert.ok(Math.abs(items[0].change - 13.592) < 0.01);
  const sheet = dashboardSheet(summary);
  assert.equal(sheet.metrics.length, 0);
  assert.deepEqual(sheet.comparison.periods, ["October 2026", "November 2026"]);
  const campaigns = gridToTable("Campaigns", [["Campaign", "Spend", "Leads"], ["GLW | Brand", 10, 1], ["GLW | Brand", 12, 2], ["GLW | Leads", 5, 3]]);
  assert.equal(metricListLayout(campaigns.columns, campaigns.rows), null);
  const channels = gridToTable("Channels", [["Channel", "Spend", "Leads"], ["Meta Ads", 10, 1], ["Google Ads", 12, 2], ["Email", 5, 3]]);
  assert.equal(metricListLayout(channels.columns, channels.rows), null);
});

test("company is suggested from the title cell or file name, never from a report title", () => {
  assert.equal(guessCompany("anything.xlsx", [summary]), "Glowleaf Skincare");
  assert.equal(guessCompany("UrbanBrew Coffee - November 2026 Report.pdf", []), "UrbanBrew Coffee");
  assert.equal(guessCompany("Meta-Ads-Glowleaf-Nov-2026.csv", []), "");
  assert.equal(guessCompany("Monthly Report - Glowleaf.xlsx", []), "");
  assert.equal(guessCompany("Google Ads - Campaign Report.csv", []), "");
});

test("Meta Results: reach rows are not conversions and purchase value is revenue", () => {
  const meta = gridToTable("Meta", [
    ["Day", "Campaign name", "Amount spent (INR)", "Impressions", "Link clicks", "Results", "Result indicator", "Purchases conversion value"],
    ["2026-11-01", "Sales", "1000", "10000", "200", "20", "actions:offsite_conversion.fb_pixel_purchase", "5000"],
    ["2026-11-01", "Awareness", "500", "9000", "100", "19365", "reach", "Not provided"],
    ["2026-11-02", "Sales", "1000", "10000", "200", "10", "actions:offsite_conversion.fb_pixel_purchase", "2500"],
  ]);
  const model = overviewModel(meta);
  assert.equal(model.currency, "₹");
  const { totals } = overviewData(model, { campaigns: null, from: null, to: null });
  assert.equal(totals.conversions, 30);
  assert.equal(totals.revenue, 7500);
  assert.equal(totals.roas, 3);
  assert.equal(headerCurrency(["Campaign", "Cost", "Currency code"], [["A", 1, "INR"], ["B", 2, "INR"]]), "₹");
});

test("the timeline is the date column with the most distinct days", () => {
  const t = gridToTable("Meta", [["Reporting starts", "Day", "Campaign name", "Amount spent (INR)", "Link clicks"], ["2026-11-01", "2026-11-01", "A", "10", "1"], ["2026-11-01", "2026-11-02", "A", "12", "2"], ["2026-11-01", "2026-11-03", "A", "9", "3"]]);
  assert.equal(dashboardSheet(t).date, 1);
  assert.deepEqual(overviewModel(t).bounds, { min: "2026-11-01", max: "2026-11-03" });
});

test("percent cells keep the decimals their format shows; per-unit columns are averaged", async () => {
  const { numberFormatDecimals, formatWithUnit, defaultAggregation } = await import("../lib/domain/reportFiles.ts");
  assert.equal(numberFormatDecimals(164, "0.00%"), 2);
  assert.equal(numberFormatDecimals(10), 2);
  assert.equal(numberFormatDecimals(9), 0);
  assert.equal(formatWithUnit(0.110209424084, "%", 2), "11.02%");
  assert.equal(formatWithUnit(0.1359, "%", null), "13.59%");
  assert.equal(defaultAggregation("Cost / conv.", ""), "average");
  assert.equal(defaultAggregation("Conversions", ""), "sum");
});
