import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LEGAL_CONTACT } from "@/components/legal/LegalPage";

// Public home page for signed-out visitors, including Google's and Meta's app reviewers.
// proxy.ts sends signed-in people from here to their dashboard.
export const metadata: Metadata = {
  title: { absolute: "Adbibe OS: the workspace for marketing agencies" },
  description: "Adbibe OS keeps an agency’s leads, clients, campaigns and client reports in one workspace, with read-only results from Google Ads and Meta Ads.",
};

const JOBS = [
  { title: "Win clients", text: "Track leads and deals from the first contact to a signed proposal." },
  { title: "Run the work", text: "Plan campaigns, content and tasks for each client, with the people responsible." },
  { title: "Approve first", text: "Posts and messages wait for a person’s approval before they go out." },
  { title: "Report results", text: "Turn ad results and uploaded files into reports your clients can read." },
];

const DATA = [
  { name: "Google Ads", reads: "Account names and IDs, campaign names and status, and daily cost, impressions, clicks, conversions and conversion value.", why: "To show each campaign’s results on the Performance page and in client reports.", limit: "Google’s permission also covers editing. Adbibe OS only reads: it never creates, changes or deletes ads." },
  { name: "Google Calendar", reads: "Events in the calendar you connect.", why: "To show your meetings inside the workspace.", limit: "Read only. Adbibe OS does not change your events." },
  { name: "Google sign-in", reads: "Your name, email address and profile picture.", why: "To create your account and sign you in.", limit: "We never receive your Google password." },
  { name: "Meta Ads", reads: "Ad account and campaign names, and daily spend, impressions, reach, clicks, leads and purchases.", why: "To show each campaign’s results on the Performance page and in client reports.", limit: "Read only. Adbibe OS cannot change ads or spend money." },
  { name: "Facebook, Instagram and Threads", reads: "The names and IDs of the accounts you choose to connect.", why: "To publish the posts your team has approved.", limit: "Nothing is published without approval in Adbibe OS." },
];

const link = "underline underline-offset-4 hover:no-underline";

export default function Home() {
  return <div className="min-h-dvh bg-bg text-fg">
    <div className="bg-[#151e38] text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-5">
        <span className="flex items-center gap-2.5 font-semibold"><Image src="/logo.png" alt="" width={32} height={32} priority className="size-8 rounded-lg" />Adbibe OS</span>
        <nav aria-label="Main" className="flex items-center gap-6 text-sm">
          <a href="#what-it-does" className="hidden hover:underline sm:inline">What it does</a>
          <a href="#your-data" className="hidden hover:underline sm:inline">Your data</a>
          <Link href="/login" className="inline-flex min-h-11 items-center font-medium hover:underline">Sign in</Link>
        </nav>
      </header>
      <div className="mx-auto max-w-6xl px-6 pt-12 sm:pt-20">
        <h1 className="max-w-4xl text-4xl font-semibold leading-[1.05] tracking-tight text-balance sm:text-6xl">Adbibe OS for marketing agencies</h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-200">One workspace for your leads, clients, campaigns and client reports. It is for agencies that run ads and social media for several clients at once.</p>
        <Link href="/login" className="mt-8 inline-flex min-h-12 items-center rounded-lg bg-white px-6 font-medium text-[#151e38] hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Sign in or create an account</Link>
        <figure className="mt-14">
          <Image src="/home/performance.webp" alt="The Performance page in Adbibe OS, with spend, clicks, conversions and revenue for three sample campaigns" width={2040} height={1540} priority sizes="(min-width: 1152px) 1104px, 100vw" className="h-auto w-full rounded-t-xl" />
        </figure>
      </div>
    </div>
    <p className="mx-auto max-w-6xl px-6 pt-4 text-sm text-fg-2">The Performance page, shown with sample data.</p>

    <main>
      <section id="what-it-does" className="mx-auto max-w-6xl scroll-mt-8 px-6 py-24 sm:py-32">
        <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">From first lead to final report</h2>
        <div className="mt-12 grid gap-12 lg:grid-cols-[2fr_3fr] lg:items-center">
          <dl className="space-y-8">{JOBS.map((job) => <div key={job.title}><dt className="text-lg font-semibold">{job.title}</dt><dd className="mt-1 leading-7">{job.text}</dd></div>)}</dl>
          <figure><Image src="/home/pipeline.webp" alt="The sales pipeline in Adbibe OS, with sample deals moving from lead to negotiation" width={1625} height={1105} sizes="(min-width: 1024px) 640px, 100vw" className="h-auto w-full rounded-xl" /><figcaption className="mt-3 text-sm text-fg-2">The sales pipeline, shown with sample data.</figcaption></figure>
        </div>
      </section>

      <section id="your-data" className="scroll-mt-8 bg-surface py-24 sm:py-32">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">How we use Google and Meta data</h2>
          <p className="mt-5 max-w-2xl text-lg leading-8">Connecting an account is optional. You approve the access on Google’s or Meta’s own page, and we use it only for the features below.</p>
          <div role="table" aria-label="Data read from each connected account" className="mt-12 text-base leading-7">
            <div role="row" className="hidden gap-8 px-5 pb-3 text-sm font-medium text-fg-2 lg:grid lg:grid-cols-[1fr_1.6fr_1.4fr_1.4fr]"><span role="columnheader">Account</span><span role="columnheader">What we read</span><span role="columnheader">Why</span><span role="columnheader">Limits</span></div>
            <div role="rowgroup" className="space-y-3">{DATA.map((row) => <div key={row.name} role="row" className="grid gap-3 rounded-xl bg-surface-2 p-5 lg:grid-cols-[1fr_1.6fr_1.4fr_1.4fr] lg:gap-8">
              <strong role="rowheader" className="font-semibold">{row.name}</strong><span role="cell"><span aria-hidden="true" className="block text-sm text-fg-2 lg:hidden">What we read</span>{row.reads}</span><span role="cell"><span aria-hidden="true" className="block text-sm text-fg-2 lg:hidden">Why</span>{row.why}</span><span role="cell"><span aria-hidden="true" className="block text-sm text-fg-2 lg:hidden">Limits</span>{row.limit}</span>
            </div>)}</div>
          </div>
          <div className="mt-12 grid gap-8 leading-7 md:grid-cols-2">
            <p>Access keys are stored encrypted. We do not sell this data, use it for our own advertising, or use it to train AI models. If you ask for an AI analysis, the relevant results are sent to our AI providers to produce it.</p>
            <p>You can disconnect an account in Adbibe OS at any time, or <Link href="/privacy#data-deletion" className={link}>ask us to delete your data</Link>. Our use of Google data follows the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer" className={link}>Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
          </div>
        </div>
      </section>
    </main>

    <footer className="bg-[#151e38] text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-14 md:flex-row md:items-end md:justify-between">
        <div><p className="text-2xl font-semibold tracking-tight">Adbibe OS</p><p className="mt-2 max-w-md text-sm leading-6 text-slate-300">Operated by Adbibe. Not affiliated with or endorsed by Google or Meta.</p></div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-3 text-sm"><Link href="/privacy" className={link}>Privacy Policy</Link><Link href="/terms" className={link}>Terms of Service</Link><Link href="/login" className={link}>Sign in</Link><a href={`mailto:${LEGAL_CONTACT}`} className={link}>{LEGAL_CONTACT}</a></nav>
      </div>
    </footer>
  </div>;
}
