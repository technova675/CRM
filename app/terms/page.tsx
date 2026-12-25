import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Terms of Service", description: "The terms for using Adbibe OS." };

export default function TermsPage() {
  const mail = <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>;
  return <LegalPage title="Terms of Service" intro="These terms govern your use of Adbibe OS, the agency workspace operated by Adbibe (“we”, “us”). By creating an account or using Adbibe OS, you agree to these terms. If you use it on behalf of a company, you agree on that company’s behalf.">
    <section><h2>1. Your account</h2><ul>
      <li>You must be at least 18 and give accurate account information.</li>
      <li>Keep your password safe. You are responsible for activity under your account and for the team members you invite.</li>
      <li>Tell us promptly at {mail} if you suspect unauthorised access.</li>
    </ul></section>

    <section><h2>2. Your content</h2><p>You keep ownership of everything you add to Adbibe OS, including client data and uploaded files. You give us permission to store, process and display that content only as needed to provide the service to you. You confirm that you have the right to upload it, including any personal information about your clients and contacts, and that you will handle that information lawfully.</p></section>

    <section><h2>3. Acceptable use</h2><p>You agree not to:</p><ul>
      <li>break the law, or send spam or messages people have not agreed to receive;</li>
      <li>upload malware, or content that infringes others’ rights;</li>
      <li>try to access other workspaces or bypass security or usage limits;</li>
      <li>use connected platforms (such as Google, Facebook, Instagram or Threads) in breach of their own terms.</li>
    </ul></section>

    <section><h2>4. AI features</h2><p>Some features produce drafts using AI. AI output can be wrong or incomplete, so review it before you rely on it or send it to anyone. You are responsible for what you approve and send.</p></section>

    <section><h2>5. Connected services</h2><p>When you connect a third-party service, your use of it is also governed by that service’s terms. We are not responsible for third-party services, and features that depend on them may change if those services change.</p><ul>
      <li>Connect only accounts, Pages and ad accounts that you own or have permission to manage.</li>
      <li>You authorise us to publish the posts that you approve or schedule to the accounts you choose. You are responsible for that content, including having the rights to its images, video and music.</li>
      <li>A platform may delay, reject, limit or remove a post, or restrict an account. We cannot guarantee that a post is published or how it performs.</li>
      <li>Advertising costs are charged by the ad platform and are your responsibility.</li>
      <li>You can disconnect an account at any time. Posts already published stay on the platform until you delete them there.</li>
    </ul><p className="mt-3">Adbibe OS is not affiliated with or endorsed by Meta, Google or any other connected platform.</p></section>

    <section><h2>6. Availability and changes</h2><p>We work to keep Adbibe OS available and secure, but it is provided “as is” and may occasionally be interrupted. We may add, change or remove features. We will give reasonable notice before changes that significantly reduce what you can do.</p></section>

    <section><h2>7. Fees</h2><p>If you use a paid plan, the price and billing terms will be agreed with you separately. Fees are non-refundable unless that agreement or the law says otherwise.</p></section>

    <section><h2>8. Suspension and ending</h2><p>You can stop using Adbibe OS at any time and ask us to delete your account. We may suspend or end access if you seriously or repeatedly break these terms, or if required by law. After an account ends, we delete its data as described in our <Link href="/privacy">Privacy Policy</Link>.</p></section>

    <section><h2>9. Liability</h2><p>To the extent the law allows, we are not liable for indirect or consequential losses, such as lost profits or data, and our total liability for any claim is limited to the amount you paid us in the 12 months before the claim. Nothing in these terms limits liability that cannot be limited by law.</p></section>

    <section><h2>10. Privacy</h2><p>Our <Link href="/privacy">Privacy Policy</Link> explains how we handle personal information.</p></section>

    <section><h2>11. Governing law</h2><p>These terms are governed by the laws of India, and the courts of India have jurisdiction over any dispute.</p></section>

    <section><h2>12. Changes and contact</h2><p>We may update these terms and will change the date above when we do. Continuing to use Adbibe OS after an update means you accept it. Questions: {mail}.</p></section>
  </LegalPage>;
}
