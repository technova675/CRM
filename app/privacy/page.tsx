import type { Metadata } from "next";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy", description: "How Adbibe OS collects, uses and protects your information." };

export default function PrivacyPage() {
  const mail = <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>;
  return <LegalPage title="Privacy Policy" intro="Adbibe OS is the agency workspace operated by Adbibe (“we”, “us”). This policy explains what information we collect when you use Adbibe OS, how we use it, who processes it for us, and the choices you have.">
    <section><h2>1. Information we collect</h2><ul>
      <li><strong>Account information:</strong> your name, email address and password (stored only as a secure hash by our authentication provider).</li>
      <li><strong>Google sign-in:</strong> if you choose “Continue with Google”, we receive your name, email address and profile picture from Google. We do not receive your Google password.</li>
      <li><strong>Workspace content:</strong> information you or your team add, such as leads, clients and their contacts, deals, proposals, campaigns, tasks, notes and messages.</li>
      <li><strong>Files you upload:</strong> reports and other documents (Excel, CSV, PowerPoint, PDF, images and video), stored so you can open them again.</li>
      <li><strong>Connected services:</strong> if you connect an account such as Google Calendar or a social media platform, we receive the data that service shares under the permissions you approve, using that platform’s official API.</li>
      <li><strong>Technical information:</strong> sign-in cookies, basic device and browser details and activity logs needed to keep the service secure and working.</li>
    </ul></section>

    <section><h2>2. How we use information</h2><ul>
      <li>To create your account, sign you in and keep your session secure.</li>
      <li>To provide the features you use: storing and displaying your workspace, building reports, sending emails you approve and syncing services you connect.</li>
      <li>To generate AI drafts and summaries you request. The relevant content is sent to an AI model provider to produce the result.</li>
      <li>To provide support, prevent abuse and fix problems.</li>
    </ul><p className="mt-3">We do not sell your personal information, and we do not use it for advertising.</p></section>

    <section><h2>3. Google user data</h2><p>When you sign in with Google, we use your name, email address and profile picture only to create and identify your Adbibe OS account. If you connect Google Calendar, calendar data is used only to show and schedule meetings inside your workspace. If you connect Google Ads, we read campaign names and results only to report performance in your workspace. We do not transfer Google user data to others except as needed to provide these features, for security, or to comply with the law, and we never use it for advertising or to train AI models.</p>
      <p className="mt-3">Adbibe OS’s use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer" target="_blank">Google API Services User Data Policy</a>, including the Limited Use requirements.</p></section>

    <section id="meta-data"><h2>4. Facebook, Instagram and Threads data</h2><p>If you choose to connect an account from Meta, you approve the access on Meta’s own sign-in page. We never see or store your Facebook, Instagram or Threads password. Depending on what you connect, we receive:</p><ul>
      <li><strong>Pages and profiles:</strong> the ID and name or username of the Facebook Pages, Instagram professional accounts and Threads profiles you share with us.</li>
      <li><strong>Access tokens:</strong> keys issued by Meta that let Adbibe OS act within the permissions you approved. They are stored encrypted and are never shown to users.</li>
      <li><strong>Published posts:</strong> the ID and link of posts you publish through Adbibe OS.</li>
      <li><strong>Ad accounts:</strong> if you connect Meta Ads, the ad account and campaign names and IDs, and results such as spend, impressions, reach, clicks and conversions.</li>
    </ul><p className="mt-3">We use this data only to show your connected accounts, publish the posts you approve or schedule, and report results to your workspace. If you ask for an AI analysis, the relevant results may be sent to our AI providers to produce it. We do not sell Meta data, use it for our own advertising, or use it to train AI models. Our use of it follows the <a href="https://developers.facebook.com/terms/" rel="noopener noreferrer" target="_blank">Meta Platform Terms</a>.</p></section>

    <section><h2>5. Service providers</h2><p>We use trusted providers to run Adbibe OS. They process information only on our instructions:</p><ul>
      <li><strong>Supabase:</strong> authentication and database.</li>
      <li><strong>Vercel:</strong> application hosting.</li>
      <li><strong>Cloudflare:</strong> storage for uploaded files and media.</li>
      <li><strong>Groq and OpenRouter:</strong> AI model processing for drafts you request.</li>
      <li><strong>Brevo:</strong> sending emails, such as account emails and messages you approve.</li>
    </ul><p className="mt-3">These providers may store or process data outside your country. We may also disclose information if required by law or to protect the rights and safety of our users.</p></section>

    <section><h2>6. Cookies and local storage</h2><p>We use essential cookies to keep you signed in, and your browser’s local storage for preferences such as the light or dark theme. We do not use advertising or tracking cookies.</p></section>

    <section id="data-deletion"><h2>7. Retention and deletion</h2><p>We keep your information while your account is active. You can delete individual records and uploaded files in the app at any time. To delete your account and its data, email {mail} from the address on your account; we will delete it within 30 days, except where we must keep certain records by law. You can also remove Adbibe OS’s access to your Google account at any time from your <a href="https://myaccount.google.com/permissions" rel="noopener noreferrer" target="_blank">Google Account permissions</a>.</p>
      <p className="mt-3"><strong>To delete data from Facebook, Instagram or Threads:</strong></p><ul>
      <li>Disconnect the account in Adbibe OS. This deletes its stored access token from our live database straight away.</li>
      <li>Remove Adbibe OS in your Facebook, Instagram or Threads settings, under apps and websites (or website permissions). For a business connection, use Integrations, then Connected apps, in Meta Business settings. This stops any further access.</li>
      <li>To delete everything we received from Meta, including saved results and post links, email {mail} with the subject “Delete my Meta data” and the name of the connected account. You do not need an Adbibe OS account to ask. We will confirm when it is done, within 30 days.</li>
    </ul></section>

    <section><h2>8. Security</h2><p>Data is encrypted in transit, access to each workspace is limited to its signed-in members, and stored credentials for connected services are encrypted. No system is perfectly secure, so please use a strong password and tell us about any suspected problem.</p></section>

    <section><h2>9. Your rights</h2><p>You can ask to access, correct, export or delete your personal information by emailing {mail}. We will respond within 30 days.</p></section>

    <section><h2>10. Children</h2><p>Adbibe OS is a business tool and is not intended for anyone under 18.</p></section>

    <section><h2>11. Changes and contact</h2><p>We may update this policy and will change the date above when we do. For significant changes we will notify account owners. Questions about this policy: {mail}.</p></section>
  </LegalPage>;
}
