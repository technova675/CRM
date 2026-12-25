"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button, Field, Select } from "@/components/ui";
import { useCRM } from "@/lib/store";
import { flushCRMChanges, refreshCRMChanges } from "@/lib/crmSync";

type MetaLink = { account: string; connectedAt: string; expiresAt?: string; adAccountId?: string; campaignMap?: Record<string, { adAccountId: string; metaCampaignId: string; name: string }>; lastSyncAt?: string; lastError?: string };
type Status = { configured: boolean; links: Record<string, MetaLink> };
type Account = { id: string; name: string; currency: string };
type MetaCampaign = { id: string; name: string; status: string };

async function call(body: object) {
  const r = await fetch("/api/integrations/meta-ads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? "Meta Ads did not complete the request.");
  return data;
}

export function useMetaAdsStatus() {
  const [status, setStatus] = useState<Status | null>(null), [failed, setFailed] = useState("");
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/integrations/meta-ads", { cache: "no-store" }), data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setStatus(data); setFailed("");
    } catch (e) { setFailed(e instanceof Error && e.message ? e.message : "Could not check the Meta Ads connection."); }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  return { status, failed, reload: load };
}

export function MetaAdsConnect({ initialClientId = "", onSynced }: { initialClientId?: string; onSynced?: (message: string) => void }) {
  const { status, failed, reload } = useMetaAdsStatus();
  const clients = useCRM((s) => s.clients);
  const [chosen, setChosen] = useState(initialClientId);
  if (!status && failed) return <div className="space-y-2"><p role="alert" className="text-sm text-danger">{failed}</p><Button size="sm" onClick={() => void reload()}>Try again</Button></div>;
  if (!status) return <p role="status" className="text-sm text-fg-3">Checking Meta Ads connection…</p>;
  if (!status.configured) return <Warning>Meta Ads sign-in is not set up on the server. Add META_APP_ID, META_APP_SECRET, META_ADS_CONFIG_ID and WORKSPACE_VAULT_KEY.</Warning>;
  if (!clients.length) return <p className="rounded-lg border border-border p-4 text-sm text-fg-2">Each client connects their own Meta ad account. <Link className="text-accent-text underline" href="/clients">Add a client</Link> first, then come back to connect.</p>;
  const clientId = chosen || clients.find((c) => status.links[c.id])?.id || (clients.length === 1 ? clients[0].id : ""), link = status.links[clientId];
  return <div className="space-y-4 rounded-lg border border-border p-4">
    <Field label="Client to connect"><Select value={clientId} onChange={(e) => setChosen(e.target.value)}>
      <option value="">Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.company}{status.links[c.id] ? " (connected)" : ""}</option>)}
    </Select></Field>
    {link ? <Connected key={clientId} clientId={clientId} link={link} reload={reload} onSynced={onSynced} /> : <>
      <p className="text-sm text-fg-2">Sign in with the Facebook account that manages this client’s ad account. Adbibe OS asks to read ad results only, and stores the access encrypted on the server. It cannot change ads or spend money.</p>
      {/* A full page load, not a router link: prefetching this address would start sign-ins nobody asked for. */}
      <Button variant="primary" disabled={!clientId} onClick={() => {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- an API route that redirects to Meta, not a page
        window.location.assign(`/api/integrations/meta-ads/start?clientId=${encodeURIComponent(clientId)}`);
      }}>Connect Meta Ads</Button>
    </>}
  </div>;
}

