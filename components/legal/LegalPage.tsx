import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export const LEGAL_CONTACT = "hello@adbibe.com";
export const LEGAL_UPDATED = "25 December 2026";

// Public, signed-out pages (privacy policy, terms). They render outside the app shell so anyone,
// including Google's OAuth reviewers, can read them without an account.
export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return <div className="min-h-dvh bg-bg text-fg">
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
        <Link href="/login" className="flex items-center gap-2 font-semibold"><Image src="/logo.png" alt="" width={28} height={28} className="rounded-md" />Adbibe OS</Link>
        <nav className="flex gap-4 text-sm text-fg-2"><Link href="/privacy" className="hover:text-fg">Privacy</Link><Link href="/terms" className="hover:text-fg">Terms</Link><Link href="/login" className="hover:text-fg">Sign in</Link></nav>
      </div>
    </header>
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-fg-3">Last updated {LEGAL_UPDATED}</p>
      <p className="mt-6 leading-7 text-fg-2">{intro}</p>
      <div className="legal mt-8 space-y-8 leading-7 text-fg-2 [&_h2]:mb-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-fg [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5 [&_a]:text-accent-text [&_a]:underline [&_strong]:text-fg">{children}</div>
    </main>
    <footer className="border-t border-border">
      <div className="mx-auto max-w-3xl px-6 py-6 text-sm text-fg-3">© 2026 Adbibe · Questions: <a className="underline" href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a></div>
    </footer>
  </div>;
}
