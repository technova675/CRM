import Image from "next/image";
import { MonitorPlay, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";

// Official platform marks from public/integrations, used only to identify where results come from.
const LOGOS: Record<string, string> = {
  "Meta Ads": "/integrations/meta.svg", Meta: "/integrations/meta.svg",
  "Google Ads": "/integrations/google-ads.png", Google: "/integrations/google-ads.png",
  "LinkedIn Ads": "/integrations/linkedin.svg", LinkedIn: "/integrations/linkedin.svg",
};
// ChatGPT/OpenAI Blossom, unaltered from OpenAI's official logo pack (openai.com/brand); black for light theme, white for dark.
// OpenAI's marks belong to OpenAI and are shown only to label ChatGPT Ads data.

export function PlatformLogo({ platform, size = 20, className }: { platform: string; size?: number; className?: string }) {
  if (/chatgpt|openai/i.test(platform)) {
    // The official file carries clear space around the knot, so draw it a little larger to match the other marks.
    const box = Math.round(size * 1.3), style = { width: box, height: box, margin: -Math.round(size * 0.15) };
    return <span className={cn("inline-flex shrink-0", className)} style={style}>
      <Image src="/integrations/chatgpt-black.svg" alt="" width={box} height={box} className="dark:hidden" style={{ width: box, height: box }} />
      <Image src="/integrations/chatgpt-white.svg" alt="" width={box} height={box} className="hidden dark:block" style={{ width: box, height: box }} />
    </span>;
  }
  const src = LOGOS[platform];
  if (src) return <Image src={src} alt="" width={size} height={size} className={cn("shrink-0 object-contain", className)} style={{ width: size, height: size }} />;
  // Programmatic and retail media have no single brand, so they get a neutral icon.
  const Icon = /retail/i.test(platform) ? ShoppingBag : MonitorPlay;
  return <span className={cn("grid shrink-0 place-items-center rounded-md bg-surface-2 text-fg-3", className)} style={{ width: size, height: size }} aria-hidden="true"><Icon style={{ width: size * 0.65, height: size * 0.65 }} /></span>;
}