function Connected({ clientId, link, reload, onSynced }: { clientId: string; link: MetaLink; reload: () => Promise<void>; onSynced?: (message: string) => void }) {
  const campaigns = useCRM((s) => s.campaigns).filter((c) => c.clientId === clientId);
  const [accounts, setAccounts] = useState<Account[] | null>(null), [accountId, setAccountId] = useState(link.adAccountId ?? "");
  const [meta, setMeta] = useState<MetaCampaign[] | null>(null), [own, setOwn] = useState(""), [target, setTarget] = useState(""), [days, setDays] = useState(30);
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [note, setNote] = useState("");
  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label); setError(""); setNote("");
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(""); }
  };
  const loadCampaigns = async (id: string) => {
    setMeta(null); setTarget("");
    const data = await call({ action: "campaigns", clientId, adAccountId: id });
    setMeta(data.campaigns); if (own) setTarget(suggested(own, id)); if (!data.campaigns.length) setNote("No campaigns found in this ad account.");
  };
  const suggested = (campaignId: string, account: string) => { const m = link.campaignMap?.[campaignId]; return m?.adAccountId === account ? m.metaCampaignId : ""; };
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="size-4 text-success" aria-hidden="true" />Connected as <strong>{link.account}</strong></p>
      <Button size="sm" disabled={!!busy} onClick={() => { if (confirm("Disconnect this client's Meta Ads? Synced results stay; new syncs stop.")) void run("disconnect", async () => { await call({ action: "disconnect", clientId }); await reload(); }); }}>Disconnect</Button>
    </div>
    {link.lastError && <Warning>Last problem: {link.lastError} <a className="text-accent-text underline" href={`/api/integrations/meta-ads/start?clientId=${encodeURIComponent(clientId)}`}>Connect again</a></Warning>}
    {link.expiresAt && <p className="text-xs text-fg-3">Access lasts until {new Date(link.expiresAt).toLocaleDateString("en-IN")}, then connect again.</p>}
    <div className="flex flex-wrap items-end gap-3">
      <Button loading={busy === "accounts"} disabled={!!busy} onClick={() => void run("accounts", async () => { const list = (await call({ action: "accounts", clientId })).accounts as Account[]; setAccounts(list); if (!list.length) setNote("No ad accounts were shared. Connect again and select the ad account on Meta's screen."); })}>Load ad accounts</Button>
      {(accounts?.length || accountId) && <Field label="Ad account"><Select value={accountId} disabled={!!busy} onChange={(e) => { const id = e.target.value; setAccountId(id); if (id) void run("campaigns", () => loadCampaigns(id)); }}>
        <option value="">Choose an ad account</option>
        {accountId && !accounts?.some((a) => a.id === accountId) && <option value={accountId}>{accountId}</option>}
        {accounts?.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.id}{a.currency ? `, ${a.currency}` : ""})</option>)}
      </Select></Field>}
      {accountId && <Button loading={busy === "campaigns"} disabled={!!busy} onClick={() => void run("campaigns", () => loadCampaigns(accountId))}>Load Meta campaigns</Button>}
    </div>
    {meta && <div className="space-y-3 border-t border-border pt-4">
      <h4 className="text-sm font-semibold">Sync a campaign</h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Adbibe campaign"><Select value={own} onChange={(e) => { setOwn(e.target.value); setTarget(suggested(e.target.value, accountId)); }}><option value="">Choose a campaign</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Meta campaign"><Select value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Choose a Meta campaign</option>{meta.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status ? ` (${c.status.toLowerCase()})` : ""}</option>)}</Select></Field>
      </div>
      {!campaigns.length && <p className="text-sm text-fg-2">Results are saved against one of this client’s campaigns in Adbibe OS. <a className="text-accent-text underline" href="/campaigns?new=1">Create a campaign</a> first, then come back to sync.</p>}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Days to sync"><Select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}</Select></Field>
        <Button variant="primary" loading={busy === "sync"} disabled={!!busy || !own || !target} onClick={() => void run("sync", async () => {
          await flushCRMChanges();
          const r = await call({ action: "sync", clientId, campaignId: own, adAccountId: accountId, metaCampaignId: target, days });
          await reload(); await refreshCRMChanges();
          const message = r.days ? `Synced ${r.days} days of "${r.campaign}" (${r.start} to ${r.end}).` : `"${r.campaign}" has no activity in Meta Ads from ${r.start} to ${r.end}, so there is nothing to show yet.`;
          setNote(message); onSynced?.(message);
        })}>Sync now</Button>
      </div>
    </div>}
    {link.lastSyncAt && <p className="text-xs text-fg-3">Last synced {new Date(link.lastSyncAt).toLocaleString("en-IN")}</p>}
    {note && <p role="status" className="text-sm text-success">{note}</p>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
  </>;
}

function Warning({ children }: { children: React.ReactNode }) {
  return <p className="flex gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-fg-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" /><span>{children}</span></p>;
}
