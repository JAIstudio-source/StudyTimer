# ⏱️ StudyTimer — Free, Ad-Free Focus App & StudyTimer Web

<p align="center">
  <img src="assets/logo.png" alt="StudyTimer Logo" width="108" height="108" style="border-radius: 24px;" />
</p>

<p align="center">
  <strong>The 100% free, distraction-free Pomodoro study timer and habit tracker built for students, exam candidates, and self-learners.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v3.4.0-emerald?style=flat-square&color=10b981" alt="Version 3.4.0" />
  <img src="https://img.shields.io/badge/android-9.0_%E2%80%94_16.0-blue?style=flat-square&color=3b82f6" alt="Android Compatibility" />
  <img src="https://img.shields.io/badge/ads-0%25_zero_ads-purple?style=flat-square&color=8b5cf6" alt="Zero Ads" />
  <img src="https://img.shields.io/badge/privacy-offline_first-success?style=flat-square&color=059669" alt="Offline First" />
  <img src="https://img.shields.io/badge/license-MIT-gray?style=flat-square" alt="License" />
</p>

---

## 🔗 Quick Links

| Destination | Link |
| :--- | :--- |
| 🌐 **Official Website (StudyTimer Web)** | [https://studytimer.site](https://studytimer.site/) |
| 📱 **Android App Page** | [https://studytimer.site/app](https://studytimer.site/app) |
| 📥 **Direct APK Download** | [StudyTimer-release.apk (v3.4.1)](https://github.com/JAIstudio-source/StudyTimer-releases/releases/latest/download/StudyTimer-release.apk) |
| 📚 **Releases & User Guide** | [StudyTimer-releases](https://github.com/JAIstudio-source/StudyTimer-releases) |
| 📖 **Privacy Policy** | [Privacy Policy](https://studytimer.site/privacy.html) |
| 📜 **Terms of Service** | [Terms of Service](https://studytimer.site/terms.html) |
| 🗑️ **Account & Data Deletion** | [Self-Serve Deletion Portal](https://studytimer.site/delete-account.html) |
| 💬 **Contact Support** | [Contact Form](https://studytimer.site/contact.html) • `studytimer737@gmail.com` |

---

## 🎯 Why StudyTimer?

Most timer and study apps on mobile app stores are overloaded with intrusive 30-second video advertisements, expensive monthly subscriptions, locked basic analytics, and excessive background trackers.

**StudyTimer was created to be the exact opposite:**
- **100% Free Forever**: Every feature, analytics chart, custom subject, and Pomodoro mode is fully unlocked with zero fees.
- **Zero Advertisements**: No banner ads, interstitial popups, or rewarded video interruptions that break deep study flow.
- **Offline-First by Design**: All timers, subjects, and study sessions write immediately to an on-device encrypted database. You never need an internet connection to study.
- **Optional Encrypted Cloud Sync**: Seamlessly sync streaks and backups across Android and web browsers with Supabase PostgreSQL and Row Level Security.
- **Strict Student Privacy**: Fully compliant with India's **Digital Personal Data Protection Act, 2023 (DPDP Act)** and global privacy standards.

---

## ✨ Key Features

### 1. ⏳ Flexible Focus Modes & PYQ Practice
- **Classic Stopwatch**: Tap to start, pause, and log unstructured study sessions with millisecond precision.
- **Customizable Pomodoro**: Preset 25/5 or 50/10 intervals, or dial in custom focus/break periods with automated session cycles.
- **PYQ Question Practice (Android v3.4.0)**: Chapter-wise JEE Main, NEET & CA Foundation practice with custom question counts, pace tracking, and KaTeX solutions.
- **Dynamic Landscape Desk Clock**: Transform your phone or tablet into an ambient desk clock while studying.

### 2. 📚 Subject Tracking, Planner & Goal Matrix
- Unlimited custom subjects (e.g., *Mathematics*, *Organic Chemistry*, *Data Structures*, *Constitutional Law*) with custom hex colors.
- **Daily Planner & Weekly Goal Matrix**: Organize tasks, sync with Android home screen widgets (`Study`, `Tasks`, `Matrix Goal`), and track daily/weekly targets.

### 3. 🎧 Ambient Study Soundscapes
- Built-in soothing background sounds engineered to mask distractions and trigger deep focus:
  - 🌧️ *Gentle Rain*
  - 🪵 *Cozy Fireplace*
  - 🌊 *Rolling Ocean Waves*
  - 🔔 *Soft Temple Bells*

### 4. 📈 Consistency Analytics & Streak Heatmaps
- **Monthly Heatmap Calendar**: Visual GitHub-style contribution grid of your daily study intensity.
- **Streak Protection**: Track current and best streaks with automated rollover handling.
- **Weekly Summary Cards**: Generate and export high-resolution performance cards to share with study groups or mentors.

### 5. ⚡ StudyTimer Web & Live Leaderboard
- Don't have your phone nearby? Open [studytimer.site](https://studytimer.site/) on your laptop, tablet, or phone.
- Full offline IndexedDB support, **Studio Backgrounds (Wallpapers, Videos & YouTube Loops)**, **Live Student Leaderboard**, and optional real-time Supabase cloud sync.

---

## 📱 App Screenshots

| Home Timer | Subject Analytics | Monthly Heatmap | Pomodoro Mode |
| :---: | :---: | :---: | :---: |
| <img src="assets/screenshots/timer_homescreen.webp" width="180" /> | <img src="assets/screenshots/screen_11_subjects.webp" width="180" /> | <img src="assets/screenshots/history_calender.webp" width="180" /> | <img src="assets/screenshots/screen_09_pomodoro.webp" width="180" /> |

---

## 🛠️ Architecture & Tech Stack

```
StudyTimer Architecture
├── Android Client (Kotlin)
│   ├── UI: Custom Canvas Views (TimerRingView, HeatmapView, WeeklyCardView)
│   ├── Storage: Room / SQLite (Offline-First Local Persistence)
│   ├── Services: Foreground TimerService with WakeLock and Notification Channels
│   └── Networking: OkHttp / Supabase Kotlin SDK with TLS 1.3
├── Web Platform (Modern Web Standards)
│   ├── Frontend: Vanilla ES6+, Semantic HTML5, Modern CSS Variables
│   ├── Storage: IndexedDB, LocalStorage, Service Worker (PWA offline caching)
│   └── Analytics: Vercel Web Analytics & Speed Insights
└── Backend & Cloud Infrastructure
    ├── Database: Supabase PostgreSQL with strict Row Level Security (RLS)
    ├── Security: SECURITY DEFINER RPCs with immutable search_path and rate clamps
    └── Hosting: Vercel Edge Global CDN
```

---

## 🔒 Security & Privacy Standards

In accordance with our strict engineering and privacy mandates:
- **Zero Public Admin Dashboards**: No client-side administrative HTML panels or exposed inspection UIs.
- **Strict Row Level Security (RLS)**: Wildcard open policies (`USING (true) WITH CHECK (true)`) are strictly banned. All mutations use velocity-verified PostgreSQL functions (`record_study_session_leaderboard`, `sync_study_progress_leaderboard`, `sync_offline_study_sessions`).
- **Data Minimization**: We never access contacts, GPS location, microphone, camera, or SMS.
- **1-Click Permanent Deletion**: Users can delete all cloud data and profiles instantly at [delete-account.html](https://studytimer.site/delete-account.html).

---

## 🚀 Getting Started

### Install on Android
1. Download [`StudyTimer-release.apk`](https://github.com/JAIstudio-source/StudyTimer-releases/releases/latest/download/StudyTimer-release.apk) directly to your Android device.
2. Tap the downloaded APK to install (enable "Install unknown apps" if prompted).
3. Open StudyTimer and start your first focus session immediately — zero account required.
4. For more help, see the [User Guide](https://github.com/JAIstudio-source/StudyTimer-releases/blob/main/GUIDE.md).

---

## 📬 Support & Community

- **Official Email**: `studytimer737@gmail.com`
- **Releases & Guide**: [StudyTimer-releases](https://github.com/JAIstudio-source/StudyTimer-releases)
- **Contact**: [studytimer.site/contact](https://studytimer.site/contact)

---

<p align="center">
  <sub>© 2026 StudyTimer. Made with care for students everywhere.</sub>
</p>
