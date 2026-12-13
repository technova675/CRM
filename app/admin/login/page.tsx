"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { GoogleMark } from "@/components/auth/GoogleMark";
import { notifyAuthChange } from "@/components/auth/notify";

// Separate sign-in for platform admins. It uses the same secure account sign-in, then checks that the
// account is on the admin list; anyone else is signed straight back out.
export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const post = (body: unknown) => fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await post({ action: "signin", email: email.trim(), password });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not sign in.");
      setPassword("");
      const check = await fetch("/api/platform/users", { cache: "no-store" });
      if (check.status === 403) {
        await post({ action: "signout" });
        notifyAuthChange();
        throw new Error("This account is not an admin. Use the normal sign-in page instead.");
      }
      if (!check.ok) throw new Error("Signed in, but the admin list could not be loaded. Please retry.");
      notifyAuthChange();
      router.replace("/admin");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not connect. Check your internet connection and retry."); }
    finally { setBusy(false); }
  }

  async function google() {
    setBusy(true); setError("");
    try {
      const response = await post({ action: "google", next: "/admin" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Google sign-in could not start.");
      window.location.assign(data.url);
    } catch (err) { setError(err instanceof Error ? err.message : "Google sign-in could not start."); setBusy(false); }
  }

  return <main className="grid min-h-dvh place-items-center bg-[#0b0f1a] px-6 py-12 text-white">
    <div className="w-full max-w-sm">
      <div className="mb-8 flex items-center gap-3">
        <Image src="/logo.png" alt="" width={40} height={40} priority className="size-10 rounded-xl" />
        <div><p className="text-lg font-semibold leading-tight">Adbibe OS</p><p className="inline-flex items-center gap-1 text-xs font-medium tracking-wide text-amber-300"><ShieldCheck className="size-3.5" aria-hidden="true" />ADMIN CONSOLE</p></div>
      </div>
      <div className="rounded-2xl border border-white/10 bg-white/[.04] p-6">
        <h1 className="text-2xl font-semibold tracking-tight">Admin sign in</h1>
        <p className="mt-1 text-sm text-slate-400">For Adbibe administrators only. Every attempt is checked against the admin list.</p>
        {error && <p role="alert" className="mt-4 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
        <form onSubmit={submit} className="mt-5 space-y-3">
          <label className="block text-sm font-medium text-slate-200">Admin email
            <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 h-11 border-white/15! bg-white/5! text-white!" />
          </label>
          <label className="block text-sm font-medium text-slate-200">Password
            <span className="relative mt-1.5 block">
              <Input type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 border-white/15! bg-white/5! pr-11 text-white!" />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-400 hover:text-white">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </span>
          </label>
          <Button type="submit" variant="primary" className="h-11 w-full" loading={busy}>Sign in to admin</Button>
        </form>
        {process.env.NEXT_PUBLIC_GOOGLE_OAUTH === "true" && <>
          <div className="my-4 flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-white/10" />or<span className="h-px flex-1 bg-white/10" /></div>
          <Button className="min-h-11 w-full border-white/15! bg-white! text-slate-900! hover:bg-slate-100!" disabled={busy} onClick={() => void google()}><GoogleMark />Continue with Google</Button>
        </>}
      </div>
      <p className="mt-6 text-center text-xs text-slate-500">Not an admin? <a href="/login" className="text-slate-300 underline hover:text-white">Go to the normal sign-in</a></p>
    </div>
  </main>;
}
