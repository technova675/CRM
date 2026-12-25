/** What an agency needs to connect each ad platform, shown in the Performance setup guide. Official APIs only. */
export type PlatformSetup = {
  summary: string;
  approval: string;
  needs: string[];
  steps: { text: string; link?: { label: string; href: string } }[];
  paste: { label: string; example: string; note?: string }[];
  csv: string[];
  live: boolean;
};

const CSV_IMPORT = "In Adbibe OS: create the campaign under Campaigns, then on Performance choose Import platform CSV, pick the campaign and this platform, and upload the file.";
const CSV_HEADERS = "If a column is not recognised, rename the headers to: date, spend, impressions, reach, clicks, leads, conversions, revenue.";

export const PLATFORM_SETUP: Record<string, PlatformSetup> = {
  "Meta Ads": {
    summary: "Meta Ads data comes from the official Marketing API after someone who manages the ad account approves read access. Each client has their own connection.",
    approval: "People with a role on the Meta app can connect now. Everyone else can connect after Meta approves the app through Business Verification and App Review for ads_read.",
    needs: ["A Facebook account with full control of the business portfolio that holds the ad account", "An ad account in INR", "A campaign in Adbibe OS to save the results against"],
    steps: [
      { text: "Choose the client above and click Connect Meta Ads." },
      { text: "On Meta's screen, select the client's business and ad account, and approve every permission listed." },
      { text: "Back here, load the ad accounts, choose one, then match a Meta campaign to an Adbibe campaign and click Sync now." },
      { text: "The client can end access at any time in Business settings, under Integrations, Connected apps.", link: { label: "Meta Business Settings", href: "https://business.facebook.com/settings" } },
    ],
    paste: [],
    csv: ["Open Ads Manager → Reports (or the Campaigns table) and set the date range.", "Breakdown → By time → Day.", "Add columns: Amount spent, Impressions, Reach, Clicks, Leads, Purchases, Purchases conversion value.", "Export → .csv.", CSV_IMPORT, CSV_HEADERS],
    live: true,
  },
  "Google Ads": {
    summary: "Google Ads data is available through the official Google Ads API. It needs a Google Cloud project with Google Ads API access plus OAuth consent from a user of the ad account.",
    approval: "New Google Cloud projects can only read test accounts. Apply for Explorer access to read real accounts; Google automates most of these reviews.",
    needs: ["A Google Cloud project with the Google Ads API enabled and Explorer access or higher", "An OAuth client in that same project", "The customer ID of each ad account"],
    steps: [
      { text: "Optional, for agencies with several ad accounts: create a Manager (MCC) account and link the client accounts to it.", link: { label: "Google Ads Manager accounts", href: "https://ads.google.com/home/tools/manager-accounts/" } },
      { text: "In Google Cloud Console, enable the Google Ads API for your project and use your existing OAuth client.", link: { label: "Google Cloud Console", href: "https://console.cloud.google.com/apis/library/googleads.googleapis.com" } },
      { text: "On the Google Ads API Overview page, open Upgrade access level and apply for Explorer access.", link: { label: "Google Ads API Overview", href: "https://console.cloud.google.com/google/ads-apis/overview" } },
      { text: "Find the customer ID at the top of Google Ads. It looks like 123-456-7890." },
      { text: "Click Connect with Google above, sign in with a Google user that can open the ad account, enter the customer ID, then load campaigns and sync." },
    ],
    paste: [
      { label: "Customer ID", example: "123-456-7890" },
      { label: "Manager (MCC) ID, if the account is managed", example: "987-654-3210" },
    ],
    csv: ["Open Google Ads → Campaigns and set the date range.", "Segment → Time → Day.", "Make sure Cost, Impressions, Clicks, Conversions and Conv. value are shown.", "Download → .csv.", CSV_IMPORT, CSV_HEADERS],
    live: true,
  },
  "LinkedIn Ads": {
    summary: "LinkedIn campaign results come from the official LinkedIn Advertising API. Access must be approved by LinkedIn before any account can connect.",
    approval: "LinkedIn reviews Advertising API access requests. Approval can take several weeks.",
    needs: ["A LinkedIn developer app linked to your company page", "Approved access to the Advertising API (r_ads_reporting)", "The ad account ID from Campaign Manager"],
    steps: [
      { text: "Create an app and verify it with your LinkedIn company page.", link: { label: "LinkedIn Developers: My apps", href: "https://www.linkedin.com/developers/apps" } },
      { text: "On the Products tab, request access to the Advertising API and complete the form." },
      { text: "Find the account ID in Campaign Manager next to the account name. It is a number like 512345678." },
      { text: "After approval, the account owner clicks Connect with LinkedIn to approve reporting access." },
    ],
    paste: [{ label: "Ad account ID", example: "512345678" }],
    csv: ["Open Campaign Manager → Analyze and set the date range.", "Choose Time breakdown → Daily.", "Export → Campaign performance → .csv.", CSV_IMPORT, CSV_HEADERS],
    live: false,
  },
  "ChatGPT Ads": {
    summary: "ChatGPT ads has an official Advertiser API with daily reporting. Each API key belongs to one ad account, so every client creates their own key.",
    approval: "No review needed. A key works as soon as it is created.",
    needs: ["Access to ChatGPT Ads Manager for the ad account", "An Advertiser API key created in Ads Manager settings"],
    steps: [
      { text: "Sign in to ChatGPT Ads Manager and open Settings.", link: { label: "ChatGPT Ads Manager settings", href: "https://ads.openai.com/settings" } },
      { text: "Create an Advertiser API key for this ad account and copy it. A normal OpenAI platform key will not work." },
      { text: "Repeat for each client ad account: one key covers one account." },
    ],
    paste: [{ label: "Advertiser API key", example: "Copied from Ads Manager → Settings", note: "Kept on the server only, never shown again after saving." }],
    csv: ["Open ChatGPT Ads Manager reporting and set the date range with a daily breakdown.", "Download the report if your account offers an export, or copy the daily rows.", CSV_IMPORT, CSV_HEADERS],
    live: false,
  },
  Programmatic: {
    summary: "Programmatic buys run through a DSP (for example Display & Video 360 or The Trade Desk). Each DSP has its own reporting export.",
    approval: "Depends on the DSP. Most provide scheduled CSV reports without extra approval.",
    needs: ["Reporting access in the DSP account", "A daily report with spend, impressions, clicks and conversions"],
    steps: [{ text: "In your DSP, create a report with a Day dimension and the metrics above." }, { text: "Schedule it daily, or download it whenever you need fresh numbers." }],
    paste: [],
    csv: ["Export the DSP report as .csv with one row per day.", CSV_IMPORT, CSV_HEADERS],
    live: false,
  },
  "Retail Media": {
    summary: "Retail media networks (Amazon Ads, Flipkart Ads, Blinkit and others) each have their own console and reports.",
    approval: "Depends on the network. Console exports need no approval.",
    needs: ["Access to the retail media console for the brand", "A daily campaign report"],
    steps: [{ text: "In the retail media console, open campaign reports and choose a daily breakdown." }, { text: "Include spend, impressions, clicks, orders (conversions) and sales (revenue)." }],
    paste: [],
    csv: ["Download the report as .csv.", CSV_IMPORT, CSV_HEADERS],
    live: false,
  },
};
