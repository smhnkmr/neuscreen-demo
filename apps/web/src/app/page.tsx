'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';

import styles from './page.module.css';

const EXTENSION_URL = 'https://chromewebstore.google.com/detail/neuscreen';

const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C2410C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
);

const subscribeNoop = () => () => {};
const getTrue = () => true;
const getFalse = () => false;

const faqItems = [
  {
    question: 'Is Neuscreen free?',
    answer: 'Yes. Free plan includes structured event data, MCP access, AI summaries, transcription, and shareable links. No credit card required.',
  },
  {
    question: 'What makes this different from Loom or other screen recorders?',
    answer: 'Most screen recorders produce a video file. Neuscreen produces structured data \u2014 typed events, transcripts, screenshots \u2014 that any AI tool can read and query. The video is there too, but it\u2019s not the point.',
  },
  {
    question: 'How do AI agents access my recordings?',
    answer: 'Through MCP. Any AI tool that supports the Model Context Protocol can connect to your Neuscreen server and pull recording context, screenshots, and transcripts directly.',
  },
  {
    question: 'What data does the extension capture?',
    answer: 'Your active tab: video, clicks, scrolls, page navigations, and visible text. Passwords and payment fields are automatically excluded.',
  },
  {
    question: 'Where are recordings stored?',
    answer: 'In the cloud, encrypted. Each recording gets a unique shareable link. Only you control access from your dashboard.',
  },
  {
    question: 'Does it work outside Chrome?',
    answer: 'Chrome only for now. Other browsers are on the roadmap.',
  },
];

const timelineRows = [
  { ts: '0.0s', type: 'PAGE', detail: 'Opened Linear dashboard' },
  { ts: '1.2s', type: 'CLICK', detail: '\u201cMy Issues\u201d filter' },
  { ts: '2.5s', type: 'SCROLL', detail: 'Scrolled through backlog' },
  { ts: '3.9s', type: 'CLICK', detail: 'Issue ENG-342: API rate limiting' },
  { ts: '5.1s', type: 'TEXT', detail: '\u201cSpike: evaluate token bucket vs sliding window\u201d' },
  { ts: '6.4s', type: 'QUERY', detail: 'Agent retrieved context via MCP' },
];

const featureItems = [
  {
    num: '01',
    title: 'Structured event capture',
    desc: 'Every click, scroll, navigation, and text selection is logged as a typed, timestamped event. Not pixels. Data.',
    icon: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>,
  },
  {
    num: '02',
    title: 'MCP server access',
    desc: 'Any AI tool that supports MCP can query your recordings directly. Pull context, screenshots, transcripts \u2014 programmatically.',
    icon: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>,
  },
  {
    num: '03',
    title: 'AI-generated summaries',
    desc: 'Each recording gets an auto-generated title and summary. Works from screen activity alone. No mic required.',
    icon: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z"/></svg>,
  },
  {
    num: '04',
    title: 'Auto transcription',
    desc: 'Speech is transcribed with timestamps. Click any line to jump to that moment in the recording.',
    icon: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>,
  },
  {
    num: '05',
    title: 'Instant shareable links',
    desc: 'Every recording gets a link. No login to view. Send it to your team or paste it in a ticket.',
    icon: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>,
  },
  {
    num: '06',
    title: 'Sensitive data excluded',
    desc: 'Passwords and payment fields are filtered automatically. Your recordings are safe to share and safe for agents to read.',
    icon: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
  },
];

