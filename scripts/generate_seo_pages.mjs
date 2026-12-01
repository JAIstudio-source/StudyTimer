import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const SEO_PAGES = [
  {
    slug: 'pomodoro-timer',
    title: 'Aesthetic Online Pomodoro Timer (25/5) | StudyTimer',
    description: 'Free aesthetic Pomodoro timer with customizable 25/5 & 50/10 intervals, lofi ambient sounds, subject tracking, and cloud sync.',
    keywords: 'online pomodoro timer, aesthetic pomodoro timer, free pomodoro timer, lofi study timer, 25 5 timer, 50 10 pomodoro',
    h1: 'Free Aesthetic Online Pomodoro Timer — StudyTimer',
    breadcrumbName: 'Pomodoro Timer',
    guideTitle: 'About StudyTimer Online Pomodoro Timer',
    guideIntro: 'StudyTimer opens directly in Pomodoro mode with customizable 25/5 and 50/10 focus intervals, automatic break transitions, ambient soundscapes, and optional Google Cloud Sync with the Android app.',
    guideSections: [
      {
        heading: 'How the 25/5 & 50/10 Pomodoro Method Works',
        body: 'Start a 25-minute focus sprint followed by a 5-minute break, or switch to 50/10 deep-work blocks in Timer Settings. Every completed session logs automatically to your daily study total, streak calendar, and subject breakdown—with zero ads or pop-ups.'
      },
      {
        heading: 'Built for Distraction-Free Browser & Android Study',
        body: 'Pair your Pomodoro timer with built-in lofi beats, rain ambience, or custom YouTube streams, and switch to Landscape Desk Clock mode for full-screen focus. Sign in with Google anytime to sync progress between Web and the StudyTimer Android app.'
      }
    ],
    faqs: [
      {
        q: 'Can I customize the Pomodoro focus and break lengths?',
        a: 'Yes. Open Timer Preferences to set any focus duration (such as 25, 50, or 90 minutes), short break, and long break interval.'
      },
      {
        q: 'Does my Pomodoro progress sync to Android?',
        a: 'Yes. Sign in with your Google account in the sidebar to sync your study sessions, streaks, and subjects between StudyTimer Web and the Android app.'
      },
      {
        q: 'Does this online Pomodoro timer work offline?',
        a: 'Yes. StudyTimer caches its Web Studio locally via a Service Worker so your Pomodoro timer continues working even if your internet drops.'
      }
    ],
    preset: {
      mode: 'pomodoro',
      enableSubjects: false
    }
  },
  {
    slug: 'stopwatch',
    title: 'Online Study Stopwatch & Focus Timer | StudyTimer',
    description: 'Free online study stopwatch to log deep focus hours without countdown breaks. Includes lofi sounds, subject tracking & cloud sync.',
    keywords: 'study stopwatch, online study stopwatch, focus timer, count up study timer, track study hours, lofi study timer',
    h1: 'Online Study Stopwatch &amp; Focus Timer — StudyTimer',
    breadcrumbName: 'Study Stopwatch',
    guideTitle: 'About StudyTimer Online Study Stopwatch',
    guideIntro: 'StudyTimer Stopwatch lets you count up your uninterrupted study sessions without rigid countdown alarms—ideal for mock tests, problem solving, coding, and long reading blocks.',
    guideSections: [
      {
        heading: 'Why Track Study Hours with a Count-Up Stopwatch?',
        body: 'When you are deep in a 3-hour practice paper, coding project, or textbook chapter, a rigid countdown alarm can break your flow. Stopwatch mode lets you study as long as you stay focused and log the exact elapsed minutes to your daily goal.'
      },
      {
        heading: 'Automatic Subject Breakdown & Daily Streaks',
        body: 'Tag any stopwatch session with a custom subject, review your weekly bar charts and pie graphs in Overview & Stats, and keep your monthly consistency calendar green without manual spreadsheets.'
      }
    ],
    faqs: [
      {
        q: 'When should I use a study stopwatch instead of Pomodoro?',
        a: 'Use Stopwatch mode when you want to stay in flow past 25 or 50 minutes without a break alarm interrupting your concentration.'
      },
      {
        q: 'Are stopwatch sessions saved to my daily study total?',
        a: 'Yes. Every finished stopwatch session is logged to your daily focus total, streak calendar, and subject breakdown.'
      },
      {
        q: 'Can I pause and resume a stopwatch session?',
        a: 'Yes. You can pause anytime and either resume or save your completed focus block directly to your study history.'
      }
    ],
    preset: {
      mode: 'stopwatch',
      enableSubjects: false
    }
  },
  {
    slug: 'neet-study-timer',
    title: 'NEET Study Timer & Subject Tracker | StudyTimer',
    description: 'Free NEET Pomodoro & stopwatch timer with Physics, Chemistry & Biology presets. Track daily study hours, mock tests & streaks.',
    keywords: 'neet study timer, neet pomodoro timer, neet subject tracker, neet preparation timer, biology physics chemistry study tracker',
    h1: 'NEET Study Timer &amp; Subject Tracker — StudyTimer',
    breadcrumbName: 'NEET Study Timer',
    guideTitle: 'NEET Preparation Timer & Subject Breakdown',
    guideIntro: 'Pre-configured for NEET aspirants with Physics, Chemistry, Biology (Botany), Biology (Zoology), and Mock Tests & PYQs. Track how many hours you invest in each NCERT subject every week.',
    guideSections: [
      {
        heading: 'Balance NCERT Biology, Physics & Chemistry Hours',
        body: 'NEET UG success depends on consistent daily hours across all three subjects—not just your favorite one. Select Physics, Chemistry, Botany, or Zoology before starting your timer to spot weak-subject gaps in your weekly pie chart.'
      },
      {
        heading: 'Log 3-Hour Mock Tests & PYQ Practice Ad-Free',
        body: 'Switch between 50/10 Pomodoro blocks for NCERT revision and Stopwatch or 180-minute custom blocks for full-length NTA mock tests, with zero banner ads or paywalls.'
      }
    ],
    faqs: [
      {
        q: 'What happens if I sign in with Google on the NEET timer?',
        a: 'Your own saved subjects from your StudyTimer account automatically load and override the default preset subjects, so your personal study data stays consistent everywhere.'
      },
      {
        q: 'Can I track 3-hour NEET mock tests?',
        a: 'Yes. Switch to Stopwatch mode or set a custom 180-minute Pomodoro block under Mock Tests & PYQs to log full-length NEET practice exams.'
      },
      {
        q: 'Can I sync my NEET study hours with the Android app?',
        a: 'Yes. Sign in with Google on Web and in the StudyTimer Android app to keep your daily targets, streaks, and subject analytics in sync.'
      }
    ],
    preset: {
      mode: 'pomodoro',
      enableSubjects: true,
      subjects: [
        { id: 'physics', name: 'Physics', iconEmoji: '⚛️', color: '#3b82f6' },
        { id: 'chemistry', name: 'Chemistry', iconEmoji: '🧪', color: '#10b981' },
        { id: 'botany', name: 'Biology (Botany)', iconEmoji: '🌿', color: '#22c55e' },
        { id: 'zoology', name: 'Biology (Zoology)', iconEmoji: '🧬', color: '#14b8a6' },
        { id: 'neet-mock', name: 'Mock Tests & PYQs', iconEmoji: '📝', color: '#f59e0b' }
      ]
    }
  },
  {
    slug: 'jee-study-timer',
    title: 'JEE Study Timer & Subject Tracker | StudyTimer',
    description: 'Free JEE Main & Advanced study timer with Physics, Chemistry & Maths presets. Track mock tests, focus hours & streaks ad-free.',
    keywords: 'jee study timer, jee pomodoro timer, jee subject tracker, iit jee focus timer, physics chemistry maths study tracker',
    h1: 'JEE Study Timer &amp; Subject Tracker — StudyTimer',
    breadcrumbName: 'JEE Study Timer',
    guideTitle: 'JEE Main & Advanced Study Timer',
    guideIntro: 'Pre-loaded with Physics, Chemistry, Mathematics, and Mock Tests & PYQs so JEE aspirants can balance PCM problem-solving hours and review weekly subject charts.',
    guideSections: [
      {
        heading: 'Track PCM Problem-Solving & Mock Test Hours',
        body: 'Use 50/10 Pomodoro intervals for heavy Physics and Mathematics problem sets, or switch to Stopwatch mode for 3-hour JEE Main and JEE Advanced mock papers. Every session updates your subject breakdown automatically.'
      },
      {
        heading: 'Stay Consistent with Daily Goals & Peer Leaderboard',
        body: 'Set a daily study hour target (such as 8 or 10 hours), build an unbroken monthly streak calendar, and optionally join the global student leaderboard to stay accountable.'
      }
    ],
    faqs: [
      {
        q: 'Can I track Physics, Chemistry, and Maths hours separately?',
        a: 'Yes. Select your active subject before starting the timer to see exact daily and monthly hour breakdowns in Overview & Stats.'
      },
      {
        q: 'Does it keep my saved subjects if I sign in?',
        a: 'Yes. Signing in with Google syncs your personal subjects and history from your StudyTimer Android or Web account.'
      },
      {
        q: 'Is StudyTimer free for JEE students?',
        a: 'Yes. All timers, subject analytics, streak calendars, and ambient study sounds are 100% free with zero ads.'
      }
    ],
    preset: {
      mode: 'pomodoro',
      enableSubjects: true,
      subjects: [
        { id: 'physics', name: 'Physics', iconEmoji: '⚛️', color: '#3b82f6' },
        { id: 'chemistry', name: 'Chemistry', iconEmoji: '🧪', color: '#10b981' },
        { id: 'mathematics', name: 'Mathematics', iconEmoji: '📐', color: '#8b5cf6' },
        { id: 'jee-mock', name: 'Mock Tests & PYQs', iconEmoji: '📝', color: '#f59e0b' }
      ]
    }
  },
  {
    slug: 'upsc-study-timer',
    title: 'UPSC Study Timer & Subject Tracker | StudyTimer',
    description: 'Free UPSC CSE study timer with GS, Optional, Current Affairs & CSAT presets. Log answer writing & focus hours with zero ads.',
    keywords: 'upsc study timer, upsc pomodoro timer, ias study tracker, upsc subject hours tracker, csat answer writing timer',
    h1: 'UPSC Study Timer &amp; Subject Tracker — StudyTimer',
    breadcrumbName: 'UPSC Study Timer',
    guideTitle: 'UPSC CSE Study & Answer Writing Tracker',
    guideIntro: 'Built for Civil Services preparation with General Studies, Optional Subject, Current Affairs, CSAT, and Answer Writing presets—helping you maintain consistent daily study streaks.',
    guideSections: [
      {
        heading: 'Separate Prelims, Mains & Answer Writing Hours',
        body: 'Long UPSC preparation cycles require steady balance across GS Papers, Optional subject depth, daily newspaper/current affairs, CSAT practice, and timed Mains answer writing. Tag each block to see where your week actually goes.'
      },
      {
        heading: 'Offline-First & Zero Distractions',
        body: 'Study in libraries or low-connectivity rooms without interruptions. StudyTimer runs offline in your browser and on Android 8.0+ with optional encrypted Google cloud backup.'
      }
    ],
    faqs: [
      {
        q: 'Can I customize or add GS Paper I–IV subjects?',
        a: 'Yes. You can add custom subjects anytime, and signing in with Google saves your custom UPSC subject list across Web and Android.'
      },
      {
        q: 'Is StudyTimer completely free and ad-free for long sessions?',
        a: 'Yes. StudyTimer has zero ads, no paywalls, and works offline-first so nothing interrupts your study blocks.'
      },
      {
        q: 'Can I use it for timed Mains answer writing practice?',
        a: 'Yes. Set a custom Pomodoro duration (e.g. 7, 10, or 60 minutes) or use Stopwatch mode under the Answer Writing subject.'
      }
    ],
    preset: {
      mode: 'pomodoro',
      enableSubjects: true,
      subjects: [
        { id: 'gs', name: 'General Studies', iconEmoji: '🏛️', color: '#3b82f6' },
        { id: 'optional', name: 'Optional Subject', iconEmoji: '📚', color: '#8b5cf6' },
        { id: 'current-affairs', name: 'Current Affairs', iconEmoji: '📰', color: '#10b981' },
        { id: 'csat', name: 'CSAT', iconEmoji: '🧠', color: '#06b6d4' },
        { id: 'answer-writing', name: 'Answer Writing', iconEmoji: '✍️', color: '#f59e0b' }
      ]
    }
  }
];

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const templatePath = path.join(rootDir, 'study.html');
const template = fs.readFileSync(templatePath, 'utf8');

