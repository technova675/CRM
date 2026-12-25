"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { Button, Field, Input, Select } from "@/components/ui";
import { useCRM } from "@/lib/store";
import { flushCRMChanges, refreshCRMChanges } from "@/lib/crmSync";

type Link = { account: string; connectedAt: string; customerId?: string; loginCustomerId?: string; campaignMap?: Record<string, { customerId: string; googleCampaignId: string; name: string }>; lastSyncAt?: string; lastError?: string };
type Status = { configured: boolean; link: Link | null };
type GoogleCampaign = { id: string; name: string; status: string; channel: string };

async function call(body: object) {
  const r = await fetch("/api/integrations/google-ads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? "Google Ads did not complete the request.");
  return data;
}

export function useGoogleAdsStatus() {
  const [status, setStatus] = useState<Status | null>(null), [failed, setFailed] = useState("");
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/integrations/google-ads", { cache: "no-store" }), data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setStatus(data); setFailed("");
    } catch (e) { setFailed(e instanceof Error && e.message ? e.message : "Could not check the Google Ads connection."); }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  return { status, failed, reload: load };
}

export function GoogleAdsConnect({ onSynced }: { onSynced?: (message: string) => void }) {
  const { status, failed, reload } = useGoogleAdsStatus();
  const campaigns = useCRM((s) => s.campaigns), clients = useCRM((s) => s.clients);
  const [customerId, setCustomerId] = useState<string | null>(null), [loginId, setLoginId] = useState<string | null>(null), [accounts, setAccounts] = useState<string[] | null>(null);
  const [google, setGoogle] = useState<{ account: { name: string; currency: string }; campaigns: GoogleCampaign[] } | null>(null);
  const [adbibeCampaign, setAdbibeCampaign] = useState(""), [googleCampaign, setGoogleCampaign] = useState(""), [days, setDays] = useState(30);
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [note, setNote] = useState("");
  const link = status?.link;
  const savedCustomer = link?.customerId ?? "", customerValue = customerId ?? savedCustomer, loginValue = loginId ?? link?.loginCustomerId ?? "";

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label); setError(""); setNote("");
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(""); }
  };

  if (!status && failed) return <div className="space-y-2"><p role="alert" className="text-sm text-danger">{failed}</p><Button size="sm" onClick={() => void reload()}>Try again</Button></div>;
  if (!status) return <p role="status" className="text-sm text-fg-3">Checking Google Ads connection…</p>;
  if (!status.configured) return <Banner tone="warn">Google Ads sign-in is not set up on the server. Add GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET and WORKSPACE_VAULT_KEY.</Banner>;

  if (!link) return <div className="space-y-3 rounded-lg border border-border p-4">
    <p className="text-sm text-fg-2">Sign in with the Google account that can open your Google Ads account. Adbibe OS asks only for Google Ads access and stores the sign-in encrypted on the server.</p>
    {/* A full page load, not a router link: prefetching this address would start sign-ins nobody asked for. */}
    <Button variant="primary" onClick={() => {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- an API route that redirects to Google, not a page
      window.location.assign("/api/integrations/google-ads/start");
    }}>Connect with Google</Button>
  </div>;

  const mapped = adbibeCampaign ? link.campaignMap?.[adbibeCampaign] : undefined;
  return <div className="space-y-4 rounded-lg border border-border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="size-4 text-success" aria-hidden="true" />Connected as <strong>{link.account}</strong></p>
      <Button size="sm" disabled={!!busy} onClick={() => { if (confirm("Disconnect Google Ads? Synced results stay; new syncs stop.")) void run("disconnect", async () => { await call({ action: "disconnect" }); setGoogle(null); setAccounts(null); setCustomerId(null); setLoginId(null); setAdbibeCampaign(""); setGoogleCampaign(""); await reload(); }); }}>Disconnect</Button>
    </div>
    {link.lastError && <Banner tone="warn">Last sync problem: {link.lastError}</Banner>}

    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Field label="Customer ID"><Input value={customerValue} onChange={(e) => setCustomerId(e.target.value)} placeholder="123-456-7890" inputMode="numeric" /></Field>
      <Field label="Manager (MCC) ID, if managed"><Input value={loginValue} onChange={(e) => setLoginId(e.target.value)} placeholder="Optional" inputMode="numeric" /></Field>
      <Button loading={busy === "account"} disabled={!!busy || !customerValue.trim()} onClick={() => void run("account", async () => { await call({ action: "account", customerId: customerValue, loginCustomerId: loginValue }); await reload(); setCustomerId(null); setLoginId(null); setGoogle(null); setGoogleCampaign(""); setAdbibeCampaign(""); setNote("Ad account saved. Now load its campaigns."); })}>Save</Button>
    </div>
    <div className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
      <Button size="sm" loading={busy === "customers"} disabled={!!busy} onClick={() => void run("customers", async () => { setAccounts((await call({ action: "customers" })).customers); })}>Find my ad accounts</Button>
      {accounts?.map((id) => <Button key={id} size="sm" variant="ghost" onClick={() => setCustomerId(id)}>{id}</Button>)}
      {accounts && <span>{accounts.length ? "Choose one, then Save. Accounts inside a manager account are not listed; type their ID." : "This Google user cannot open any Google Ads account."}</span>}
    </div>

    {savedCustomer && <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Sync a campaign</h4>
        <Button size="sm" icon={<RefreshCw className="size-3.5" />} loading={busy === "campaigns"} disabled={!!busy} onClick={() => void run("campaigns", async () => { const data = await call({ action: "campaigns", customerId: savedCustomer }); setGoogle(data); if (!data.campaigns.length) setNote("No campaigns found in this ad account."); })}>Load Google Ads campaigns</Button>
      </div>
      {google && <p className="text-xs text-fg-3">{google.account.name || savedCustomer} · {google.account.currency || "currency unknown"} · {google.campaigns.length} campaigns</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Adbibe campaign"><Select value={adbibeCampaign} onChange={(e) => { setAdbibeCampaign(e.target.value); setGoogleCampaign(link.campaignMap?.[e.target.value]?.googleCampaignId ?? ""); }}>
          <option value="">Choose a campaign</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}{clients.find((cl) => cl.id === c.clientId) ? ` · ${clients.find((cl) => cl.id === c.clientId)!.company}` : ""}</option>)}
        </Select></Field>
        <Field label="Google Ads campaign"><Select value={googleCampaign} onChange={(e) => setGoogleCampaign(e.target.value)} disabled={!google && !mapped}>
          <option value="">{google || mapped ? "Choose a Google Ads campaign" : "Load campaigns first"}</option>
          {mapped && !google && <option value={mapped.googleCampaignId}>{mapped.name}</option>}
          {google?.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.status.toLowerCase()})</option>)}
        </Select></Field>
      </div>
      {!campaigns.length && <p className="text-sm text-fg-2">Results are saved against a campaign in Adbibe OS. <a className="text-accent-text underline" href="/campaigns?new=1">Create a campaign</a> first, then come back to sync.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Days to sync"><Select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}</Select></Field>
        <Button variant="primary" loading={busy === "sync"} disabled={!!busy || !adbibeCampaign || !googleCampaign} onClick={() => void run("sync", async () => {
          await flushCRMChanges();
          const r = await call({ action: "sync", campaignId: adbibeCampaign, customerId: savedCustomer, googleCampaignId: googleCampaign, days });
          await reload(); await refreshCRMChanges();
          const message = r.days ? `Synced ${r.days} days of "${r.campaign}" (${r.start} to ${r.end}).` : `"${r.campaign}" has no activity in Google Ads from ${r.start} to ${r.end}, so there is nothing to show yet.`;
          setNote(message); onSynced?.(message);
        })}>Sync now</Button>
      </div>
      {link.lastSyncAt && <p className="text-xs text-fg-3">Last synced {new Date(link.lastSyncAt).toLocaleString("en-IN")}</p>}
    </div>}
    {note && <p role="status" className="text-sm text-success">{note}</p>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
  </div>;
}

function Banner({ tone, children }: { tone: "warn"; children: React.ReactNode }) {
  return <p className={tone === "warn" ? "flex gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-fg-2" : ""}><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" /><span>{children}</span></p>;
}
