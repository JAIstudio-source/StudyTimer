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
    h1: 'Aesthetic Online Pomodoro Timer (25/5) | StudyTimer',
    breadcrumbName: 'Pomodoro Timer',
    guideTitle: 'Pomodoro Timer Guide & FAQ',
    guideIntro: 'StudyTimer opens directly in Pomodoro mode with customizable 25/5, 50/10, and 90/20 focus intervals, automatic break transitions, lofi ambient soundscapes, and optional Google Cloud Sync with the Android app.',
    guideSections: [
      {
        heading: 'Choosing the Right Interval: 25/5 vs 50/10 vs 90/20',
        body: 'Use 25/5 (classic Pomodoro) when starting a hard chapter, overcoming procrastination, or doing light revision. Switch to 50/10 for moderate problem-solving and lecture notes where 25 minutes feels too short. Use 90/20 blocks for deep focus work like essays, coding, or full-chapter synthesis when you already have momentum.'
      },
      {
        heading: 'How to Get the Most From Every Break',
        body: 'Step away from your screen during short breaks: stretch, drink water, or look at something 20 feet away to reset eye strain. Avoid opening social media feeds between rounds so your attention stays fresh when the next focus bell sounds.'
      },
      {
        heading: 'Aesthetic Full-Screen Focus with Ambient Soundscapes',
        body: 'Pair your Pomodoro cycles with built-in rain, fireplace, or lofi ambience—or paste a custom YouTube study stream. Toggle Landscape Desk Clock / Zen mode for a clean, distraction-free display beside your laptop or textbook, with zero ads or pop-ups.'
      }
    ],
    tableHeading: 'Recommended Pomodoro Schedules',
    tableHeaders: ['Interval', 'Focus / Break', 'Best For', 'Daily Rounds'],
    tableRows: [
      ['Classic', '25 min / 5 min', 'Starting tough tasks, flashcards, light reading', '8–12 rounds (4–6 hrs)'],
      ['Deep Study', '50 min / 10 min', 'Problem sets, coding, lecture review, writing', '5–8 rounds (4–7 hrs)'],
      ['Ultradian', '90 min / 20 min', 'Mock practice, deep research, project builds', '3–4 rounds (4.5–6 hrs)']
    ],
    faqs: [
      {
        q: 'Can I customize the Pomodoro focus and break lengths?',
        a: 'Yes. Open Timer Settings to set any focus duration (such as 25, 50, or 90 minutes), short break, and long break interval.'
      },
      {
        q: 'What is the difference between 25/5 and 50/10 Pomodoro?',
        a: '25/5 keeps resistance low with frequent breaks and is ideal for getting started or reviewing flashcards. 50/10 gives you longer uninterrupted focus time for math, coding, or deep reading before a 10-minute reset.'
      },
      {
        q: 'Does my Pomodoro progress sync to Android?',
        a: 'Yes. Sign in with your Google account in the sidebar to sync your study sessions, streaks, and subjects between StudyTimer Web and the Android app.'
      },
      {
        q: 'Does this online Pomodoro timer work offline?',
        a: 'Yes. StudyTimer caches locally via a Service Worker so your Pomodoro timer continues working smoothly even if your internet disconnects.'
      },
      {
        q: 'Can I use lofi music or rain sounds while the timer runs?',
        a: 'Yes. Open the audio controls to play built-in ambient soundscapes or add your own YouTube study stream without leaving the timer tab.'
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
    h1: 'Online Study Stopwatch &amp; Focus Timer | StudyTimer',
    breadcrumbName: 'Study Stopwatch',
    guideTitle: 'Online Study Stopwatch Guide & FAQ',
    guideIntro: 'StudyTimer Stopwatch counts up your uninterrupted study hours with zero countdown alarms—built for deep flow states, full-length mock tests, coding sprints, textbook reading, and exam preparation.',
    guideSections: [
      {
        heading: 'When Count-Up Tracking Beats a Countdown Timer',
        body: 'Countdown timers like Pomodoro can interrupt you right as you enter deep concentration. A study stopwatch removes the ticking deadline: press Start, study until you naturally need a break, and save the exact elapsed minutes directly to your daily target.'
      },
      {
        heading: 'Accurate Logging Without Spreadsheets',
        body: 'Tag each stopwatch block with a subject (for example Calculus, Organic Chemistry, or System Design). StudyTimer automatically updates your daily total, weekly bar chart, subject pie graph, and monthly consistency heatmap so you always see where your time actually goes.'
      },
      {
        heading: 'Built for Long Library & Desk Sessions',
        body: 'Combine the stopwatch with Zen full-screen mode, ambient rain or lofi audio, and dark or light minimalist wallpapers. Everything saves locally first and syncs across Web and Android when you sign in.'
      }
    ],
    tableHeading: 'Stopwatch vs Pomodoro: Which Mode to Pick?',
    tableHeaders: ['Study Activity', 'Best Mode', 'Why'],
    tableRows: [
      ['Full-length mock tests', 'Stopwatch', 'Matches real exam pacing without mid-test break alarms'],
      ['Coding or lab projects', 'Stopwatch', 'Protects flow state while debugging or building'],
      ['Procrastinated tasks', 'Pomodoro (25/5)', 'Low 25-minute commitment makes starting effortless'],
      ['Long reading blocks', 'Stopwatch', 'Lets you finish a full chapter before pausing']
    ],
    faqs: [
      {
        q: 'When should I use a study stopwatch instead of Pomodoro?',
        a: 'Use Stopwatch mode when you want to stay in flow past 25 or 50 minutes without a break alarm interrupting your concentration, such as mock tests, reading, or coding.'
      },
      {
        q: 'Are stopwatch sessions saved to my daily study total?',
        a: 'Yes. Every finished stopwatch session is logged automatically to your daily focus total, streak calendar, and subject breakdown.'
      },
      {
        q: 'Can I pause and resume a stopwatch session?',
        a: 'Yes. You can pause anytime for a quick break and either resume counting up or save your completed focus block to your study history.'
      },
      {
        q: 'Does the stopwatch keep running accurately if I switch tabs?',
        a: 'Yes. StudyTimer calculates elapsed time using real timestamps so background browser tab throttling will not drift your study duration.'
      },
      {
        q: 'Is there a maximum session limit on the stopwatch?',
        a: 'No artificial short cap interrupts you—you can track multi-hour deep work sessions and full practice exams cleanly.'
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
    h1: 'NEET Study Timer &amp; Subject Tracker | StudyTimer',
    breadcrumbName: 'NEET Study Timer',
    guideTitle: 'NEET UG Study Timer Guide & FAQ',
    guideIntro: 'Pre-configured for NEET UG aspirants with Physics, Chemistry, Biology (Botany), Biology (Zoology), and Mock Tests & PYQs. Measure your exact weekly balance across NCERT subjects and full-length mock papers with zero ads.',
    guideSections: [
      {
        heading: 'Balance Biology (50% Weightage) Without Neglecting Physics',
        body: 'Biology carries half the total marks in NEET UG, making NCERT Botany and Zoology revision essential—yet many aspirants lose ranks by under-investing in Physics numericals or Physical Chemistry. Tag every study block before starting so your weekly pie chart immediately highlights any neglected subject.'
      },
      {
        heading: 'Practice 180-Minute & 200-Minute NTA Exam Pacing',
        body: 'Use 50/10 Pomodoro cycles for active NCERT line-by-line reading and flashcard review, then switch to Stopwatch mode (or a custom 180-minute focus block) under Mock Tests & PYQs to simulate real exam stamina and track your review time afterwards.'
      },
      {
        heading: 'Distraction-Free Tracking for Drop-Year & Class 12 Prep',
        body: 'Long 8–10 hour study days require a calm interface with zero banner ads, paywalls, or pop-ups. Build a monthly streak calendar, monitor daily targets, and optionally compete with peers on the study rankings leaderboard.'
      }
    ],
    tableHeading: 'Sample Balanced NEET Daily Study Split (9 Hours)',
    tableHeaders: ['Subject Preset', 'Suggested Time', 'Recommended Mode', 'Focus Area'],
    tableRows: [
      ['Biology (Botany)', '2.0 hrs', 'Pomodoro 50/10', 'NCERT diagrams, examples & PYQs'],
      ['Biology (Zoology)', '1.5 hrs', 'Pomodoro 50/10', 'Human physiology, revision & MCQs'],
      ['Physics', '2.5 hrs', 'Pomodoro 50/10', 'Concept derivation & timed numericals'],
      ['Chemistry', '2.0 hrs', 'Pomodoro 50/10', 'Organic mechanisms, Inorganic NCERT, Physical'],
      ['Mock Tests & PYQs', '1.0 hr (or 3 hr test days)', 'Stopwatch', 'Error log & speed practice']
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
        q: 'Can I separate Botany and Zoology hours?',
        a: 'Yes. This preset comes with separate Biology (Botany) and Biology (Zoology) tags so you can track both independently in your weekly charts.'
      },
      {
        q: 'Can I sync my NEET study hours with the Android app?',
        a: 'Yes. Sign in with Google on Web and in the StudyTimer Android app to keep your daily targets, streaks, and subject analytics synced.'
      },
      {
        q: 'Is StudyTimer free for NEET aspirants?',
        a: 'Yes. Every timer mode, subject chart, streak calendar, and ambient soundscape is 100% free with zero ads.'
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
    h1: 'JEE Study Timer &amp; Subject Tracker | StudyTimer',
    breadcrumbName: 'JEE Study Timer',
    guideTitle: 'JEE Main & Advanced Study Timer Guide & FAQ',
    guideIntro: 'Pre-loaded with Physics, Chemistry, Mathematics, and Mock Tests & PYQs so JEE aspirants can balance PCM problem-solving hours, log 3-hour CBT mock papers, and review weekly subject charts.',
    guideSections: [
      {
        heading: 'Track Equal Depth Across Physics, Chemistry & Maths',
        body: 'High JEE Main and Advanced percentiles require steady hours in all three subjects—especially heavy Mathematics practice that often takes longer than expected. Logging each PCM session lets you catch imbalances early in the week using Overview & Stats.'
      },
      {
        heading: 'Switch Seamlessly Between Problem Sets & 3-Hour Mocks',
        body: 'Use 50/10 or 90/20 focus blocks when solving Irodov, HC Verma, MS Chouhan, or Cengage question banks so you stay mentally sharp. Switch to Stopwatch mode for full-length 180-minute JEE Main/Advanced mock tests and post-test error analysis.'
      },
      {
        heading: 'Built for Consistency Over Long Prep Cycles',
        body: 'Set realistic daily hour targets, keep your monthly streak calendar unbroken, and join the optional global student leaderboard for quiet accountability—with zero distracting ads or paywalls.'
      }
    ],
    tableHeading: 'Sample Balanced JEE Daily Study Split (9 Hours)',
    tableHeaders: ['Subject Preset', 'Suggested Time', 'Recommended Mode', 'Focus Area'],
    tableRows: [
      ['Mathematics', '3.0 hrs', 'Pomodoro 50/10 or 90/20', 'Timed problem sets & PYQs'],
      ['Physics', '2.5 hrs', 'Pomodoro 50/10', 'Mechanics, Electrodynamics & numericals'],
      ['Chemistry', '2.0 hrs', 'Pomodoro 50/10', 'Organic reactions, Inorganic NCERT, Physical'],
      ['Mock Tests & PYQs', '1.5 hrs (or 3 hr test days)', 'Stopwatch', 'CBT simulation & mistake notebook']
    ],
    faqs: [
      {
        q: 'Can I track Physics, Chemistry, and Maths hours separately?',
        a: 'Yes. Select your active subject before starting the timer to see exact daily, weekly, and monthly hour breakdowns in Overview & Stats.'
      },
      {
        q: 'Can I log 3-hour JEE Main or Advanced mock tests?',
        a: 'Yes. Switch to Stopwatch mode under Mock Tests & PYQs for uninterrupted 3-hour exam simulation and save the exact time to your daily total.'
      },
      {
        q: 'Does it keep my saved subjects if I sign in?',
        a: 'Yes. Signing in with Google syncs your personal subjects and history from your StudyTimer Android or Web account.'
      },
      {
        q: 'Can I split Chemistry into Physical, Organic, and Inorganic?',
        a: 'Yes. Open the subject manager anytime to add custom tags for Physical, Organic, and Inorganic Chemistry.'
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
    h1: 'UPSC Study Timer &amp; Subject Tracker | StudyTimer',
    breadcrumbName: 'UPSC Study Timer',
    guideTitle: 'UPSC CSE Study Timer Guide & FAQ',
    guideIntro: 'Built for Civil Services Examination (CSE) preparation with General Studies, Optional Subject, Current Affairs, CSAT, and Answer Writing presets—helping you sustain consistent daily study streaks from Prelims through Mains.',
    guideSections: [
      {
        heading: 'Balance Static GS, Optional Depth & Daily Current Affairs',
        body: 'UPSC preparation easily drifts toward passive newspaper reading if you do not measure output. Tag General Studies, Optional Subject, Current Affairs, CSAT, and Answer Writing separately so your weekly analytics confirm that static subjects and answer writing get protected hours every day.'
      },
      {
        heading: 'Timed Mains Answer Writing Practice',
        body: 'Set a custom 7-minute or 10-minute Pomodoro timer for individual 10-marker and 15-marker answers, or use a 60-minute/180-minute block under Answer Writing to simulate full GS Mains paper speed and structure.'
      },
      {
        heading: 'Offline-First for Libraries & Reading Rooms',
        body: 'Study in quiet libraries or low-connectivity rooms without interruptions. StudyTimer runs offline in your browser and on Android with optional encrypted Google cloud sync when you are back online.'
      }
    ],
    tableHeading: 'Sample UPSC CSE Daily Study Routine (8.5 Hours)',
    tableHeaders: ['Preset Tag', 'Suggested Time', 'Recommended Mode', 'Focus Area'],
    tableRows: [
      ['General Studies', '3.0 hrs', 'Pomodoro 50/10', 'Polity, Economy, History, Geography'],
      ['Optional Subject', '2.5 hrs', 'Pomodoro 50/10 or 90/20', 'Core notes, thinkers & PYQs'],
      ['Current Affairs', '1.0 hr', 'Pomodoro 50/10', 'Newspaper & monthly magazine cap'],
      ['Answer Writing', '1.0 hr', 'Custom 7/10 min or Stopwatch', 'Timed 10/15-marker Mains answers'],
      ['CSAT', '1.0 hr', 'Stopwatch', 'Quant, reasoning & reading comprehension']
    ],
    faqs: [
      {
        q: 'Can I customize or add GS Paper I–IV subjects?',
        a: 'Yes. You can add custom subjects anytime, and signing in with Google saves your custom UPSC subject list across Web and Android.'
      },
      {
        q: 'Can I use it for timed Mains answer writing practice?',
        a: 'Yes. Set a custom Pomodoro duration (e.g. 7, 10, 60, or 180 minutes) or use Stopwatch mode under the Answer Writing subject.'
      },
      {
        q: 'How do I cap daily newspaper reading time?',
        a: 'Start a 50-minute Pomodoro or countdown block under Current Affairs so your newspaper reading stays crisp and does not eat into static GS hours.'
      },
      {
        q: 'Does it work offline in study libraries?',
        a: 'Yes. StudyTimer caches locally via a Service Worker so your timer and local logs keep working without an active internet connection.'
      },
      {
        q: 'Is StudyTimer completely free and ad-free for long sessions?',
        a: 'Yes. StudyTimer has zero ads, no paywalls, and works offline-first so nothing interrupts your study blocks.'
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

const templatePath = path.join(rootDir, 'index.html');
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

  // Build unique collapsible SEO guide, comparison/schedule table & FAQ in footer
  const sectionsHtml = (page.guideSections || [])
    .map(s => `<h3>${escapeHtml(s.heading)}</h3><p>${escapeHtml(s.body)}</p>`)
    .join('\n            ');

  const tableHtml = page.tableHeaders && page.tableRows
    ? `<h3>${escapeHtml(page.tableHeading)}</h3>
            <div style="overflow-x:auto;margin:10px 0 14px;">
              <table style="width:100%;border-collapse:collapse;font-size:0.9em;">
                <thead><tr>${page.tableHeaders.map(h => `<th style="text-align:left;padding:6px 8px;border-bottom:1px solid currentColor;opacity:0.8;">${escapeHtml(h)}</th>`).join('')}</tr></thead>
                <tbody>${page.tableRows.map(r => `<tr>${r.map(c => `<td style="padding:6px 8px;border-bottom:1px solid rgba(128,128,128,0.2);">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>
            </div>`
    : '';

  const faqHtml = page.faqs
    .map(f => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`)
    .join('\n            ');

  const presetLinksHtml = `<p style="margin-top:10px;opacity:0.85;">Explore presets: <a href="/pomodoro-timer">Pomodoro Timer</a> · <a href="/stopwatch">Study Stopwatch</a> · <a href="/neet-study-timer">NEET Timer</a> · <a href="/jee-study-timer">JEE Timer</a> · <a href="/upsc-study-timer">UPSC Timer</a> · <a href="/app">Android App</a></p>`;

  const guideBlock = `<details class="seo-preset-guide">
          <summary>${escapeHtml(page.guideTitle)}</summary>
          <div class="seo-preset-guide-body">
            <h2>${escapeHtml(page.guideTitle)}</h2>
            <p>${escapeHtml(page.guideIntro)}</p>
            ${sectionsHtml}
            ${tableHtml}
            ${faqHtml}
            ${presetLinksHtml}
          </div>
        </details>`;

  if (/<details class="seo-preset-guide">[\s\S]*?<\/details>/i.test(html)) {
    html = html.replace(/<details class="seo-preset-guide">[\s\S]*?<\/details>/i, guideBlock);
  } else {
    html = html.replace(/<\/div>\s*<\/footer>/i, `        </div>\n        ${guideBlock}\n      </footer>`);
  }

  const outPath = path.join(rootDir, `${page.slug}.html`);
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(`Generated ${page.slug}.html -> ${canonicalUrl}`);
}
