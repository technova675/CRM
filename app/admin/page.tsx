"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ChevronDown, LogOut, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { notifyAuthChange } from "@/components/auth/notify";
import { ALWAYS_ON, TOOLS, TOOL_KEYS } from "@/lib/domain/toolAccess";
import { cn } from "@/lib/utils";

type User = { id: string; email: string; createdAt: string | null; lastSignInAt: string | null; confirmed: boolean; provider: string; staff: boolean; admin: boolean; tools: string[] | "all"; custom: boolean };
type Filter = "all" | "waiting" | "limited" | "full";
const GROUPS = [...new Set(TOOLS.map((tool) => tool.group))];
const date = (value: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "Never";
const isWaiting = (user: User) => Array.isArray(user.tools) && user.tools.every((key) => ALWAYS_ON.includes(key));

function accessBadge(user: User) {
  if (user.admin) return <Badge tone="warning">Admin · every tool</Badge>;
  if (user.staff) return <Badge>Staff login</Badge>;
  if (user.tools === "all") return <Badge tone="success">Full access</Badge>;
  if (isWaiting(user)) return <Badge tone="info">Dashboard only</Badge>;
  return <Badge tone="accent">{user.tools.length - ALWAYS_ON.length} of {TOOL_KEYS.length - ALWAYS_ON.length} tools</Badge>;
}

export default function AdminPage() {
  const router = useRouter();
  const [state, setState] = useState<{ me: { email: string }; users: User[] } | null>(null);
  const [problem, setProblem] = useState<"" | "not_admin" | "error">("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/platform/users", { cache: "no-store" });
    if (response.status === 401) { router.replace("/admin/login"); return; }
    if (response.status === 403) { setProblem("not_admin"); return; }
    if (!response.ok) { setProblem("error"); return; }
    setProblem(""); setState(await response.json());
  }, [router]);
  useEffect(() => { void Promise.resolve().then(load).catch(() => setProblem("error")); }, [load]);

  const signOut = async () => {
    await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signout" }) });
    notifyAuthChange();
    window.location.replace("/admin/login");
  };

  const users = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (state?.users ?? []).filter((user) => (!q || user.email.toLowerCase().includes(q)) && (
      filter === "all" || (filter === "waiting" && !user.admin && !user.staff && isWaiting(user)) ||
      (filter === "full" && (user.admin || user.tools === "all")) || (filter === "limited" && !user.admin && !user.staff && Array.isArray(user.tools) && !isWaiting(user))));
  }, [state, query, filter]);
  const waiting = (state?.users ?? []).filter((user) => !user.admin && !user.staff && isWaiting(user)).length;

  if (problem === "not_admin") return <Shell email="" onSignOut={signOut}><div className="rounded-2xl border border-white/10 bg-white/[.04] p-6"><h1 className="text-xl font-semibold">This account is not an admin</h1><p className="mt-2 text-sm text-slate-400">Only the email addresses on the admin list can open the admin console.</p><div className="mt-4 flex gap-2"><Button variant="primary" onClick={() => void signOut()}>Sign in with another account</Button><Button href="/dashboard">Go to my dashboard</Button></div></div></Shell>;
  if (problem === "error") return <Shell email="" onSignOut={signOut}><div className="rounded-2xl border border-white/10 bg-white/[.04] p-6"><p role="alert">The account list could not be loaded.</p><Button className="mt-4" onClick={() => void load()}>Retry</Button></div></Shell>;
  if (!state) return <Shell email="" onSignOut={signOut}><p role="status" className="text-sm text-slate-400">Loading accounts…</p></Shell>;

  return <Shell email={state.me.email} onSignOut={signOut}>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight">Tool access</h1><p className="mt-1 text-sm text-slate-400">Choose which tools each account can use. Dashboard is always on and shows only the tools an account has. Changes apply within about 20 seconds.</p></div>
      <Button icon={<RefreshCw className="size-4" />} onClick={() => void load()}>Refresh</Button>
    </div>
    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[["Accounts", state.users.length], ["Waiting for access", waiting], ["Full access", state.users.filter((u) => u.admin || u.tools === "all").length], ["Limited", state.users.filter((u) => !u.admin && !u.staff && Array.isArray(u.tools) && !isWaiting(u)).length]].map(([label, value]) =>
        <div key={label} className="rounded-xl border border-white/10 bg-white/[.04] p-4"><p className="text-xs text-slate-400">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>)}
    </div>
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <label className="relative min-w-60 flex-1"><span className="sr-only">Search accounts</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by email" className="h-10 w-full rounded-lg border border-white/15 bg-white/5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none" /></label>
      <div role="group" aria-label="Filter accounts" className="inline-flex rounded-lg border border-white/15 p-0.5 text-sm">
        {([["all", "All"], ["waiting", `Waiting (${waiting})`], ["limited", "Limited"], ["full", "Full access"]] as [Filter, string][]).map(([value, label]) =>
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={cn("h-9 rounded-md px-3", filter === value ? "bg-indigo-500 text-white" : "text-slate-300 hover:text-white")}>{label}</button>)}
      </div>
    </div>
    <ul className="mt-4 space-y-2">
      {users.map((user) => <li key={user.id} className="rounded-xl border border-white/10 bg-white/[.03]">
        <button type="button" aria-expanded={open === user.id} onClick={() => setOpen(open === user.id ? "" : user.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-left">
          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{user.email || "(no email)"}</span>
            <span className="block text-xs text-slate-400">Joined {date(user.createdAt)} · Last sign-in {date(user.lastSignInAt)} · {user.provider === "google" ? "Google" : "Email"}{!user.confirmed && " · email not confirmed"}</span></span>
          {accessBadge(user)}
          <ChevronDown className={cn("size-4 text-slate-400 transition", open === user.id && "rotate-180")} aria-hidden="true" />
        </button>
        {open === user.id && <AccessEditor user={user} onSaved={(tools) => setState((s) => s && { ...s, users: s.users.map((u) => u.id === user.id ? { ...u, tools, custom: true } : u) })} />}
      </li>)}
      {!users.length && <li className="rounded-xl border border-dashed border-white/15 p-8 text-center text-sm text-slate-400">No accounts match.</li>}
    </ul>
  </Shell>;
}

function AccessEditor({ user, onSaved }: { user: User; onSaved: (tools: string[] | "all") => void }) {
  const initial = user.tools === "all" ? TOOL_KEYS : user.tools;
  const [picked, setPicked] = useState(() => new Set(initial));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const locked = user.admin || user.staff;
  const dirty = picked.size !== initial.length || initial.some((key) => !picked.has(key));

  const save = async (tools: string[] | "all") => {
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/platform/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: user.id, tools }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save.");
      onSaved(result.tools);
      setPicked(new Set(result.tools === "all" ? TOOL_KEYS : result.tools));
      setMessage("Saved. The account sees the change within about 20 seconds.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save."); }
    finally { setSaving(false); }
  };
  const toggle = (key: string) => setPicked((set) => { const next = new Set(set); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const setGroup = (group: string, on: boolean) => setPicked((set) => { const next = new Set(set); for (const tool of TOOLS) if (tool.group === group && !ALWAYS_ON.includes(tool.key)) { if (on) next.add(tool.key); else next.delete(tool.key); } return next; });

  if (locked) return <p className="border-t border-white/10 px-4 py-3 text-sm text-slate-400">{user.admin ? "Admins always have every tool. Remove the email from the admin list to limit it." : "Staff logins are managed by their workspace owner in Team."}</p>;

  return <div className="border-t border-white/10 px-4 py-4">
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {GROUPS.map((group) => {
        const tools = TOOLS.filter((tool) => tool.group === group);
        const editable = tools.filter((tool) => !ALWAYS_ON.includes(tool.key));
        const all = editable.length > 0 && editable.every((tool) => picked.has(tool.key));
        return <fieldset key={group} className="rounded-lg border border-white/10 p-3">
          <legend className="flex w-full items-center justify-between gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{group}
            {editable.length > 0 && <button type="button" onClick={() => setGroup(group, !all)} className="text-[11px] font-medium normal-case tracking-normal text-indigo-300 hover:underline">{all ? "Clear section" : "Select all in section"}</button>}</legend>
          <div className="mt-1 space-y-1">{tools.map((tool) => {
            const always = ALWAYS_ON.includes(tool.key);
            return <label key={tool.key} className={cn("flex min-h-9 items-center gap-2.5 rounded-md px-1.5 text-sm", !always && "cursor-pointer hover:bg-white/5")}>
              <input type="checkbox" className="size-4 accent-indigo-500" checked={always || picked.has(tool.key)} disabled={always || saving} onChange={() => toggle(tool.key)} />
              <span className={always ? "text-slate-400" : ""}>{tool.label}</span>{always && <span className="text-[11px] text-slate-500">always on</span>}
            </label>;
          })}</div>
        </fieldset>;
      })}
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button variant="primary" loading={saving} disabled={!dirty} onClick={() => void save([...picked])}>Save access</Button>
      <Button disabled={saving} onClick={() => void save("all")}>Give every tool</Button>
      <Button disabled={saving} onClick={() => void save([...ALWAYS_ON])}>Dashboard only</Button>
      {message && <p role="status" className="text-sm text-slate-300">{message}</p>}
    </div>
  </div>;
}

function Shell({ email, onSignOut, children }: { email: string; onSignOut: () => void; children: React.ReactNode }) {
  return <div className="min-h-dvh bg-[#0b0f1a] text-white">
    <header className="border-b border-white/10">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-4">
        <div className="flex items-center gap-3"><Image src="/logo.png" alt="" width={32} height={32} className="size-8 rounded-lg" /><div><p className="font-semibold leading-tight">Adbibe OS</p><p className="inline-flex items-center gap-1 text-[11px] font-medium tracking-wide text-amber-300"><ShieldCheck className="size-3" aria-hidden="true" />ADMIN CONSOLE</p></div></div>
        <div className="flex items-center gap-3 text-sm">{email && <span className="hidden text-slate-400 sm:inline">{email}</span>}<button type="button" onClick={onSignOut} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-slate-200 hover:bg-white/5"><LogOut className="size-4" aria-hidden="true" />Sign out</button></div>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
  </div>;
}
