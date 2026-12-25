"use client";

import { ExternalLink, FileSpreadsheet, KeyRound, ListChecks, Timer } from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui";
import { PLATFORM_SETUP } from "@/lib/domain/platformSetup";
import { PlatformLogo } from "./PlatformLogo";
import { GoogleAdsConnect } from "./GoogleAdsConnect";
import { MetaAdsConnect } from "./MetaAdsConnect";

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return <section className="space-y-2"><h3 className="flex items-center gap-2 text-sm font-semibold">{icon}{title}</h3>{children}</section>;
}

export function PlatformSetupModal({ platform, onClose, onImport, onSynced, clientId }: { platform: string | null; onClose: () => void; onImport?: () => void; onSynced?: (message: string) => void; clientId?: string }) {
  const setup = platform ? PLATFORM_SETUP[platform] : undefined;
  if (!platform || !setup) return null;
  return <Modal open size="lg" onClose={onClose}
    title={<span className="flex items-center gap-2.5"><PlatformLogo platform={platform} size={22} />Connect {platform}</span>}
    subtitle={setup.summary}
    footer={<>{onImport && <Button icon={<FileSpreadsheet className="size-4" />} onClick={() => { onClose(); onImport(); }}>Import a CSV instead</Button>}<Button variant="primary" onClick={onClose}>Got it</Button></>}>
    <div className="space-y-6">
      {platform === "Google Ads" ? <GoogleAdsConnect onSynced={onSynced} /> : platform === "Meta Ads" ? <MetaAdsConnect initialClientId={clientId} onSynced={onSynced} /> : <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-2 p-3 text-sm">
        <Badge tone={setup.live ? "success" : "info"}>{setup.live ? "Live sync available" : "Live sync coming soon"}</Badge>
        <span className="text-fg-2">{setup.live ? "Follow the steps below, then paste the details to connect." : "Until live sync is ready, import a CSV export. Gather the details below now so connecting later takes a minute."}</span>
      </div>}

      <Section icon={<ListChecks className="size-4 text-accent-text" aria-hidden="true" />} title="What you need">
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-2">{setup.needs.map((need) => <li key={need}>{need}</li>)}</ul>
      </Section>

      <Section icon={<ListChecks className="size-4 text-accent-text" aria-hidden="true" />} title="Steps">
        <ol className="space-y-2.5">{setup.steps.map((step, i) =>
          <li key={i} className="flex gap-3 text-sm">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 text-xs font-semibold text-accent-text">{i + 1}</span>
            <span className="pt-0.5 text-fg-2">{step.text}{step.link && <a href={step.link.href} target="_blank" rel="noreferrer" className="ml-1.5 inline-flex items-center gap-1 text-accent-text underline">{step.link.label}<ExternalLink className="size-3" aria-hidden="true" /></a>}</span>
          </li>)}
        </ol>
      </Section>

      {setup.paste.length > 0 && <Section icon={<KeyRound className="size-4 text-accent-text" aria-hidden="true" />} title="What you will paste into Adbibe OS">
        <dl className="divide-y divide-border rounded-lg border border-border">{setup.paste.map((field) =>
          <div key={field.label} className="grid gap-1 p-3 sm:grid-cols-[12rem_1fr]">
            <dt className="text-sm font-medium">{field.label}</dt>
            <dd className="text-sm"><code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{field.example}</code>{field.note && <p className="mt-1 text-xs text-fg-3">{field.note}</p>}</dd>
          </div>)}
        </dl>
      </Section>}

      <Section icon={<Timer className="size-4 text-accent-text" aria-hidden="true" />} title="Approval and timing">
        <p className="text-sm text-fg-2">{setup.approval}</p>
      </Section>

      <Section icon={<FileSpreadsheet className="size-4 text-accent-text" aria-hidden="true" />} title="Meanwhile: import a CSV">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-2">{setup.csv.map((line) => <li key={line}>{line}</li>)}</ol>
      </Section>
    </div>
  </Modal>;
}
