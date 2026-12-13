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
    summary: "Meta releases campaign results only through its official Marketing API, after the ad account owner grants access. An ad account ID alone is not enough.",
    approval: "Same day for ad accounts in your own Business Manager. Client-owned accounts need Meta App Review and Business Verification first, which can take days to weeks.",
    needs: ["Admin access to the Meta Business Manager that owns the ad account", "A Meta developer app with the ads_read permission", "A system user access token that can read the ad account"],
    steps: [
      { text: "Create a Business type app and add the Marketing API product.", link: { label: "Meta for Developers: My Apps", href: "https://developers.facebook.com/apps" } },
      { text: "In Business Settings, go to Users → System users, add a system user, and assign it the ad account with View performance access." , link: { label: "Meta Business Settings", href: "https://business.facebook.com/settings" } },
      { text: "Click Generate new token for the system user, choose your app, and tick ads_read. Copy the token." },
      { text: "Find the ad account ID in Ads Manager (top-left account menu). It looks like act_1234567890." },
      { text: "To let clients connect their own accounts with a Facebook login, submit the app for App Review for ads_read and complete Business Verification." },
    ],
    paste: [
      { label: "Ad account ID", example: "act_1234567890" },
      { label: "System user access token", example: "EAAG…", note: "Kept on the server only, never shown again after saving." },
    ],
    csv: ["Open Ads Manager → Reports (or the Campaigns table) and set the date range.", "Breakdown → By time → Day.", "Add columns: Amount spent, Impressions, Reach, Clicks, Leads, Purchases, Purchases conversion value.", "Export → .csv.", CSV_IMPORT, CSV_HEADERS],
    live: false,
  },
  "Google Ads": {
    summary: "Google Ads data is available through the official Google Ads API. It needs a developer token from a Manager (MCC) account plus OAuth consent from the account owner.",
    approval: "The developer token starts in test mode. Google reviews Basic access applications, which usually takes a few business days.",
    needs: ["A Google Ads Manager (MCC) account", "A Google Ads API developer token with Basic access", "An OAuth client in Google Cloud with the Google Ads API enabled", "The customer ID of each ad account"],
    steps: [
      { text: "Create or sign in to a Manager (MCC) account and link the client ad accounts to it.", link: { label: "Google Ads Manager accounts", href: "https://ads.google.com/home/tools/manager-accounts/" } },
      { text: "In the Manager account, open Tools → API Center, copy the developer token and apply for Basic access." },
      { text: "In Google Cloud Console, enable the Google Ads API for your project and use your existing OAuth client.", link: { label: "Google Cloud Console", href: "https://console.cloud.google.com/apis/library/googleads.googleapis.com" } },
      { text: "Find the customer ID at the top of Google Ads. It looks like 123-456-7890." },
      { text: "When live sync is ready, the account owner clicks Connect with Google to approve read access." },
    ],
    paste: [
      { label: "Customer ID", example: "123-456-7890" },
      { label: "Manager (MCC) ID, if the account is managed", example: "987-654-3210" },
    ],
    csv: ["Open Google Ads → Campaigns and set the date range.", "Segment → Time → Day.", "Make sure Cost, Impressions, Clicks, Conversions and Conv. value are shown.", "Download → .csv.", CSV_IMPORT, CSV_HEADERS],
    live: false,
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