export default function Home() {
  const visible = useSyncExternalStore(subscribeNoop, getTrue, getFalse);
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <div className={styles.page}>
      {/* Nav */}
      <nav className={styles.nav}>
        <div className={styles.navInner}>
          <Link href="/" className={styles.navLogo}>
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
              <rect width="28" height="28" rx="6" fill="#C2410C"/>
              <rect x="4" y="6" width="20" height="14" rx="2" fill="#fff"/>
              <circle cx="20" cy="8" r="3" fill="#C2410C"/>
            </svg>
            <span>neuscreen</span>
          </Link>
          <div className={styles.navLinks}>
            <a href="#how-it-works">How it works</a>
            <a href="#features">Features</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </div>
          <div className={styles.navActions}>
            <Link href="/dashboard" className={styles.navSignin}>Sign in</Link>
            <a href={EXTENSION_URL} target="_blank" rel="noopener noreferrer" className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm} ${styles.navCtaBtn}`}>
              Install Extension
            </a>
          </div>
        </div>
      </nav>

      {/* Hero — Magazine spread layout */}
      <section className={`${styles.hero} ${visible ? styles.heroVisible : ''}`}>
        <div className={styles.heroGlow} />
        <div className={styles.heroInner}>
          <div className={styles.heroContent}>
            <div className={styles.heroBadge}>
              <span className={styles.heroBadgeDot} />
              Briefing No. 01
            </div>
            <h1 className={styles.heroTitle}>
              Screen recordings<br />
              for <span className={styles.heroAccent}>AI agents.</span>
            </h1>
            <p className={styles.heroSubtitle}>
              Neuscreen turns screen recordings into structured, queryable data. Your agents get context, events, and transcripts — not a video file.
            </p>
            <div className={styles.heroCta}>
              <a href={EXTENSION_URL} target="_blank" rel="noopener noreferrer" className={`${styles.btn} ${styles.btnPrimary} ${styles.btnLg}`}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/></svg>
                Install Extension
              </a>
              <div className={styles.heroTrust}>
                <span className={styles.trustItem}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C2410C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  Free forever
                </span>
                <span className={styles.trustItem}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4338CA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>
                  MCP server included
                </span>
                <span className={styles.trustItem}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A8A82" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
                  Sensitive data auto-filtered
                </span>
              </div>
            </div>
          </div>

          {/* Hero visual — context timeline mockup */}
          <div className={`${styles.heroVisual} ${visible ? styles.heroVisualVisible : ''}`}>
            <div className={styles.heroBrowser}>
              <div className={styles.browserBar}>
                <span className={styles.browserDots}>
                  <i className={styles.browserDot} /><i className={styles.browserDot} /><i className={styles.browserDot} />
                </span>
                <span className={styles.browserUrl}>neuscreen.app/v/demo</span>
              </div>
              <div className={styles.browserContent}>
                <div className={styles.mockTimeline}>
                  {timelineRows.map((row, i) => (
                    <div key={i} className={styles.mockTimelineRow} style={{ animationDelay: `${i * 0.3}s` }}>
                      <span className={styles.mockTimelineTs}>[{row.ts}]</span>
                      <span className={`${styles.mockTimelineType} ${row.type === 'QUERY' ? styles.mockTimelineTypeQuery : ''}`}>{row.type}</span>
                      <span className={styles.mockTimelineDetail}>{row.detail}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Divider */}
      <div className={styles.sectionDivider} />

      {/* How it works */}
      <section className={styles.howItWorks} id="how-it-works">
        <div className={styles.sectionInner}>
          <div style={{ textAlign: 'center' }}>
            <span className={styles.sectionLabel}>
              <span className={styles.sectionLabelDot} />
              Process
            </span>
          </div>
          <h2 className={styles.sectionTitle}>Record once. Humans watch it. Agents read it.</h2>
          <p className={styles.sectionSubtitle}>Three steps from screen to structured intelligence.</p>
          <div className={styles.steps}>
            <div className={styles.step}>
              <div className={styles.stepNumber}>01</div>
              <div className={styles.stepIcon}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4" fill="#C2410C" stroke="#C2410C"/></svg>
              </div>
              <h3 className={styles.stepTitle}>Record your screen</h3>
              <p className={styles.stepDesc}>Click record in Chrome. The extension captures video, clicks, scrolls, navigations, and visible text. One recording, every signal.</p>
            </div>
            <div className={styles.step}>
              <div className={styles.stepNumber}>02</div>
              <div className={styles.stepIcon}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z"/></svg>
              </div>
              <h3 className={styles.stepTitle}>Data is structured automatically</h3>
              <p className={styles.stepDesc}>Every recording becomes a timeline of typed events, an AI-generated summary, and a searchable transcript. No extra steps.</p>
            </div>
            <div className={styles.step}>
              <div className={styles.stepNumber}>03</div>
              <div className={styles.stepIcon}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              </div>
              <h3 className={styles.stepTitle}>Agents query it. Humans share it.</h3>
              <p className={styles.stepDesc}>Your AI tools pull context, screenshots, and transcripts through MCP. You get a shareable link and a playback viewer.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Divider */}
      <div className={styles.sectionDivider} />

      {/* Features */}
      <section className={styles.features} id="features">
        <div className={styles.sectionInner}>
          <div style={{ textAlign: 'center' }}>
            <span className={styles.sectionLabel}>
              <span className={styles.sectionLabelDot} />
              Capabilities
            </span>
          </div>
          <h2 className={styles.sectionTitle}>Not a screen recorder with AI bolted on.</h2>
          <p className={styles.sectionSubtitle}>Every recording is structured data from the start. Built so agents can read what happened.</p>
          <div className={styles.featureGrid}>
            {featureItems.map((item) => (
              <div key={item.num} className={styles.featureCard}>
                <div className={styles.featureNumber}>{item.num}</div>
                <div className={styles.featureIcon}>{item.icon}</div>
                <h3 className={styles.featureCardTitle}>{item.title}</h3>
                <p className={styles.featureCardDesc}>{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Divider */}
      <div className={styles.sectionDivider} />

      {/* Pricing */}
      <section className={styles.pricing} id="pricing">
        <div className={styles.sectionInner}>
          <div style={{ textAlign: 'center' }}>
            <span className={styles.sectionLabel}>
              <span className={styles.sectionLabelDot} />
              Pricing
            </span>
          </div>
          <h2 className={styles.sectionTitle}>Start free. Scale when you need to.</h2>
          <p className={styles.sectionSubtitle}>No credit card. No trial period. Just start.</p>
          <div className={styles.pricingGrid}>
            <div className={styles.pricingCard}>
              <div className={styles.pricingHeader}>
                <h3 className={styles.pricingHeaderTitle}>Free</h3>
                <div className={styles.pricingPrice}>
                  <span className={styles.priceAmount}>$0</span>
                  <span className={styles.pricePeriod}>forever</span>
                </div>
                <p className={styles.pricingDesc}>Everything you need. No credit card.</p>
              </div>
              <ul className={styles.pricingFeatures}>
                <li className={styles.pricingFeatureItem}><CheckIcon /> 5 min recordings</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> 30 recordings stored</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> Structured event data</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> MCP server access</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> AI summaries &amp; titles</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> Auto transcription</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> Instant shareable links</li>
              </ul>
              <a href={EXTENSION_URL} target="_blank" rel="noopener noreferrer" className={`${styles.btn} ${styles.btnSecondary} ${styles.btnFull}`}>
                Install extension
              </a>
            </div>
            <div className={`${styles.pricingCard} ${styles.pricingCardPro}`}>
              <div className={styles.pricingBadge}>Coming Soon</div>
              <div className={styles.pricingHeader}>
                <h3 className={styles.pricingHeaderTitle}>Pro</h3>
                <div className={styles.pricingPrice}>
                  <span className={styles.priceAmount}>&mdash;</span>
                  <span className={styles.pricePeriod}>Coming soon</span>
                </div>
                <p className={styles.pricingDesc}>For teams and agents that run all day.</p>
              </div>
              <ul className={styles.pricingFeatures}>
                <li className={styles.pricingFeatureItem}><CheckIcon /> 15 min recordings</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> Unlimited recordings</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> Structured event data</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> MCP server access</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> AI summaries &amp; titles</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> Auto transcription</li>
                <li className={styles.pricingFeatureItem}><CheckIcon /> Priority support</li>
              </ul>
              <button className={`${styles.btn} ${styles.btnSecondary} ${styles.btnFull}`} disabled style={{ opacity: 0.6, cursor: 'not-allowed' }}>
                Notify Me
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Divider */}
      <div className={styles.sectionDivider} />

      {/* FAQ */}
      <section className={styles.faq} id="faq">
        <div className={styles.sectionInner}>
          <div style={{ textAlign: 'center' }}>
            <span className={styles.sectionLabel}>
              <span className={styles.sectionLabelDot} />
              FAQ
            </span>
          </div>
          <h2 className={styles.sectionTitle}>Frequently asked questions</h2>
          <p className={styles.sectionSubtitle}>Everything you need to know about Neuscreen.</p>
          <div className={styles.faqList}>
            {faqItems.map((item, i) => (
              <div key={i} className={styles.faqItem}>
                <button
                  className={styles.faqQuestion}
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                >
                  <span>{item.question}</span>
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`${styles.faqChevron} ${openFaq === i ? styles.faqChevronOpen : ''}`}
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
                {openFaq === i && (
                  <div className={styles.faqAnswer}>{item.answer}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Banner — Dark inversion */}
      <section className={styles.ctaBanner}>
        <div className={styles.sectionInner}>
          <h2 className={styles.ctaBannerTitle}>
            Your recordings should be<br />
            <span className={styles.ctaBannerAccent}>readable by machines.</span>
          </h2>
          <p className={styles.ctaBannerDesc}>And watchable by humans. Start for free.</p>
          <a href={EXTENSION_URL} target="_blank" rel="noopener noreferrer" className={`${styles.btn} ${styles.btnPrimary} ${styles.btnLg}`}>
            Get Started Free
          </a>
        </div>
      </section>

      {/* Footer */}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div>
            <Link href="/" className={styles.navLogo}>
              <svg width="22" height="22" viewBox="0 0 28 28" fill="none">
                <rect width="28" height="28" rx="6" fill="#C2410C"/>
                <rect x="4" y="6" width="20" height="14" rx="2" fill="#fff"/>
                <circle cx="20" cy="8" r="3" fill="#C2410C"/>
              </svg>
              <span>neuscreen</span>
            </Link>
            <p className={styles.footerBrandDesc}>Screen recording infrastructure for AI agents.</p>
          </div>
          <div className={styles.footerLinks}>
            <div className={styles.footerCol}>
              <h4 className={styles.footerColTitle}>Product</h4>
              <a href="#features" className={styles.footerColLink}>Features</a>
              <a href="#pricing" className={styles.footerColLink}>Pricing</a>
              <a href={EXTENSION_URL} target="_blank" rel="noopener noreferrer" className={styles.footerColLink}>Chrome Extension</a>
              <Link href="/dashboard" className={styles.footerColLink}>Dashboard</Link>
            </div>
            <div className={styles.footerCol}>
              <h4 className={styles.footerColTitle}>Legal</h4>
              <Link href="/privacy" className={styles.footerColLink}>Privacy Policy</Link>
            </div>
          </div>
        </div>
        <div className={styles.footerBottom}>
          <p className={styles.footerCopy}>&copy; 2026 neuscreen. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
