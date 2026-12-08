import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy - neuscreen",
  description: "Privacy policy for neuscreen screen recording service.",
};

export default function PrivacyPage() {
  return (
    <main
      style={{
        maxWidth: 720,
        margin: "0 auto",
        padding: "3rem 1.5rem",
        fontFamily: "var(--font-dm-sans)",
        color: "var(--text-primary)",
        lineHeight: 1.7,
      }}
    >
      <Link
        href="/"
        style={{
          display: "inline-block",
          marginBottom: "2rem",
          color: "var(--text-secondary)",
          textDecoration: "none",
          fontSize: "0.875rem",
        }}
      >
        &larr; Back to home
      </Link>

      <h1 style={{ fontSize: "2rem", fontWeight: 700, marginBottom: "0.5rem" }}>
        Privacy Policy
      </h1>
      <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", marginBottom: "2.5rem" }}>
        Last updated: March 17, 2026
      </p>

      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          Beta Disclaimer
        </h2>
        <p>
          Neuscreen is currently in beta. Features, data handling practices, and this policy may
          change as the product evolves. We will notify users of material changes via email.
        </p>
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          What Data We Collect
        </h2>
        <ul style={{ paddingLeft: "1.5rem" }}>
          <li>
            <strong>Email address</strong> &mdash; used for authentication (OTP login) and account
            identification.
          </li>
          <li>
            <strong>Screen recordings</strong> &mdash; video and audio content you choose to record
            through the browser extension.
          </li>
          <li>
            <strong>Browser context events</strong> &mdash; clicks, scrolls, page navigations, and
            visible text captured during recording to power AI summaries and searchable timelines.
            Password and payment fields are excluded from capture.
          </li>
          <li>
            <strong>IP address</strong> &mdash; collected for analytics, rate limiting, and abuse
            prevention. Not shared with third parties.
          </li>
        </ul>
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          How Your Data Is Stored
        </h2>
        <p>
          Recording files (video, thumbnails, context manifests) are stored in{" "}
          <strong>Cloudflare R2</strong> object storage. Account data, recording metadata, and
          transcriptions are stored in a <strong>Neon PostgreSQL</strong> database. All data is
          transmitted over HTTPS.
        </p>
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          Third-Party Services
        </h2>
        <p>We use the following third-party services to operate neuscreen:</p>
        <ul style={{ paddingLeft: "1.5rem" }}>
          <li>
            <strong>Deepgram</strong> &mdash; audio transcription. Recording audio is sent to
            Deepgram&apos;s API for speech-to-text processing.
          </li>
          <li>
            <strong>Anthropic (Claude)</strong> &mdash; AI-generated summaries and titles from
            transcripts and context data.
          </li>
          <li>
            <strong>PostHog</strong> &mdash; product analytics to understand how the app is used.
          </li>
          <li>
            <strong>Sentry</strong> &mdash; error monitoring and performance tracking.
          </li>
        </ul>
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          We Do Not Sell Your Data
        </h2>
        <p>
          We do not sell, rent, or trade your personal data or recordings to third parties. Your
          recordings are yours.
        </p>
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          Data Retention &amp; Deletion
        </h2>
        <p>
          You can delete any recording from your dashboard at any time. Deleting a recording removes
          the video file, thumbnail, context data, and transcription from our storage. Account
          deletion requests can be made by contacting us at the email below.
        </p>
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          Contact
        </h2>
        <p>
          If you have questions about this privacy policy or your data, contact us at{" "}
          <a href="mailto:privacy@neuscreen.app" style={{ color: "var(--accent)" }}>
            privacy@neuscreen.app
          </a>
          .
        </p>
      </section>
    </main>
  );
}