for (const page of SEO_PAGES) {
  const canonicalUrl = `https://studytimer.site/${page.slug}`;
  const safeTitle = escapeHtml(page.title);
  const safeDesc = escapeHtml(page.description);
  const safeKeywords = escapeHtml(page.keywords);

  let html = template;

  // Replace primary meta tags
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  html = html.replace(/<meta name="title" content="[^"]*">/i, `<meta name="title" content="${safeTitle}">`);
  html = html.replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${safeDesc}">`);
  html = html.replace(/<meta name="keywords" content="[^"]*">/i, `<meta name="keywords" content="${safeKeywords}">`);
  html = html.replace(/<link rel="canonical" href="[^"]*">/i, `<link rel="canonical" href="${canonicalUrl}">`);

  // Replace Microdata, Open Graph & Twitter tags
  html = html.replace(/<meta itemprop="name" content="[^"]*">/i, `<meta itemprop="name" content="${safeTitle}">`);
  html = html.replace(/<meta itemprop="description" content="[^"]*">/i, `<meta itemprop="description" content="${safeDesc}">`);
  html = html.replace(/<meta property="og:url" content="[^"]*">/i, `<meta property="og:url" content="${canonicalUrl}">`);
  html = html.replace(/<meta property="og:title" content="[^"]*">/i, `<meta property="og:title" content="${safeTitle}">`);
  html = html.replace(/<meta property="og:description" content="[^"]*">/i, `<meta property="og:description" content="${safeDesc}">`);
  html = html.replace(/<meta name="twitter:url" content="[^"]*">/i, `<meta name="twitter:url" content="${canonicalUrl}">`);
  html = html.replace(/<meta name="twitter:title" content="[^"]*">/i, `<meta name="twitter:title" content="${safeTitle}">`);
  html = html.replace(/<meta name="twitter:description" content="[^"]*">/i, `<meta name="twitter:description" content="${safeDesc}">`);

  // Replace JSON-LD block with route-specific WebApplication + BreadcrumbList + FAQPage
  const jsonLdBlock = `<!-- Structured Data (JSON-LD Schema for WebApplication, Breadcrumb & FAQ) -->
  <script type="application/ld+json">
  ${JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "name": page.breadcrumbName,
        "url": canonicalUrl,
        "applicationCategory": "EducationalApplication",
        "browserRequirements": "Requires JavaScript. Requires HTML5.",
        "offers": {
          "@type": "Offer",
          "price": "0",
          "priceCurrency": "USD"
        },
        "description": page.description,
        "image": "https://studytimer.site/assets/og-preview.png",
        "author": {
          "@type": "Organization",
          "name": "StudyTimer",
          "url": "https://studytimer.site/"
        }
      },
      {
        "@type": "BreadcrumbList",
        "itemListElement": [
          {
            "@type": "ListItem",
            "position": 1,
            "name": "Home",
            "item": "https://studytimer.site/"
          },
          {
            "@type": "ListItem",
            "position": 2,
            "name": page.breadcrumbName,
            "item": canonicalUrl
          }
        ]
      },
      {
        "@type": "FAQPage",
        "mainEntity": page.faqs.map(f => ({
          "@type": "Question",
          "name": f.q,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": f.a
          }
        }))
      }
    ]
  }, null, 2)}
  </script>`;

  html = html.replace(
    /<!-- Structured Data \(JSON-LD[\s\S]*?<\/script>/i,
    jsonLdBlock
  );

  // Inject window.__STUDYTIMER_PRESET__ right before </head>
  const presetScript = `  <!-- Route Preset Configuration -->
  <script>
    window.__STUDYTIMER_PRESET__ = ${JSON.stringify(page.preset)};
  </script>
</head>`;
  html = html.replace(/<\/head>/i, presetScript);

  // Replace SR-only H1
  html = html.replace(
    /<h1 class="sr-only">[\s\S]*?<\/h1>/i,
    `<h1 class="sr-only">${page.h1}</h1>`
  );

  // Inject expanded visible SEO guide & FAQ in footer (open by default for crawlability)
  const sectionsHtml = (page.guideSections || [])
    .map(s => `<h3>${escapeHtml(s.heading)}</h3><p>${escapeHtml(s.body)}</p>`)
    .join('');
  const faqHtml = page.faqs
    .map(f => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`)
    .join('');
  const presetLinksHtml = `<p style="margin-top:10px;opacity:0.85;">Explore presets: <a href="/pomodoro-timer">Pomodoro Timer</a> · <a href="/stopwatch">Study Stopwatch</a> · <a href="/neet-study-timer">NEET Timer</a> · <a href="/jee-study-timer">JEE Timer</a> · <a href="/upsc-study-timer">UPSC Timer</a> · <a href="/">Android App</a></p>`;
  const guideHtml = `        </div>
        <details class="seo-preset-guide">
          <summary>${escapeHtml(page.guideTitle)} &amp; FAQ</summary>
          <div class="seo-preset-guide-body">
            <h2>${escapeHtml(page.guideTitle)}</h2>
            <p>${escapeHtml(page.guideIntro)}</p>
            ${sectionsHtml}
            ${faqHtml}
            ${presetLinksHtml}
          </div>
        </details>
      </footer>`;
  html = html.replace(/<\/div>\s*<\/footer>/i, guideHtml);

  const outPath = path.join(rootDir, `${page.slug}.html`);
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(`Generated ${page.slug}.html -> ${canonicalUrl}`);
}
