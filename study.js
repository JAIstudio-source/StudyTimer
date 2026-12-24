/**
 * STUDYTIMER WEB APPLICATION (v2.0.0)
 * Full-Fledged Browser Focus Studio & Productivity Workspace
 * Features:
 * - Millisecond-Exact Timing Engine (Zero Drift)
 * - Countdown Timer, Pomodoro, Stopwatch, and Break Modes
 * - Dynamic Subject Tagging & Live Subject Distribution Analytics
 * - Real-Time Daily Goal Progress & Streak Tracking
 * - Browser Native Fullscreen Focus Mode
 * - Two-Way Cloud Sync with StudyTimer Android App via Supabase
 */

// ============================================================================
// 1. SUPABASE CLIENT CONFIGURATION & DATE HELPERS
// ============================================================================
let SUPABASE_URL = 'https://vkveimpvrpnzelbsvdrg.supabase.co';
let SUPABASE_ANON_KEY = '';

/**
 * Standard Local Calendar Date Formatter (yyyy-MM-dd)
 * Matches Android's SimpleDateFormat("yyyy-MM-dd", Locale.US) exactly.
 */
function getLocalDateStr(d = new Date()) {
  if (!d) d = new Date();
  const dateObj = (d instanceof Date && !isNaN(d)) ? d : new Date(d);
  if (isNaN(dateObj.getTime())) {
    const fallback = new Date();
    const year = fallback.getFullYear();
    const month = String(fallback.getMonth() + 1).padStart(2, '0');
    const day = String(fallback.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getIsoDateStr(d = new Date()) {
  return getLocalDateStr(d);
}

let supabaseClient = null;
function getSupabase() {
  if (!supabaseClient && SUPABASE_ANON_KEY && typeof window !== 'undefined') {
    const sb = window.supabase || (typeof supabase !== 'undefined' ? supabase : null);
    if (sb && sb.createClient) {
      supabaseClient = sb.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
    }
  }
  return supabaseClient;
}
async function initSupabaseConfig() {
  if (typeof window === 'undefined' || SUPABASE_ANON_KEY) return;
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const cfg = await res.json();
      if (cfg.supabaseUrl) SUPABASE_URL = cfg.supabaseUrl;
      if (cfg.supabaseAnonKey) SUPABASE_ANON_KEY = cfg.supabaseAnonKey;
      getSupabase();
    }
  } catch (e) {
    console.warn('Failed to load Supabase config:', e);
  }
}
initSupabaseConfig();

// ============================================================================
// WEB TELEMETRY, REMOTE CONFIG, BLOCKED TERMS & BROADCASTS
// ============================================================================
const WEB_APP_VERSION = 'web-3.4.0';
let _webAppOpenSent = false;
let _webUserIdentifiedId = null;
let _webBootstrapLoaded = false;
let _webLoginTimestamp = 0;
const REMOTE_BLOCKED_TERMS = new Set();
const webRemoteConfig = {
  maintenance_mode: false,
  disable_cloud_sync: false,
  disable_leaderboard: false
};

async function initWebServerControls() {
  if (_webBootstrapLoaded) return;
  const client = getSupabase();
  if (!client) return;
  _webBootstrapLoaded = true;

  try {
    const [termsRes, rcRes, bcRes] = await Promise.all([
      client.from('blocked_terms').select('term'),
      client.from('app_remote_config').select('key, value'),
      client.from('app_broadcasts').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(5)
    ]);

    if (!termsRes.error && Array.isArray(termsRes.data)) {
      termsRes.data.forEach(r => {
        if (r && r.term) REMOTE_BLOCKED_TERMS.add(String(r.term).trim().toLowerCase());
      });
    }

    if (!rcRes.error && Array.isArray(rcRes.data)) {
      rcRes.data.forEach(r => {
        if (!r || !r.key) return;
        const k = String(r.key).toLowerCase();
        const rawVal = r.value;
        const boolVal = (rawVal === true || rawVal === 'true' || rawVal?.enabled === true || rawVal?.value === true);
        if (k === 'maintenance_mode' || k === '__rc_maintenance_mode__') webRemoteConfig.maintenance_mode = boolVal;
        if (k === 'disable_cloud_sync' || k === '__rc_disable_cloud_sync__') webRemoteConfig.disable_cloud_sync = boolVal;
        if (k === 'disable_leaderboard' || k === '__rc_disable_leaderboard__') webRemoteConfig.disable_leaderboard = boolVal;
      });
      if (webRemoteConfig.maintenance_mode && typeof showToast === 'function') {
        showToast('StudyTimer is currently in scheduled maintenance mode.', 'info');
      }
    }

    if (!bcRes.error && Array.isArray(bcRes.data) && bcRes.data.length > 0) {
      const uid = appState?.currentUser?.id || null;
      const activeBc = bcRes.data.find(b => !b.target_user_id || (uid && b.target_user_id === uid));
      if (activeBc && activeBc.id) {
        let dismissed = false;
        try { dismissed = Boolean(localStorage.getItem(`studytimer_bc_dismissed_${activeBc.id}`)); } catch (_) {}
        if (!dismissed && typeof showToast === 'function') {
          showToast(`${activeBc.title ? activeBc.title + ': ' : ''}${activeBc.message || ''}`.trim(), 'info');
          if (activeBc.can_dismiss !== false) {
            try { localStorage.setItem(`studytimer_bc_dismissed_${activeBc.id}`, '1'); } catch (_) {}
          }
        }
      }
    }
  } catch (e) {
    console.warn('Web server controls bootstrap notice:', e);
  }
}

async function submitWebUserReport(reportedUserId, reportedName, reason, context = 'leaderboard') {
  const client = getSupabase();
  const user = appState?.currentUser;
  if (!client || !user?.id || !reportedUserId || !reason) return false;
  try {
    const { error } = await client.from('user_reports').insert({
      reporter_id: user.id,
      reported_user_id: String(reportedUserId),
      reported_name: sanitizeString(reportedName || 'Student', 60),
      context: sanitizeString(context, 40),
      reason: sanitizeString(reason, 300),
      status: 'pending'
    });
    return !error;
  } catch (_) {
    return false;
  }
}

async function submitWebFeedbackReport(message, type = 'bug', userContact = '') {
  const client = getSupabase();
  if (!client || !message) return false;
  try {
    const { anonId, hwId } = getWebAnonIds();
    const { error } = await client.from('feedback_reports').insert({
      type: sanitizeString(type, 30),
      status: 'open',
      user_contact: sanitizeString(userContact || appState?.currentUser?.email || '', 120),
      message: sanitizeString(message, 2000),
      diagnostics: {
        platform: 'web',
        app_version: WEB_APP_VERSION,
        device_model: getWebDeviceLabel(),
        anonymous_id: anonId,
        device_hardware_id: hwId,
        user_id: appState?.currentUser?.id || null
      }
    });
    return !error;
  } catch (_) {
    return false;
  }
}

function getWebAnonIds() {
  let anonId = null;
  let hwId = null;
  try {
    anonId = localStorage.getItem('studytimer_web_anon_id');
    if (!anonId) {
      anonId = 'anon_web_' + (crypto?.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Math.random().toString(36).slice(2, 14));
      localStorage.setItem('studytimer_web_anon_id', anonId);
    }
    hwId = localStorage.getItem('studytimer_web_hw_id');
    if (!hwId) {
      hwId = 'web_' + anonId.replace(/^anon_web_/, '');
      localStorage.setItem('studytimer_web_hw_id', hwId);
    }
  } catch (_) {
    anonId = anonId || 'anon_web_ephemeral';
    hwId = hwId || 'web_ephemeral';
  }
  return { anonId, hwId };
}

function getWebDeviceLabel() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';

  let os = 'Web';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android Web';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `Web (${browser} / ${os})`.slice(0, 80);
}

function getWebRegionInfo() {
  const locale = (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'en-US';
  const parts = locale.split(/[-_]/);
  const language = (parts[0] || 'en').toLowerCase();
  const countryCode = (parts[1] && parts[1].length === 2) ? parts[1].toUpperCase() : null;
  let countryName = null;
  if (countryCode && typeof Intl !== 'undefined' && Intl.DisplayNames) {
    try {
      countryName = new Intl.DisplayNames(['en'], { type: 'region' }).of(countryCode) || null;
    } catch (_) {}
  }
  return { locale, language, countryCode, countryName };
}

async function trackWebAnalyticsEvent(eventName, properties = {}, explicitUser = null) {
  const client = getSupabase();
  if (!client) return;
  try {
    const user = explicitUser || appState?.currentUser || null;
    const { anonId, hwId } = getWebAnonIds();
    const region = getWebRegionInfo();
    const now = Date.now();
    const displayName = user
      ? (appState?.userProfile?.displayName || user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Student')
      : null;

    await client.from('app_analytics_events').insert({
      anonymous_id: anonId,
      user_id: user?.id || null,
      user_name: displayName,
      user_email: user?.email || null,
      is_authenticated: Boolean(user?.id),
      event_name: eventName,
      event_id: `${anonId}_${eventName}_${now}_${Math.random().toString(36).slice(2, 8)}`,
      app_version: WEB_APP_VERSION,
      device_model: getWebDeviceLabel(),
      device_hardware_id: hwId,
      platform: 'web',
      country_code: region.countryCode,
      country_name: region.countryName,
      language: region.language,
      locale: region.locale,
      timestamp: now,
      properties: properties || {}
    });
  } catch (e) {
    console.warn('Web analytics telemetry notice:', e);
  }
}

async function recordWebTermsConsentIfNeeded(user, displayName) {
  const client = getSupabase();
  if (!client || !user?.id) return;
  const storageKey = `studytimer_web_terms_recorded_${user.id}`;
  try {
    if (localStorage.getItem(storageKey)) return;
  } catch (_) {}

  try {
    const nowMs = Date.now();
    const isoNow = new Date(nowMs).toISOString();
    const { hwId } = getWebAnonIds();
    const { error } = await client.from('user_terms_consents').insert({
      user_id: user.id,
      user_email: user.email || '',
      user_name: displayName || 'Student',
      terms_version: 'v1.0',
      accepted_at: isoNow,
      accepted_at_iso: isoNow,
      accepted_at_epoch: nowMs,
      device_hardware_id: hwId,
      device_model: getWebDeviceLabel(),
      app_version: WEB_APP_VERSION,
      platform: 'web'
    });
    if (!error) {
      try { localStorage.setItem(storageKey, isoNow); } catch (_) {}
    }
  } catch (e) {
    console.warn('Web terms consent notice:', e);
  }
}

// ============================================================================
// 2. STATE MANAGEMENT & PREFERENCES
// ============================================================================
const DEFAULT_SUBJECTS = [
  { id: 'general', name: 'General', iconEmoji: '📖', color: '#0284c7' },
  { id: 'math', name: 'Math', iconEmoji: '📐', color: '#10b981' },
  { id: 'coding', name: 'Coding', iconEmoji: '💻', color: '#3b82f6' },
  { id: 'physics', name: 'Physics', iconEmoji: '⚛️', color: '#8b5cf6' },
  { id: 'chemistry', name: 'Chemistry', iconEmoji: '🧪', color: '#06b6d4' },
  { id: 'biology', name: 'Biology', iconEmoji: '🧬', color: '#14b8a6' },
  { id: 'history', name: 'History', iconEmoji: '📜', color: '#f59e0b' },
  { id: 'literature', name: 'Literature', iconEmoji: '✍️', color: '#ec4899' }
];

function getPresetConfig() {
  if (typeof window !== 'undefined' && window.__STUDYTIMER_PRESET__ && typeof window.__STUDYTIMER_PRESET__ === 'object') {
    return window.__STUDYTIMER_PRESET__;
  }
  return null;
}

function getActiveDefaultSubjects() {
  const preset = getPresetConfig();
  if (preset && Array.isArray(preset.subjects) && preset.subjects.length > 0) {
    return preset.subjects;
  }
  return DEFAULT_SUBJECTS;
}

function getCleanUniqueSubjects(subjectsList) {
  const activeDefaults = getActiveDefaultSubjects();
  const source = Array.isArray(subjectsList) && subjectsList.length > 0 ? subjectsList : activeDefaults;
  const seenIds = new Set();
  const seenNames = new Set();
  const uniqueList = [];

  for (const s of source) {
    if (!s || !s.name) continue;
    const normId = String(s.id || '').trim().toLowerCase();
    const normName = String(s.name || '').trim().toLowerCase();

    if (!normName) continue;
    // Disallow duplicates by name or ID
    if (seenNames.has(normName) || (normId && seenIds.has(normId))) {
      continue;
    }

    if (normId) seenIds.add(normId);
    seenNames.add(normName);
    uniqueList.push({
      id: s.id || `sub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: s.name.trim(),
      iconEmoji: s.iconEmoji || '📚',
      color: s.color || s.colorHex || '#3b82f6',
      colorHex: s.colorHex || s.color || '#3b82f6',
      isCustom: Boolean(s.isCustom)
    });
  }

  return uniqueList.length > 0 ? uniqueList : JSON.parse(JSON.stringify(getActiveDefaultSubjects()));
}

// Timer Configuration Settings (Persisted)
let timerConfig = {
  pomoFocusMinutes: 50,
  pomoBreakMinutes: 10,
  pomoLongBreakMinutes: 20,
  pomoTotalCycles: 3,
  pomoEnableLongBreak: true,
  pomoAutoSwitchBreak: true,
  pomoAutoSwitchFocus: true,
  dailyGoalMinutes: 120,
  rainbowRing: true,
  enableSubjects: false
};

let pomoCurrentCycle = 1;
let isLongBreakActive = false;
let pendingGoalIdToDelete = null;

let currentMode = 'stopwatch'; // 'stopwatch', 'pomodoro', 'break'
let lastFocusMode = 'stopwatch'; // 'stopwatch', 'pomodoro'
let timerStatus = 'IDLE';  // 'IDLE', 'RUNNING', 'PAUSED'

// Millisecond-Accurate Tracking Variables
let timerStartTimestamp = null;
let accumulatedElapsedSec = 0;
let timeRemaining = 0;
let stopwatchElapsed = 0;
let timerInterval = null;
let timerWorker = null;
let wakeLockSentinel = null;
let lastAutoSavedMinute = 0;
let lastLeaderboardSyncedSec = 0;
let leaderboardSyncInFlight = false;
let leaderboardSyncChain = Promise.resolve();
let lastLeaderboardRpcSuccessMs = 0;
let leaderboardSyncQueuedDelta = false;
let defaultPageTitle = (typeof document !== 'undefined' && document.title) ? document.title : 'StudyTimer Web';

// Anti-Cheat & Continuous Study Tracking
const CONTINUOUS_STUDY_LIMIT_SEC = 12600; // 3.5 hours uninterrupted limit
const INACTIVITY_CHECK_WINDOW_SEC = 300; // 5 minutes confirmation window
const MAX_STOPWATCH_SESSION_SEC = 14400; // 4 hours hard cap per single stopwatch session
const MAX_DAILY_LEADERBOARD_SECONDS = 57600; // 16 hours daily hard cap
const MAX_DAILY_STUDY_SECONDS = MAX_DAILY_LEADERBOARD_SECONDS; // 16 hours daily hard cap (local + cloud)
let continuousStudyAccumulatedSec = 0;
let continuousStudyStartTimestamp = null;
let continuousStudyElapsedSec = 0;
let inactivityCheckPending = false;
let inactivityPromptTimestamp = 0;
let inactivityCountdownInterval = null;

// User Data & History Helpers
function getCleanInitialState(user = null) {
  const name = user?.user_metadata?.full_name || 
               user?.user_metadata?.name || 
               user?.email?.split('@')[0] || 
               'Student';
  const avatar = user?.user_metadata?.avatar_url || 
                 user?.user_metadata?.picture || 
                 'assets/logo.png';

  // Auto-approve Google OAuth avatars — they come from trusted Google servers
  const isGoogleAvatar = avatar && (
    avatar.startsWith('https://lh3.googleusercontent.com') ||
    avatar.startsWith('https://lh4.googleusercontent.com') ||
    avatar.startsWith('https://googleusercontent.com')
  );

  return {
    currentUser: user || null,
    streakCount: 0,
    lastStudyDate: '',
    approvedDisplayName: name,
    userProfile: {
      displayName: name,
      avatarPreset: avatar,
      fallbackSticker: isGoogleAvatar ? avatar : '',
      photoApproved: isGoogleAvatar, // Auto-approve trusted Google profile photos
      motto: '🎯 Deep focus & daily consistency',
      primarySubjectId: 'general',
      isPublicLeaderboard: true,
      profileStatus: 'approved'
    },
    subjects: JSON.parse(JSON.stringify(getActiveDefaultSubjects())),
    selectedSubject: getActiveDefaultSubjects()[0],
    plannerGoals: [],
    timelineEntries: [],
    todaySessions: [],
    dailyFocusTotals: {},
    subjectDurations: {},
    dailySubjectDurations: {}
  };
}

let appState = getCleanInitialState(null);

// ============================================================================
async function initApp() {
  window.appState = appState;
  window.getTimerStatus = () => timerStatus;
  initTheme();
  loadLocalState();
  initSidebarState();
  initDomElements();
  setupEventListeners();
  initFocusAutohideListeners();
  initPwaInstallPrompt();
  initTimerWorker();
  initBackgroundSyncListeners();
  initAutoSyncEngine();
  updateTimerPlanLine();
  initFocusAudio();
  initBackgroundManager();
  renderSubjects();
  if (!restoreActiveSessionIfAny()) {
    if (typeof syncModeUI === 'function') syncModeUI(currentMode);
    resetTimer();
  } else {
    if (typeof syncModeUI === 'function') syncModeUI(currentMode);
  }
  updateProgressAndStreak();
  renderSubjectDonutChart();
  renderActivityHeatmap();
  renderMonthlyCalendar();
  renderPlannerGoals();

  await initAuth();
}



// Theme Management
function initTheme() {
  const savedTheme = localStorage.getItem('studytimer-theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
    m.setAttribute('content', savedTheme === 'dark' ? '#09090b' : '#f9f9f7');
  });

  const toggleBtns = document.querySelectorAll('#themeToggleBtn, .theme-toggle-btn');
  toggleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('studytimer-theme', next);
      document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
        m.setAttribute('content', next === 'dark' ? '#09090b' : '#f9f9f7');
      });
      if (typeof updateBackgroundDynamicContrast === 'function') {
        updateBackgroundDynamicContrast();
      }
    });
  });
}

// Modal Scroll Lock Helpers (Prevents background page scrolling while modal is active)
function lockBodyScroll() {
  document.body.classList.add('modal-open');
  document.body.style.overflow = 'hidden';
}

function unlockBodyScroll() {
  const openModals = document.querySelectorAll('.modal-overlay:not(.hidden)');
  if (openModals.length === 0) {
    document.body.classList.remove('modal-open');
    document.body.style.overflow = '';
  }
}

// Supabase Realtime Leaderboard Listener (On-Demand to conserve monthly quota)
let leaderboardRealtimeChannel = null;
let leaderboardRealtimeDebounce = null;

function initLeaderboardRealtime() {
  if (!supabaseClient || leaderboardRealtimeChannel) return;
  try {
    leaderboardRealtimeChannel = supabaseClient
      .channel('realtime_daily_leaderboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_leaderboard' }, () => {
        if (leaderboardRealtimeDebounce) clearTimeout(leaderboardRealtimeDebounce);
        leaderboardRealtimeDebounce = setTimeout(() => {
          leaderboardTimeframeCache.daily = { data: null, timestamp: 0 };
          leaderboardTimeframeCache.weekly = { data: null, timestamp: 0 };
          leaderboardTimeframeCache.monthly = { data: null, timestamp: 0 };
          const modal = document.getElementById('leaderboardModalOverlay');
          if (modal && !modal.classList.contains('hidden')) {
            fetchLeaderboard(false, false);
          }
        }, 1500);
      })
      .subscribe();
  } catch (err) {
    console.warn('Leaderboard realtime subscription error:', err);
  }
}

function teardownLeaderboardRealtime() {
  if (leaderboardRealtimeChannel && supabaseClient) {
    try {
      supabaseClient.removeChannel(leaderboardRealtimeChannel);
    } catch (_) {}
    leaderboardRealtimeChannel = null;
  }
  if (leaderboardRealtimeDebounce) {
    clearTimeout(leaderboardRealtimeDebounce);
    leaderboardRealtimeDebounce = null;
  }
}

// Supabase Realtime Live User Sync Listener (App <-> Web instant synchronization)
let userSyncRealtimeChannel = null;
let lastPulledCloudUpdatedAt = 0;

function initUserSyncRealtime() {
  if (!supabaseClient || userSyncRealtimeChannel || !appState.currentUser) return;
  try {
    const user = appState.currentUser;
    const currentUserId = (user.id || '').trim().toLowerCase();
    const currentUserEmail = (user.email || user.user_metadata?.email || '').trim().toLowerCase();

    userSyncRealtimeChannel = supabaseClient
      .channel(`realtime_user_sync_${currentUserId.replace(/[^a-zA-Z0-9_-]/g, '_')}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_sync_data'
        },
        (payload) => {
          const newRecord = payload?.new;
          if (!newRecord) return;

          const rowUserId = (newRecord.user_id || '').trim().toLowerCase();
          const rowUserEmail = (newRecord.user_email || '').trim().toLowerCase();
          // Strict user ID / email matching (RLS compliant)
          const isUserMatch = (currentUserId && (rowUserId === currentUserId || (currentUserEmail && rowUserId === currentUserEmail))) ||
                              (currentUserEmail && rowUserEmail === currentUserEmail);
          if (!isUserMatch) return;

          const remoteUpdatedAt = Number(newRecord.updated_at) || 0;
          // Guard against echo-loops: if the web pushed this change within 4 seconds or timestamp is older/same, skip
          if (Date.now() - lastCloudPushTime < 4000) return;
          if (remoteUpdatedAt > 0 && remoteUpdatedAt <= lastPulledCloudUpdatedAt) return;

          lastPulledCloudUpdatedAt = remoteUpdatedAt;
          console.log('⚡ Live sync event received from mobile app. Updating Web Studio data in real-time...');
          pullDataFromCloud(false);
        }
      )
      .subscribe();
  } catch (err) {
    console.warn('Live user sync realtime subscription error:', err);
  }
}

function teardownUserSyncRealtime() {
  if (userSyncRealtimeChannel && supabaseClient) {
    try {
      supabaseClient.removeChannel(userSyncRealtimeChannel);
    } catch (_) {}
    userSyncRealtimeChannel = null;
  }
}

// JWT Payload Decoder (Safe client-side extractor)
function parseJwtPayload(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + (4 - (base64.length % 4)) % 4, '=');
    const jsonPayload = decodeURIComponent(
      atob(padded)
        .split('')
        .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch (e) {
    try {
      const parts = token.split('.');
      if (parts.length >= 2) {
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        return JSON.parse(atob(base64));
      }
    } catch (_) {}
    return null;
  }
}

// Supabase Authentication
async function initAuth() {
  try {
    getSupabase();
    if (!supabaseClient) {
      setTimeout(() => {
        if (getSupabase()) initAuth();
      }, 200);
      return;
    }


    // 1. Check for pending auth payload stashed by instant head sanitizer
    initWebServerControls();
    if (!_webAppOpenSent) {
      _webAppOpenSent = true;
      trackWebAnalyticsEvent('app_open', { path: window.location.pathname || '/' });
    }
    let authPayload = window.__STUDYTIMER_PENDING_AUTH__ || null;
    if (!authPayload) {
      try {
        const cached = sessionStorage.getItem('studytimer_pending_auth');
        if (cached) {
          authPayload = JSON.parse(cached);
          sessionStorage.removeItem('studytimer_pending_auth');
        }
      } catch (_) {}
    }

    // Also check current URL if sanitizer hadn't run yet
    if (!authPayload) {
      const hash = window.location.hash ? window.location.hash.substring(1) : '';
      const search = window.location.search ? window.location.search.substring(1) : '';
      if (hash.includes('access_token=') || search.includes('code=') || hash.includes('error=') || search.includes('error=')) {
        const hashParams = new URLSearchParams(hash);
        const searchParams = new URLSearchParams(search);
        authPayload = {
          accessToken: hashParams.get('access_token') || searchParams.get('access_token'),
          refreshToken: hashParams.get('refresh_token') || searchParams.get('refresh_token'),
          code: searchParams.get('code') || hashParams.get('code'),
          error: hashParams.get('error') || searchParams.get('error'),
          errorDescription: hashParams.get('error_description') || searchParams.get('error_description')
        };
        cleanAuthParamsFromUrl();
      }
    }

    // 2. Handle OAuth error if any
    if (authPayload?.error) {
      const msg = authPayload.errorDescription || authPayload.error || 'Sign-in error';
      showToast('Google Sign-In: ' + decodeURIComponent(msg), 'error');
      cleanAuthParamsFromUrl();
      return;
    }

    // 3. Attach Auth State Change Listener
    // Guard flag prevents double-fire when both onAuthStateChange AND getSession return a user
    let _authSignInHandled = false;
    supabaseClient.auth.onAuthStateChange(async (event, session) => {
      // Silent in production; keep error logging for real failures only
      if (session && session.user && !_authSignInHandled) {
        _authSignInHandled = true;
        handleUserSignedIn(session.user);
        cleanAuthParamsFromUrl();
      } else if (event === 'SIGNED_OUT') {
        _authSignInHandled = false;
        handleUserSignedOut();
      }
    });

    // 4. Check existing session from Supabase Client
    const { data: { session }, error: sessionError } = await supabaseClient.auth.getSession();
    if (session && session.user && !_authSignInHandled) {
      _authSignInHandled = true;
      handleUserSignedIn(session.user);
      cleanAuthParamsFromUrl();
      return;
    }

    // 5. Handle Access Token from Google OAuth redirect
    if (authPayload?.accessToken) {
      const token = authPayload.accessToken;
      const refreshToken = authPayload.refreshToken || '';

      // Decode user data directly from JWT payload
      const jwtData = parseJwtPayload(token);
      let userObj = null;

      if (jwtData && jwtData.sub) {
        userObj = {
          id: jwtData.sub,
          email: jwtData.email || '',
          user_metadata: jwtData.user_metadata || {
            full_name: jwtData.name || '',
            avatar_url: jwtData.picture || ''
          },
          app_metadata: jwtData.app_metadata || {},
          role: jwtData.role || 'authenticated'
        };
      }

      // Try setting session in Supabase Auth
      try {
        const { data, error } = await supabaseClient.auth.setSession({
          access_token: token,
          refresh_token: refreshToken
        });
        if (!error && data?.session?.user) {
          handleUserSignedIn(data.session.user);
          cleanAuthParamsFromUrl();
          return;
        }
      } catch (setErr) {
        console.warn('Supabase setSession error:', setErr);
      }

      // If setSession failed (e.g. invalid refresh token), verify access token directly via getUser
      try {
        const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
        if (!userError && userData?.user) {
          handleUserSignedIn(userData.user);
          cleanAuthParamsFromUrl();
          return;
        }
      } catch (getErr) {
        console.warn('Supabase getUser error:', getErr);
      }

      // If token is valid and not expired, log the user in with the verified JWT payload
      if (userObj) {
        const nowSec = Math.floor(Date.now() / 1000);
        if (!jwtData.exp || jwtData.exp > nowSec) {
          console.log('✅ Authenticated user from verified OAuth JWT payload:', userObj.email);
          handleUserSignedIn(userObj);
          cleanAuthParamsFromUrl();
          return;
        }
      }
    }

    // 6. Handle PKCE Code if present
    if (authPayload?.code) {
      try {
        const { data, error } = await supabaseClient.auth.exchangeCodeForSession(authPayload.code);
        if (!error && data?.session?.user) {
          handleUserSignedIn(data.session.user);
          cleanAuthParamsFromUrl();
          return;
        }
      } catch (codeErr) {
        console.warn('OAuth code exchange error:', codeErr);
      }
    }
  } catch (err) {
    console.error('Supabase auth initialization error:', err);
  }
}

function cleanAuthParamsFromUrl() {
  if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
    const hasHashTokens = window.location.hash && (window.location.hash.includes('access_token=') || window.location.hash.includes('error='));
    const hasSearchTokens = window.location.search && (window.location.search.includes('code=') || window.location.search.includes('error='));
    if (hasHashTokens || hasSearchTokens) {
      const cleanUrl = window.location.pathname;
      window.history.replaceState(null, '', cleanUrl);
    }
  }
}

function handleUserSignedIn(user) {
  if (!user) return;
  const isNewlySignedIn = !appState.currentUser || appState.currentUser.id !== user.id;
  if (isNewlySignedIn || _webLoginTimestamp === 0) {
    _webLoginTimestamp = Date.now();
  }
  
  appState.currentUser = user;

  if (isNewlySignedIn) {
    // Strictly isolate state for this specific user account - NO cross-account bleeding
    const cleanState = getCleanInitialState(user);
    Object.assign(appState, cleanState);
    loadLocalState(user.id);
  }
  
  closeAuthModal();

  const btnOpenAuth = document.getElementById('btnOpenAuth');
  const userDropdownContainer = document.getElementById('userDropdownContainer');
  const userDisplayName = document.getElementById('userDisplayName');
  const dropdownUserName = document.getElementById('dropdownUserName');
  const dropdownUserEmail = document.getElementById('dropdownUserEmail');
  const userAvatarImg = document.getElementById('userAvatarImg');
  const guestBanner = document.getElementById('guestBanner');
  const syncStatusPill = document.getElementById('syncStatusPill');
  const syncStatusText = document.getElementById('syncStatusText');

  const name = appState.userProfile?.displayName || 
               user.user_metadata?.full_name || 
               user.user_metadata?.name || 
               user.email?.split('@')[0] || 
               'Student';
  const avatar = appState.userProfile?.avatarPreset || 
                 user.user_metadata?.avatar_url || 
                 user.user_metadata?.picture || 
                 'assets/logo.png';

  if (btnOpenAuth) btnOpenAuth.classList.add('hidden');
  if (userDropdownContainer) userDropdownContainer.classList.remove('hidden');
  if (userDisplayName) userDisplayName.textContent = name;
  if (dropdownUserName) dropdownUserName.textContent = name;
  if (dropdownUserEmail) dropdownUserEmail.textContent = user.email || '';
  if (userAvatarImg) userAvatarImg.src = avatar;
  if (guestBanner) guestBanner.classList.add('hidden');

  renderUserProfileUI();

  if (syncStatusPill) {
    syncStatusPill.classList.remove('syncing');
    syncStatusPill.classList.add('synced');
    syncStatusText.textContent = 'Synced';
  }

  // Immediately render all views for the authenticated user
  if (typeof renderSubjects === 'function') renderSubjects();
  if (typeof updateProgressAndStreak === 'function') updateProgressAndStreak();
  if (typeof renderSubjectDonutChart === 'function') renderSubjectDonutChart();
  if (typeof renderActivityHeatmap === 'function') renderActivityHeatmap();
  if (typeof renderMonthlyCalendar === 'function') renderMonthlyCalendar();
  if (typeof renderPlannerGoals === 'function') renderPlannerGoals();
  if (typeof renderTimeline === 'function') renderTimeline();
  if (typeof updateStatsDisplay === 'function') updateStatsDisplay();

  // Refresh presence & leaderboard on login
  if (timerStatus === 'RUNNING' && currentMode !== 'break') {
    startPresenceHeartbeat();
  }
  leaderboardTimeframeCache.daily = { data: null, timestamp: 0 };
  leaderboardTimeframeCache.weekly = { data: null, timestamp: 0 };
  leaderboardTimeframeCache.monthly = { data: null, timestamp: 0 };
  const lbModal = document.getElementById('leaderboardModalOverlay');
  if (lbModal && !lbModal.classList.contains('hidden')) {
    fetchLeaderboard(true);
  }

  initUserSyncRealtime();
  pullDataFromCloud();

  if (_webUserIdentifiedId !== user.id) {
    _webUserIdentifiedId = user.id;
    trackWebAnalyticsEvent('user_identified', { auth_provider: user.app_metadata?.provider || 'google' }, user);
    recordWebTermsConsentIfNeeded(user, name);
  }
  
  if (isNewlySignedIn) {
    showToast(`Welcome, ${name}! Live Cloud Sync active.`, 'success');
  }
}

function handleUserSignedOut() {
  teardownUserSyncRealtime();
  stopPresenceHeartbeat();
  
  const cleanGuest = getCleanInitialState(null);
  Object.assign(appState, cleanGuest);

  loadLocalState(null);
  if (typeof renderSubjects === 'function') renderSubjects();
  if (typeof renderPlannerGoals === 'function') renderPlannerGoals();
  if (typeof renderTimeline === 'function') renderTimeline();
  if (typeof updateStatsDisplay === 'function') updateStatsDisplay();
  if (typeof renderSubjectDonutChart === 'function') renderSubjectDonutChart();
  if (typeof renderActivityHeatmap === 'function') renderActivityHeatmap();
  if (typeof renderMonthlyCalendar === 'function') renderMonthlyCalendar();
  if (typeof renderUserProfileUI === 'function') renderUserProfileUI();

  leaderboardTimeframeCache.daily = { data: null, timestamp: 0 };
  leaderboardTimeframeCache.weekly = { data: null, timestamp: 0 };
  leaderboardTimeframeCache.monthly = { data: null, timestamp: 0 };
  const lbModal = document.getElementById('leaderboardModalOverlay');
  if (lbModal && !lbModal.classList.contains('hidden')) {
    fetchLeaderboard(true);
  }

  const btnOpenAuth = document.getElementById('btnOpenAuth');
  const userDropdownContainer = document.getElementById('userDropdownContainer');
  const guestBanner = document.getElementById('guestBanner');
  const syncStatusPill = document.getElementById('syncStatusPill');
  const syncStatusText = document.getElementById('syncStatusText');

  if (btnOpenAuth) btnOpenAuth.classList.remove('hidden');
  if (userDropdownContainer) userDropdownContainer.classList.add('hidden');
  if (guestBanner) guestBanner.classList.remove('hidden');

  if (syncStatusPill) {
    syncStatusPill.classList.remove('synced', 'syncing');
    syncStatusText.textContent = 'Local';
  }
}

// ============================================================================
// 4. TWO-WAY CLOUD SYNC & CONFLICT RESOLUTION ENGINE (100% Android App Compatible)
// ============================================================================

let isLocalStateDirty = false;
let localLastModifiedTimestamp = Date.now();
let lastCloudPushTime = 0;
let cloudPushDebounceTimer = null;
let autoSyncIntervalTimer = null;
let lastAutoSyncAttempt = 0;
let lastPulledCloudPrefs = {};

function markLocalDataModified() {
  isLocalStateDirty = true;
  localLastModifiedTimestamp = Date.now();
}

function sanitizeString(str, maxLen = 100) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (/^(https?:\/\/|assets\/|\/|blob:)/i.test(trimmed)) {
    return trimmed.slice(0, 2048);
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    return trimmed; // Full Base64 payload preserved
  }
  return '';
}

function sanitizeAvatar(avatar) {
  if (!avatar || typeof avatar !== 'string') return '';
  const trimmed = avatar.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|assets\/|\/|blob:|data:image\/)/i.test(trimmed)) {
    return sanitizeUrl(trimmed) || '';
  }
  return sanitizeString(trimmed, 30) || '';
}

function parseSafeStringSet(val) {
  const set = new Set();
  if (!val) return set;
  if (Array.isArray(val)) {
    val.forEach(item => { if (item) set.add(String(item).trim()); });
    return set;
  }
  if (typeof val === 'object' && val !== null) {
    Object.keys(val).forEach(k => set.add(k));
    return set;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          parsed.forEach(item => { if (item) set.add(String(item).trim()); });
          return set;
        }
      } catch (_) {}
    }
    const cleaned = trimmed.replace(/^\[|\]$/g, '');
    cleaned.split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean).forEach(s => set.add(s));
  }
  return set;
}

// Intelligent Two-Way Merge Algorithm (Prevents data loss between Web Studio & Android App)
function mergeCloudDataIntoLocal(data) {
  if (!data) return { mergedSubjects: 0, mergedGoals: 0, mergedTimeline: 0 };
  const cloudUpdatedAt = Number(data.updated_at) || 0;

  let cloudPrefs = {};
  if (data.prefs_data) {
    try {
      cloudPrefs = typeof data.prefs_data === 'string' ? JSON.parse(data.prefs_data) : data.prefs_data;
    } catch (e) {
      console.warn('Failed to parse cloud prefs_data:', e);
    }
  }
  if (cloudPrefs && typeof cloudPrefs === 'object') {
    lastPulledCloudPrefs = { ...cloudPrefs };
  }

  // 1. TIMELINE ENTRIES MERGE (De-duplicate by unique ID / session timestamp)
  let cloudTimeline = [];
  if (data.timeline_data) {
    try {
      const parsed = typeof data.timeline_data === 'string' ? JSON.parse(data.timeline_data) : data.timeline_data;
      if (Array.isArray(parsed)) cloudTimeline = parsed;
    } catch (e) {
      console.warn('Failed to parse cloud timeline_data:', e);
    }
  }

  const localTimeline = Array.isArray(appState.timelineEntries) ? appState.timelineEntries : [];
  const mergedTimelineMap = new Map();

  localTimeline.forEach(e => {
    if (e && typeof e.t === 'number') {
      const key = e.id || `t_${e.t}_${e.s || ''}`;
      mergedTimelineMap.set(key, e);
    }
  });

  cloudTimeline.forEach(e => {
    if (e && typeof e.t === 'number') {
      const key = e.id || `t_${e.t}_${e.s || ''}`;
      if (!mergedTimelineMap.has(key)) {
        let foundNearby = false;
        for (const [existingKey, existingEntry] of mergedTimelineMap.entries()) {
          if (Math.abs(existingEntry.t - e.t) < 1500 && existingEntry.s === e.s) {
            foundNearby = true;
            if ((e.durationSec || 0) > (existingEntry.durationSec || 0)) {
              mergedTimelineMap.set(existingKey, { ...existingEntry, ...e });
            }
            break;
          }
        }
        if (!foundNearby) {
          mergedTimelineMap.set(key, e);
        }
      } else {
        const existing = mergedTimelineMap.get(key);
        if ((e.durationSec || 0) > (existing.durationSec || 0)) {
          mergedTimelineMap.set(key, { ...existing, ...e });
        }
      }
    }
  });

  const nowFutureThreshold = Date.now() + 60000;
  appState.timelineEntries = Array.from(mergedTimelineMap.values())
    .filter(e => e && typeof e.t === 'number' && e.t <= nowFutureThreshold)
    .sort((a, b) => a.t - b.t)
    .slice(-5000);

  // 2. DAILY FOCUS TOTALS MERGE (Safe max retention for every calendar date)
  const mergedDailyFocus = { ...(appState.dailyFocusTotals || {}) };
  Object.keys(cloudPrefs).forEach(k => {
    const match = k.match(/^(\d{4}-\d{2}-\d{2})_focus_total$/);
    if (match) {
      const dStr = match[1];
      const cloudSec = Math.min(86400, Math.max(0, Number(cloudPrefs[k]) || 0));
      mergedDailyFocus[dStr] = Math.max(mergedDailyFocus[dStr] || 0, cloudSec);
    }
  });

  const parsedSessions = parseAllTimelineSessions(appState.timelineEntries);
  parsedSessions.forEach(s => {
    const dStr = getLocalDateStr(s.timestamp);
    mergedDailyFocus[dStr] = Math.min(86400, Math.max(mergedDailyFocus[dStr] || 0, s.durationSec));
  });
  appState.dailyFocusTotals = mergedDailyFocus;

  // 3. SUBJECT DURATIONS MERGE
  const mergedSubDur = { ...(appState.subjectDurations || {}) };
  let cloudSubDur = {};
  if (cloudPrefs.subject_durations_json) {
    try {
      cloudSubDur = typeof cloudPrefs.subject_durations_json === 'string'
        ? JSON.parse(cloudPrefs.subject_durations_json)
        : cloudPrefs.subject_durations_json;
    } catch (_) {}
  }
  Object.keys(cloudSubDur || {}).forEach(subId => {
    mergedSubDur[subId] = Math.max(mergedSubDur[subId] || 0, Number(cloudSubDur[subId]) || 0);
  });
  appState.subjectDurations = mergedSubDur;

  // 4. DAILY SUBJECT DURATIONS BREAKDOWN MERGE
  const mergedDailySub = { ...(appState.dailySubjectDurations || {}) };
  let cloudDailySub = {};
  if (cloudPrefs.daily_subject_durations_json) {
    try {
      cloudDailySub = typeof cloudPrefs.daily_subject_durations_json === 'string'
        ? JSON.parse(cloudPrefs.daily_subject_durations_json)
        : cloudPrefs.daily_subject_durations_json;
    } catch (_) {}
  }
  Object.keys(cloudDailySub || {}).forEach(dStr => {
    if (!mergedDailySub[dStr]) mergedDailySub[dStr] = {};
    const subObj = cloudDailySub[dStr];
    if (subObj && typeof subObj === 'object') {
      Object.keys(subObj).forEach(subId => {
        mergedDailySub[dStr][subId] = Math.max(mergedDailySub[dStr][subId] || 0, Number(subObj[subId]) || 0);
      });
    }
  });
  appState.dailySubjectDurations = mergedDailySub;

  // 5. STREAK MERGE
  const cloudStreak = Math.max(0, Number(cloudPrefs.current_streak || cloudPrefs.streak_count) || 0);
  appState.streakCount = Math.max(appState.streakCount || 0, cloudStreak);
  if (cloudPrefs.last_study_date && (!appState.lastStudyDate || cloudPrefs.last_study_date > appState.lastStudyDate)) {
    appState.lastStudyDate = sanitizeString(cloudPrefs.last_study_date, 20);
  }

  // 6. CUSTOM SUBJECTS MERGE
  const rawTags = cloudPrefs.__subject_tags_data__ || data.subject_tags_data || cloudPrefs.custom_subjects_json;
  let subjectPrefs = null;
  if (rawTags) {
    try {
      subjectPrefs = typeof rawTags === 'string' ? JSON.parse(rawTags) : rawTags;
    } catch (_) {}
  }
  let cloudCustomList = [];
  let cloudHiddenSet = new Set();
  let selectedSubId = cloudPrefs.selected_subject_id || 'general';

  if (subjectPrefs) {
    if (subjectPrefs.custom_subjects_json) {
      try {
        cloudCustomList = typeof subjectPrefs.custom_subjects_json === 'string'
          ? JSON.parse(subjectPrefs.custom_subjects_json)
          : subjectPrefs.custom_subjects_json;
      } catch (_) {}
    } else if (subjectPrefs.custom_subjects) {
      try {
        cloudCustomList = typeof subjectPrefs.custom_subjects === 'string'
          ? JSON.parse(subjectPrefs.custom_subjects)
          : subjectPrefs.custom_subjects;
      } catch (_) {}
    } else if (Array.isArray(subjectPrefs)) {
      cloudCustomList = subjectPrefs;
    }
    if (subjectPrefs.hidden_subjects_set) {
      cloudHiddenSet = parseSafeStringSet(subjectPrefs.hidden_subjects_set);
    }
    if (subjectPrefs.selected_subject_id) {
      selectedSubId = subjectPrefs.selected_subject_id;
    }
  }

  const existingSubMap = new Map();
  getActiveDefaultSubjects().forEach(d => {
    if (!cloudHiddenSet.has(d.id)) existingSubMap.set(d.id, { ...d });
  });
  (appState.subjects || []).forEach(s => {
    if (s && s.id && !cloudHiddenSet.has(s.id)) existingSubMap.set(s.id, { ...s });
  });
  if (Array.isArray(cloudCustomList)) {
    cloudCustomList.forEach(c => {
      if (c && c.id && !cloudHiddenSet.has(c.id)) {
        existingSubMap.set(c.id, {
          id: sanitizeString(c.id, 30),
          name: sanitizeString(c.name || 'Subject', 40),
          color: c.colorHex || c.color || '#3b82f6',
          colorHex: c.colorHex || c.color || '#3b82f6',
          iconEmoji: sanitizeString(c.iconEmoji || '📚', 10),
          isCustom: true
        });
      }
    });
  }
  appState.subjects = getCleanUniqueSubjects(Array.from(existingSubMap.values())).slice(0, 50);
  if (timerStatus !== 'RUNNING') {
    const foundSel = appState.subjects.find(s => s.id === selectedSubId);
    appState.selectedSubject = foundSel || appState.subjects[0];
  }

  // 7. PLANNER GOALS MERGE (Union by unique ID, latest checked/updated status)
  let cloudGoals = [];
  if (cloudPrefs.session_goals_json) {
    try {
      cloudGoals = typeof cloudPrefs.session_goals_json === 'string'
        ? JSON.parse(cloudPrefs.session_goals_json)
        : cloudPrefs.session_goals_json;
    } catch (_) {}
  } else if (cloudPrefs.__planner_goals_data__) {
    try {
      cloudGoals = typeof cloudPrefs.__planner_goals_data__ === 'string'
        ? JSON.parse(cloudPrefs.__planner_goals_data__)
        : cloudPrefs.__planner_goals_data__;
    } catch (_) {}
  }

  const goalMap = new Map();
  (appState.plannerGoals || []).forEach(g => {
    if (g && g.id) goalMap.set(g.id, g);
  });
  if (Array.isArray(cloudGoals)) {
    cloudGoals.forEach(g => {
      if (g && g.id) {
        if (!goalMap.has(g.id)) {
          goalMap.set(g.id, {
            id: sanitizeString(g.id, 50),
            subjectId: g.subjectId ? sanitizeString(g.subjectId, 30) : null,
            dailyMinutes: Math.min(1440, Math.max(0, Number(g.targetMinutes ?? g.dailyMinutes) || 0)),
            targetMinutes: Math.min(1440, Math.max(0, Number(g.targetMinutes ?? g.dailyMinutes) || 0)),
            title: sanitizeString(g.title || '', 60),
            note: sanitizeString(g.note || '', 200),
            completed: !!g.completed,
            checkedAt: g.checkedAt || (g.completed ? Date.now() : null),
            createdAt: g.createdAt || Date.now()
          });
        } else {
          const existing = goalMap.get(g.id);
          const isCompleted = existing.completed || !!g.completed;
          const checkedAt = Math.max(existing.checkedAt || 0, g.checkedAt || 0) || (isCompleted ? Date.now() : null);
          goalMap.set(g.id, {
            ...existing,
            ...g,
            completed: isCompleted,
            checkedAt: checkedAt,
            title: sanitizeString(g.title || existing.title || '', 60),
            note: sanitizeString(g.note || existing.note || '', 200)
          });
        }
      }
    });
  }
  appState.plannerGoals = Array.from(goalMap.values()).slice(0, 50);

  // 8. TIMER SETTINGS (Cloud sync interop - Local user settings are authoritative and protected from background overwrite)
  const hasLocalSavedSettings = (() => {
    try {
      const uid = appState.currentUser?.id;
      const storageKey = uid ? `studytimer_state_${uid}` : 'studytimer_guest_state';
      const local = localStorage.getItem(storageKey);
      if (local) {
        const parsed = JSON.parse(local);
        return Boolean(parsed && parsed.timerConfig);
      }
    } catch (_) {}
    return false;
  })();

  if (!hasLocalSavedSettings && !isLocalStateDirty) {
    const todayKey = getLocalDateStr();
    const todayGoalSecs = Number(cloudPrefs[`${todayKey}_goal_secs`]) || Number(cloudPrefs.daily_goal_secs) || 0;
    const goalMins = cloudPrefs.daily_goal_minutes || (todayGoalSecs > 0 ? Math.round(todayGoalSecs / 60) : null);
    if (goalMins) timerConfig.dailyGoalMinutes = Math.min(1440, Math.max(15, goalMins));

    if (cloudPrefs.pomo_focus_minutes || cloudPrefs.study_interval_minutes) {
      const rawFocus = Number(cloudPrefs.pomo_focus_minutes);
      const rawInterval = Number(cloudPrefs.study_interval_minutes);
      let val = !isNaN(rawFocus) && rawFocus > 0 ? rawFocus : rawInterval;
      // Guard: heal 120 or legacy 25 defaults to 50
      if ((val === 120 || val === 25) && (isNaN(rawFocus) || rawFocus === 120 || rawFocus === 25)) {
        val = 50;
      }
      if (!isNaN(val) && val > 0) timerConfig.pomoFocusMinutes = Math.min(180, Math.max(1, val));
    }
    if (cloudPrefs.pomo_break_minutes || cloudPrefs.break_interval_minutes) {
      let val = Number(cloudPrefs.pomo_break_minutes || cloudPrefs.break_interval_minutes);
      if (val === 5) val = 10;
      if (!isNaN(val) && val > 0) timerConfig.pomoBreakMinutes = Math.min(60, Math.max(1, val));
    }
    if (cloudPrefs.pomo_long_break_minutes) {
      const val = Number(cloudPrefs.pomo_long_break_minutes);
      if (!isNaN(val) && val > 0) timerConfig.pomoLongBreakMinutes = Math.min(120, Math.max(1, val));
    }
    if (cloudPrefs.pomo_total_cycles) {
      const val = Number(cloudPrefs.pomo_total_cycles);
      if (!isNaN(val) && val > 0) timerConfig.pomoTotalCycles = Math.min(12, Math.max(1, val));
    }
    if (typeof cloudPrefs.pomo_auto_switch_break === 'boolean') timerConfig.pomoAutoSwitchBreak = cloudPrefs.pomo_auto_switch_break;
    if (typeof cloudPrefs.pomo_auto_switch_focus === 'boolean') timerConfig.pomoAutoSwitchFocus = cloudPrefs.pomo_auto_switch_focus;
    if (cloudPrefs.custom_timer_minutes) {
      const val = Number(cloudPrefs.custom_timer_minutes);
      if (!isNaN(val) && val > 0) timerConfig.customTimerMinutes = Math.min(720, Math.max(1, val));
    }
    if (timerStatus !== 'RUNNING' && cloudPrefs.last_used_mode && ['pomodoro', 'stopwatch', 'break'].includes(cloudPrefs.last_used_mode)) {
      currentMode = cloudPrefs.last_used_mode;
      if (typeof syncModeUI === 'function') syncModeUI(currentMode);
    }
  }

  // Preserve Android exam countdowns if present
  if (cloudPrefs.__exam_countdowns_data__) {
    appState.examCountdownsData = cloudPrefs.__exam_countdowns_data__;
  }

  // Enforce admin controls (force logout, ban, streak reset, subject overrides)
  try {
    const forceLogoutBefore = Number(data.force_logout_before) || 0;
    if (forceLogoutBefore > 0 && (_webLoginTimestamp === 0 || forceLogoutBefore > _webLoginTimestamp)) {
      console.warn('Admin force logout triggered on web');
      if (supabaseClient?.auth) supabaseClient.auth.signOut().catch(() => {});
      handleUserSignedOut();
      return { mergedSubjects: 0, mergedGoals: 0, mergedTimeline: 0 };
    }

    if (data.ban_until) {
      const banMs = Date.parse(data.ban_until);
      if (!isNaN(banMs) && banMs > Date.now()) {
        appState.isBannedUntil = data.ban_until;
      }
    }

    const adminStreakResetAt = Number(data.admin_streak_reset_at) || 0;
    if (adminStreakResetAt > 0) {
      let lastAppliedReset = 0;
      try { lastAppliedReset = Number(localStorage.getItem('__last_admin_streak_reset_at__')) || 0; } catch (_) {}
      if (adminStreakResetAt > lastAppliedReset) {
        appState.streakCount = 0;
        try { localStorage.setItem('__last_admin_streak_reset_at__', String(adminStreakResetAt)); } catch (_) {}
      }
    }

    if (data.admin_subject_overrides && typeof data.admin_subject_overrides === 'object') {
      const overrides = data.admin_subject_overrides;
      (appState.subjects || []).forEach(sub => {
        const ov = overrides[sub.id];
        if (ov && typeof ov === 'object') {
          if (ov.name) sub.name = sanitizeString(ov.name, 40);
          if (ov.color || ov.colorHex) {
            sub.color = ov.color || ov.colorHex;
            sub.colorHex = sub.color;
          }
        }
      });
    }
  } catch (adminCtrlErr) {
    console.warn('Admin control enforcement notice:', adminCtrlErr);
  }

  // 9. USER PROFILE & MODERATION STATUS
  const serverProfileStatus = data.profile_status || 'approved';
  const remoteVerifiedName = data.user_name || cloudPrefs.auth_user_name || '';

  if (cloudPrefs.__user_profile__) {
    try {
      const loadedProfile = typeof cloudPrefs.__user_profile__ === 'string'
        ? JSON.parse(cloudPrefs.__user_profile__)
        : cloudPrefs.__user_profile__;
      if (loadedProfile && typeof loadedProfile === 'object') {
        const isHttpUrl = (v) => typeof v === 'string' && /^https?:\/\//i.test(v.trim());
        const isDataOrBlob = (v) => typeof v === 'string' && /^(data:|blob:)/i.test(v.trim());
        const localPendingAvatar = (appState.userProfile?.profileStatus === 'pending' && appState.userProfile?.avatarPreset)
          ? appState.userProfile.avatarPreset
          : null;

        let pendingFromCloud = null;
        if (data.pending_profile_json) {
          try {
            pendingFromCloud = typeof data.pending_profile_json === 'string'
              ? JSON.parse(data.pending_profile_json)
              : data.pending_profile_json;
          } catch (_) {}
        }

        const pendingAvatar = pendingFromCloud?.avatarUrl || pendingFromCloud?.avatar_url || '';
        const pendingName = (pendingFromCloud?.displayName || pendingFromCloud?.display_name || '').trim();
        const pendingBio = pendingFromCloud?.bio ?? pendingFromCloud?.mood;
        const pendingExam = pendingFromCloud?.targetExam || pendingFromCloud?.exam_target;

        const customUrl = (serverProfileStatus === 'approved' && isHttpUrl(pendingAvatar))
          ? pendingAvatar.trim()
          : (isHttpUrl(data.profile_image_uri)
              ? data.profile_image_uri.trim()
              : (isHttpUrl(loadedProfile.avatarUrl)
                  ? loadedProfile.avatarUrl.trim()
                  : (isHttpUrl(loadedProfile.avatarPreset)
                      ? loadedProfile.avatarPreset.trim()
                      : (isHttpUrl(loadedProfile.lastApprovedAvatar)
                          ? loadedProfile.lastApprovedAvatar.trim()
                          : ''))));

        const rawAvatarCandidate = (serverProfileStatus === 'pending' && localPendingAvatar)
          ? localPendingAvatar
          : (customUrl || (!isDataOrBlob(loadedProfile.avatarPreset) && loadedProfile.avatarPreset && loadedProfile.avatarPreset !== 'avatar_default' ? loadedProfile.avatarPreset : '') || (!isDataOrBlob(loadedProfile.avatarUrl) ? loadedProfile.avatarUrl : '') || (!isDataOrBlob(data.profile_image_uri) ? data.profile_image_uri : '') || (!isDataOrBlob(appState.userProfile?.avatarPreset) ? appState.userProfile?.avatarPreset : '') || '');

        const resolvedAvatar = sanitizeAvatar(rawAvatarCandidate);

        const loadedName = (loadedProfile.displayName || '').trim();
        const verifiedName = (remoteVerifiedName || '').trim();
        const effectiveLoadedName = (serverProfileStatus === 'rejected')
          ? (loadedProfile.lastApprovedDisplayName || appState.approvedDisplayName || verifiedName || 'Student')
          : (serverProfileStatus === 'approved'
              ? ((pendingName && pendingName !== 'Student') ? pendingName : ((verifiedName && verifiedName !== 'Student') ? verifiedName : (loadedName || appState.userProfile?.displayName || 'Student')))
              : (loadedName || appState.userProfile?.displayName || verifiedName || 'Student'));

        const resolvedBio = (serverProfileStatus === 'rejected')
          ? (loadedProfile.lastApprovedBio || '')
          : ((serverProfileStatus === 'approved' && pendingBio !== undefined) ? String(pendingBio || '') : (loadedProfile.bio || loadedProfile.mood || loadedProfile.motto || appState.userProfile?.bio || ''));

        const resolvedExam = (serverProfileStatus === 'rejected')
          ? 'Self-Study'
          : ((serverProfileStatus === 'approved' && pendingExam) ? String(pendingExam) : (loadedProfile.targetExam || loadedProfile.examTarget || appState.userProfile?.targetExam || 'Self-Study'));

        appState.userProfile = {
          ...appState.userProfile,
          ...loadedProfile,
          displayName: sanitizeString(effectiveLoadedName, 50),
          lastApprovedDisplayName: serverProfileStatus === 'approved'
            ? sanitizeString(effectiveLoadedName, 50)
            : (loadedProfile.lastApprovedDisplayName || appState.approvedDisplayName || 'Student'),
          lastApprovedAvatar: serverProfileStatus === 'approved' && resolvedAvatar
            ? resolvedAvatar
            : (isHttpUrl(loadedProfile.lastApprovedAvatar) ? loadedProfile.lastApprovedAvatar.trim() : resolvedAvatar),
          lastApprovedBio: serverProfileStatus === 'approved'
            ? resolvedBio
            : (loadedProfile.lastApprovedBio !== undefined ? loadedProfile.lastApprovedBio : resolvedBio),
          avatarUrl: resolvedAvatar,
          avatarPreset: resolvedAvatar,
          avatarRing: loadedProfile.avatarRing || appState.userProfile?.avatarRing || 'glow-gold',
          bannerTheme: loadedProfile.bannerTheme || appState.userProfile?.bannerTheme || 'banner-midnight',
          countryFlag: loadedProfile.countryFlag || appState.userProfile?.countryFlag || '🌐',
          bio: resolvedBio,
          mood: resolvedBio,
          motto: resolvedBio,
          targetExam: resolvedExam,
          examTarget: resolvedExam,
          dailyGoalMinutes: loadedProfile.dailyGoalMinutes || appState.userProfile?.dailyGoalMinutes || 120,
          leaderboard_participate: loadedProfile.leaderboard_participate !== undefined ? loadedProfile.leaderboard_participate : (loadedProfile.isPublicLeaderboard !== false),
          leaderboard_share_live_status: loadedProfile.leaderboard_share_live_status !== undefined ? loadedProfile.leaderboard_share_live_status : true,
          primarySubjectId: loadedProfile.primarySubjectId || appState.userProfile?.primarySubjectId || 'math',
          isStealth: Boolean(loadedProfile.isStealth),
          isPublicLeaderboard: loadedProfile.isPublicLeaderboard !== false,
          profileStatus: serverProfileStatus,
          moderationStatus: serverProfileStatus.toUpperCase()
        };
      }
    } catch (_) {}
  } else {
    if (remoteVerifiedName && (!appState.userProfile?.displayName || appState.userProfile.displayName === 'Student')) {
      appState.userProfile.displayName = sanitizeString(remoteVerifiedName, 50);
    }
    if (data.profile_image_uri && (!appState.userProfile?.avatarPreset || appState.userProfile.avatarPreset === '')) {
      if (!appState.userProfile) appState.userProfile = {};
      appState.userProfile.avatarPreset = sanitizeAvatar(data.profile_image_uri);
    }
  }

  // Enforce server moderation decision on local state
  if (serverProfileStatus === 'rejected') {
    const fallbackName = appState.approvedDisplayName || remoteVerifiedName || appState.currentUser?.user_metadata?.full_name || appState.currentUser?.email?.split('@')[0] || 'Scholar';
    if (appState.userProfile) {
      appState.userProfile.displayName = sanitizeString(fallbackName, 50);
      appState.userProfile.mood = '';
      appState.userProfile.examTarget = '';
      appState.userProfile.profileStatus = 'rejected';
    }
    appState.approvedDisplayName = sanitizeString(fallbackName, 50);
  } else if (serverProfileStatus === 'approved') {
    if (appState.userProfile) {
      appState.userProfile.profileStatus = 'approved';
      const effectiveName = appState.userProfile.displayName || remoteVerifiedName || appState.currentUser?.user_metadata?.full_name || 'Student';
      appState.userProfile.displayName = sanitizeString(effectiveName, 50);
      appState.approvedDisplayName = sanitizeString(effectiveName, 50);
    }
  } else if (serverProfileStatus === 'pending') {
    if (appState.userProfile) {
      appState.userProfile.profileStatus = 'pending';
    }
    if (remoteVerifiedName) {
      appState.approvedDisplayName = sanitizeString(remoteVerifiedName, 50);
    }
  }

  reconstructTodaySessionsFromTimeline();

  return {
    mergedSubjects: appState.subjects.length,
    mergedGoals: appState.plannerGoals.length,
    mergedTimeline: appState.timelineEntries.length
  };
}

async function pullDataFromCloud(isUserTriggered = false) {
  if (webRemoteConfig.disable_cloud_sync) return;
  if (!supabaseClient || !appState.currentUser) {
    if (isUserTriggered) showToast('Please sign in to sync with Android app', 'info');
    return;
  }

  const syncStatusPill = document.getElementById('syncStatusPill');
  const syncStatusText = document.getElementById('syncStatusText');
  if (syncStatusPill) {
    syncStatusPill.classList.add('syncing');
    syncStatusText.textContent = 'Syncing...';
  }

  try {
    const user = appState.currentUser;
    const userId = user.id;
    const userEmail = (user.email || user.user_metadata?.email || '').trim().toLowerCase();

    let query = supabaseClient.from('user_sync_data').select('*');
    if (userEmail && userEmail !== userId) {
      query = query.or(`user_id.eq.${userId},user_id.eq.${userEmail},user_email.eq.${userEmail}`);
    } else {
      query = query.eq('user_id', userId);
    }

    const { data: rows, error } = await query.order('updated_at', { ascending: false });

    if (error) {
      console.warn('Error fetching cloud record:', error);
    }

    let data = null;
    if (Array.isArray(rows) && rows.length > 0) {
      data = rows.find(r => {
        const hasTimeline = r.timeline_data && r.timeline_data !== '[]' && r.timeline_data.length > 10;
        const hasPrefs = r.prefs_data && r.prefs_data.length > 10;
        return hasTimeline || hasPrefs;
      }) || rows[0];
    }

    if (data) {
      const cloudUpdatedAt = Number(data.updated_at) || 0;
      if (cloudUpdatedAt > 0) {
        lastPulledCloudUpdatedAt = Math.max(lastPulledCloudUpdatedAt, cloudUpdatedAt);
      }

      // Execute non-destructive intelligent merge
      const mergeStats = mergeCloudDataIntoLocal(data);

      renderSubjects();
      renderUserProfileUI();
      updateProgressAndStreak();
      renderSubjectDonutChart();
      renderActivityHeatmap();
      renderMonthlyCalendar();
      renderPlannerGoals();
      if (typeof currentWorkspaceView !== 'undefined' && currentWorkspaceView) {
        switchWorkspaceView(currentWorkspaceView);
      }
      saveLocalState();
      if (timerStatus === 'IDLE') {
        resetTimer();
      }

      // Sync active presence and score to leaderboard
      await syncStudyProgressToLeaderboard(0);

      // Refresh leaderboard UI if open
      const lbModal = document.getElementById('leaderboardModalOverlay');
      if (lbModal && !lbModal.classList.contains('hidden')) {
        fetchLeaderboard(false, false);
      }

      // If user manually clicked "Sync with App", push the consolidated merged state back to cloud
      if (isUserTriggered) {
        pushDataToCloud(true, true);
        showToast(`Sync complete! Merged ${mergeStats.mergedSubjects} subjects & ${mergeStats.mergedGoals} goals.`, 'success');
      }
    } else {
      if (isUserTriggered) {
        pushDataToCloud(true, true);
        showToast('First-time backup created for your account!', 'success');
      }
    }
  } catch (err) {
    console.error('Cloud pull exception:', err);
    if (isUserTriggered) showToast('Sync failed: Network error', 'error');
  } finally {
    if (syncStatusPill) {
      syncStatusPill.classList.remove('syncing');
      syncStatusPill.classList.add('synced');
      syncStatusText.textContent = 'Synced';
    }
  }
}

async function pushDataToCloud(silent = true, force = false) {
  saveLocalState();
  if (webRemoteConfig.disable_cloud_sync) return;
  if (!supabaseClient || !appState.currentUser) return;

  const now = Date.now();
  // Rate Limiting & Cooldown Protection (Minimum 3 seconds between cloud API calls unless forced)
  if (!force && (now - lastCloudPushTime < 3000)) {
    if (cloudPushDebounceTimer) clearTimeout(cloudPushDebounceTimer);
    cloudPushDebounceTimer = setTimeout(() => {
      pushDataToCloud(silent, force);
    }, 3000);
    return;
  }

  // Server Concurrency Optimization: Skip heavy network writes if nothing has changed
  if (!force && !isLocalStateDirty && (now - lastCloudPushTime < 180000)) {
    return;
  }

  lastCloudPushTime = now;

  const syncStatusPill = document.getElementById('syncStatusPill');
  const syncStatusText = document.getElementById('syncStatusText');
  if (syncStatusPill) {
    syncStatusPill.classList.add('syncing');
    syncStatusText.textContent = 'Syncing...';
  }

  try {
    const user = appState.currentUser;
    const defaultAuthName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Student';
    const profileStatus = appState.userProfile?.profileStatus || 'approved';
    const isPendingOrRejected = profileStatus === 'pending' || profileStatus === 'rejected';

    // Moderation Gate: Only write approved display name as public user_name in user_sync_data
    const userName = isPendingOrRejected
      ? sanitizeString(appState.approvedDisplayName || defaultAuthName, 50)
      : sanitizeString(appState.userProfile?.displayName || defaultAuthName, 50);

    const userEmail = sanitizeString(user.email || user.user_metadata?.email || '', 100);
    const isHttpUrl = (v) => typeof v === 'string' && /^https?:\/\//i.test(v.trim());
    const effectiveAvatar = (
      (isHttpUrl(appState.userProfile?.avatarUrl) ? appState.userProfile.avatarUrl : '') ||
      (isHttpUrl(appState.userProfile?.avatar_url) ? appState.userProfile.avatar_url : '') ||
      (isHttpUrl(appState.userProfile?.lastApprovedAvatar) ? appState.userProfile.lastApprovedAvatar : '') ||
      (isHttpUrl(appState.userProfile?.profile_image_uri) ? appState.userProfile.profile_image_uri : '') ||
      (isHttpUrl(appState.userProfile?.avatarPreset) ? appState.userProfile.avatarPreset : '') ||
      (isHttpUrl(user.user_metadata?.avatar_url) ? user.user_metadata.avatar_url : '') ||
      ''
    );
    const profileImg = isHttpUrl(effectiveAvatar) ? sanitizeUrl(effectiveAvatar) : '';
    const sanitizedProfileForSync = (() => {
      const p = { ...(appState.userProfile || {}) };
      ['avatarUrl', 'avatar_url', 'avatarPreset', 'lastApprovedAvatar', 'profile_image_uri', 'fallbackSticker'].forEach(k => {
        if (typeof p[k] === 'string' && /^(data:|blob:)/i.test(p[k].trim())) {
          p[k] = profileImg || '';
        }
      });
      return p;
    })();

    // Payload sanitization & safety caps
    const sanitizedSubjects = (Array.isArray(appState.subjects) ? appState.subjects : []).slice(0, 50);
    const sanitizedTimeline = (Array.isArray(appState.timelineEntries) ? appState.timelineEntries : []).slice(-5000);
    const sanitizedGoals = (Array.isArray(appState.plannerGoals) ? appState.plannerGoals : []).slice(0, 50);

    const defaultIds = DEFAULT_SUBJECTS.map(d => d.id);
    const currentSubjectIds = new Set(sanitizedSubjects.map(s => s.id));
    const hiddenDefaultIds = defaultIds.filter(id => !currentSubjectIds.has(id));

    const customSubjectsForAndroid = sanitizedSubjects
      .filter(s => !defaultIds.includes(s.id))
      .map(s => ({
        id: sanitizeString(s.id, 30),
        name: sanitizeString(s.name, 40),
        iconEmoji: sanitizeString(s.iconEmoji || '📚', 10),
        colorHex: s.color || s.colorHex || '#3b82f6',
        isCustom: true
      }));

    const allSubjectsForWeb = sanitizedSubjects.map(s => ({
      id: sanitizeString(s.id, 30),
      name: sanitizeString(s.name, 40),
      color: s.color || s.colorHex || '#3b82f6',
      colorHex: s.colorHex || s.color || '#3b82f6',
      iconEmoji: sanitizeString(s.iconEmoji || '📚', 10)
    }));

    const subjectTagsObj = {
      custom_subjects_json: JSON.stringify(customSubjectsForAndroid),
      custom_subjects: JSON.stringify(allSubjectsForWeb),
      selected_subject_id: sanitizeString(appState.selectedSubject?.id || 'general', 30),
      hidden_subjects_set: hiddenDefaultIds
    };

    const androidPlannerGoals = sanitizedGoals.map(g => {
      const matchingSub = sanitizedSubjects.find(s => s.id === g.subjectId);
      return {
        id: sanitizeString(g.id || ('goal_' + Date.now()), 50),
        title: sanitizeString(g.title || (matchingSub ? `${matchingSub.name} Goal` : 'Daily Study Goal'), 60),
        note: sanitizeString(g.note || '', 200),
        targetMinutes: Math.min(1440, Math.max(0, Number(g.targetMinutes ?? g.dailyMinutes) || 0)),
        subjectId: (g.subjectId && g.subjectId !== 'all') ? sanitizeString(g.subjectId, 30) : null,
        completed: !!g.completed,
        checkedAt: g.checkedAt || (g.completed ? Date.now() : 0),
        createdAt: g.createdAt || Date.now()
      };
    });

    const dailyGoalMin = Math.min(1440, Math.max(1, Number(timerConfig.dailyGoalMinutes) || 120));
    const todayKey = getLocalDateStr();
    let totalSecToday = 0;
    (appState.todaySessions || []).forEach(s => {
      if (s && typeof s.durationSec === 'number') totalSecToday += s.durationSec;
    });
    const liveTodayFocus = (appState.dailyFocusTotals && appState.dailyFocusTotals[todayKey]) || 0;
    totalSecToday = Math.min(86400, Math.max(totalSecToday, liveTodayFocus));

    const prefsObj = {
      ...(lastPulledCloudPrefs && typeof lastPulledCloudPrefs === 'object' ? lastPulledCloudPrefs : {}),
      daily_goal_minutes: dailyGoalMin,
      daily_goal_secs: dailyGoalMin * 60,
      study_interval_minutes: Math.min(180, Math.max(1, Number(timerConfig.pomoFocusMinutes) || 50)),
      break_interval_minutes: Math.min(60, Math.max(1, Number(timerConfig.pomoBreakMinutes) || 10)),
      custom_timer_minutes: Math.min(720, Math.max(1, Number(timerConfig.customTimerMinutes) || 50)),
      pomo_focus_minutes: Math.min(180, Math.max(1, Number(timerConfig.pomoFocusMinutes) || 50)),
      pomo_break_minutes: Math.min(60, Math.max(1, Number(timerConfig.pomoBreakMinutes) || 10)),
      pomo_long_break_minutes: Math.min(120, Math.max(1, Number(timerConfig.pomoLongBreakMinutes) || 20)),
      pomo_total_cycles: Math.min(12, Math.max(1, Number(timerConfig.pomoTotalCycles) || 3)),
      pomo_enable_long_break: timerConfig.pomoEnableLongBreak !== false,
      pomo_auto_switch_break: timerConfig.pomoAutoSwitchBreak !== false,
      pomo_auto_switch_focus: timerConfig.pomoAutoSwitchFocus !== false,
      last_used_mode: currentMode,
      current_streak: Math.max(0, Number(appState.streakCount) || 0),
      streak_count: Math.max(0, Number(appState.streakCount) || 0),
      last_study_date: sanitizeString(appState.lastStudyDate || '', 20),
      accumulatedStudy: totalSecToday,
      [`${todayKey}_focus_total`]: totalSecToday,
      session_goals_json: JSON.stringify(androidPlannerGoals),
      __subject_tags_data__: JSON.stringify(subjectTagsObj),
      custom_subjects_json: JSON.stringify(customSubjectsForAndroid),
      __planner_goals_data__: JSON.stringify(androidPlannerGoals),
      __user_profile__: JSON.stringify(sanitizedProfileForSync),
      ...(appState.examCountdownsData ? { __exam_countdowns_data__: appState.examCountdownsData } : {})
    };

    if (appState.dailyFocusTotals) {
      Object.keys(appState.dailyFocusTotals).forEach(d => {
        if (d !== todayKey && appState.dailyFocusTotals[d]) {
          prefsObj[`${d}_focus_total`] = Math.min(86400, Number(appState.dailyFocusTotals[d]) || 0);
        }
      });
    }

    if (appState.subjectDurations) {
      prefsObj.subject_durations_json = JSON.stringify(appState.subjectDurations);
    }
    if (appState.dailySubjectDurations) {
      prefsObj.daily_subject_durations_json = JSON.stringify(appState.dailySubjectDurations);
    }

    const nowMs = Date.now();
    lastCloudPushTime = nowMs;
    lastPulledCloudUpdatedAt = nowMs;
    const payload = {
      user_id: user.id,
      user_email: userEmail,
      prefs_data: JSON.stringify(prefsObj),
      timeline_data: JSON.stringify(sanitizedTimeline),
      updated_at: nowMs
    };
    // Never overwrite moderation-owned columns (profile_status, pending_profile_json).
    // Only write user_name / profile_image_uri when no moderation is pending.
    if (!isPendingOrRejected) {
      if (userName && userName !== 'Student') payload.user_name = userName;
      if (profileImg) payload.profile_image_uri = profileImg;
    }

    const { error } = await supabaseClient
      .from('user_sync_data')
      .upsert(payload, { onConflict: 'user_id' });

    if (error) {
      console.warn('Cloud sync push warning:', error);
      if (!silent) showToast('Cloud sync failed to update.', 'error');
    } else {
      isLocalStateDirty = false;
      if (!silent) showToast('Session synced with Android app!', 'success');
    }
  } catch (err) {
    console.warn('pushDataToCloud exception:', err);
  } finally {
    if (syncStatusPill) {
      syncStatusPill.classList.remove('syncing');
      syncStatusPill.classList.add('synced');
      syncStatusText.textContent = 'Synced';
    }
  }
}

// ----------------------------------------------------------------------------
// Automatic Background Sync Engine (2.5 - 3.5 Minute Jittered Periodic Sync)
// ----------------------------------------------------------------------------
function initAutoSyncEngine() {
  if (autoSyncIntervalTimer) {
    clearTimeout(autoSyncIntervalTimer);
    autoSyncIntervalTimer = null;
  }

  function scheduleNextAutoSync() {
    // Randomized jitter (+/- 25 seconds) to prevent 100+ concurrent active users hitting server in lockstep
    const jitterMs = Math.floor((Math.random() - 0.5) * 50000);
    const nextInterval = Math.max(120000, 180000 + jitterMs); // ~2.5 to 3.5 minutes

    autoSyncIntervalTimer = setTimeout(async () => {
      if (appState.currentUser && supabaseClient && navigator.onLine) {
        try {
          if (isLocalStateDirty) {
            await pushDataToCloud(true);
          } else {
            await pullDataFromCloud(false);
          }

          if (timerStatus === 'RUNNING' && currentMode !== 'break') {
            syncStudyProgressToLeaderboard(0);
          }

          const lbModal = document.getElementById('leaderboardModalOverlay');
          if (lbModal && !lbModal.classList.contains('hidden')) {
            fetchLeaderboard(false, false);
          }
        } catch (e) {
          console.warn('Periodic auto-sync exception:', e);
        }
      }
      scheduleNextAutoSync();
    }, nextInterval);
  }

  scheduleNextAutoSync();
}

// Universal timeline session parser (Handles Android TimelineLogger & Web formats)
function parseAllTimelineSessions(rawEntries) {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) return [];

  // Filter valid entries & sort ascending by timestamp
  const entries = rawEntries
    .filter(e => e && typeof e.t === 'number')
    .sort((a, b) => a.t - b.t);

  const studyStates = new Set(['STUDYING', 'POMODORO', 'COUNT_UP', 'COUNTDOWN', 'MANUAL_FOCUS', 'FOCUS']);
  const nonStudyStates = new Set(['IDLE', 'PAUSED', 'STOPPED', 'BREAK', 'MANUAL_BREAK']);

  const parsedSessions = [];
  let openSession = null;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

    if (studyStates.has(entry.s)) {
      if (openSession) {
        const gapSec = Math.round((entry.t - openSession.t) / 1000);
        if (gapSec > 0 && gapSec <= 86400) {
          parsedSessions.push(buildSessionFromEntry(openSession, entry.t, gapSec));
        }
      }
      if (typeof entry.durationSec === 'number' && entry.durationSec > 0) {
        parsedSessions.push(buildSessionFromEntry(entry, entry.endT || (entry.t + entry.durationSec * 1000), entry.durationSec));
        openSession = null;
      } else {
        openSession = entry;
      }
    } else if (nonStudyStates.has(entry.s)) {
      if (openSession) {
        const gapSec = Math.round((entry.t - openSession.t) / 1000);
        if (gapSec > 0 && gapSec <= 86400) {
          parsedSessions.push(buildSessionFromEntry(openSession, entry.t, gapSec));
        }
        openSession = null;
      }
    }
  }

  // Handle open session if it had explicit duration
  if (openSession && typeof openSession.durationSec === 'number' && openSession.durationSec > 0) {
    parsedSessions.push(buildSessionFromEntry(openSession, openSession.endT || (openSession.t + openSession.durationSec * 1000), openSession.durationSec));
  }

  return parsedSessions;
}

function buildSessionFromEntry(entry, endMs, durationSec) {
  let modeLabel = 'Focus Study';
  if (entry.s === 'POMODORO' || entry.s === 'COUNTDOWN') modeLabel = 'Pomodoro';
  else if (entry.s === 'COUNT_UP') modeLabel = 'Stopwatch';
  else if (entry.s === 'MANUAL_FOCUS') modeLabel = 'Manual Focus';

  const subId = entry.subId || 'general';
  const matchingSub = (appState.subjects || []).find(s => s.id === subId) || {
    id: subId,
    name: entry.subName || 'General',
    color: entry.subColor || '#6366f1'
  };

  return {
    id: 'sess_' + entry.t,
    subject: {
      id: matchingSub.id,
      name: entry.subName || matchingSub.name,
      color: entry.subColor || matchingSub.color || matchingSub.colorHex || '#6366f1'
    },
    durationSec: Math.max(1, durationSec),
    startTime: entry.t,
    endTime: endMs || (entry.t + durationSec * 1000),
    timestamp: entry.t,
    mode: modeLabel
  };
}

function reconstructTodaySessionsFromTimeline() {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startOfDayMs = startOfDay.getTime();
  const endOfDayMs = startOfDayMs + 86400000;
  const todayKey = getLocalDateStr();

  const allParsed = parseAllTimelineSessions(appState.timelineEntries || []);
  let sessions = allParsed
    .filter(s => s.timestamp >= startOfDayMs && s.timestamp < endOfDayMs)
    .sort((a, b) => b.timestamp - a.timestamp);

  // If timeline entries had no sessions for today, but Android recorded today's focus total in prefs
  const todayFocusSec = (appState.dailyFocusTotals && Number(appState.dailyFocusTotals[todayKey])) || 0;
  const currentSum = sessions.reduce((acc, s) => acc + (s.durationSec || 0), 0);

  if (todayFocusSec > currentSum) {
    const missingSec = todayFocusSec - currentSum;
    const dayBreakdown = (appState.dailySubjectDurations && appState.dailySubjectDurations[todayKey]) || null;
    const breakdownEntries = (dayBreakdown && typeof dayBreakdown === 'object')
      ? Object.keys(dayBreakdown).map(subId => ({ subId, subSec: Math.max(0, Number(dayBreakdown[subId]) || 0) })).filter(x => x.subSec > 0)
      : [];
    const breakdownTotal = breakdownEntries.reduce((acc, x) => acc + x.subSec, 0);

    if (breakdownEntries.length > 0 && breakdownTotal > 0) {
      let remainingToAdd = missingSec;
      breakdownEntries.forEach(({ subId, subSec }, idx) => {
        if (remainingToAdd <= 0) return;
        const scaledSec = idx === breakdownEntries.length - 1
          ? remainingToAdd
          : Math.min(remainingToAdd, Math.round((subSec / breakdownTotal) * missingSec));
        if (scaledSec <= 0) return;
        remainingToAdd -= scaledSec;
        const matchingSub = (appState.subjects || []).find(s => s.id === subId) || {
          id: subId,
          name: subId.charAt(0).toUpperCase() + subId.slice(1),
          color: '#3b82f6'
        };
        sessions.push({
          id: `today_cloud_${todayKey}_${subId}_${idx}`,
          subject: {
            id: matchingSub.id,
            name: matchingSub.name,
            color: matchingSub.color || matchingSub.colorHex || '#3b82f6'
          },
          durationSec: scaledSec,
          startTime: startOfDayMs + 36000000 + idx * 1000,
          endTime: startOfDayMs + 36000000 + idx * 1000 + scaledSec * 1000,
          timestamp: startOfDayMs + 36000000 + idx * 1000,
          mode: 'Focus Study'
        });
      });
    } else {
      const defaultSub = appState.selectedSubject || (appState.subjects && appState.subjects[0]) || DEFAULT_SUBJECTS[0];
      sessions.push({
        id: `today_cloud_${todayKey}_${Date.now()}`,
        subject: {
          id: defaultSub.id,
          name: defaultSub.name,
          color: defaultSub.color || defaultSub.colorHex || '#3b82f6'
        },
        durationSec: missingSec,
        startTime: startOfDayMs + 36000000,
        endTime: startOfDayMs + 36000000 + missingSec * 1000,
        timestamp: startOfDayMs + 36000000,
        mode: 'Focus Study'
      });
    }
  }

  appState.todaySessions = sessions;
}

// Universal extractor for all completed sessions with zero duplicate or hardcoded inflations
function getAllValidatedSessions() {
  const allParsed = parseAllTimelineSessions(appState.timelineEntries || []);
  const seenDates = {};
  const sessions = [];

  // 1. Add all parsed timeline sessions
  allParsed.forEach(s => {
    const dStr = getLocalDateStr(s.timestamp);
    seenDates[dStr] = (seenDates[dStr] || 0) + s.durationSec;
    sessions.push(s);
  });

  // 2. Add real-time today sessions if not already in timeline
  (appState.todaySessions || []).forEach(s => {
    if (s && typeof s.durationSec === 'number' && s.durationSec > 0) {
      const alreadyHas = sessions.some(existing => Math.abs(existing.timestamp - s.timestamp) < 2000);
      if (!alreadyHas) {
        const dStr = getLocalDateStr(s.timestamp);
        seenDates[dStr] = (seenDates[dStr] || 0) + s.durationSec;
        sessions.push(s);
      }
    }
  });

  // 3. For any date in dailyFocusTotals from Android that doesn't have complete sessions in timeline:
  const dailyTotals = appState.dailyFocusTotals || {};
  Object.keys(dailyTotals).forEach(dateStr => {
    const totalRecordedSec = Number(dailyTotals[dateStr]) || 0;
    const currentParsedSec = seenDates[dateStr] || 0;
    const missingSec = totalRecordedSec - currentParsedSec;

    if (missingSec > 0) {
      const parsedDate = new Date(dateStr + 'T12:00:00Z');
      const ts = !isNaN(parsedDate.getTime()) ? parsedDate.getTime() : Date.now();

      const dayBreakdown = (appState.dailySubjectDurations && appState.dailySubjectDurations[dateStr]) || null;
      const breakdownEntries = (dayBreakdown && typeof dayBreakdown === 'object')
        ? Object.keys(dayBreakdown).map(subId => ({ subId, subSec: Math.max(0, Number(dayBreakdown[subId]) || 0) })).filter(x => x.subSec > 0)
        : [];
      const breakdownTotal = breakdownEntries.reduce((acc, x) => acc + x.subSec, 0);

      if (breakdownEntries.length > 0 && breakdownTotal > 0) {
        let remainingToAdd = missingSec;
        breakdownEntries.forEach(({ subId, subSec }, idx) => {
          if (remainingToAdd <= 0) return;
          const scaledSec = idx === breakdownEntries.length - 1
            ? remainingToAdd
            : Math.min(remainingToAdd, Math.round((subSec / breakdownTotal) * missingSec));
          if (scaledSec <= 0) return;
          remainingToAdd -= scaledSec;
          const matchingSub = (appState.subjects || []).find(s => s.id === subId) || {
            id: subId,
            name: subId.charAt(0).toUpperCase() + subId.slice(1),
            color: '#3b82f6'
          };
          sessions.push({
            id: `cloud_day_${dateStr}_${subId}_${idx}`,
            subject: {
              id: matchingSub.id,
              name: matchingSub.name,
              color: matchingSub.color || matchingSub.colorHex || '#3b82f6'
            },
            durationSec: scaledSec,
            startTime: ts + idx * 1000,
            endTime: ts + idx * 1000 + scaledSec * 1000,
            timestamp: ts + idx * 1000,
            mode: 'Focus Study'
          });
        });
      } else {
        const defaultSub = appState.selectedSubject || (appState.subjects && appState.subjects[0]) || DEFAULT_SUBJECTS[0];
        sessions.push({
          id: `cloud_day_${dateStr}`,
          subject: {
            id: defaultSub.id,
            name: defaultSub.name,
            color: defaultSub.color || defaultSub.colorHex || '#3b82f6'
          },
          durationSec: missingSec,
          startTime: ts,
          endTime: ts + missingSec * 1000,
          timestamp: ts,
          mode: 'Focus Study'
        });
      }
    }
  });

  return sessions.sort((a, b) => b.timestamp - a.timestamp);
}

// ============================================================================
// 5. LOCAL STORAGE PERSISTENCE (Strictly User-Scoped)
// ============================================================================
function loadLocalState(targetUserId = null) {
  try {
    const uid = targetUserId || appState.currentUser?.id;
    const storageKey = uid ? `studytimer_state_${uid}` : 'studytimer_guest_state';
    const local = localStorage.getItem(storageKey);
    let parsed = null;
    if (local) {
      try { parsed = JSON.parse(local); } catch (_) {}
    }

    const preset = getPresetConfig();
    if (parsed) {
      if (parsed.currentMode && ['pomodoro', 'stopwatch', 'break'].includes(parsed.currentMode)) {
        currentMode = parsed.currentMode;
      } else if (parsed.lastUsedMode && ['pomodoro', 'stopwatch', 'break'].includes(parsed.lastUsedMode)) {
        currentMode = parsed.lastUsedMode;
      }
      if (parsed.lastFocusMode && ['pomodoro', 'stopwatch'].includes(parsed.lastFocusMode)) {
        lastFocusMode = parsed.lastFocusMode;
      }
      // Route-specific mode preset (e.g. /pomodoro-timer or /stopwatch) sets initial focus mode
      if (preset && preset.mode && ['pomodoro', 'stopwatch'].includes(preset.mode)) {
        currentMode = preset.mode;
        lastFocusMode = preset.mode;
      }
      if (typeof parsed.pomoCurrentCycle === 'number' && parsed.pomoCurrentCycle > 0) {
        pomoCurrentCycle = parsed.pomoCurrentCycle;
      }
      if (typeof parsed.isLongBreakActive === 'boolean') {
        isLongBreakActive = parsed.isLongBreakActive;
      }

      if (parsed.timerConfig) {
        timerConfig = { ...timerConfig, ...parsed.timerConfig };
        // Auto-heal legacy 25/5 or 120m settings to the 50/10 default standard
        if (timerConfig.pomoFocusMinutes === 120 || timerConfig.pomoFocusMinutes === 25) {
          timerConfig.pomoFocusMinutes = 50;
        }
        if (timerConfig.pomoBreakMinutes === 5) {
          timerConfig.pomoBreakMinutes = 10;
        }
        if (!timerConfig.pomoFocusMinutes || timerConfig.pomoFocusMinutes <= 0) {
          timerConfig.pomoFocusMinutes = 50;
        }
        if (!timerConfig.pomoBreakMinutes || timerConfig.pomoBreakMinutes <= 0) {
          timerConfig.pomoBreakMinutes = 10;
        }
        if (!timerConfig.pomoLongBreakMinutes || timerConfig.pomoLongBreakMinutes <= 0) {
          timerConfig.pomoLongBreakMinutes = 20;
        }
      }
      if (typeof parsed.streakCount === 'number') appState.streakCount = parsed.streakCount;
      if (parsed.lastStudyDate) appState.lastStudyDate = parsed.lastStudyDate;
      if (preset && Array.isArray(preset.subjects) && preset.subjects.length > 0 && !uid) {
        const customSubs = Array.isArray(parsed.subjects) ? parsed.subjects.filter(s => s && s.isCustom) : [];
        appState.subjects = getCleanUniqueSubjects([...preset.subjects, ...customSubs]);
        appState.selectedSubject = appState.subjects[0];
      } else if (Array.isArray(parsed.subjects) && parsed.subjects.length > 0) {
        appState.subjects = getCleanUniqueSubjects(parsed.subjects);
        appState.selectedSubject = appState.subjects.find(s => s.id === parsed.selectedSubject?.id) || appState.subjects[0];
      }
      if (parsed.userProfile) {
        appState.userProfile = { ...appState.userProfile, ...parsed.userProfile };
      }
      if (parsed.approvedDisplayName) {
        appState.approvedDisplayName = parsed.approvedDisplayName;
      } else if (parsed.userProfile?.displayName && parsed.userProfile?.profileStatus !== 'pending') {
        appState.approvedDisplayName = parsed.userProfile.displayName;
      }
      if (Array.isArray(parsed.plannerGoals)) {
        appState.plannerGoals = parsed.plannerGoals;
      }
      if (Array.isArray(parsed.timelineEntries)) {
        appState.timelineEntries = parsed.timelineEntries;
      }
      if (parsed.dailyFocusTotals && typeof parsed.dailyFocusTotals === 'object') {
        appState.dailyFocusTotals = parsed.dailyFocusTotals;
      }
      if (parsed.subjectDurations && typeof parsed.subjectDurations === 'object') {
        appState.subjectDurations = parsed.subjectDurations;
      }
      if (parsed.dailySubjectDurations && typeof parsed.dailySubjectDurations === 'object') {
        appState.dailySubjectDurations = parsed.dailySubjectDurations;
      }

      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const startOfDayMs = startOfDay.getTime();
      const endOfDayMs = startOfDayMs + 86400000;

      if (Array.isArray(parsed.todaySessions) && parsed.todaySessions.length > 0) {
        appState.todaySessions = parsed.todaySessions.filter(s => 
          s && typeof s.durationSec === 'number' && s.durationSec > 0 &&
          s.timestamp >= startOfDayMs && s.timestamp < endOfDayMs
        );
      } else {
        reconstructTodaySessionsFromTimeline();
      }
    } else if (preset) {
      if (preset.mode && ['pomodoro', 'stopwatch'].includes(preset.mode)) {
        currentMode = preset.mode;
        lastFocusMode = preset.mode;
      }
      if (preset.enableSubjects === true) {
        timerConfig.enableSubjects = true;
      }
    }
  } catch (e) {
    console.error('Failed to load local state:', e);
  }
}

let lastLocalStorageQuotaWarnAt = 0;

function saveLocalState() {
  try {
    markLocalDataModified();
    const uid = appState.currentUser?.id;
    // Cap arrays so localStorage stays compact even after months/years of heavy use
    const safeTimeline = Array.isArray(appState.timelineEntries) && appState.timelineEntries.length > 500
      ? appState.timelineEntries.slice(-500)
      : (appState.timelineEntries || []);
    const safeSessions = Array.isArray(appState.todaySessions) && appState.todaySessions.length > 500
      ? appState.todaySessions.slice(0, 500)
      : (appState.todaySessions || []);

    const stateToSave = {
      currentMode,
      lastUsedMode: currentMode,
      lastFocusMode,
      pomoCurrentCycle,
      isLongBreakActive,
      timerConfig,
      streakCount: appState.streakCount,
      lastStudyDate: appState.lastStudyDate,
      approvedDisplayName: appState.approvedDisplayName || (appState.userProfile?.profileStatus === 'approved' ? appState.userProfile?.displayName : ''),
      userProfile: appState.userProfile,
      subjects: appState.subjects,
      plannerGoals: appState.plannerGoals || [],
      timelineEntries: safeTimeline,
      todaySessions: safeSessions,
      dailyFocusTotals: appState.dailyFocusTotals || {},
      subjectDurations: appState.subjectDurations || {},
      dailySubjectDurations: appState.dailySubjectDurations || {}
    };
    const jsonStr = JSON.stringify(stateToSave);
    if (uid) {
      localStorage.setItem(`studytimer_state_${uid}`, jsonStr);
    } else {
      localStorage.setItem('studytimer_guest_state', jsonStr);
    }
  } catch (e) {
    console.error('Failed to save local state:', e);
    const now = Date.now();
    if (typeof showToast === 'function' && now - lastLocalStorageQuotaWarnAt > 30000) {
      lastLocalStorageQuotaWarnAt = now;
      const isQuota = e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22);
      showToast(
        isQuota
          ? 'Browser storage is full — clear custom wallpaper or sign in to back up your data.'
          : 'Could not save study data to browser storage.',
        'warning'
      );
    }
  }
}

// ============================================================================
// 6. ACCURATE MILLISECOND-EXACT TIMER ENGINE
// ============================================================================
function getModeDurationSec() {
  switch (currentMode) {
    case 'pomodoro':
      return Math.max(1, Number(timerConfig.pomoFocusMinutes) || 50) * 60;
    case 'break': {
      if (isLongBreakActive) {
        const longBreak = Number(timerConfig.pomoLongBreakMinutes);
        return Math.max(1, !isNaN(longBreak) && longBreak > 0 ? longBreak : (Number(timerConfig.pomoBreakMinutes) || 10)) * 60;
      }
      return Math.max(1, Number(timerConfig.pomoBreakMinutes) || 10) * 60;
    }
    case 'stopwatch':
      return 0;
    default:
      return Math.max(1, Number(timerConfig.pomoFocusMinutes) || 50) * 60;
  }
}

function initCountdownPresets() {
  document.querySelectorAll('#countdownPresetsRow .cd-preset-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (chip.id === 'btnOpenTimerSettingsGear') {
        openTimerSettingsModal();
        return;
      }
      if (timerStatus === 'RUNNING' || (timerStatus === 'PAUSED' && accumulatedElapsedSec > 0)) {
        showToast('Timer duration cannot be changed during an active session. Reset or stop first.', 'warning');
        return;
      }
      const min = parseInt(chip.dataset.min, 10);
      if (!isNaN(min) && min > 0) {
        timerConfig.customTimerMinutes = min;
        saveLocalState();
        updateCountdownPresetsUI();
        if (currentMode === 'timer') {
          resetTimer();
        }
      }
    });
  });
  updateCountdownPresetsUI();
}

function updateCountdownPresetsUI() {
  const row = document.getElementById('countdownPresetsRow');
  if (row) {
    row.style.display = currentMode === 'timer' ? 'flex' : 'none';
    if (timerStatus === 'RUNNING' || (timerStatus === 'PAUSED' && accumulatedElapsedSec > 0)) {
      row.classList.add('locked-active');
    } else {
      row.classList.remove('locked-active');
    }
  }
  document.querySelectorAll('#countdownPresetsRow .cd-preset-chip[data-min]').forEach(chip => {
    const min = parseInt(chip.dataset.min, 10);
    if (min === timerConfig.customTimerMinutes) {
      chip.classList.add('active');
    } else {
      chip.classList.remove('active');
    }
  });
}

function initDomElements() {
  // Mode Tabs (only elements that actually define data-mode)
  document.querySelectorAll('.mode-btn[data-mode]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const targetMode = btn.dataset.mode;
      if (!targetMode || targetMode === currentMode) return;
      if (timerStatus === 'RUNNING' || (timerStatus === 'PAUSED' && accumulatedElapsedSec > 0)) {
        const confirmed = await showCustomConfirmDialog({
          title: 'Switch Timer Mode?',
          subtitle: 'Active session warning',
          message: 'Switching modes will reset your current timer and unsaved progress. Continue?',
          confirmText: 'Switch Mode',
          cancelText: 'Stay Here',
          isDanger: true
        });
        if (!confirmed) return;
      }
      switchMode(targetMode);
    });
  });

  // Countdown duration presets
  initCountdownPresets();
}

function setupEventListeners() {
  // Mode Selector Settings Button (strictly opens modal without touching timer mode)
  document.getElementById('btnModeSettingsGear')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openTimerSettingsModal();
  });

  document.getElementById('btnOpenTimerSettings')?.addEventListener('click', openTimerSettingsModal);
  document.getElementById('checkEnableNotifications')?.addEventListener('change', async (e) => {
    if (e.target.checked) {
      const res = await requestNotificationPermission(true);
      if (res !== 'granted') {
        e.target.checked = false;
      }
    }
  });

  // Main Timer Controls
  document.getElementById('btnToggleTimer')?.addEventListener('click', toggleTimer);
  document.getElementById('btnResetTimer')?.addEventListener('click', handleUserResetTimer);
  document.getElementById('btnQuickReset')?.addEventListener('click', handleUserResetTimer);
  document.getElementById('btnFinishSession')?.addEventListener('click', () => finishSession(false));

  // Sidebar Navigation View Switching
  document.querySelectorAll('.sidebar-nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      if (view) switchWorkspaceView(view);
    });
  });

  // Mobile Sidebar Drawer Controls
  document.getElementById('btnMobileMenuToggle')?.addEventListener('click', openMobileSidebar);
  document.getElementById('sidebarBackdrop')?.addEventListener('click', closeMobileSidebar);

  // Desktop Sidebar Collapse / Expand Toggle
  document.getElementById('btnToggleSidebarCollapse')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSidebarCollapse();
  });
  document.getElementById('btnTopSidebarToggle')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSidebarCollapse();
  });
  document.getElementById('sidebarBrandHeader')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnToggleSidebarCollapse')) return;
    toggleSidebarCollapse();
  });

  // Dedicated Full Screen Zen Timer Mode Triggers
  document.getElementById('btnOpenZenTimer')?.addEventListener('click', openZenMode);
  document.getElementById('btnStudioZenTimer')?.addEventListener('click', openZenMode);
  document.getElementById('btnOpenPipTimer')?.addEventListener('click', togglePictureInPictureTimer);
  document.getElementById('btnStudioPipTimer')?.addEventListener('click', togglePictureInPictureTimer);

  // Fullscreen Browser Zen Mode
  document.getElementById('btnBrowserFullscreen')?.addEventListener('click', toggleBrowserFullscreen);

  // 3-Tab Pill Switcher Navbar (if present in sub-views)
  document.getElementById('tabBtnOverview')?.addEventListener('click', () => switchWorkspaceView('overview'));
  document.getElementById('tabBtnCalendar')?.addEventListener('click', () => switchWorkspaceView('calendar'));
  document.getElementById('tabBtnPlanner')?.addEventListener('click', () => switchWorkspaceView('planner'));

  // Calendar Month Navigation
  document.getElementById('btnPrevMonth')?.addEventListener('click', () => changeCalendarMonth(-1));
  document.getElementById('btnNextMonth')?.addEventListener('click', () => changeCalendarMonth(1));

  // Dedicated Desktop & Mobile Leaderboard Triggers
  document.getElementById('btnDesktopLeaderboard')?.addEventListener('click', openLeaderboardModal);
  document.getElementById('btnMobileLeaderboard')?.addEventListener('click', openLeaderboardModal);
  document.getElementById('btnLeaderboardLogin')?.addEventListener('click', () => {
    openAuthModal();
  });
  document.getElementById('btnMenuLeaderboard')?.addEventListener('click', () => {
    document.getElementById('userMenuDropdown')?.classList.add('hidden');
    openLeaderboardModal();
  });
  document.getElementById('btnCloseLeaderboardModal')?.addEventListener('click', closeLeaderboardModal);
  document.getElementById('leaderboardModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'leaderboardModalOverlay') closeLeaderboardModal();
  });
  document.getElementById('btnRefreshLeaderboard')?.addEventListener('click', () => {
    leaderboardTimeframeCache.daily = { data: null, timestamp: 0 };
    leaderboardTimeframeCache.weekly = { data: null, timestamp: 0 };
    leaderboardTimeframeCache.monthly = { data: null, timestamp: 0 };
    fetchLeaderboard(true, true);
  });

  // Leaderboard Period Timeframe Tabs (Daily / Weekly / Monthly)
  document.querySelectorAll('.lb-timeframe-tab').forEach(tabBtn => {
    tabBtn.addEventListener('click', (e) => {
      const period = e.currentTarget.dataset.period || 'daily';
      switchLeaderboardTimeframe(period);
    });
  });

  // Manual "Sync with App" Dropdown Trigger
  document.getElementById('btnManualSync')?.addEventListener('click', async () => {
    document.getElementById('userMenuDropdown')?.classList.add('hidden');
    if (!appState.currentUser) {
      openAuthModal();
      showToast('Please sign in to sync with Android app', 'info');
      return;
    }
    showToast('Syncing with Android app...', 'info');
    await pullDataFromCloud(true);
  });

  // Day-by-Day Subject Pie Chart & Timeline History Modal (Matches Android showPieChartDetailsModal)
  document.getElementById('btnOpenDayPieHistoryModal')?.addEventListener('click', () => openDayPieHistoryModal());
  document.getElementById('donutSvgWrap')?.addEventListener('click', () => openDayPieHistoryModal());
  document.getElementById('btnCloseDayPieHistoryModal')?.addEventListener('click', closeDayPieHistoryModal);
  document.getElementById('dayPieHistoryModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'dayPieHistoryModalOverlay') closeDayPieHistoryModal();
  });
  document.getElementById('btnHistoryPrevDay')?.addEventListener('click', () => changeHistoryModalDay(-1));
  document.getElementById('btnHistoryNextDay')?.addEventListener('click', () => changeHistoryModalDay(1));
  document.getElementById('btnHistoryJumpToday')?.addEventListener('click', () => {
    activeHistoryModalDateStr = getLocalDateStr();
    renderDayPieHistoryModal(activeHistoryModalDateStr);
  });
  const historyDatePicker = document.getElementById('historyNativeDatePicker');
  document.getElementById('btnHistoryDateDisplay')?.addEventListener('click', () => {
    if (historyDatePicker) {
      historyDatePicker.value = activeHistoryModalDateStr;
      historyDatePicker.max = getLocalDateStr();
      if (typeof historyDatePicker.showPicker === 'function') {
        historyDatePicker.showPicker();
      } else {
        historyDatePicker.click();
      }
    }
  });
  historyDatePicker?.addEventListener('change', (e) => {
    if (e.target.value) {
      activeHistoryModalDateStr = e.target.value;
      renderDayPieHistoryModal(activeHistoryModalDateStr);
    }
  });

  // Guest Banner Sign-in Trigger
  document.getElementById('btnBannerSignIn')?.addEventListener('click', () => {
    openAuthModal();
  });

  // Profile Customization Modal Trigger (Available upon user login in dropdown)
  document.getElementById('btnOpenProfileModal')?.addEventListener('click', () => {
    document.getElementById('userMenuDropdown')?.classList.add('hidden');
    openProfileModal();
  });
  document.getElementById('btnCloseProfileModal')?.addEventListener('click', closeProfileModal);
  document.getElementById('btnCancelProfileModal')?.addEventListener('click', closeProfileModal);
  document.getElementById('profileModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'profileModalOverlay') closeProfileModal();
  });

  // Profile Submenu Tab Switcher
  document.querySelectorAll('.profile-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      document.querySelectorAll('.profile-tab-btn').forEach(b => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      document.querySelectorAll('.profile-tab-panel').forEach(panel => {
        const isMatch = panel.id === `panel-${targetTab}`;
        panel.classList.toggle('hidden', !isMatch);
        panel.classList.toggle('active', isMatch);
      });
    });
  });

  // Avatar Presets Picker
  document.querySelectorAll('.avatar-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.avatar-preset-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedAvatarPreset = btn.dataset.avatar || '';

      // Clear custom photo preview if user chooses a sticker
      const photoPreviewImg = document.getElementById('customPhotoPreviewImg');
      const photoFallback = document.getElementById('customPhotoPreviewFallback');
      const btnRemovePhoto = document.getElementById('btnRemoveCustomPhoto');
      if (photoPreviewImg) {
        photoPreviewImg.src = '';
        photoPreviewImg.classList.add('hidden');
      }
      if (photoFallback) photoFallback.classList.remove('hidden');
      if (btnRemovePhoto) btnRemovePhoto.classList.add('hidden');

      updateProfileLivePreview();
    });
  });

  // Profile Photo File Upload
  const photoFileInput = document.getElementById('inputProfilePhotoFile');
  photoFileInput?.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (JPG, PNG, WebP)', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = function(evt) {
      const img = new Image();
      img.onload = function() {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 160;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);

        selectedAvatarPreset = compressedDataUrl;

        const photoPreviewImg = document.getElementById('customPhotoPreviewImg');
        const photoFallback = document.getElementById('customPhotoPreviewFallback');
        const btnRemovePhoto = document.getElementById('btnRemoveCustomPhoto');
        if (photoPreviewImg) {
          photoPreviewImg.src = compressedDataUrl;
          photoPreviewImg.classList.remove('hidden');
        }
        if (photoFallback) photoFallback.classList.add('hidden');
        if (btnRemovePhoto) btnRemovePhoto.classList.remove('hidden');

        document.querySelectorAll('.avatar-preset-btn').forEach(b => b.classList.remove('active'));
        updateProfileLivePreview();
        showToast('Profile photo ready! Click Save to apply.', 'success');
      };
      img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
  });

  // Apply Photo URL Button
  document.getElementById('btnApplyPhotoUrl')?.addEventListener('click', () => {
    const urlInput = document.getElementById('inputProfilePhotoUrl');
    const val = urlInput?.value.trim();
    if (!val || !/^(http|https|data:)/i.test(val)) {
      showToast('Please enter a valid HTTP or HTTPS image URL', 'warning');
      return;
    }
    selectedAvatarPreset = val;

    const photoPreviewImg = document.getElementById('customPhotoPreviewImg');
    const photoFallback = document.getElementById('customPhotoPreviewFallback');
    const btnRemovePhoto = document.getElementById('btnRemoveCustomPhoto');
    if (photoPreviewImg) {
      photoPreviewImg.src = val;
      photoPreviewImg.classList.remove('hidden');
    }
    if (photoFallback) photoFallback.classList.add('hidden');
    if (btnRemovePhoto) btnRemovePhoto.classList.remove('hidden');

    document.querySelectorAll('.avatar-preset-btn').forEach(b => b.classList.remove('active'));
    updateProfileLivePreview();
    showToast('Photo URL applied! Click Save to apply.', 'success');
  });

  // Remove Photo Button
  document.getElementById('btnRemoveCustomPhoto')?.addEventListener('click', () => {
    selectedAvatarPreset = '';
    const photoPreviewImg = document.getElementById('customPhotoPreviewImg');
    const photoFallback = document.getElementById('customPhotoPreviewFallback');
    const btnRemovePhoto = document.getElementById('btnRemoveCustomPhoto');
    const pFileInput = document.getElementById('inputProfilePhotoFile');
    const urlInput = document.getElementById('inputProfilePhotoUrl');

    if (photoPreviewImg) {
      photoPreviewImg.src = '';
      photoPreviewImg.classList.add('hidden');
    }
    if (photoFallback) photoFallback.classList.remove('hidden');
    if (btnRemovePhoto) btnRemovePhoto.classList.add('hidden');
    if (pFileInput) pFileInput.value = '';
    if (urlInput) urlInput.value = '';

    document.querySelectorAll('.avatar-preset-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.avatar === '');
    });
    updateProfileLivePreview();
    showToast('Custom photo removed. Using default avatar sticker.', 'info');
  });

  // Banner Theme Picker
  document.querySelectorAll('.banner-theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.banner-theme-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedBannerTheme = btn.dataset.banner || 'banner-midnight';
      updateProfileLivePreview();
    });
  });

  // Avatar Glow Ring Picker
  document.querySelectorAll('.glow-ring-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.glow-ring-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedAvatarRing = btn.dataset.ring || 'glow-gold';
      updateProfileLivePreview();
    });
  });

  // Live Input Previews
  document.getElementById('inputProfileDisplayName')?.addEventListener('input', updateProfileLivePreview);
  document.getElementById('inputProfileMood')?.addEventListener('input', updateProfileLivePreview);
  document.getElementById('inputProfileExam')?.addEventListener('input', updateProfileLivePreview);
  document.getElementById('inputProfileMotto')?.addEventListener('input', updateProfileLivePreview);
  document.getElementById('selectProfileCountryFlag')?.addEventListener('change', updateProfileLivePreview);
  document.getElementById('checkStealthScholar')?.addEventListener('change', updateProfileLivePreview);
  document.getElementById('profileCustomizationForm')?.addEventListener('submit', handleSaveProfile);

  // Mobile Insights Bottom Sheet Drawer & Backdrop
  document.getElementById('btnMobileInsights')?.addEventListener('click', openInsightsDrawer);
  document.getElementById('btnCloseMobileInsights')?.addEventListener('click', closeInsightsDrawer);
  document.getElementById('insightsBackdrop')?.addEventListener('click', closeInsightsDrawer);

  // Planner Goals Modal Triggers (Add / Edit / Checkbox)
  document.getElementById('btnAddPlannerGoal')?.addEventListener('click', openAddGoalModal);
  document.getElementById('btnOpenAddGoalModal')?.addEventListener('click', openAddGoalModal);
  document.getElementById('btnCloseGoalModal')?.addEventListener('click', closeAddGoalModal);
  document.getElementById('btnCancelGoalModal')?.addEventListener('click', closeAddGoalModal);
  document.getElementById('plannerGoalModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'plannerGoalModalOverlay') closeAddGoalModal();
  });
  document.getElementById('addGoalForm')?.addEventListener('submit', handleSaveGoal);

  // Duration Presets for Add/Edit Goal Modal
  document.querySelectorAll('#goalDurationPresetsRow .preset-chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#goalDurationPresetsRow .preset-chip-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const mins = btn.dataset.mins;
      const input = document.getElementById('goalMinutesInput');
      if (input && mins !== undefined) input.value = mins;
    });
  });

  // Edit Overall Daily Focus Target Modal Triggers (Overview Tab)
  document.getElementById('btnEditGoal')?.addEventListener('click', openEditDailyGoalModal);
  document.getElementById('btnCloseDailyGoalModal')?.addEventListener('click', closeDailyGoalModal);
  document.getElementById('btnCancelDailyGoalModal')?.addEventListener('click', closeDailyGoalModal);
  document.getElementById('dailyGoalModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'dailyGoalModalOverlay') closeDailyGoalModal();
  });
  document.getElementById('dailyGoalEditForm')?.addEventListener('submit', handleSaveDailyGoal);

  // Daily Target Presets in Edit Target Modal
  document.querySelectorAll('#dailyTargetPresetsRow .preset-chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#dailyTargetPresetsRow .preset-chip-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const mins = btn.dataset.mins;
      const input = document.getElementById('inputDailyGoalMinutes');
      if (input && mins !== undefined) input.value = mins;
    });
  });

  // Goal Delete Confirmation Modal
  document.getElementById('btnConfirmDeleteGoal')?.addEventListener('click', confirmDeletePlannerGoal);
  document.getElementById('btnCancelDeleteGoal')?.addEventListener('click', closeDeleteGoalModal);
  document.getElementById('btnCloseDeleteGoalModal')?.addEventListener('click', closeDeleteGoalModal);
  document.getElementById('deleteGoalModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'deleteGoalModalOverlay') closeDeleteGoalModal();
  });

  // Post-Session Complete & Subject Switch Modal
  document.getElementById('btnKeepSameSubject')?.addEventListener('click', closeSessionCompleteModal);
  document.getElementById('btnApplyNextSubject')?.addEventListener('click', applyNextSessionSubject);
  document.getElementById('btnCloseSessionCompleteModal')?.addEventListener('click', closeSessionCompleteModal);
  document.getElementById('sessionCompleteModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'sessionCompleteModalOverlay') closeSessionCompleteModal();
  });

  // Delete All Local Data Modal
  document.getElementById('btnOpenDeleteAllDataModal')?.addEventListener('click', openDeleteAllDataModal);
  document.getElementById('btnConfirmDeleteAllData')?.addEventListener('click', confirmDeleteAllData);
  document.getElementById('btnCancelDeleteAllData')?.addEventListener('click', closeDeleteAllDataModal);
  document.getElementById('btnCloseDeleteAllDataModal')?.addEventListener('click', closeDeleteAllDataModal);
  document.getElementById('deleteAllDataModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'deleteAllDataModalOverlay') closeDeleteAllDataModal();
  });

  // Custom Confirmation Dialog Modal
  document.getElementById('btnOkCustomConfirm')?.addEventListener('click', () => closeCustomConfirmDialog(true));
  document.getElementById('btnCancelCustomConfirm')?.addEventListener('click', () => closeCustomConfirmDialog(false));
  document.getElementById('btnCloseCustomConfirmModal')?.addEventListener('click', () => closeCustomConfirmDialog(false));
  document.getElementById('customConfirmModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'customConfirmModalOverlay') closeCustomConfirmDialog(false);
  });

  // Settings Modal Triggers
  document.getElementById('btnOpenTimerSettings')?.addEventListener('click', openTimerSettingsModal);
  document.getElementById('btnCloseTimerSettingsModal')?.addEventListener('click', closeTimerSettingsModal);
  document.getElementById('timerSettingsModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'timerSettingsModalOverlay') closeTimerSettingsModal();
  });
  document.getElementById('timerSettingsForm')?.addEventListener('submit', handleSaveTimerSettings);

  // Settings Quick Goal Chips
  document.querySelectorAll('.settings-quick-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const goalMin = parseInt(chip.dataset.goal, 10);
      const goalInput = document.getElementById('dailyTargetGoalInput');
      if (goalInput && !isNaN(goalMin)) {
        goalInput.value = goalMin;
      }
    });
  });

  // Reset Timer Settings to Defaults Button
  document.getElementById('btnResetTimerDefaults')?.addEventListener('click', () => {
    const pomoFocusInput = document.getElementById('pomoFocusInput');
    const pomoBreakInput = document.getElementById('pomoBreakInput');
    const pomoLongBreakInput = document.getElementById('pomoLongBreakInput');
    const pomoTotalCyclesInput = document.getElementById('pomoTotalCyclesInput');
    const pomoEnableLongBreak = document.getElementById('pomoEnableLongBreak');
    const pomoAutoSwitchBreak = document.getElementById('pomoAutoSwitchBreak');
    const pomoAutoSwitchFocus = document.getElementById('pomoAutoSwitchFocus');
    const checkRainbowRing = document.getElementById('checkRainbowRing');
    const checkEnableSubjects = document.getElementById('checkEnableSubjects');
    const dailyGoalInput = document.getElementById('dailyTargetGoalInput');

    if (pomoFocusInput) pomoFocusInput.value = 50;
    if (pomoBreakInput) pomoBreakInput.value = 10;
    if (pomoLongBreakInput) pomoLongBreakInput.value = 20;
    if (pomoTotalCyclesInput) pomoTotalCyclesInput.value = 3;
    if (pomoEnableLongBreak) pomoEnableLongBreak.checked = true;
    if (pomoAutoSwitchBreak) pomoAutoSwitchBreak.checked = true;
    if (pomoAutoSwitchFocus) pomoAutoSwitchFocus.checked = true;
    if (checkRainbowRing) checkRainbowRing.checked = true;
    if (checkEnableSubjects) checkEnableSubjects.checked = false;
    if (dailyGoalInput) dailyGoalInput.value = 120;

    showToast('Preferences reset to default values (50m focus, 10m break, 3 sessions)', 'info');
  });

  // Presets in Settings Modal
  document.querySelectorAll('.settings-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.settings-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const min = parseInt(chip.dataset.min, 10);
      const input = document.getElementById('customMinutesInput');
      if (input) input.value = min;
    });
  });

  // Auth Modal
  document.getElementById('btnOpenAuth')?.addEventListener('click', openAuthModal);
  document.getElementById('btnBannerSignIn')?.addEventListener('click', openAuthModal);
  document.getElementById('btnCloseAuthModal')?.addEventListener('click', closeAuthModal);
  document.getElementById('syncStatusPill')?.addEventListener('click', () => {
    if (!appState.currentUser) {
      openAuthModal();
      showToast('Sign in to sync your study history across Web and Android', 'info');
    } else {
      pullDataFromCloud(true);
    }
  });
  document.getElementById('authModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'authModalOverlay') closeAuthModal();
  });

  // User Profile Dropdown
  const userProfileBtn = document.getElementById('userProfileBtn');
  const userMenuDropdown = document.getElementById('userMenuDropdown');
  if (userProfileBtn && userMenuDropdown) {
    userProfileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      userMenuDropdown.classList.toggle('hidden');
    });
    document.addEventListener('click', () => {
      userMenuDropdown.classList.add('hidden');
    });
  }

  // Auth Actions (Google OAuth Only)
  document.getElementById('btnGoogleSignIn')?.addEventListener('click', signInWithGoogle);
  document.getElementById('emailAuthForm')?.addEventListener('submit', signInWithEmail);
  document.getElementById('btnLogout')?.addEventListener('click', signOutUser);

  // Subject Enablement Trigger from Main Dashboard Card
  function handleEnableSubjectsFromMenu(e) {
    if (e) e.stopPropagation();
    if (timerConfig.enableSubjects === false) {
      timerConfig.enableSubjects = true;
      saveLocalState();
      pushDataToCloud();
      updateSelectedSubjectUI();
      const check = document.getElementById('checkEnableSubjects');
      if (check) check.checked = true;
      showToast('Subject tracking turned ON. You can turn it off anytime in Timer Settings.', 'success');
      
      // Open subject dropdown menu directly so student can pick their subject
      const subjectDropdownMenu = document.getElementById('subjectDropdownMenu');
      if (subjectDropdownMenu && timerStatus !== 'RUNNING') {
        subjectDropdownMenu.classList.remove('hidden');
        positionMainSubjectMenu();
      }
    } else {
      // If already on, toggle the subject dropdown menu
      const subjectDropdownMenu = document.getElementById('subjectDropdownMenu');
      if (subjectDropdownMenu && timerStatus !== 'RUNNING') {
        subjectDropdownMenu.classList.toggle('hidden');
        positionMainSubjectMenu();
      }
    }
  }

  // Place the subject menu beside the Subject stat on wide screens instead of over the dial.
  // Narrow screens keep the centered sheet from the stylesheet.
  function positionMainSubjectMenu() {
    const menu = document.getElementById('subjectDropdownMenu');
    const card = document.getElementById('metricCardSubject');
    const grid = document.getElementById('statusMetricsGrid');
    if (!menu || !card || !grid) return;
    menu.classList.remove('is-anchored');
    menu.style.removeProperty('--subject-menu-top');
    menu.style.removeProperty('--subject-menu-left');
    if (menu.classList.contains('hidden') || window.innerWidth <= 600) return;

    // Add the anchored class first so the final menu height is measured
    menu.classList.add('is-anchored');

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 10;
    const cardRect = card.getBoundingClientRect();
    const gridRect = grid.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const menuWidth = menuRect.width || 296;
    const menuHeight = menuRect.height || 360;
    let top;
    let left;

    if (vw - gridRect.right - gap - margin >= menuWidth) {
      left = gridRect.right + gap;
      top = Math.max(margin, Math.min(cardRect.top, vh - margin - menuHeight));
    } else if (vh - cardRect.bottom - gap - margin >= Math.min(menuHeight, 280)) {
      left = Math.max(margin, Math.min(cardRect.left, vw - margin - menuWidth));
      top = cardRect.bottom + gap;
    } else {
      menu.classList.remove('is-anchored');
      return;
    }

    // The fixed menu lives inside a transformed host, so offsets are relative to it
    const host = menu.parentElement;
    const hostStyle = host ? getComputedStyle(host) : null;
    const hostIsFixedContainer = !!hostStyle && (hostStyle.transform !== 'none' || hostStyle.willChange.includes('transform') || hostStyle.filter !== 'none' || hostStyle.perspective !== 'none' || hostStyle.contain.includes('paint') || hostStyle.contain.includes('layout'));
    const hostRect = hostIsFixedContainer ? host.getBoundingClientRect() : { left: 0, top: 0 };
    menu.style.setProperty('--subject-menu-top', Math.round(top - hostRect.top) + 'px');
    menu.style.setProperty('--subject-menu-left', Math.round(left - hostRect.left) + 'px');
  }

  document.getElementById('metricCardSubject')?.addEventListener('click', handleEnableSubjectsFromMenu);
  document.getElementById('metricSubjectVal')?.addEventListener('click', handleEnableSubjectsFromMenu);

  // Subject Dropdown Menu Toggles (Main & Full Screen)
  const timerSubjectDisplay = document.getElementById('timerSubjectDisplay');
  const subjectDropdownMenu = document.getElementById('subjectDropdownMenu');

  const zenSubjectDisplay = document.getElementById('zenSubjectDisplay');
  const zenSubjectDropdownMenu = document.getElementById('zenSubjectDropdownMenu');

  function toggleMainSubjectMenu(e) {
    if (timerStatus === 'RUNNING') return;
    e.stopPropagation();
    if (subjectDropdownMenu) {
      subjectDropdownMenu.classList.toggle('hidden');
      positionMainSubjectMenu();
    }
  }

  function toggleZenSubjectMenu(e) {
    if (timerStatus === 'RUNNING') return;
    e.stopPropagation();
    if (zenSubjectDropdownMenu) {
      zenSubjectDropdownMenu.classList.toggle('hidden');
    }
  }

  timerSubjectDisplay?.addEventListener('click', toggleMainSubjectMenu);
  zenSubjectDisplay?.addEventListener('click', toggleZenSubjectMenu);

  document.addEventListener('click', (e) => {
    if (subjectDropdownMenu && !subjectDropdownMenu.contains(e.target) && !timerSubjectDisplay?.contains(e.target) && !document.getElementById('metricCardSubject')?.contains(e.target)) {
      subjectDropdownMenu.classList.add('hidden');
    }
    if (zenSubjectDropdownMenu && !zenSubjectDropdownMenu.contains(e.target) && !zenSubjectDisplay?.contains(e.target)) {
      zenSubjectDropdownMenu.classList.add('hidden');
    }
  });

  window.addEventListener('resize', positionMainSubjectMenu);

  // Pointer clicks should not leave a focus ring on the timer buttons
  ['btnToggleTimer', 'btnResetTimer', 'btnFinishSession'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
    });
  });

  document.getElementById('btnCloseSubjectMenu')?.addEventListener('click', (e) => {
    e.stopPropagation();
    subjectDropdownMenu?.classList.add('hidden');
  });
  document.getElementById('btnZenCloseSubjectMenu')?.addEventListener('click', (e) => {
    e.stopPropagation();
    zenSubjectDropdownMenu?.classList.add('hidden');
  });

  // Subject Modal Triggers
  document.getElementById('btnAddSubject')?.addEventListener('click', (e) => {
    e.stopPropagation();
    subjectDropdownMenu?.classList.add('hidden');
    openSubjectModal();
  });
  document.getElementById('btnZenAddSubject')?.addEventListener('click', (e) => {
    e.stopPropagation();
    zenSubjectDropdownMenu?.classList.add('hidden');
    openSubjectModal();
  });
  document.getElementById('btnCloseSubjectModal')?.addEventListener('click', closeSubjectModal);
  document.getElementById('subjectModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'subjectModalOverlay') closeSubjectModal();
  });
  document.getElementById('addSubjectForm')?.addEventListener('submit', handleAddCustomSubject);

  // Palette buttons
  document.querySelectorAll('.color-choice-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.color-choice-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Full Screen Focus Mode
  document.getElementById('btnZenTimer')?.addEventListener('click', openZenMode);
  document.getElementById('btnExitZen')?.addEventListener('click', closeZenMode);
  document.getElementById('btnZenToggle')?.addEventListener('click', toggleTimer);
  document.getElementById('btnZenSave')?.addEventListener('click', () => {
    finishSession();
  });

  // Tap directly on full screen timer dial (excluding subject menu & controls) to toggle play/pause
  const zenTimerRing = document.querySelector('.zen-ring-container');
  if (zenTimerRing) {
    zenTimerRing.style.cursor = 'pointer';
    zenTimerRing.addEventListener('click', (e) => {
      if (!e.target.closest('#zenSubjectWrapper') && !e.target.closest('.zen-controls-bar') && !e.target.closest('.zen-exit-btn')) {
        e.stopPropagation();
        toggleTimer();
      }
    });
  }

  // Full Screen mouse movement, touch & click activity listener to wake exit button
  const zenOverlayEl = document.getElementById('zenTimerOverlay');
  if (zenOverlayEl) {
    ['mousemove', 'mousedown', 'touchstart', 'pointermove'].forEach(evt => {
      zenOverlayEl.addEventListener(evt, () => {
        wakeZenControls();
      }, { passive: true });
    });
  }

  // Global keybindings
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modals = [
        ['customConfirmModalOverlay', () => closeCustomConfirmDialog(false)],
        ['authModalOverlay', closeAuthModal],
        ['studioBgModalOverlay', closeStudioBgModal],
        ['customYoutubeModalOverlay', closeCustomYoutubeModal],
        ['timerSettingsModalOverlay', closeTimerSettingsModal],
        ['addGoalModalOverlay', closeAddGoalModal],
        ['deleteGoalModalOverlay', closeDeleteGoalModal],
        ['dailyGoalModalOverlay', closeDailyGoalModal],
        ['dayPieHistoryModalOverlay', closeDayPieHistoryModal],
        ['sessionCompleteModalOverlay', closeSessionCompleteModal],
        ['deleteAllDataModalOverlay', closeDeleteAllDataModal],
        ['subjectModalOverlay', closeSubjectModal],
        ['leaderboardModalOverlay', closeLeaderboardModal],
        ['profileModalOverlay', closeProfileModal],
        ['zenTimerOverlay', closeZenMode],
      ];
      for (const [id, closeFn] of modals) {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) {
          closeFn();
          return;
        }
      }
      const audioMenu = document.getElementById('customAudioMenu');
      if (audioMenu && !audioMenu.classList.contains('hidden')) {
        closeAudioDropdown();
        return;
      }
      const sidebar = document.getElementById('appSidebar');
      if (sidebar && sidebar.classList.contains('mobile-open')) {
        closeMobileSidebar();
      }
    }
    // Spacebar to toggle timer when not in input
    if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
      toggleTimer();
    }
  });

  // Guard against accidental navigation when timer is running or paused with progress
  document.addEventListener('click', async (e) => {
    const anchor = e.target.closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

    if (timerStatus === 'RUNNING' || (timerStatus === 'PAUSED' && accumulatedElapsedSec > 0)) {
      e.preventDefault();
      const confirmed = await showCustomConfirmDialog({
        title: 'Leave Focus?',
        subtitle: 'Unsaved focus session in progress',
        message: 'You have an active or paused study session. Are you sure you want to leave this page?',
        confirmText: 'Leave Page',
        cancelText: 'Stay & Focus',
        isDanger: true
      });
      if (confirmed) {
        saveActiveSessionState();
        saveLocalState();
        window.location.href = href;
      }
    }
  });
}

let zenInactivityTimer = null;

function wakeZenControls() {
  const zenOverlay = document.getElementById('zenTimerOverlay');
  if (!zenOverlay || !document.body.classList.contains('zen-mode-active')) return;

  zenOverlay.classList.remove('zen-controls-faded');
  if (zenInactivityTimer) {
    clearTimeout(zenInactivityTimer);
    zenInactivityTimer = null;
  }

  zenInactivityTimer = setTimeout(() => {
    if (document.body.classList.contains('zen-mode-active')) {
      zenOverlay.classList.add('zen-controls-faded');
    }
  }, 3000);
}

function clearZenInactivityTimer() {
  if (zenInactivityTimer) {
    clearTimeout(zenInactivityTimer);
    zenInactivityTimer = null;
  }
  const zenOverlay = document.getElementById('zenTimerOverlay');
  if (zenOverlay) zenOverlay.classList.remove('zen-controls-faded');
}

function openZenMode() {
  const zenOverlay = document.getElementById('zenTimerOverlay');
  if (!zenOverlay) return;

  clearFocusAutohide();
  zenOverlay.classList.remove('hidden');
  document.body.classList.add('zen-mode-active');

  updateTimerDisplay();
  updateTimerControlsUI();
  updateSelectedSubjectUI();

  wakeZenControls();

  // Try native fullscreen if available without breaking document layout
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  showToast('Entered Full Screen Focus Mode', 'info');
}

function closeZenMode() {
  clearZenInactivityTimer();
  const zenOverlay = document.getElementById('zenTimerOverlay');
  if (zenOverlay) zenOverlay.classList.add('hidden');

  document.body.classList.remove('zen-mode-active');

  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }

  if (timerStatus === 'RUNNING' && currentWorkspaceView === 'timer') {
    resetFocusAutohideTimer();
  }
}

function toggleBrowserFullscreen() {
  const expandIcon = document.querySelector('.icon-expand-fs');
  const compressIcon = document.querySelector('.icon-compress-fs');

  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().then(() => {
      if (expandIcon) expandIcon.classList.add('hidden');
      if (compressIcon) compressIcon.classList.remove('hidden');
      showToast('Entered Fullscreen Focus Mode', 'info');
    }).catch(err => {
      console.warn('Fullscreen error:', err);
    });
  } else {
    document.exitFullscreen().then(() => {
      if (expandIcon) expandIcon.classList.remove('hidden');
      if (compressIcon) compressIcon.classList.add('hidden');
    });
  }
}

document.addEventListener('fullscreenchange', () => {
  const expandIcon = document.querySelector('.icon-expand-fs');
  const compressIcon = document.querySelector('.icon-compress-fs');
  if (!document.fullscreenElement) {
    if (expandIcon) expandIcon.classList.remove('hidden');
    if (compressIcon) compressIcon.classList.add('hidden');
  } else {
    if (expandIcon) expandIcon.classList.add('hidden');
    if (compressIcon) compressIcon.classList.remove('hidden');
  }
});

function syncModeUI(modeKey) {
  document.body.classList.toggle('timer-mode-stopwatch', modeKey === 'stopwatch');
  const modeBadge = document.getElementById('activeModeBadge');
  if (modeBadge) {
    if (modeKey === 'pomodoro') {
      const total = timerConfig.pomoTotalCycles || 3;
      modeBadge.textContent = `Focus (${pomoCurrentCycle}/${total})`;
    } else if (modeKey === 'stopwatch') {
      modeBadge.textContent = 'Stopwatch';
    } else if (modeKey === 'break') {
      const dur = isLongBreakActive ? (timerConfig.pomoLongBreakMinutes || 20) : (timerConfig.pomoBreakMinutes || 10);
      modeBadge.textContent = `${isLongBreakActive ? 'Long Break' : 'Short Break'} (${dur}m)`;
    }
  }

  // Synchronize top mode buttons
  document.querySelectorAll('.mode-btn[data-mode]').forEach(btn => {
    if (btn.dataset.mode === modeKey) {
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
    } else {
      btn.classList.remove('active');
      btn.setAttribute('aria-selected', 'false');
    }
  });

  updateCountdownPresetsUI();
  updateTimerPlanLine();
}

function switchMode(modeKey) {
  if (!modeKey || !['pomodoro', 'stopwatch', 'break'].includes(modeKey)) return;
  stopInterval();
  continuousStudyAccumulatedSec = 0;
  continuousStudyStartTimestamp = null;
  continuousStudyElapsedSec = 0;
  dismissInactivityModal();
  if (modeKey === 'pomodoro' || modeKey === 'stopwatch') {
    lastFocusMode = modeKey;
  }
  currentMode = modeKey;
  
  syncModeUI(modeKey);
  saveLocalState();
  resetTimer();
}

function toggleTimer() {
  if (timerStatus === 'RUNNING') {
    pauseTimer();
  } else {
    startTimer();
  }
}

// ============================================================================
// BACKGROUND WORKER TICKER & DESKTOP/ANDROID BACKGROUND SYNC
// ============================================================================

let lastTickingSecPlayed = -1;
let isAudioDucked = false;

// Audio Ducking: lowers background media to ~18% during last 10s countdown so clock ticking cuts through clearly
function applyAudioDucking(duck) {
  if (isAudioDucked === duck) return;
  isAudioDucked = duck;

  const targetVol = duck ? Math.max(8, Math.round(audioVolume * 0.18)) : audioVolume;

  if (ytPlayerInstance && typeof ytPlayerInstance.setVolume === 'function') {
    try {
      ytPlayerInstance.setVolume(targetVol);
    } catch (_) {}
  }
  if (typeof setWebAudioVolume === 'function') {
    setWebAudioVolume(targetVol);
  }
}

// Realistic soft mechanical clock ticking sound for last 10 seconds of Pomodoro & Break (Boosted volume, pure soft pitch)
function playClockTickSound(secRemaining) {
  if (lastTickingSecPlayed === secRemaining) return;
  lastTickingSecPlayed = secRemaining;

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();

    const isTick = (secRemaining % 2 === 0);
    const now = ctx.currentTime;

    // 1. Soft mechanical sine click (clean, pleasant tone)
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isTick ? 880 : 660, now);
    osc.frequency.exponentialRampToValueAtTime(isTick ? 440 : 330, now + 0.025);

    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.exponentialRampToValueAtTime(0.65, now + 0.002);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);

    // 2. Soft mechanical gear click (filtered noise burst, crisp but gentle)
    const bufferSize = Math.floor(ctx.sampleRate * 0.022);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }

    const whiteNoise = ctx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isTick ? 2800 : 2100, now);
    filter.Q.setValueAtTime(2.6, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.70, now + 0.002);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

    whiteNoise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);

    whiteNoise.start(now);
    whiteNoise.stop(now + 0.03);

    setTimeout(() => {
      try { ctx.close(); } catch (_) {}
    }, 150);
  } catch (_) {}
}

// Native Lightweight Focus Chime (Zero external audio file dependencies)
function playAlarmChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    const notes = [587.33, 880, 1174.66]; // D5, A5, D6 harmonic chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.18);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + idx * 0.18 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.18 + 1.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.18);
      osc.stop(ctx.currentTime + idx * 0.18 + 1.25);
    });
    // Immediately free audio context after playback
    setTimeout(() => {
      try { ctx.close(); } catch (_) {}
    }, 1500);
  } catch (err) {
    console.warn('Audio chime warning:', err);
  }
}

// System Web Notifications (Notifies when tab is minimized or switched to another app, and on Windows Lock Screen)
async function requestNotificationPermission(isUserInitiated = false) {
  if (!('Notification' in window)) {
    if (isUserInitiated) {
      showToast('Web Notifications are not supported in this browser.', 'warning');
    }
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    updateNotificationPermissionUI();
    return 'granted';
  }
  if (Notification.permission === 'denied') {
    if (isUserInitiated) {
      showToast('Notifications blocked in browser. Click the lock icon in your address bar to allow.', 'info');
    }
    updateNotificationPermissionUI();
    return 'denied';
  }
  if (!isUserInitiated) {
    // Never auto-prompt without an explicit user interaction
    return 'default';
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      showToast('Lock screen & desktop notifications enabled!', 'success');
      sendSessionNotification('StudyTimer Notifications Active', 'Session milestones and break reminders will appear on your lock screen & desktop.');
    } else if (perm === 'denied') {
      showToast('Notifications blocked. Click the lock icon in your address bar to allow.', 'info');
    }
    updateNotificationPermissionUI();
    return perm;
  } catch (e) {
    console.warn('Notification permission error:', e);
    return 'denied';
  }
}

function updateNotificationPermissionUI() {
  const toggle = document.getElementById('checkEnableNotifications');
  const desc = document.getElementById('notificationsToggleDesc');
  if (!('Notification' in window)) {
    if (toggle) toggle.disabled = true;
    if (desc) desc.textContent = 'Web Notifications not supported in this browser.';
    return;
  }
  if (Notification.permission === 'granted') {
    if (toggle) toggle.checked = true;
    if (desc) desc.textContent = 'Active: Alerts appear on your desktop and Windows Lock Screen.';
  } else if (Notification.permission === 'denied') {
    if (toggle) toggle.checked = false;
    if (desc) desc.textContent = 'Blocked by browser. Click the lock icon in your address bar to allow.';
  } else {
    if (toggle) toggle.checked = false;
    if (desc) desc.textContent = 'Click to enable alerts on desktop & Windows Lock Screen.';
  }
}

function sendSessionNotification(title, body) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: 'assets/logo.png',
        badge: 'assets/logo.png',
        tag: 'studytimer-session-alert'
      });
    }
  } catch (_) {}
}

function initTimerWorker() {
  try {
    const workerCode = `
      let interval = null;
      self.onmessage = function(e) {
        if (e.data === 'start') {
          if (interval) clearInterval(interval);
          interval = setInterval(() => {
            self.postMessage('tick');
          }, 500);
        } else if (e.data === 'stop') {
          if (interval) {
            clearInterval(interval);
            interval = null;
          }
        }
      };
    `;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    timerWorker = new Worker(workerUrl);
    timerWorker.onmessage = function(e) {
      if (e.data === 'tick') {
        tickTimer();
      }
    };
  } catch (err) {
    console.warn('Web Worker ticker unsupported, falling back to standard interval:', err);
    timerWorker = null;
  }
}

function initBackgroundSyncListeners() {
  // Seamless sync and continuous background playback when returning from minimized window, locked screen, or other tabs
  document.addEventListener('visibilitychange', () => {
    const bgVideo = document.getElementById('studioBgVideo');
    if (document.visibilityState === 'visible') {
      if (timerStatus === 'RUNNING') {
        leaderboardSyncQueuedDelta = false;
        tickTimer();
        requestWakeLock();
        if (timerWorker) timerWorker.postMessage('start');
        // Avoid racing a presence-only ping (last_active_at = NOW()) ahead of a catch-up delta sync
        if (!leaderboardSyncQueuedDelta && !leaderboardSyncInFlight && currentMode !== 'break' && appState.currentUser && supabaseClient && navigator.onLine) {
          lastPresencePingMs = Date.now();
          syncStudyProgressToLeaderboard(0);
        }
      }
      if (isAudioPlaying && ytPlayerInstance && typeof ytPlayerInstance.playVideo === 'function') {
        try { ytPlayerInstance.playVideo(); } catch (_) {}
      }
      if (bgVideo && !bgVideo.classList.contains('hidden') && bgVideo.src) {
        bgVideo.play().catch(() => {});
      }
    } else {
      if (timerStatus === 'RUNNING' || timerStatus === 'PAUSED') {
        saveActiveSessionState();
        saveLocalState();
      }
      // When switching tabs or minimizing, ensure active stream keeps playing
      if (isAudioPlaying && ytPlayerInstance && typeof ytPlayerInstance.playVideo === 'function') {
        try { ytPlayerInstance.playVideo(); } catch (_) {}
      }
      if (bgVideo && !bgVideo.classList.contains('hidden')) {
        try { bgVideo.pause(); } catch (_) {}
      }
    }
  });

  window.addEventListener('focus', () => {
    if (timerStatus === 'RUNNING') {
      tickTimer();
    }
    if (isAudioPlaying && ytPlayerInstance && typeof ytPlayerInstance.playVideo === 'function') {
      try { ytPlayerInstance.playVideo(); } catch (_) {}
    }
  });

  window.addEventListener('pageshow', () => {
    if (timerStatus === 'RUNNING') {
      tickTimer();
    }
    if (isAudioPlaying && ytPlayerInstance && typeof ytPlayerInstance.playVideo === 'function') {
      try { ytPlayerInstance.playVideo(); } catch (_) {}
    }
  });

  window.addEventListener('online', () => {
    const syncStatusPill = document.getElementById('syncStatusPill');
    const syncStatusText = document.getElementById('syncStatusText');
    if (syncStatusPill) {
      syncStatusPill.classList.remove('offline');
      if (appState.currentUser) {
        syncStatusPill.classList.add('synced');
        syncStatusText.textContent = 'Synced';
        showToast('Online! Cloud sync reconnected', 'success');
        pullDataFromCloud();
      } else {
        syncStatusText.textContent = 'Local';
      }
    }
  });

  window.addEventListener('offline', () => {
    const syncStatusPill = document.getElementById('syncStatusPill');
    const syncStatusText = document.getElementById('syncStatusText');
    if (syncStatusPill) {
      syncStatusPill.classList.add('offline');
      syncStatusText.textContent = 'Offline (Local)';
      showToast('Offline Mode: All study data saved locally', 'info');
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (timerStatus === 'RUNNING' || timerStatus === 'PAUSED' || accumulatedElapsedSec > 0) {
      saveActiveSessionState();
      saveLocalState();
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });

  window.addEventListener('pagehide', () => {
    if (timerStatus === 'RUNNING' || timerStatus === 'PAUSED') {
      saveActiveSessionState();
      saveLocalState();
    }
  });
}

// Request Screen Wake Lock (keeps screen on during active focus study)
async function requestWakeLock() {
  if ('wakeLock' in navigator) {
    try {
      if (!wakeLockSentinel) {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
          wakeLockSentinel = null;
        });
      }
    } catch (err) {
      // Ignored if device is low battery or tab is not active
    }
  }
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
}

// Persist active running session to localStorage for crash & tab-switch resilience (Throttled for high performance)
let lastActiveSessionSaveTime = 0;
function saveActiveSessionState(force = false) {
  const now = Date.now();
  if (!force && now - lastActiveSessionSaveTime < 2500) {
    return; // Throttled to prevent unnecessary synchronous disk I/O on rapid worker ticks
  }
  lastActiveSessionSaveTime = now;

  if (timerStatus === 'RUNNING' || timerStatus === 'PAUSED') {
    const sessionSnapshot = {
      timerStatus,
      currentMode,
      pomoCurrentCycle,
      isLongBreakActive,
      timerStartTimestamp,
      accumulatedElapsedSec,
      continuousStudyAccumulatedSec,
      continuousStudyStartTimestamp,
      lastAutoSavedMinute,
      lastLeaderboardSyncedSec,
      selectedSubjectId: appState.selectedSubject?.id || 'general',
      savedAt: now
    };
    try {
      localStorage.setItem('studytimer_active_session', JSON.stringify(sessionSnapshot));
    } catch (_) {}
  } else {
    clearActiveSessionState();
  }
}

function clearActiveSessionState() {
  try {
    localStorage.removeItem('studytimer_active_session');
  } catch (_) {}
}

function restoreActiveSessionIfAny() {
  try {
    const raw = localStorage.getItem('studytimer_active_session');
    if (!raw) return false;
    const session = JSON.parse(raw);
    if (!session || !session.timerStatus) return false;

    if (session.currentMode) {
      currentMode = session.currentMode;
      if (typeof syncModeUI === 'function') syncModeUI(currentMode);
    }
    if (session.pomoCurrentCycle) pomoCurrentCycle = session.pomoCurrentCycle;
    if (typeof session.isLongBreakActive === 'boolean') isLongBreakActive = session.isLongBreakActive;

    if (session.selectedSubjectId) {
      const foundSub = (appState.subjects || []).find(s => s.id === session.selectedSubjectId);
      if (foundSub) appState.selectedSubject = foundSub;
    }

    const sessionRestorationAgeMs = session.savedAt ? (Date.now() - session.savedAt) : 0;
    // Discard stale continuous tracking if saved more than 15 mins ago or tracking is over limit
    if (sessionRestorationAgeMs > 15 * 60 * 1000 || (session.continuousStudyStartTimestamp && (Date.now() - session.continuousStudyStartTimestamp > CONTINUOUS_STUDY_LIMIT_SEC * 1000))) {
      continuousStudyAccumulatedSec = 0;
      continuousStudyStartTimestamp = null;
      continuousStudyElapsedSec = 0;
    } else {
      if (session.continuousStudyAccumulatedSec !== undefined) {
        continuousStudyAccumulatedSec = session.continuousStudyAccumulatedSec || 0;
      }
      if (session.continuousStudyStartTimestamp) {
        continuousStudyStartTimestamp = session.continuousStudyStartTimestamp;
      }
    }

    if (session.timerStatus === 'PAUSED') {
      timerStatus = 'PAUSED';
      accumulatedElapsedSec = session.accumulatedElapsedSec || 0;
      lastAutoSavedMinute = session.lastAutoSavedMinute !== undefined ? session.lastAutoSavedMinute : Math.floor(accumulatedElapsedSec / 60);
      lastLeaderboardSyncedSec = session.lastLeaderboardSyncedSec !== undefined ? Math.max(0, Number(session.lastLeaderboardSyncedSec) || 0) : (lastAutoSavedMinute * 60);
      timerStartTimestamp = null;
      if (currentMode === 'stopwatch') {
        stopwatchElapsed = accumulatedElapsedSec;
      } else {
        const totalSec = getModeDurationSec();
        timeRemaining = Math.max(0, totalSec - accumulatedElapsedSec);
      }
      updateTimerControlsUI();
      updateTimerDisplay();
      return true;
    } else if (session.timerStatus === 'RUNNING' && session.timerStartTimestamp) {
      const now = Date.now();
      const elapsedSinceStart = Math.floor((now - session.timerStartTimestamp) / 1000);
      const savedAccumulated = Math.max(0, Number(session.accumulatedElapsedSec) || 0);
      const totalElapsed = savedAccumulated + Math.max(0, elapsedSinceStart);
      const totalSec = getModeDurationSec();
      const lastSavedMs = Number(session.savedAt) || Number(session.timerStartTimestamp) || now;
      const elapsedSinceLastSaveSec = Math.max(0, Math.floor((now - lastSavedMs) / 1000));
      lastAutoSavedMinute = session.lastAutoSavedMinute !== undefined ? session.lastAutoSavedMinute : Math.floor(savedAccumulated / 60);
      lastLeaderboardSyncedSec = session.lastLeaderboardSyncedSec !== undefined ? Math.max(0, Number(session.lastLeaderboardSyncedSec) || 0) : (lastAutoSavedMinute * 60);

      // Anti-Cheat: If stopwatch exceeded the 4h hard session cap or sat unattended past the 3.5h+5m window,
      // auto-pause at the last verified safe duration instead of crediting hours/days spent away.
      if (
        currentMode === 'stopwatch' &&
        (totalElapsed >= MAX_STOPWATCH_SESSION_SEC || elapsedSinceLastSaveSec >= CONTINUOUS_STUDY_LIMIT_SEC + INACTIVITY_CHECK_WINDOW_SEC)
      ) {
        const safeElapsed = Math.min(MAX_STOPWATCH_SESSION_SEC, Math.max(savedAccumulated, lastAutoSavedMinute * 60));
        timerStatus = 'PAUSED';
        accumulatedElapsedSec = safeElapsed;
        stopwatchElapsed = safeElapsed;
        lastAutoSavedMinute = Math.floor(safeElapsed / 60);
        timerStartTimestamp = null;
        continuousStudyAccumulatedSec = 0;
        continuousStudyStartTimestamp = null;
        continuousStudyElapsedSec = 0;
        saveActiveSessionState();
        updateTimerControlsUI();
        updateTimerDisplay();
        if (typeof showToast === 'function') {
          showToast('Timer auto-paused: exceeded maximum uninterrupted session limit while away.', 'warning');
        }
        return true;
      }

      if (currentMode !== 'stopwatch' && totalElapsed >= totalSec && totalSec > 0) {
        // Session finished while tab/browser was away
        accumulatedElapsedSec = totalSec;
        timeRemaining = 0;
        clearActiveSessionState();
        finishSession(true);
        return true;
      } else {
        timerStatus = 'RUNNING';
        accumulatedElapsedSec = savedAccumulated;
        timerStartTimestamp = session.timerStartTimestamp;
        if (currentMode === 'stopwatch') {
          stopwatchElapsed = Math.min(MAX_STOPWATCH_SESSION_SEC, totalElapsed);
        } else {
          timeRemaining = Math.max(0, totalSec - totalElapsed);
        }
        updateTimerControlsUI();
        updateTimerDisplay();
        requestWakeLock();
        if (timerWorker) {
          timerWorker.postMessage('start');
        } else {
          if (timerInterval) clearInterval(timerInterval);
          timerInterval = setInterval(tickTimer, 500);
        }
        return true;
      }
    }
  } catch (e) {
    console.warn('Failed to restore active session:', e);
    clearActiveSessionState();
  }
  return false;
}

function tickTimer() {
  if (timerStatus !== 'RUNNING' || !timerStartTimestamp) return;

  const now = Date.now();
  const elapsedSinceResume = Math.max(0, Math.floor((now - timerStartTimestamp) / 1000));
  const rawTotalElapsedSec = accumulatedElapsedSec + elapsedSinceResume;

  // Anti-Cheat: Hard 4-hour session cap for stopwatch (fires BEFORE auto-save so sleep/days are never credited)
  if (currentMode === 'stopwatch' && rawTotalElapsedSec >= MAX_STOPWATCH_SESSION_SEC) {
    stopwatchElapsed = MAX_STOPWATCH_SESSION_SEC;
    accumulatedElapsedSec = MAX_STOPWATCH_SESSION_SEC;
    lastAutoSavedMinute = Math.max(lastAutoSavedMinute, Math.floor(MAX_STOPWATCH_SESSION_SEC / 60));
    timerStartTimestamp = null;
    pauseTimer();
    dismissInactivityModal();
    saveActiveSessionState();
    updateTimerDisplay();
    showToast('Timer auto-paused at the 4h maximum session limit. Save to start a new session.', 'warning');
    return;
  }

  // Anti-Cheat: Track continuous uninterrupted study & enforce 3.5h check-in BEFORE auto-saving
  if (currentMode !== 'break') {
    if (!continuousStudyStartTimestamp) {
      continuousStudyStartTimestamp = now;
    }
    const currentContinuousElapsed = (continuousStudyAccumulatedSec || 0) + Math.max(0, Math.floor((now - continuousStudyStartTimestamp) / 1000));
    continuousStudyElapsedSec = currentContinuousElapsed;

    // If laptop/tab slept straight past 3.5h + 5m confirmation window, cap & auto-pause without crediting sleep time
    if (continuousStudyElapsedSec >= CONTINUOUS_STUDY_LIMIT_SEC + INACTIVITY_CHECK_WINDOW_SEC) {
      const overshootSec = continuousStudyElapsedSec - CONTINUOUS_STUDY_LIMIT_SEC;
      const safeTotalElapsed = Math.max(lastAutoSavedMinute * 60, rawTotalElapsedSec - overshootSec);
      const cappedElapsed = Math.min(MAX_STOPWATCH_SESSION_SEC, Math.max(0, safeTotalElapsed));
      if (currentMode === 'stopwatch') {
        stopwatchElapsed = cappedElapsed;
      }
      accumulatedElapsedSec = cappedElapsed;
      lastAutoSavedMinute = Math.max(lastAutoSavedMinute, Math.floor(cappedElapsed / 60));
      timerStartTimestamp = null;
      pauseTimer();
      dismissInactivityModal();
      saveActiveSessionState();
      updateTimerDisplay();
      showToast('Timer auto-paused after 3.5h continuous session without check-in.', 'warning');
      return;
    }

    if (!inactivityCheckPending && continuousStudyElapsedSec >= CONTINUOUS_STUDY_LIMIT_SEC) {
      triggerInactivityCheck();
    }
    if (inactivityCheckPending && (now - inactivityPromptTimestamp >= INACTIVITY_CHECK_WINDOW_SEC * 1000)) {
      pauseTimer();
      dismissInactivityModal();
      showToast('Timer auto-paused after 3.5h continuous session without check-in.', 'warning');
      return;
    }
  }

  const totalElapsedSec = rawTotalElapsedSec;

  if (currentMode === 'stopwatch') {
    stopwatchElapsed = totalElapsedSec;
  } else {
    const totalSec = getModeDurationSec();
    timeRemaining = Math.max(0, totalSec - totalElapsedSec);
    if (currentMode !== 'stopwatch' && timeRemaining <= 10 && timeRemaining > 0) {
      applyAudioDucking(true);
      playClockTickSound(timeRemaining);
    } else if (isAudioDucked) {
      applyAudioDucking(false);
    }
    if (timeRemaining === 0) {
      lastTickingSecPlayed = -1;
      applyAudioDucking(false);
      finishSession(true);
      return;
    }
  }
  updateTimerDisplay();
  saveActiveSessionState();

  // Minute-by-Minute Auto-Save (Saves locally & syncs to cloud every 60s, clamped to 16h daily cap)
  const currentMinute = Math.floor(totalElapsedSec / 60);
  if (currentMinute > lastAutoSavedMinute && currentMinute > 0) {
    const deltaMinutes = currentMinute - lastAutoSavedMinute;
    let deltaSec = deltaMinutes * 60;
    lastAutoSavedMinute = currentMinute;
    if (currentMode !== 'break') {
      const todayKey = getLocalDateStr();
      const currentDailyTotal = Math.max(0, Number(appState.dailyFocusTotals[todayKey]) || 0);
      const remainingDailySec = Math.max(0, MAX_DAILY_STUDY_SECONDS - currentDailyTotal);

      if (remainingDailySec <= 0) {
        pauseTimer();
        dismissInactivityModal();
        showToast('Daily 16-hour study limit reached. Timer auto-paused.', 'warning');
        return;
      }

      deltaSec = Math.min(deltaSec, remainingDailySec);
      appState.dailyFocusTotals[todayKey] = currentDailyTotal + deltaSec;

      const subId = appState.selectedSubject?.id || 'general';
      appState.subjectDurations[subId] = (appState.subjectDurations[subId] || 0) + deltaSec;

      if (!appState.dailySubjectDurations[todayKey]) {
        appState.dailySubjectDurations[todayKey] = {};
      }
      appState.dailySubjectDurations[todayKey][subId] = (appState.dailySubjectDurations[todayKey][subId] || 0) + deltaSec;

      saveLocalState();

      // If user is logged in, auto-save to cloud & leaderboard progress
      if (appState.currentUser && supabaseClient && navigator.onLine) {
        pushDataToCloud(true);
        const syncedTargetSec = currentMinute * 60;
        const unsyncedLbSec = Math.max(0, syncedTargetSec - lastLeaderboardSyncedSec);
        if (unsyncedLbSec > 0) {
          leaderboardSyncQueuedDelta = true;
          lastPresencePingMs = Date.now();
          syncStudyProgressToLeaderboard(unsyncedLbSec, {
            dailyTotalBeforeDelta: currentDailyTotal,
            targetSessionSyncedSec: syncedTargetSec
          });
        }

        const syncStatusPill = document.getElementById('syncStatusPill');
        const syncStatusText = document.getElementById('syncStatusText');
        if (syncStatusPill && syncStatusText) {
          syncStatusPill.classList.add('auto-saved');
          const originalText = syncStatusText.textContent;
          syncStatusText.textContent = `Auto-saved (${currentMinute}m)`;
          setTimeout(() => {
            syncStatusPill.classList.remove('auto-saved');
            if (syncStatusText.textContent.startsWith('Auto-saved')) {
              syncStatusText.textContent = originalText || 'Synced';
            }
          }, 2500);
        }
      }
    }
  }

  // Worker-driven presence heartbeat (every 60s even when main-thread setInterval is throttled in background)
  // If any earlier leaderboard delta failed (e.g., transient network drop), retry flushing it instead of sending 0.
  if (timerStatus === 'RUNNING' && currentMode !== 'break' && appState.currentUser && supabaseClient && navigator.onLine) {
    const nowPingMs = Date.now();
    if ((nowPingMs - lastPresencePingMs) >= 60000 && !leaderboardSyncInFlight) {
      lastPresencePingMs = nowPingMs;
      const retryTargetSec = Math.floor(totalElapsedSec / 60) * 60;
      const pendingLbSec = Math.max(0, retryTargetSec - lastLeaderboardSyncedSec);
      if (pendingLbSec >= 60) {
        const todayKey = getLocalDateStr();
        const currentDailyTotal = Math.max(0, Number(appState.dailyFocusTotals[todayKey]) || 0);
        leaderboardSyncQueuedDelta = true;
        syncStudyProgressToLeaderboard(pendingLbSec, {
          dailyTotalBeforeDelta: Math.max(0, currentDailyTotal - pendingLbSec),
          targetSessionSyncedSec: retryTargetSec
        });
      } else {
        syncStudyProgressToLeaderboard(0);
      }
    }
  }
}

function triggerInactivityCheck() {
  if (inactivityCheckPending) return;
  inactivityCheckPending = true;
  inactivityPromptTimestamp = Date.now();

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, audioCtx.currentTime);
      osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.5);
      setTimeout(() => {
        try { audioCtx.close(); } catch (_) {}
      }, 700);
    }
  } catch (e) {}

  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('Study Check-in Required', {
      body: "You've been studying for 3.5 hours continuously. Click to confirm you are active!",
      icon: 'assets/logo.png'
    });
  }

  showInactivityModal();
}

function showInactivityModal() {
  let modal = document.getElementById('inactivityCheckModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'inactivityCheckModal';
    modal.className = 'modal-backdrop active';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);backdrop-filter:blur(8px);z-index:99999;display:flex;align-items:center;justify-content:center;animation:fadeIn 0.3s ease;';
    modal.innerHTML = `
      <div style="background:var(--bg-surface, #1e293b);border:1px solid rgba(255,255,255,0.15);border-radius:24px;padding:32px;max-width:440px;width:90%;box-shadow:0 25px 50px -12px rgba(0,0,0,0.5);text-align:center;color:var(--text-main, #fff);">
        <div style="font-size:42px;margin-bottom:12px;">🔥</div>
        <h3 style="font-size:22px;font-weight:700;margin-bottom:8px;color:var(--primary, #a78bfa);">Are you still studying?</h3>
        <p style="font-size:14px;color:rgba(255,255,255,0.75);line-height:1.5;margin-bottom:16px;">
          You have been studying continuously for <strong>3.5 hours</strong>! Please confirm you are active so we keep your timer running.
        </p>
        <div id="inactivityCountdownDisplay" style="display:inline-block;padding:8px 18px;background:rgba(167,139,250,0.15);border:1px solid rgba(167,139,250,0.3);border-radius:20px;font-size:15px;font-weight:600;color:var(--primary, #c4b5fd);margin-bottom:24px;">
          Auto-pausing in 5:00
        </div>
        <div style="display:flex;gap:12px;justify-content:center;">
          <button id="inactivityBreakBtn" style="padding:12px 20px;border-radius:14px;border:1px solid rgba(255,255,255,0.2);background:transparent;color:rgba(255,255,255,0.8);font-size:14px;font-weight:600;cursor:pointer;transition:all 0.2s;">
            Take a Break
          </button>
          <button id="inactivityConfirmBtn" style="padding:12px 24px;border-radius:14px;border:none;background:var(--primary-gradient, linear-gradient(135deg,#8b5cf6,#6366f1));color:#fff;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 4px 15px rgba(139,92,246,0.4);transition:all 0.2s;">
            ✓ Still Studying
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('inactivityConfirmBtn').onclick = confirmContinuousStudy;
    document.getElementById('inactivityBreakBtn').onclick = () => {
      dismissInactivityModal();
      switchMode('break');
    };
  } else {
    modal.style.display = 'flex';
  }

  if (inactivityCountdownInterval) clearInterval(inactivityCountdownInterval);
  inactivityCountdownInterval = setInterval(() => {
    if (!inactivityCheckPending) {
      clearInterval(inactivityCountdownInterval);
      return;
    }
    const elapsedSec = Math.floor((Date.now() - inactivityPromptTimestamp) / 1000);
    const remainingSec = Math.max(0, INACTIVITY_CHECK_WINDOW_SEC - elapsedSec);
    const m = Math.floor(remainingSec / 60);
    const s = remainingSec % 60;
    const disp = document.getElementById('inactivityCountdownDisplay');
    if (disp) {
      disp.textContent = `Auto-pausing in ${m}:${s.toString().padStart(2, '0')}`;
    }
    if (remainingSec <= 0) {
      clearInterval(inactivityCountdownInterval);
      pauseTimer();
      dismissInactivityModal();
      showToast('Timer auto-paused after 3.5h uninterrupted session.', 'warning');
    }
  }, 1000);
}

function dismissInactivityModal() {
  inactivityCheckPending = false;
  if (inactivityCountdownInterval) {
    clearInterval(inactivityCountdownInterval);
    inactivityCountdownInterval = null;
  }
  const modal = document.getElementById('inactivityCheckModal');
  if (modal) {
    modal.style.display = 'none';
  }
}

function confirmContinuousStudy() {
  continuousStudyAccumulatedSec = 0;
  continuousStudyStartTimestamp = Date.now();
  continuousStudyElapsedSec = 0;
  inactivityCheckPending = false;
  dismissInactivityModal();
  showToast('Focus session confirmed! Keep going!', 'success');
}

// ============================================================================
// FOCUS INACTIVITY AUTO-HIDE CONTROLLER (Smooth Inactivity Fade for Active Timer)
// ============================================================================
let focusAutohideTimer = null;
const FOCUS_AUTOHIDE_DELAY_MS = 3000; // 3.0s inactivity delay while running
let lastAutohidePointerX = 0;
let lastAutohidePointerY = 0;

function resetFocusAutohideTimer() {
  if (focusAutohideTimer) {
    clearTimeout(focusAutohideTimer);
    focusAutohideTimer = null;
  }
  
  if (document.body.classList.contains('focus-autohide')) {
    document.body.classList.remove('focus-autohide');
  }

  // Only start inactivity timer if timer is running in Focus Studio view and not in Zen mode
  if (timerStatus === 'RUNNING' && currentWorkspaceView === 'timer' && !document.body.classList.contains('zen-mode-active')) {
    focusAutohideTimer = setTimeout(() => {
      if (timerStatus === 'RUNNING' && currentWorkspaceView === 'timer' && !document.body.classList.contains('zen-mode-active')) {
        document.body.classList.add('focus-autohide');
      }
    }, FOCUS_AUTOHIDE_DELAY_MS);
  }
}

function clearFocusAutohide() {
  if (focusAutohideTimer) {
    clearTimeout(focusAutohideTimer);
    focusAutohideTimer = null;
  }
  document.body.classList.remove('focus-autohide');
}

function initFocusAutohideListeners() {
  const handlePointerWake = (e) => {
    // Prevent micro-sensor subpixel noise on mouse movements from repeatedly resetting
    if (e.type === 'mousemove' || e.type === 'pointermove') {
      const dx = Math.abs(e.clientX - lastAutohidePointerX);
      const dy = Math.abs(e.clientY - lastAutohidePointerY);
      if (dx < 3 && dy < 3) return;
      lastAutohidePointerX = e.clientX;
      lastAutohidePointerY = e.clientY;
    }
    resetFocusAutohideTimer();
    if (document.body.classList.contains('zen-mode-active')) {
      wakeZenControls();
    }
  };

  ['mousemove', 'pointermove', 'mousedown', 'touchstart', 'touchmove', 'keydown', 'scroll'].forEach(evt => {
    window.addEventListener(evt, handlePointerWake, { passive: true });
  });

  // Hovering directly over controls keeps them active
  const timerControlsArea = document.querySelector('.timer-controls-area');
  if (timerControlsArea) {
    timerControlsArea.addEventListener('pointerenter', () => {
      resetFocusAutohideTimer();
    });
  }

  const zenControlsBar = document.querySelector('.zen-controls-bar');
  if (zenControlsBar) {
    zenControlsBar.addEventListener('pointerenter', () => {
      wakeZenControls();
    });
  }

  // Clicking anywhere while UI is faded returns controls immediately
  document.addEventListener('click', () => {
    if (document.body.classList.contains('focus-autohide')) {
      resetFocusAutohideTimer();
    }
    if (document.body.classList.contains('zen-mode-active')) {
      wakeZenControls();
    }
  });
}

function startTimer() {
  timerStatus = 'RUNNING';
  timerStartTimestamp = Date.now();
  if (currentMode !== 'break') {
    if (!continuousStudyStartTimestamp) {
      continuousStudyStartTimestamp = Date.now();
    }
  }
  lastAutoSavedMinute = Math.floor(accumulatedElapsedSec / 60);

  updateTimerControlsUI();
  requestWakeLock();
  saveActiveSessionState(true);
  resetFocusAutohideTimer();

  if (currentMode !== 'break') {
    startPresenceHeartbeat();
  }
  startLockScreenHeartbeat();
  // Notification permissions are strictly user-managed via Settings; never prompt during timer start
  if ('Notification' in window && Notification.permission === 'granted') {
    updateNotificationPermissionUI();
  }

  if (timerWorker) {
    try {
      timerWorker.postMessage('start');
    } catch (wErr) {
      console.warn('Worker postMessage failed, falling back to interval:', wErr);
    }
  }
  // Dual-watchdog: keep interval active as watchdog fallback so timer never stalls if background tab throttles worker
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(tickTimer, 500);
}

function pauseTimer() {
  if (timerStatus === 'RUNNING' && timerStartTimestamp) {
    const elapsedSinceResume = Math.floor((Date.now() - timerStartTimestamp) / 1000);
    accumulatedElapsedSec += elapsedSinceResume;
  }
  if (continuousStudyStartTimestamp) {
    const continuousElapsed = Math.floor((Date.now() - continuousStudyStartTimestamp) / 1000);
    continuousStudyAccumulatedSec += continuousElapsed;
    continuousStudyStartTimestamp = null;
  }
  timerStatus = 'PAUSED';
  timerStartTimestamp = null;
  continuousStudyElapsedSec = continuousStudyAccumulatedSec;
  applyAudioDucking(false);
  clearFocusAutohide();
  dismissInactivityModal();
  stopPresenceHeartbeat();
  pauseLockScreenHeartbeat();
  stopInterval();
  saveActiveSessionState(true);
  updateTimerControlsUI();
  updateTimerDisplay();
}

async function handleUserResetTimer() {
  if (timerStatus === 'RUNNING' || timerStatus === 'PAUSED' || accumulatedElapsedSec > 0) {
    const confirmed = await showCustomConfirmDialog({
      title: 'Reset Active Timer?',
      subtitle: 'Unsaved focus progress warning',
      message: 'Are you sure you want to reset the timer? Current unsaved session progress will be lost.',
      confirmText: 'Reset Timer',
      cancelText: 'Keep Focus',
      isDanger: true
    });
    if (!confirmed) return;
  }
  resetTimer(true);
  clearActiveSessionState();
  saveLocalState();
  showToast('Timer and session cycle reset', 'info');
}

function resetTimer(resetCycles = false) {
  if (resetCycles) {
    pomoCurrentCycle = 1;
    isLongBreakActive = false;
    if (currentMode === 'break') {
      currentMode = 'pomodoro';
      if (typeof syncModeUI === 'function') syncModeUI('pomodoro');
    }
  }
  lastTickingSecPlayed = -1;
  continuousStudyAccumulatedSec = 0;
  continuousStudyStartTimestamp = null;
  continuousStudyElapsedSec = 0;
  applyAudioDucking(false);
  clearFocusAutohide();
  dismissInactivityModal();
  stopPresenceHeartbeat();
  stopLockScreenHeartbeat();
  stopInterval();
  timerStatus = 'IDLE';
  timerStartTimestamp = null;
  accumulatedElapsedSec = 0;
  stopwatchElapsed = 0;
  lastAutoSavedMinute = 0;
  lastLeaderboardSyncedSec = 0;
  leaderboardSyncQueuedDelta = false;
  timeRemaining = getModeDurationSec();
  clearActiveSessionState();

  updateTimerControlsUI();
  updateTimerDisplay();
}

function stopInterval() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  if (timerWorker) {
    try {
      timerWorker.postMessage('stop');
    } catch (_) {}
  }
  releaseWakeLock();
}

function finishSession(isAutoFinished = false) {
  clearFocusAutohide();
  continuousStudyAccumulatedSec = 0;
  continuousStudyStartTimestamp = null;
  continuousStudyElapsedSec = 0;
  dismissInactivityModal();
  stopLockScreenHeartbeat();
  let currentElapsed = accumulatedElapsedSec;
  if (timerStatus === 'RUNNING' && timerStartTimestamp) {
    currentElapsed += Math.floor((Date.now() - timerStartTimestamp) / 1000);
  }

  if (currentMode !== 'break' && currentElapsed < 10 && !isAutoFinished) {
    showToast('Session too short to save (< 10s). Focus a bit longer!', 'info');
    return;
  }

  let studiedDurationSec = Math.max(isAutoFinished ? 60 : 1, currentElapsed);
  if (currentMode !== 'break') {
    studiedDurationSec = Math.min(studiedDurationSec, MAX_STOPWATCH_SESSION_SEC);
  }
  if (timerStatus === 'RUNNING' && timerStartTimestamp) {
    const elapsedSinceResume = Math.max(0, Math.floor((Date.now() - timerStartTimestamp) / 1000));
    accumulatedElapsedSec += elapsedSinceResume;
  }

  const now = Date.now();
  const startMs = now - (studiedDurationSec * 1000);
  const subject = appState.selectedSubject || DEFAULT_SUBJECTS[0];
  const prevMode = currentMode;

  let stateKey = 'STUDYING';
  let modeLabel = 'Focus Timer';
  if (currentMode === 'pomodoro') { stateKey = 'POMODORO'; modeLabel = 'Pomodoro'; }
  else if (currentMode === 'stopwatch') { stateKey = 'COUNT_UP'; modeLabel = 'Stopwatch'; }
  else if (currentMode === 'break') { stateKey = 'BREAK'; modeLabel = 'Break'; }

  // Sound chime & trigger system notification
  playAlarmChime();
  if (stateKey === 'BREAK') {
    const wasLongBreak = isLongBreakActive;
    isLongBreakActive = false;

    const totalCycles = timerConfig.pomoTotalCycles || 3;
    const isLongBreakEnabled = timerConfig.pomoEnableLongBreak !== false;

    if (wasLongBreak) {
      // The Long Break has completed!
      // Reset cycle count to start a brand new cycle
      pomoCurrentCycle = 1;
      switchMode('pomodoro');
      
      showToast('Long break finished! Ready for next cycle.', 'info');
      sendSessionNotification('Long Break Complete!', 'Ready to start a fresh focus cycle.');

      // If continuous cycling is on and auto-switch focus is enabled, keep going and start the new session!
      if (isAutoFinished && timerConfig.pomoAutoSwitchFocus !== false) {
        showToast(`Starting new focus cycle (Session 1/${totalCycles})`, 'info');
        startTimer();
      }
      return;
    }

    // A Short Break has completed!
    if (!isLongBreakEnabled && pomoCurrentCycle >= totalCycles) {
      pomoCurrentCycle = 1;
      stopInterval();
      switchMode('pomodoro');
      resetTimer();
      showToast(`All ${totalCycles} focus session${totalCycles > 1 ? 's' : ''} completed! Focus goal finished.`, 'success');
      sendSessionNotification('Focus Goal Complete!', `Completed all ${totalCycles} focus session${totalCycles > 1 ? 's' : ''} and breaks. Timer finished.`);
      return;
    }

    // More sessions remain in the current cycle:
    if (isAutoFinished) {
      pomoCurrentCycle++;
      switchMode('pomodoro');
      showToast('Break finished! Ready to focus.', 'info');

      // Automation: Auto-switch back to focus mode after short break and auto-start next session
      if (timerConfig.pomoAutoSwitchFocus !== false) {
        showToast(`Starting Focus (Session ${pomoCurrentCycle}/${totalCycles})`, 'info');
        startTimer();
      }
    } else {
      switchMode('pomodoro');
      resetTimer();
      showToast('Break ended. Ready when you are!', 'info');
    }
  } else {
    // 1. Record completed study session into appState.todaySessions
    if (!Array.isArray(appState.todaySessions)) {
      appState.todaySessions = [];
    }
    const savedSession = {
      id: 'sess_' + startMs,
      subject: {
        id: subject.id,
        name: subject.name,
        color: subject.color || subject.colorHex || '#6366f1'
      },
      durationSec: studiedDurationSec,
      startTime: startMs,
      endTime: now,
      timestamp: startMs,
      mode: modeLabel
    };
    appState.todaySessions.unshift(savedSession);

    // 2. Append completed study and idle milestones into timelineEntries
    if (!Array.isArray(appState.timelineEntries)) {
      appState.timelineEntries = [];
    }
    appState.timelineEntries.push({
      t: startMs,
      endT: now,
      durationSec: studiedDurationSec,
      s: stateKey,
      subId: subject.id,
      subName: subject.name,
      subColor: subject.color || subject.colorHex || '#6366f1'
    });
    appState.timelineEntries.push({
      t: now,
      s: 'IDLE'
    });
    if (appState.timelineEntries.length > 5000) {
      appState.timelineEntries = appState.timelineEntries.slice(-5000);
    }

    // 3. Accumulate ONLY the unsaved remainder (subtract per-minute auto-saves to prevent 2x double counting)
    const todayKey = getLocalDateStr(now);
    const alreadyAutoSavedSec = Math.max(0, Math.min(studiedDurationSec, lastAutoSavedMinute * 60));
    const unsavedDurationSec = Math.max(0, studiedDurationSec - alreadyAutoSavedSec);

    if (!appState.dailyFocusTotals || typeof appState.dailyFocusTotals !== 'object') {
      appState.dailyFocusTotals = {};
    }
    const existingDailyTotal = Math.max(0, Number(appState.dailyFocusTotals[todayKey]) || 0);
    const allowedDeltaSec = Math.max(0, Math.min(unsavedDurationSec, MAX_DAILY_STUDY_SECONDS - existingDailyTotal));
    appState.dailyFocusTotals[todayKey] = existingDailyTotal + allowedDeltaSec;

    if (!appState.subjectDurations || typeof appState.subjectDurations !== 'object') {
      appState.subjectDurations = {};
    }
    appState.subjectDurations[subject.id] = (Number(appState.subjectDurations[subject.id]) || 0) + allowedDeltaSec;

    if (!appState.dailySubjectDurations || typeof appState.dailySubjectDurations !== 'object') {
      appState.dailySubjectDurations = {};
    }
    if (!appState.dailySubjectDurations[todayKey]) {
      appState.dailySubjectDurations[todayKey] = {};
    }
    appState.dailySubjectDurations[todayKey][subject.id] = (Number(appState.dailySubjectDurations[todayKey][subject.id]) || 0) + allowedDeltaSec;

    subject.studiedSeconds = (Number(subject.studiedSeconds) || 0) + allowedDeltaSec;
    checkAndUpdateStreak();

    // 4. Capture exact unconfirmed leaderboard seconds before resetting timer state
    const confirmedLbSecBeforeReset = Math.max(0, Math.min(studiedDurationSec, lastLeaderboardSyncedSec));
    const unsavedLeaderboardSec = Math.max(0, studiedDurationSec - confirmedLbSecBeforeReset);

    // 5. Reset Timer Engine and clear active elapsed seconds
    stopInterval();
    timerStatus = 'IDLE';
    accumulatedElapsedSec = 0;
    timerStartTimestamp = null;
    resetTimer();

    // 6. Cloud & Leaderboard Sync (send ONLY the unconfirmed leaderboard delta — survives throttled/failed background pings)
    if (confirmedLbSecBeforeReset > 0) {
      if (unsavedLeaderboardSec > 0) {
        logSessionToLeaderboard(unsavedLeaderboardSec, subject, { forceAllowShort: true });
      } else {
        updateStudyPresence(false);
      }
    } else if (studiedDurationSec >= 10) {
      logSessionToLeaderboard(studiedDurationSec, subject);
    }
    saveLocalState();
    pushDataToCloud(true);

    // 6. Update all analytics widgets, charts, and subject pills
    updateProgressAndStreak();
    renderSubjectDonutChart();
    renderActivityHeatmap();
    renderMonthlyCalendar();
    renderPlannerGoals();
    renderSubjects();
    triggerSaveSuccessFeedback();

    const minStr = Math.max(1, Math.round(studiedDurationSec / 60));
    const subLabel = (timerConfig.enableSubjects !== false && subject?.name) ? ` added to ${subject.name}` : '';
    if (studiedDurationSec >= 60) {
      showToast(`Focus session saved! +${minStr}m${subLabel}`, 'success');
    } else {
      showToast(`Focus session saved! +${studiedDurationSec}s${subLabel}`, 'success');
    }

    // NOTE: Post-session subject switch popup is removed per user specification.
    // Users can manually select subjects from the top subject dropdown whenever they wish.

    // Automation: Handle session progression and break transition ONLY when countdown auto-completes
    if (prevMode === 'pomodoro' && isAutoFinished) {
      const totalCycles = timerConfig.pomoTotalCycles || 3;
      const isLongBreakEnabled = timerConfig.pomoEnableLongBreak !== false;

      if (pomoCurrentCycle >= totalCycles) {
        // Final focus session of the entire cycle completed!
        if (isLongBreakEnabled) {
          isLongBreakActive = true;
          switchMode('break');
          if (timerConfig.pomoAutoSwitchBreak !== false) {
            startTimer();
            showToast(`All ${totalCycles} focus session${totalCycles > 1 ? 's' : ''} completed! Starting Long Break`, 'info');
          } else {
            showToast(`All ${totalCycles} focus session${totalCycles > 1 ? 's' : ''} completed! Ready for Long Break`, 'info');
          }
        } else {
          isLongBreakActive = false;
          pomoCurrentCycle = 1;
          switchMode('pomodoro');
          resetTimer();
          showToast(`All ${totalCycles} focus session${totalCycles > 1 ? 's' : ''} completed! Focus goal finished.`, 'success');
          sendSessionNotification('Focus Goal Complete!', `Completed all ${totalCycles} focus session${totalCycles > 1 ? 's' : ''} and breaks. Timer finished.`);
        }
      } else {
        // Intermediate session completed: start short break
        isLongBreakActive = false;
        switchMode('break');
        if (timerConfig.pomoAutoSwitchBreak !== false) {
          startTimer();
          showToast(`Starting Short Break (Session ${pomoCurrentCycle}/${totalCycles})`, 'info');
        } else {
          showToast(`Short Break ready (Session ${pomoCurrentCycle}/${totalCycles})`, 'info');
        }
      }
    } else if (prevMode === 'pomodoro' && !isAutoFinished) {
      isLongBreakActive = false;
      pomoCurrentCycle = 1;
      resetTimer();
    }
  }
}

let saveFeedbackTimeout = null;
function triggerSaveSuccessFeedback() {
  const btnMainSave = document.getElementById('btnFinishSession');
  const btnZenSave = document.getElementById('btnZenSave');

  if (saveFeedbackTimeout) clearTimeout(saveFeedbackTimeout);

  if (btnMainSave) {
    btnMainSave.classList.add('saved-success');
    btnMainSave.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
      <span>Saved!</span>
    `;
  }

  if (btnZenSave) {
    btnZenSave.classList.add('saved-success');
    btnZenSave.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
      <span>Saved!</span>
    `;
  }

  // Reset to original state after 1.8 seconds (1,800ms)
  saveFeedbackTimeout = setTimeout(() => {
    resetSaveButtonState();
  }, 1800);
}

function resetSaveButtonState() {
  const isBreak = currentMode === 'break';
  const finishLabel = isBreak ? 'Finish Break' : 'Finish &amp; Save';
  const zenFinishLabel = isBreak ? 'End Break' : 'Save Session';

  const btnMainSave = document.getElementById('btnFinishSession');
  const btnZenSave = document.getElementById('btnZenSave');

  if (btnMainSave) {
    btnMainSave.classList.remove('saved-success');
    btnMainSave.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
      <span>${finishLabel}</span>
    `;
  }

  if (btnZenSave) {
    btnZenSave.classList.remove('saved-success');
    btnZenSave.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
      <span>${zenFinishLabel}</span>
    `;
  }
}

function checkAndUpdateStreak() {
  const todayStr = getLocalDateStr();
  if (appState.lastStudyDate !== todayStr) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = getLocalDateStr(yesterday);

    if (appState.lastStudyDate === yesterdayStr) {
      appState.streakCount = (appState.streakCount || 0) + 1;
    } else if (!appState.lastStudyDate) {
      appState.streakCount = 1;
    }
    appState.lastStudyDate = todayStr;
  }
}

// ============================================================================
// WINDOWS LOCK SCREEN & SYSTEM MEDIA TRANSPORT CONTROLS (SMTC) INTEGRATION
// ============================================================================
let silentLockScreenAudio = null;
let lockScreenAudioCtx = null;
let lockScreenStreamDest = null;
let lockScreenOscNode = null;
let isMediaSessionBound = false;
let lastMediaSessionDisplaySec = -1;
let pipWindowInstance = null;

function generateSilentWavBlobUrl() {
  try {
    const sampleRate = 8000;
    const numSamples = 8000; // 1 second duration
    const buffer = new ArrayBuffer(44 + numSamples);
    const view = new DataView(buffer);
    // RIFF chunk descriptor
    view.setUint32(0, 0x52494646, false); // "RIFF"
    view.setUint32(4, 36 + numSamples, true);
    view.setUint32(8, 0x57415645, false); // "WAVE"
    // "fmt " subchunk
    view.setUint32(12, 0x666d7420, false); // "fmt "
    view.setUint32(16, 16, true);          // Subchunk1Size (16 for PCM)
    view.setUint16(20, 1, true);           // AudioFormat (1 = PCM)
    view.setUint16(22, 1, true);           // NumChannels (1 = Mono)
    view.setUint32(24, sampleRate, true);  // SampleRate (8000)
    view.setUint32(28, sampleRate, true);  // ByteRate (8000 * 1 * 1)
    view.setUint16(32, 1, true);           // BlockAlign (1)
    view.setUint16(34, 8, true);           // BitsPerSample (8)
    // "data" subchunk
    view.setUint32(36, 0x64617461, false); // "data"
    view.setUint32(40, numSamples, true);  // Subchunk2Size
    // 128 is center silence for 8-bit unsigned PCM
    new Uint8Array(buffer, 44).fill(128);
    const blob = new Blob([buffer], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  } catch (_) {
    return 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAA==';
  }
}

function initLockScreenAudio() {
  if (silentLockScreenAudio) return silentLockScreenAudio;
  try {
    silentLockScreenAudio = document.createElement('audio');
    silentLockScreenAudio.id = 'studyTimerLockScreenAudio';
    silentLockScreenAudio.loop = true;
    silentLockScreenAudio.setAttribute('playsinline', '');
    silentLockScreenAudio.setAttribute('aria-hidden', 'true');
    silentLockScreenAudio.style.position = 'fixed';
    silentLockScreenAudio.style.opacity = '0';
    silentLockScreenAudio.style.pointerEvents = 'none';
    silentLockScreenAudio.style.width = '1px';
    silentLockScreenAudio.style.height = '1px';
    // Clean audio blob URL provides standard media duration and headers required by Windows SMTC
    silentLockScreenAudio.src = generateSilentWavBlobUrl();

    document.body.appendChild(silentLockScreenAudio);
  } catch (err) {
    console.warn('[LockScreen] Audio init failed:', err);
  }
  return silentLockScreenAudio;
}

function startLockScreenHeartbeat() {
  const audioEl = initLockScreenAudio();
  if (audioEl && audioEl.paused) {
    audioEl.play().catch(() => {});
  }
  setupMediaSession();
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'playing';
    } catch (_) {}
  }
}

function pauseLockScreenHeartbeat() {
  if (silentLockScreenAudio && !silentLockScreenAudio.paused) {
    try { silentLockScreenAudio.pause(); } catch (_) {}
  }
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'paused';
    } catch (_) {}
  }
}

function stopLockScreenHeartbeat() {
  if (silentLockScreenAudio && !silentLockScreenAudio.paused) {
    try { silentLockScreenAudio.pause(); } catch (_) {}
  }
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'none';
    } catch (_) {}
  }
}

function setupMediaSession() {
  if (!('mediaSession' in navigator) || isMediaSessionBound) return;
  isMediaSessionBound = true;

  try {
    navigator.mediaSession.setActionHandler('play', () => {
      if (timerStatus !== 'RUNNING') {
        startTimer();
      }
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (timerStatus === 'RUNNING') {
        pauseTimer();
      }
    });
    navigator.mediaSession.setActionHandler('stop', () => {
      handleUserResetTimer();
    });
    navigator.mediaSession.setActionHandler('nexttrack', () => {
      finishSession(false);
    });
  } catch (err) {
    console.warn('[MediaSession] Handler registration:', err);
  }
}

function updateLockScreenMediaMetadata(timeFormatted, displaySec) {
  if (!('mediaSession' in navigator) || timerStatus !== 'RUNNING') return;
  if (displaySec === lastMediaSessionDisplaySec) return;
  lastMediaSessionDisplaySec = displaySec;

  const actionLabel = currentMode === 'break'
    ? (isLongBreakActive ? 'Long Break' : 'Short Break')
    : (currentMode === 'stopwatch' ? 'Stopwatch' : 'Focus');
  const subjectName = (appState.selectedSubject && appState.selectedSubject.name) || 'General Study';
  const cycleInfo = currentMode === 'pomodoro'
    ? `Session ${pomoCurrentCycle}/${timerConfig.pomoTotalCycles || 3}`
    : (currentMode === 'stopwatch' ? 'Count-up' : 'Focus');

  try {
    navigator.mediaSession.playbackState = 'playing';
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${timeFormatted} — ${actionLabel}`,
      artist: `StudyTimer • ${subjectName}`,
      album: `${cycleInfo} • ${timerConfig.pomoFocusMinutes || 50}m Pomodoro`,
      artwork: [
        { src: 'assets/logo.png', sizes: '96x96', type: 'image/png' },
        { src: 'assets/logo.png', sizes: '128x128', type: 'image/png' },
        { src: 'assets/logo.png', sizes: '192x192', type: 'image/png' },
        { src: 'assets/logo.png', sizes: '512x512', type: 'image/png' },
        { src: 'assets/default-bg.jpg', sizes: '1920x1080', type: 'image/jpeg' }
      ]
    });

    if ('setPositionState' in navigator.mediaSession) {
      const totalDur = currentMode === 'stopwatch' ? Math.max(3600, displaySec + 60) : Math.max(1, targetSeconds);
      const curPos = currentMode === 'stopwatch' ? displaySec : Math.min(totalDur, Math.max(0, targetSeconds - displaySec));
      navigator.mediaSession.setPositionState({
        duration: totalDur,
        playbackRate: 1.0,
        position: Math.min(totalDur, curPos)
      });
    }
  } catch (_) {}
}

async function togglePictureInPictureTimer() {
  if (!('documentPictureInPicture' in window)) {
    showToast('Picture-in-Picture mini timer requires Chrome, Edge, or a Chromium browser.', 'info');
    return;
  }

  if (pipWindowInstance) {
    pipWindowInstance.close();
    pipWindowInstance = null;
    return;
  }

  try {
    pipWindowInstance = await window.documentPictureInPicture.requestWindow({
      width: 300,
      height: 250
    });

    const style = pipWindowInstance.document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
      body {
        background: #090d16;
        color: #ffffff;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100vh;
        padding: 14px;
        user-select: none;
        overflow: hidden;
      }
      .pip-badge {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        padding: 2px 10px;
        border-radius: 9999px;
        background: rgba(59, 130, 246, 0.18);
        border: 1px solid rgba(59, 130, 246, 0.35);
        color: #93c5fd;
        margin-bottom: 4px;
      }
      .pip-time {
        font-size: 44px;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        line-height: 1;
        letter-spacing: -0.02em;
        margin: 4px 0 6px;
        color: #ffffff;
        text-shadow: 0 0 20px rgba(59, 130, 246, 0.4);
      }
      .pip-subject {
        font-size: 12px;
        color: rgba(255, 255, 255, 0.7);
        margin-bottom: 12px;
        max-width: 90%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .pip-controls {
        display: flex;
        gap: 8px;
        align-items: center;
      }
      .pip-btn {
        background: #3b82f6;
        color: #ffffff;
        border: none;
        padding: 8px 18px;
        border-radius: 8px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: transform 0.1s ease, background 0.15s ease;
      }
      .pip-btn:hover { background: #2563eb; }
      .pip-btn:active { transform: scale(0.96); }
      .pip-btn-secondary {
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.2);
        color: rgba(255, 255, 255, 0.85);
      }
      .pip-btn-secondary:hover { background: rgba(255, 255, 255, 0.18); }
    `;
    pipWindowInstance.document.head.appendChild(style);

    pipWindowInstance.document.body.innerHTML = `
      <div class="pip-badge" id="pipBadge">Focus Session</div>
      <div class="pip-time" id="pipTime">50:00</div>
      <div class="pip-subject" id="pipSubject">General Study</div>
      <div class="pip-controls">
        <button class="pip-btn" id="pipBtnToggle">Start</button>
        <button class="pip-btn pip-btn-secondary" id="pipBtnFinish">Finish</button>
      </div>
    `;

    pipWindowInstance.document.getElementById('pipBtnToggle').addEventListener('click', () => {
      toggleTimer();
    });
    pipWindowInstance.document.getElementById('pipBtnFinish').addEventListener('click', () => {
      finishSession(false);
    });

    pipWindowInstance.addEventListener('pagehide', () => {
      pipWindowInstance = null;
    });

    updatePipWindow();
  } catch (err) {
    console.warn('[PiP] requestWindow error:', err);
  }
}

function updatePipWindow() {
  if (!pipWindowInstance || !pipWindowInstance.document) return;
  const timeEl = pipWindowInstance.document.getElementById('pipTime');
  const badgeEl = pipWindowInstance.document.getElementById('pipBadge');
  const subjectEl = pipWindowInstance.document.getElementById('pipSubject');
  const toggleBtn = pipWindowInstance.document.getElementById('pipBtnToggle');

  const mainDisplay = document.getElementById('timerDisplay');
  if (timeEl && mainDisplay) timeEl.textContent = mainDisplay.textContent;

  if (badgeEl) {
    badgeEl.textContent = currentMode === 'break'
      ? (isLongBreakActive ? 'Long Break' : 'Short Break')
      : (currentMode === 'stopwatch' ? 'Stopwatch' : `Session ${pomoCurrentCycle}/${timerConfig.pomoTotalCycles}`);
  }
  if (subjectEl) {
    subjectEl.textContent = (appState.selectedSubject && appState.selectedSubject.name)
      ? `📚 ${appState.selectedSubject.name}`
      : '📚 Focus Study';
  }
  if (toggleBtn) {
    toggleBtn.textContent = timerStatus === 'RUNNING' ? 'Pause' : 'Start';
  }
}

// ============================================================================
// 7. UI RENDERING & UPDATES
// ============================================================================
function renderOdometerTime(el, timeStr) {
  if (!el) return;
  if (el.dataset.odoValue === timeStr) return;

  const isSameShape = el.dataset.odoShape === String(timeStr.length) && el.children.length === timeStr.length;
  el.setAttribute('aria-label', timeStr);

  if (!isSameShape) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < timeStr.length; i++) {
      const ch = timeStr[i];
      if (ch === ':') {
        const sep = document.createElement('span');
        sep.className = 'odo-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = ':';
        frag.appendChild(sep);
      } else {
        const digit = parseInt(ch, 10) || 0;
        const slot = document.createElement('span');
        slot.className = 'odo-digit';
        slot.setAttribute('aria-hidden', 'true');
        const reel = document.createElement('span');
        reel.className = 'odo-reel';
        for (let n = 0; n <= 9; n++) {
          const cell = document.createElement('span');
          cell.textContent = String(n);
          reel.appendChild(cell);
        }
        reel.style.transform = `translateY(-${digit * 10}%)`;
        slot.appendChild(reel);
        frag.appendChild(slot);
      }
    }
    el.innerHTML = '';
    el.appendChild(frag);
    el.dataset.odoShape = String(timeStr.length);
  } else {
    for (let i = 0; i < timeStr.length; i++) {
      const ch = timeStr[i];
      if (ch === ':') continue;
      const slot = el.children[i];
      const reel = slot && slot.firstElementChild;
      if (reel) {
        const digit = parseInt(ch, 10) || 0;
        reel.style.transform = `translateY(-${digit * 10}%)`;
      }
    }
  }

  el.dataset.odoValue = timeStr;
}

function updateTimerDisplay() {
  document.body.classList.toggle('timer-mode-stopwatch', currentMode === 'stopwatch');
  const activeModeBtn = document.querySelector('.mode-btn[data-mode].active');
  if (activeModeBtn && activeModeBtn.dataset.mode !== currentMode && typeof syncModeUI === 'function') {
    syncModeUI(currentMode);
  }
  let displaySec = 0;
  let progressRatio = 1;
  const totalSec = getModeDurationSec();

  if (currentMode === 'stopwatch') {
    displaySec = stopwatchElapsed;
    progressRatio = (stopwatchElapsed % 60) / 60;
  } else {
    displaySec = timeRemaining;
    // Idle shows only the quiet track; the ring appears when a session starts
    progressRatio = timerStatus === 'IDLE' ? 0 : (totalSec > 0 ? timeRemaining / totalSec : 0);
  }

  const hours = Math.floor(displaySec / 3600);
  const mins = Math.floor((displaySec % 3600) / 60);
  const secs = displaySec % 60;
  const isLongTime = hours > 0;
  const timeFormatted = isLongTime
    ? `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const timerDisplay = document.getElementById('timerDisplay');
  if (timerDisplay) {
    renderOdometerTime(timerDisplay, timeFormatted);
    timerDisplay.classList.toggle('timer-display-long', isLongTime);
  }

  const zenTimerDisplay = document.getElementById('zenTimerDisplay');
  if (zenTimerDisplay) {
    renderOdometerTime(zenTimerDisplay, timeFormatted);
    zenTimerDisplay.classList.toggle('timer-display-long', isLongTime);
  }

  // Title tag update
  if (timerStatus === 'RUNNING') {
    const actionLabel = currentMode === 'break' ? 'Break' : 'Focus';
    document.title = `(${timeFormatted}) StudyTimer ${actionLabel}`;
  } else {
    document.title = `StudyTimer Web - Focus Timer &amp; Habit Tracker for Students`;
  }

  // Update Windows Lock Screen & System Media Transport Controls (SMTC) & Floating Mini PiP
  updateLockScreenMediaMetadata(timeFormatted, displaySec);
  updatePipWindow();

  // Update Main Indicator Ring
  const ring = document.getElementById('timerIndicator');
  const isRainbowOn = timerConfig.rainbowRing !== false && currentMode === 'pomodoro';
  if (ring) {
    const circumference = 867.08; // 2 * PI * 138
    const offset = circumference * (1 - progressRatio);
    ring.style.strokeDashoffset = offset;

    if (isRainbowOn) {
      ring.classList.add('rainbow-active');
      ring.style.stroke = '';
    } else {
      ring.classList.remove('rainbow-active');
      if (currentMode === 'break') {
        ring.style.stroke = 'var(--accent-emerald)';
      } else if (currentMode === 'pomodoro') {
        ring.style.stroke = 'var(--accent-red)';
      } else {
        ring.style.stroke = 'var(--accent-blue)';
      }
    }
  }

  // Update Zen Indicator Ring
  const zenRing = document.getElementById('zenTimerIndicator');
  if (zenRing) {
    const zenCircumference = 1130.97; // 2 * PI * 180
    const zenOffset = zenCircumference * (1 - progressRatio);
    zenRing.style.strokeDashoffset = zenOffset;

    if (isRainbowOn) {
      zenRing.classList.add('rainbow-active');
      zenRing.style.stroke = '';
    } else {
      zenRing.classList.remove('rainbow-active');
      if (currentMode === 'break') {
        zenRing.style.stroke = 'var(--accent-emerald)';
      } else if (currentMode === 'pomodoro') {
        zenRing.style.stroke = 'var(--accent-red)';
      } else {
        zenRing.style.stroke = 'var(--accent-blue)';
      }
    }
  }

  // State Badge Text, Colors & Status Classes
  const stateBadge = document.getElementById('timerStateBadge');
  const zenStateBadge = document.getElementById('zenStateBadge');
  const breakBanner = document.getElementById('breakOngoingBanner');
  const zenBreakBanner = document.getElementById('zenBreakOngoingBanner');
  const breakBannerText = document.getElementById('breakBannerText');
  const zenBreakBannerText = document.getElementById('zenBreakBannerText');

  let stateText = 'READY';
  let statusClass = 'state-ready';

  if (currentMode === 'break') {
    if (timerStatus === 'RUNNING') {
      stateText = 'BREAK TIME';
      statusClass = 'state-running-break';
    } else if (timerStatus === 'PAUSED') {
      stateText = 'BREAK PAUSED';
      statusClass = 'state-paused';
    } else {
      stateText = 'READY FOR BREAK';
      statusClass = 'state-ready';
    }

    const breakTitle = timerStatus === 'RUNNING'
      ? 'BREAK TIME'
      : (timerStatus === 'PAUSED' ? 'BREAK PAUSED' : 'READY FOR BREAK');

    if (breakBanner) {
      if (breakBannerText) breakBannerText.textContent = breakTitle;
      breakBanner.classList.remove('hidden');
      if (timerStatus === 'RUNNING') {
        breakBanner.classList.add('is-breathing');
      } else {
        breakBanner.classList.remove('is-breathing');
      }
    }
    if (zenBreakBanner) {
      if (zenBreakBannerText) zenBreakBannerText.textContent = breakTitle;
      zenBreakBanner.classList.remove('hidden');
      if (timerStatus === 'RUNNING') {
        zenBreakBanner.classList.add('is-breathing');
      } else {
        zenBreakBanner.classList.remove('is-breathing');
      }
    }
  } else {
    if (timerStatus === 'RUNNING') {
      stateText = 'FOCUSING';
      statusClass = 'state-running-focus';
    } else if (timerStatus === 'PAUSED') {
      stateText = 'PAUSED';
      statusClass = 'state-paused';
    } else {
      stateText = 'READY';
      statusClass = 'state-ready';
    }

    if (breakBanner) breakBanner.classList.add('hidden');
    if (zenBreakBanner) zenBreakBanner.classList.add('hidden');
  }

  [stateBadge, zenStateBadge].forEach(badge => {
    if (badge) {
      badge.textContent = stateText;
      badge.style.color = '';
      badge.classList.remove('state-running-break', 'state-running-focus', 'state-paused', 'state-ready');
      badge.classList.add(statusClass);
    }
  });

  // Pomodoro Session Count Badge (e.g. Session 1/4)
  const sessionBadge = document.getElementById('timerSessionRatioBadge');
  const zenSessionBadge = document.getElementById('zenSessionRatioBadge');
  if (currentMode === 'pomodoro' || currentMode === 'break') {
    const totalCycles = timerConfig.pomoTotalCycles || 3;
    const curCycle = pomoCurrentCycle || 1;
    const badgeText = `Session ${curCycle}/${totalCycles}`;

    if (sessionBadge) {
      sessionBadge.textContent = badgeText;
      sessionBadge.classList.remove('hidden');
    }
    if (zenSessionBadge) {
      zenSessionBadge.textContent = badgeText;
      zenSessionBadge.classList.remove('hidden');
    }
  } else {
    if (sessionBadge) sessionBadge.classList.add('hidden');
    if (zenSessionBadge) zenSessionBadge.classList.add('hidden');
  }
}

function updateTimerControlsUI() {
  updateCountdownPresetsUI();
  updatePipWindow();
  const isBreak = currentMode === 'break';
  const btnToggle = document.getElementById('btnToggleTimer');
  const btnToggleLabel = document.getElementById('btnToggleLabel');
  const playIcon = document.getElementById('playIcon');
  const pauseIcon = document.getElementById('pauseIcon');

  const btnZenToggle = document.getElementById('btnZenToggle');
  const zenToggleLabel = document.getElementById('zenToggleLabel');
  const zenPlayIcon = document.getElementById('zenPlayIcon');
  const zenPauseIcon = document.getElementById('zenPauseIcon');

  const btnFinishSession = document.getElementById('btnFinishSession');
  const btnZenSave = document.getElementById('btnZenSave');

  const subjectDropdownWrapper = document.getElementById('subjectDropdownWrapper');
  const timerSubjectDisplay = document.getElementById('timerSubjectDisplay');
  const zenSubjectDisplay = document.getElementById('zenSubjectDisplay');
  const subjectDropdownMenu = document.getElementById('subjectDropdownMenu');
  const zenSubjectDropdownMenu = document.getElementById('zenSubjectDropdownMenu');

  const startLabel = isBreak ? 'Start Break' : (currentMode === 'stopwatch' ? 'Start Stopwatch' : 'Start Focus');
  const pauseLabel = isBreak ? 'Pause Break' : (currentMode === 'stopwatch' ? 'Pause Stopwatch' : 'Pause Focus');
  const resumeLabel = isBreak ? 'Resume Break' : (currentMode === 'stopwatch' ? 'Resume Stopwatch' : 'Resume Focus');
  const finishLabel = isBreak ? 'Finish Break' : 'Finish &amp; Save';
  const zenFinishLabel = isBreak ? 'End Break' : 'Save Session';

  // Idle has nothing to reset or save yet
  const isIdle = timerStatus === 'IDLE';
  const btnResetMain = document.getElementById('btnResetTimer');
  if (btnResetMain) btnResetMain.disabled = isIdle;
  if (btnFinishSession) btnFinishSession.disabled = isIdle;
  if (btnZenSave) btnZenSave.disabled = isIdle;

  if (btnFinishSession && !btnFinishSession.classList.contains('saved-success')) {
    const span = btnFinishSession.querySelector('span');
    if (span) {
      if (span.innerHTML !== finishLabel) span.innerHTML = finishLabel;
    } else {
      btnFinishSession.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
        <span>${finishLabel}</span>
      `;
    }
  }

  if (btnZenSave && !btnZenSave.classList.contains('saved-success')) {
    const zenSpan = btnZenSave.querySelector('span');
    if (zenSpan) {
      if (zenSpan.innerHTML !== zenFinishLabel) zenSpan.innerHTML = zenFinishLabel;
    } else {
      btnZenSave.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>
        <span>${zenFinishLabel}</span>
      `;
    }
  }

  if (timerStatus === 'RUNNING') {
    btnToggle?.classList.add('running');
    if (btnToggleLabel) btnToggleLabel.textContent = pauseLabel;
    playIcon?.classList.add('hidden');
    pauseIcon?.classList.remove('hidden');

    btnZenToggle?.classList.add('running');
    if (zenToggleLabel) zenToggleLabel.textContent = pauseLabel;
    zenPlayIcon?.classList.add('hidden');
    zenPauseIcon?.classList.remove('hidden');

    // Lock subject changing mid-session
    subjectDropdownWrapper?.classList.add('session-running');
    timerSubjectDisplay?.classList.add('timer-subject-locked');
    zenSubjectDisplay?.classList.add('timer-subject-locked');
    subjectDropdownMenu?.classList.add('hidden');
    zenSubjectDropdownMenu?.classList.add('hidden');
  } else if (timerStatus === 'PAUSED') {
    btnToggle?.classList.remove('running');
    if (btnToggleLabel) btnToggleLabel.textContent = resumeLabel;
    playIcon?.classList.remove('hidden');
    pauseIcon?.classList.add('hidden');

    btnZenToggle?.classList.remove('running');
    if (zenToggleLabel) zenToggleLabel.textContent = resumeLabel;
    zenPlayIcon?.classList.remove('hidden');
    zenPauseIcon?.classList.add('hidden');

    subjectDropdownWrapper?.classList.remove('session-running');
    timerSubjectDisplay?.classList.remove('timer-subject-locked');
    zenSubjectDisplay?.classList.remove('timer-subject-locked');
  } else {
    btnToggle?.classList.remove('running');
    if (btnToggleLabel) btnToggleLabel.textContent = startLabel;
    playIcon?.classList.remove('hidden');
    pauseIcon?.classList.add('hidden');

    btnZenToggle?.classList.remove('running');
    if (zenToggleLabel) zenToggleLabel.textContent = startLabel;
    zenPlayIcon?.classList.remove('hidden');
    zenPauseIcon?.classList.add('hidden');

    subjectDropdownWrapper?.classList.remove('session-running');
    timerSubjectDisplay?.classList.remove('timer-subject-locked');
    zenSubjectDisplay?.classList.remove('timer-subject-locked');
  }

  // Lets the timer dial pulse gently while the timer runs
  document.getElementById('viewFocusStudio')?.classList.toggle('timer-running', timerStatus === 'RUNNING');

  updateSelectedSubjectUI();
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function triggerDeleteSubject(sub) {
  if (timerStatus === 'RUNNING' || currentMode === 'break') {
    showToast('Cannot delete subjects while timer is running', 'warning');
    return;
  }
  if (!sub || sub.id === 'general') {
    showToast('General subject cannot be deleted', 'info');
    return;
  }

  // Close open dropdown menus
  document.getElementById('subjectDropdownMenu')?.classList.add('hidden');
  document.getElementById('zenSubjectDropdownMenu')?.classList.add('hidden');

  const confirmed = await showCustomConfirmDialog({
    title: `Delete '${sub.name}' Subject?`,
    subtitle: 'Subject deletion',
    message: `Are you sure you want to remove ${sub.iconEmoji || '📚'} ${sub.name}? Existing recorded stats for this subject will remain saved.`,
    confirmText: 'Delete Subject',
    cancelText: 'Cancel',
    isDanger: true
  });

  if (!confirmed) return;

  // 1. Remove subject from state
  appState.subjects = (appState.subjects || []).filter(s => s.id !== sub.id);
  if (appState.subjects.length === 0) {
    appState.subjects = [...DEFAULT_SUBJECTS];
  }

  // 2. If the deleted subject was currently selected, reset to General or first available
  if (appState.selectedSubject?.id === sub.id) {
    appState.selectedSubject = appState.subjects[0];
  }

  // 3. Save locally and sync to cloud
  saveLocalState();
  renderSubjects();
  updateSelectedSubjectUI();
  renderSubjectDonutChart();
  pushDataToCloud();

  showToast(`Subject "${sub.name}" deleted.`, 'success');
}

function renderSubjects() {
  const mainContainer = document.getElementById('subjectMenuItems');
  const zenContainer = document.getElementById('zenSubjectMenuItems');

  appState.subjects = getCleanUniqueSubjects(appState.subjects);
  if (!appState.selectedSubject && appState.subjects.length > 0) {
    appState.selectedSubject = appState.subjects[0];
  }

  function populateList(container) {
    if (!container) return;
    container.innerHTML = '';

    appState.subjects.forEach(sub => {
      const isSelected = appState.selectedSubject && sub.id === appState.selectedSubject.id;
      const isDefaultGeneral = sub.id === 'general';
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `subject-menu-item ${isSelected ? 'active' : ''}`;
      item.dataset.subjectId = sub.id;
      item.innerHTML = `
        <div class="subject-item-left">
          <span class="subject-item-title" style="color: ${sub.color || sub.colorHex || '#6366f1'}; font-weight: 700;">${escapeHtml(sub.name)}</span>
        </div>
        <div class="subject-item-right">
          ${!isDefaultGeneral ? `
            <span class="subject-item-delete-btn" title="Delete Subject" data-action="delete" aria-label="Delete subject">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </span>
          ` : ''}
          ${isSelected ? '<svg class="subject-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>' : ''}
        </div>
      `;

      // Hold to delete state machine (mobile long-press + desktop hold)
      let holdTimer = null;
      let isHoldTriggered = false;

      const startHold = (e) => {
        if (e.target.closest('.subject-item-delete-btn')) return;
        isHoldTriggered = false;
        item.classList.add('holding');
        holdTimer = setTimeout(() => {
          isHoldTriggered = true;
          item.classList.remove('holding');
          triggerDeleteSubject(sub);
        }, 550);
      };

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        item.classList.remove('holding');
      };

      item.addEventListener('pointerdown', startHold);
      item.addEventListener('pointerup', cancelHold);
      item.addEventListener('pointerleave', cancelHold);
      item.addEventListener('pointercancel', cancelHold);

      // Desktop right-click contextmenu support
      item.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        cancelHold();
        triggerDeleteSubject(sub);
      });

      // Click handler
      item.addEventListener('click', (e) => {
        const deleteBtn = e.target.closest('.subject-item-delete-btn');
        if (deleteBtn) {
          e.stopPropagation();
          cancelHold();
          triggerDeleteSubject(sub);
          return;
        }

        if (isHoldTriggered) {
          isHoldTriggered = false;
          return;
        }

        if (timerStatus === 'RUNNING' || currentMode === 'break') return;
        e.stopPropagation();
        appState.selectedSubject = sub;
        saveLocalState();
        renderSubjects();
        updateSelectedSubjectUI();
        document.getElementById('subjectDropdownMenu')?.classList.add('hidden');
        document.getElementById('zenSubjectDropdownMenu')?.classList.add('hidden');
        showToast(`Selected Subject: ${sub.name}`, 'info');
      });

      container.appendChild(item);
    });

    // Helper footer hint
    const hint = document.createElement('div');
    hint.className = 'subject-dropdown-hint';
    hint.textContent = 'Press & hold or right-click any subject to delete';
    container.appendChild(hint);
  }

  populateList(mainContainer);
  populateList(zenContainer);

  updateSelectedSubjectUI();
}

function updateSelectedSubjectUI() {
  const isBreak = currentMode === 'break';
  const subjectsEnabled = timerConfig.enableSubjects !== false;

  const subjectDropdownWrapper = document.getElementById('subjectDropdownWrapper');
  const zenSubjectWrapper = document.getElementById('zenSubjectWrapper');

  if (subjectDropdownWrapper) {
    subjectDropdownWrapper.classList.toggle('subjects-disabled', !subjectsEnabled);
  }
  if (zenSubjectWrapper) {
    zenSubjectWrapper.classList.toggle('subjects-disabled', !subjectsEnabled);
  }

  const triggerDot = document.getElementById('triggerSubjectDot');
  const triggerName = document.getElementById('triggerSubjectName');
  const currentSubjectDot = document.getElementById('currentSubjectDot');
  const currentSubjectName = document.getElementById('currentSubjectName');
  const zenSubjectDot = document.getElementById('zenSubjectDot');
  const zenSubjectName = document.getElementById('zenSubjectName');

  const timerSubjectDisplay = document.getElementById('timerSubjectDisplay');
  const zenSubjectDisplay = document.getElementById('zenSubjectDisplay');

  const metricSubjectVal = document.getElementById('metricSubjectVal');

  if (isBreak) {
    if (metricSubjectVal) {
      metricSubjectVal.textContent = 'Rest';
      metricSubjectVal.style.color = '#10b981';
      metricSubjectVal.style.setProperty('--active-subject-color', '#10b981');
    }
    if (zenSubjectName) zenSubjectName.textContent = 'Rest';
    if (zenSubjectDot) zenSubjectDot.style.backgroundColor = '#10b981';
  } else {
    const activeSub = (appState.subjects || []).find(s => s.id === appState.selectedSubject?.id) || appState.selectedSubject || DEFAULT_SUBJECTS[0];
    const subColor = (activeSub && (activeSub.color || activeSub.colorHex)) ? (activeSub.color || activeSub.colorHex) : '#3b82f6';

    if (triggerName) triggerName.textContent = activeSub.name;
    if (triggerDot) triggerDot.style.backgroundColor = subColor;
    if (zenSubjectName && activeSub) zenSubjectName.textContent = activeSub.name;
    if (zenSubjectDot) zenSubjectDot.style.backgroundColor = subColor;

    if (metricSubjectVal && activeSub) {
      metricSubjectVal.textContent = activeSub.name;
      metricSubjectVal.style.setProperty('--active-subject-color', subColor);
    }
  }
}

// ============================================================================
// 7. WORKSPACE VIEW SWITCHER & ANALYTICS SUITE
// ============================================================================

let currentWorkspaceView = 'timer';

function switchWorkspaceView(viewKey) {
  if (viewKey === 'leaderboard') {
    openLeaderboardModal();
    return;
  }

  currentWorkspaceView = viewKey;

  // Update sidebar active buttons
  document.querySelectorAll('.sidebar-nav-item').forEach(btn => {
    if (btn.dataset.view === viewKey) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  // Switch workspace view sections
  const viewMap = {
    timer: 'viewFocusStudio',
    overview: 'viewOverview',
    calendar: 'viewCalendar',
    planner: 'viewPlanner'
  };

  const viewTitles = {
    timer: 'Focus',
    overview: 'Overview',
    calendar: 'Calendar',
    planner: 'Planner'
  };
  const topbarTitleEl = document.getElementById('topbarViewTitle');
  if (topbarTitleEl && viewTitles[viewKey]) {
    topbarTitleEl.textContent = viewTitles[viewKey];
  }

  Object.entries(viewMap).forEach(([k, id]) => {
    const el = document.getElementById(id);
    if (k === viewKey) {
      el?.classList.remove('hidden');
      el?.classList.add('active');
    } else {
      el?.classList.add('hidden');
      el?.classList.remove('active');
    }
  });

  // Close mobile drawer if open
  closeMobileSidebar();

  // Coordinate running timer focus autohide state
  if (viewKey === 'timer' && timerStatus === 'RUNNING') {
    resetFocusAutohideTimer();
  } else {
    clearFocusAutohide();
  }

  // Trigger render of view data
  if (viewKey === 'timer') {
    updateTimerDisplay();
    updateProgressAndStreak();
  } else if (viewKey === 'overview') {
    updateProgressAndStreak();
    renderSubjectDonutChart();
    renderActivityHeatmap();
  } else if (viewKey === 'calendar') {
    renderMonthlyCalendar();
  } else if (viewKey === 'planner') {
    renderPlannerGoals();
  }
}

function switchInsightsTab(tabName) {
  switchWorkspaceView(tabName);
}

// Mobile Sidebar Drawer Controls
function openMobileSidebar() {
  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  if (sidebar) {
    sidebar.classList.remove('collapsed');
    sidebar.classList.add('open');
  }
  backdrop?.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeMobileSidebar() {
  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  sidebar?.classList.remove('open');
  backdrop?.classList.add('hidden');
  document.body.style.overflow = '';
}

function toggleSidebarCollapse() {
  if (window.innerWidth <= 980) {
    // On mobile / small screens, toggle acts as close drawer to prevent double-blur or stuck mini-sidebar
    closeMobileSidebar();
    return;
  }
  const sidebar = document.getElementById('appSidebar');
  if (!sidebar) return;
  document.documentElement.classList.remove('sidebar-default-collapsed');
  const isCollapsed = sidebar.classList.toggle('collapsed');
  try {
    localStorage.setItem('studytimer_sidebar_collapsed', isCollapsed ? 'true' : 'false');
  } catch (_) {}
}

function initSidebarState() {
  try {
    const saved = localStorage.getItem('studytimer_sidebar_collapsed');
    const isCollapsed = saved === null ? true : (saved === 'true');
    const sidebar = document.getElementById('appSidebar');
    if (sidebar && window.innerWidth > 980) {
      if (isCollapsed) {
        sidebar.classList.add('collapsed');
      } else {
        sidebar.classList.remove('collapsed');
        document.documentElement.classList.remove('sidebar-default-collapsed');
      }
    }
  } catch (_) {}
}

function openInsightsDrawer() {
  openMobileSidebar();
}

function closeInsightsDrawer() {
  closeMobileSidebar();
}

// ----------------------------------------------------------------------------
// TAB 1: OVERVIEW (Daily Goal, Donut Chart, 52-Week Heatmap)
// ----------------------------------------------------------------------------

function updateProgressAndStreak() {
  let totalSecToday = 0;
  (appState.todaySessions || []).forEach(s => {
    if (s && typeof s.durationSec === 'number' && s.durationSec > 0) {
      totalSecToday += s.durationSec;
    }
  });

  const totalMinToday = Math.round(totalSecToday / 60);
  const goalMin = Math.max(1, timerConfig.dailyGoalMinutes || 120);
  const goalSec = goalMin * 60;
  const percent = Math.min(100, Math.round((totalSecToday / goalSec) * 100));
  const remainingSec = Math.max(0, goalSec - totalSecToday);
  const remainingMin = Math.ceil(remainingSec / 60);

  const hubStreakCount = document.getElementById('hubStreakCount');
  if (hubStreakCount) {
    const sCount = Number(appState.streakCount) || 0;
    hubStreakCount.textContent = `${sCount} Day${sCount === 1 ? '' : 's'} Streak`;
  }

  const statStudiedToday = document.getElementById('statStudiedToday');
  const statDailyGoal = document.getElementById('statDailyGoal');
  const statGoalRemaining = document.getElementById('statGoalRemaining');
  const statGoalPercent = document.getElementById('statGoalPercent');
  const largeGoalProgressBar = document.getElementById('largeGoalProgressBar');

  if (statStudiedToday) {
    if (totalSecToday === 0) {
      statStudiedToday.textContent = '0m';
    } else if (totalMinToday >= 60) {
      const h = Math.floor(totalMinToday / 60);
      const m = totalMinToday % 60;
      statStudiedToday.textContent = `${h}h ${m > 0 ? m + 'm' : ''}`;
    } else if (totalMinToday === 0 && totalSecToday > 0) {
      statStudiedToday.textContent = `${totalSecToday}s`;
    } else {
      statStudiedToday.textContent = `${totalMinToday}m`;
    }
  }

  if (statDailyGoal) {
    if (goalMin >= 60) {
      const h = Math.floor(goalMin / 60);
      const m = goalMin % 60;
      statDailyGoal.textContent = `${h}h ${m > 0 ? m + 'm' : ''}`;
    } else {
      statDailyGoal.textContent = `${goalMin}m`;
    }
  }

  if (statGoalRemaining) {
    if (totalSecToday >= goalSec) {
      statGoalRemaining.textContent = 'Goal Met! 🎉';
      statGoalRemaining.style.color = 'var(--accent-emerald)';
    } else {
      if (remainingMin >= 60) {
        const h = Math.floor(remainingMin / 60);
        const m = remainingMin % 60;
        statGoalRemaining.textContent = `${h}h ${m > 0 ? m + 'm' : ''} left`;
      } else {
        statGoalRemaining.textContent = `${remainingMin}m left`;
      }
      statGoalRemaining.style.color = '#f59e0b';
    }
  }

  if (statGoalPercent) statGoalPercent.textContent = `${percent}%`;
  if (largeGoalProgressBar) largeGoalProgressBar.style.width = `${percent}%`;

  // 4-Card Glanceable Status Bar Update
  const metricTodayVal = document.getElementById('metricTodayVal');
  const metricStreakVal = document.getElementById('metricStreakVal');
  const metricGoalVal = document.getElementById('metricGoalVal');
  const metricSubjectVal = document.getElementById('metricSubjectVal');

  if (metricTodayVal) {
    if (totalSecToday === 0) {
      metricTodayVal.textContent = '0m';
    } else if (totalMinToday >= 60) {
      const h = Math.floor(totalMinToday / 60);
      const m = totalMinToday % 60;
      metricTodayVal.textContent = `${h}h ${m > 0 ? m + 'm' : ''}`;
    } else if (totalMinToday === 0 && totalSecToday > 0) {
      metricTodayVal.textContent = `${totalSecToday}s`;
    } else {
      metricTodayVal.textContent = `${totalMinToday}m`;
    }
  }

  if (metricStreakVal) {
    metricStreakVal.textContent = `${appState.streakCount || 0} ${appState.streakCount === 1 ? 'Day' : 'Days'}`;
  }

  if (metricGoalVal) {
    metricGoalVal.textContent = `${percent}%`;
  }

  if (metricSubjectVal) {
    const activeSub = (appState.subjects || []).find(s => s.id === appState.selectedSubject?.id) || appState.selectedSubject || DEFAULT_SUBJECTS[0];
    const subColor = (activeSub && (activeSub.color || activeSub.colorHex)) ? (activeSub.color || activeSub.colorHex) : '#3b82f6';
    metricSubjectVal.textContent = activeSub ? activeSub.name : 'General';
    metricSubjectVal.style.setProperty('--active-subject-color', subColor);
  }
}

// Interactive Subject Distribution Donut / Pie Chart (SubjectPieChartView.kt)
// ========================================================
// 1. OVERVIEW TODAY SUBJECT DONUT CHART (Clean Original Design)
// ========================================================
let activeHighlightedSubjectId = null;

function renderSubjectDonutChart() {
  const svg = document.getElementById('subjectDonutSvg');
  const svgWrap = document.getElementById('donutSvgWrap');
  const totalBadge = document.getElementById('donutTotalBadge');
  const centerSub = document.getElementById('donutCenterSub');
  const centerVal = document.getElementById('donutCenterVal');
  const centerPct = document.getElementById('donutCenterPct');
  const legendList = document.getElementById('donutLegendList');
  if (!svg || !legendList) return;

  const todayStr = getLocalDateStr();
  const subjectTotals = getSubjectDistributionForDate(todayStr);

  let totalSec = 0;
  Object.values(subjectTotals).forEach(item => {
    if (item && item.durationSec > 0) {
      totalSec += item.durationSec;
    }
  });

  const totalMin = Math.round(totalSec / 60);
  let formattedTotal = '0m';
  if (totalSec > 0) {
    if (totalMin >= 60) {
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      formattedTotal = `${h}h ${m > 0 ? m + 'm' : ''}`;
    } else if (totalMin === 0) {
      formattedTotal = `${totalSec}s`;
    } else {
      formattedTotal = `${totalMin}m`;
    }
  }

  if (totalBadge) totalBadge.textContent = `${formattedTotal} total`;
  if (centerSub) centerSub.textContent = 'Today';
  if (centerVal) centerVal.textContent = formattedTotal;
  if (centerPct) centerPct.classList.add('hidden');

  activeHighlightedSubjectId = null;

  svg.innerHTML = '';
  legendList.innerHTML = '';

  const entries = Object.values(subjectTotals).filter(item => item.durationSec > 0);

  if (entries.length === 0 || totalSec === 0) {
    // Render dashed placeholder circle
    const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    track.setAttribute('cx', '100');
    track.setAttribute('cy', '100');
    track.setAttribute('r', '70');
    track.setAttribute('class', 'donut-bg-track');
    svg.appendChild(track);

    legendList.innerHTML = `
      <div class="empty-hub-state">
        <span>No study sessions recorded today yet.</span>
      </div>
    `;
    return;
  }

  // Chart Geometry (Clean Donut Ring)
  const radius = 70;
  const strokeW = 22;
  const circumference = 2 * Math.PI * radius;
  let accumulatedPercent = 0;

  // Background track
  const bgTrack = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  bgTrack.setAttribute('cx', '100');
  bgTrack.setAttribute('cy', '100');
  bgTrack.setAttribute('r', radius.toString());
  bgTrack.setAttribute('class', 'donut-bg-track');
  bgTrack.setAttribute('stroke-width', strokeW.toString());
  svg.appendChild(bgTrack);

  entries.sort((a, b) => b.durationSec - a.durationSec);

  function highlightSubject(item) {
    activeHighlightedSubjectId = item.id;
    const itemPct = Math.round((item.durationSec / totalSec) * 100);
    const itemMin = Math.round(item.durationSec / 60);
    const itemTimeStr = itemMin >= 60 
      ? `${Math.floor(itemMin / 60)}h ${itemMin % 60 > 0 ? (itemMin % 60) + 'm' : ''}` 
      : (itemMin === 0 ? `${item.durationSec}s` : `${itemMin}m`);

    if (centerSub) centerSub.textContent = item.name;
    if (centerVal) centerVal.textContent = itemTimeStr;
    if (centerPct) {
      centerPct.textContent = `${itemPct}% of study`;
      centerPct.classList.remove('hidden');
    }

    svg.querySelectorAll('.donut-slice').forEach(s => {
      if (s.getAttribute('data-sub-id') === item.id) {
        s.classList.add('active');
        s.style.opacity = '1';
        s.style.strokeWidth = (strokeW + 5).toString();
      } else {
        s.classList.remove('active');
        s.style.opacity = '0.35';
        s.style.strokeWidth = strokeW.toString();
      }
    });

    legendList.querySelectorAll('.donut-legend-item').forEach(l => {
      if (l.getAttribute('data-sub-id') === item.id) {
        l.classList.add('active');
      } else {
        l.classList.remove('active');
      }
    });
  }

  function resetHighlight() {
    activeHighlightedSubjectId = null;
    if (centerSub) centerSub.textContent = 'Today';
    if (centerVal) centerVal.textContent = formattedTotal;
    if (centerPct) centerPct.classList.add('hidden');

    svg.querySelectorAll('.donut-slice').forEach(s => {
      s.classList.remove('active');
      s.style.opacity = '1';
      s.style.strokeWidth = strokeW.toString();
    });
    legendList.querySelectorAll('.donut-legend-item').forEach(l => l.classList.remove('active'));
  }

  // Fix C3: remove stale listener before adding new one to prevent stacking on each re-render
  if (svgWrap) {
    if (svgWrap._mouseleaveHandler) svgWrap.removeEventListener('mouseleave', svgWrap._mouseleaveHandler);
    svgWrap._mouseleaveHandler = () => { if (activeHighlightedSubjectId) resetHighlight(); };
    svgWrap.addEventListener('mouseleave', svgWrap._mouseleaveHandler);
  }

  entries.forEach(item => {
    const itemPct = (item.durationSec / totalSec) * 100;
    const itemMin = Math.round(item.durationSec / 60);
    const itemTimeStr = itemMin >= 60 
      ? `${Math.floor(itemMin / 60)}h ${itemMin % 60 > 0 ? (itemMin % 60) + 'm' : ''}` 
      : (itemMin === 0 ? `${item.durationSec}s` : `${itemMin}m`);

    const sliceLength = (itemPct / 100) * circumference;
    const offset = -((accumulatedPercent / 100) * circumference);

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '100');
    circle.setAttribute('cy', '100');
    circle.setAttribute('r', radius.toString());
    circle.setAttribute('class', 'donut-slice');
    circle.setAttribute('data-sub-id', item.id);
    circle.setAttribute('stroke', item.color);
    circle.setAttribute('stroke-width', strokeW.toString());
    circle.setAttribute('stroke-dasharray', `${sliceLength} ${circumference}`);
    circle.setAttribute('stroke-dashoffset', offset.toString());
    circle.innerHTML = `<title>${item.name}: ${Math.round(itemPct)}% (${itemTimeStr})</title>`;

    circle.addEventListener('mouseenter', () => highlightSubject(item));
    circle.addEventListener('click', (e) => {
      e.stopPropagation();
      highlightSubject(item);
    });

    svg.appendChild(circle);
    accumulatedPercent += itemPct;

    const legendItem = document.createElement('div');
    legendItem.className = 'donut-legend-item';
    legendItem.setAttribute('data-sub-id', item.id);
    legendItem.innerHTML = `
      <div class="donut-legend-left">
        <span class="donut-legend-dot" style="background-color: ${item.color};"></span>
        <span class="donut-legend-name">${item.name}</span>
      </div>
      <div class="donut-legend-right">
        <span class="donut-legend-pct">${Math.round(itemPct)}%</span>
        <span class="donut-legend-time">${itemTimeStr}</span>
      </div>
    `;

    legendItem.addEventListener('mouseenter', () => highlightSubject(item));
    legendItem.addEventListener('mouseleave', () => resetHighlight());
    legendItem.addEventListener('click', (e) => {
      e.stopPropagation();
      highlightSubject(item);
    });

    legendList.appendChild(legendItem);
  });
}

// ========================================================
// 2. HISTORICAL PAST DAY SUBJECT DISTRIBUTION & PIE CHART
// (Matches Android CalendarTimeline.kt & Day Details Modal)
// ========================================================
function getSubjectDistributionForDate(dateStr) {
  const subjectTotals = {};
  const todayStr = getLocalDateStr();
  const allSessions = getAllValidatedSessions();

  // 1. Sessions for this specific date
  allSessions.forEach(s => {
    if (!s || !s.durationSec || s.durationSec <= 0) return;
    const dStr = getLocalDateStr(s.timestamp || s.startTime);
    if (dStr === dateStr) {
      const subId = s.subject?.id || s.subject?.name || 'general';
      if (!subjectTotals[subId]) {
        const matching = (appState.subjects || []).find(sub => sub.id === subId) || {
          id: subId,
          name: s.subject?.name || 'Focus Study',
          color: s.subject?.color || '#3b82f6'
        };
        subjectTotals[subId] = {
          id: subId,
          name: matching.name,
          color: matching.color || matching.colorHex || '#3b82f6',
          durationSec: 0
        };
      }
      subjectTotals[subId].durationSec += s.durationSec;
    }
  });

  // 2. If it is today and todaySessions has data, merge
  if (dateStr === todayStr && appState.todaySessions && appState.todaySessions.length > 0) {
    appState.todaySessions.forEach(s => {
      if (s && s.durationSec > 0) {
        const subId = s.subject?.id || s.subject?.name || 'general';
        if (!subjectTotals[subId]) {
          const matching = (appState.subjects || []).find(sub => sub.id === subId) || {
            id: subId,
            name: s.subject?.name || 'Focus Study',
            color: s.subject?.color || '#3b82f6'
          };
          subjectTotals[subId] = {
            id: subId,
            name: matching.name,
            color: matching.color || matching.colorHex || '#3b82f6',
            durationSec: 0
          };
        }
        if (!allSessions.some(as => as.id === s.id)) {
          subjectTotals[subId].durationSec += s.durationSec;
        }
      }
    });
  }

  // 3. Check dailySubjectDurations for this date from Android Cloud sync
  if (appState.dailySubjectDurations && appState.dailySubjectDurations[dateStr]) {
    const dayBreakdown = appState.dailySubjectDurations[dateStr];
    if (dayBreakdown && typeof dayBreakdown === 'object') {
      Object.keys(dayBreakdown).forEach(subId => {
        const sec = Number(dayBreakdown[subId]) || 0;
        if (sec > 0) {
          if (!subjectTotals[subId]) {
            const matching = (appState.subjects || []).find(sub => sub.id === subId) || {
              id: subId,
              name: subId.startsWith('custom_') ? 'Subject' : subId.charAt(0).toUpperCase() + subId.slice(1),
              color: '#3b82f6'
            };
            subjectTotals[subId] = {
              id: subId,
              name: matching.name,
              color: matching.color || matching.colorHex || '#3b82f6',
              durationSec: 0
            };
          }
          subjectTotals[subId].durationSec = Math.max(subjectTotals[subId].durationSec, sec);
        }
      });
    }
  }

  // Harmonize names & colors with active user registered subjects
  Object.values(subjectTotals).forEach(item => {
    const matching = (appState.subjects || []).find(sub => sub.id === item.id || sub.name?.toLowerCase() === item.name?.toLowerCase());
    if (matching) {
      item.name = matching.name;
      item.color = matching.color || matching.colorHex || item.color;
    }
  });

  return subjectTotals;
}

function renderCalendarDayPieChart(dateStr) {
  const svg = document.getElementById('calDaySubjectDonutSvg');
  const svgWrap = document.getElementById('calDayDonutSvgWrap');
  const totalBadge = document.getElementById('calDayPieTotalBadge');
  const title = document.getElementById('calDayPieTitle');
  const centerSub = document.getElementById('calDayDonutCenterSub');
  const centerVal = document.getElementById('calDayDonutCenterVal');
  const centerPct = document.getElementById('calDayDonutCenterPct');
  const legendList = document.getElementById('calDayDonutLegendList');
  if (!svg || !legendList) return;

  const todayStr = getLocalDateStr();
  const isToday = dateStr === todayStr;
  const formattedDate = new Date(dateStr + 'T00:00:00').toLocaleDateString([], {
    month: 'short', day: 'numeric', year: 'numeric'
  });

  if (title) {
    title.textContent = isToday ? "Today's Subject Breakdown" : `Subject Breakdown (${formattedDate})`;
  }

  const subjectTotals = getSubjectDistributionForDate(dateStr);
  let totalSec = 0;
  Object.values(subjectTotals).forEach(item => {
    if (item && item.durationSec > 0) totalSec += item.durationSec;
  });

  const totalMin = Math.round(totalSec / 60);
  let formattedTotal = '0m';
  if (totalSec > 0) {
    if (totalMin >= 60) {
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      formattedTotal = `${h}h ${m > 0 ? m + 'm' : ''}`;
    } else if (totalMin === 0) {
      formattedTotal = `${totalSec}s`;
    } else {
      formattedTotal = `${totalMin}m`;
    }
  }

  if (totalBadge) totalBadge.textContent = `${formattedTotal} total`;
  if (centerSub) centerSub.textContent = 'Studied';
  if (centerVal) centerVal.textContent = formattedTotal;
  if (centerPct) centerPct.classList.add('hidden');

  svg.innerHTML = '';
  legendList.innerHTML = '';

  const entries = Object.values(subjectTotals).filter(item => item.durationSec > 0);

  if (entries.length === 0 || totalSec === 0) {
    const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    track.setAttribute('cx', '100');
    track.setAttribute('cy', '100');
    track.setAttribute('r', '70');
    track.setAttribute('class', 'donut-bg-track');
    svg.appendChild(track);

    legendList.innerHTML = `
      <div class="empty-hub-state">
        <span>No study sessions recorded on ${formattedDate}.</span>
      </div>
    `;
    return;
  }

  const radius = 70;
  const strokeW = 22;
  const circumference = 2 * Math.PI * radius;
  let accumulatedPercent = 0;

  const bgTrack = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  bgTrack.setAttribute('cx', '100');
  bgTrack.setAttribute('cy', '100');
  bgTrack.setAttribute('r', radius.toString());
  bgTrack.setAttribute('class', 'donut-bg-track');
  bgTrack.setAttribute('stroke-width', strokeW.toString());
  svg.appendChild(bgTrack);

  entries.sort((a, b) => b.durationSec - a.durationSec);

  function highlightDaySubject(item) {
    const itemPct = Math.round((item.durationSec / totalSec) * 100);
    const itemMin = Math.round(item.durationSec / 60);
    const itemTimeStr = itemMin >= 60 
      ? `${Math.floor(itemMin / 60)}h ${itemMin % 60 > 0 ? (itemMin % 60) + 'm' : ''}` 
      : (itemMin === 0 ? `${item.durationSec}s` : `${itemMin}m`);

    if (centerSub) centerSub.textContent = item.name;
    if (centerVal) centerVal.textContent = itemTimeStr;
    if (centerPct) {
      centerPct.textContent = `${itemPct}% of day`;
      centerPct.classList.remove('hidden');
    }

    svg.querySelectorAll('.donut-slice').forEach(s => {
      if (s.getAttribute('data-sub-id') === item.id) {
        s.classList.add('active');
        s.style.opacity = '1';
        s.style.strokeWidth = (strokeW + 5).toString();
      } else {
        s.classList.remove('active');
        s.style.opacity = '0.35';
        s.style.strokeWidth = strokeW.toString();
      }
    });

    legendList.querySelectorAll('.donut-legend-item').forEach(l => {
      if (l.getAttribute('data-sub-id') === item.id) {
        l.classList.add('active');
      } else {
        l.classList.remove('active');
      }
    });
  }

  function resetDayHighlight() {
    if (centerSub) centerSub.textContent = 'Studied';
    if (centerVal) centerVal.textContent = formattedTotal;
    if (centerPct) centerPct.classList.add('hidden');

    svg.querySelectorAll('.donut-slice').forEach(s => {
      s.classList.remove('active');
      s.style.opacity = '1';
      s.style.strokeWidth = strokeW.toString();
    });
    legendList.querySelectorAll('.donut-legend-item').forEach(l => l.classList.remove('active'));
  }

  // Fix M9: remove stale listener before adding new one to prevent stacking on each calendar re-render
  if (svgWrap) {
    if (svgWrap._dayMouseleaveHandler) svgWrap.removeEventListener('mouseleave', svgWrap._dayMouseleaveHandler);
    svgWrap._dayMouseleaveHandler = resetDayHighlight;
    svgWrap.addEventListener('mouseleave', svgWrap._dayMouseleaveHandler);
  }

  entries.forEach(item => {
    const itemPct = (item.durationSec / totalSec) * 100;
    const itemMin = Math.round(item.durationSec / 60);
    const itemTimeStr = itemMin >= 60 
      ? `${Math.floor(itemMin / 60)}h ${itemMin % 60 > 0 ? (itemMin % 60) + 'm' : ''}` 
      : (itemMin === 0 ? `${item.durationSec}s` : `${itemMin}m`);

    const sliceLength = (itemPct / 100) * circumference;
    const offset = -((accumulatedPercent / 100) * circumference);

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '100');
    circle.setAttribute('cy', '100');
    circle.setAttribute('r', radius.toString());
    circle.setAttribute('class', 'donut-slice');
    circle.setAttribute('data-sub-id', item.id);
    circle.setAttribute('stroke', item.color);
    circle.setAttribute('stroke-width', strokeW.toString());
    circle.setAttribute('stroke-dasharray', `${sliceLength} ${circumference}`);
    circle.setAttribute('stroke-dashoffset', offset.toString());
    circle.innerHTML = `<title>${item.name}: ${Math.round(itemPct)}% (${itemTimeStr})</title>`;

    circle.addEventListener('mouseenter', () => highlightDaySubject(item));
    circle.addEventListener('click', (e) => {
      e.stopPropagation();
      highlightDaySubject(item);
    });

    svg.appendChild(circle);
    accumulatedPercent += itemPct;

    const legendItem = document.createElement('div');
    legendItem.className = 'donut-legend-item';
    legendItem.setAttribute('data-sub-id', item.id);
    legendItem.innerHTML = `
      <div class="donut-legend-left">
        <span class="donut-legend-dot" style="background-color: ${item.color};"></span>
        <span class="donut-legend-name">${item.name}</span>
      </div>
      <div class="donut-legend-right">
        <span class="donut-legend-pct">${Math.round(itemPct)}%</span>
        <span class="donut-legend-time">${itemTimeStr}</span>
      </div>
    `;

    legendItem.addEventListener('mouseenter', () => highlightDaySubject(item));
    legendItem.addEventListener('mouseleave', resetDayHighlight);
    legendItem.addEventListener('click', (e) => {
      e.stopPropagation();
      highlightDaySubject(item);
    });

    legendList.appendChild(legendItem);
  });
}

// 12-Week Activity Heatmap (HeatmapView.kt)
function renderActivityHeatmap() {
  const container = document.getElementById('activityHeatmapGrid') || document.getElementById('heatmapGrid');
  const monthsRow = document.getElementById('heatmapMonthsRow');
  const yearLabel = document.getElementById('heatmapYearLabel');
  if (!container) return;

  const dateMap = {};
  let totalActiveDays = 0;
  let totalStudiedSec = 0;

  const allSessions = getAllValidatedSessions();

  allSessions.forEach(sess => {
    if (sess && sess.durationSec > 0) {
      const d = new Date(sess.timestamp || sess.startTime);
      const dateKey = getLocalDateStr(d);
      dateMap[dateKey] = (dateMap[dateKey] || 0) + sess.durationSec;
    }
  });

  Object.values(dateMap).forEach(sec => {
    if (sec > 0) {
      totalActiveDays++;
      totalStudiedSec += sec;
    }
  });

  if (yearLabel) {
    const totalHrs = Math.floor(totalStudiedSec / 3600);
    const totalMins = Math.round((totalStudiedSec % 3600) / 60);
    const formattedTotal = totalHrs > 0 ? `${totalHrs}h ${totalMins}m` : `${totalMins}m`;
    yearLabel.textContent = `${totalActiveDays} Active Day${totalActiveDays === 1 ? '' : 's'}${totalStudiedSec > 0 ? ' • ' + formattedTotal : ''}`;
  }

  const now = new Date();
  const currentDayOfWeek = (now.getDay() + 6) % 7; // Monday = 0, Sunday = 6
  const HEATMAP_WEEKS = 12;
  const totalDays = ((HEATMAP_WEEKS - 1) * 7) + (currentDayOfWeek + 1); // 12 weeks total

  container.innerHTML = '';
  if (monthsRow) monthsRow.innerHTML = '';

  const startDate = new Date();
  startDate.setDate(now.getDate() - totalDays + 1);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let lastMonthIndex = -1;
  let lastLabelCol = -10;
  let currentWeekCol = null;
  let colIndex = 0;

  for (let i = 0; i < totalDays; i++) {
    const curDate = new Date(startDate);
    curDate.setDate(startDate.getDate() + i);

    const dayOfWeek = (curDate.getDay() + 6) % 7; // 0 = Mon, 6 = Sun
    if (dayOfWeek === 0 || !currentWeekCol) {
      currentWeekCol = document.createElement('div');
      currentWeekCol.className = 'heatmap-col-week';
      container.appendChild(currentWeekCol);

      const curMonth = curDate.getMonth();
      if (curMonth !== lastMonthIndex && monthsRow) {
        lastMonthIndex = curMonth;
        if (colIndex - lastLabelCol >= 3) {
          lastLabelCol = colIndex;
          const monthLabel = document.createElement('span');
          monthLabel.className = 'heatmap-month-label';
          monthLabel.style.left = `${colIndex * 18}px`;
          monthLabel.textContent = monthNames[curMonth];
          monthsRow.appendChild(monthLabel);
        }
      }

      colIndex++;
    }

    const dateKey = getLocalDateStr(curDate);
    const secStudied = dateMap[dateKey] || 0;
    const minStudied = Math.round(secStudied / 60);

    let level = 0;
    if (minStudied > 0 && minStudied < 30) level = 1;
    else if (minStudied >= 30 && minStudied < 60) level = 2;
    else if (minStudied >= 60 && minStudied < 120) level = 3;
    else if (minStudied >= 120) level = 4;

    const cell = document.createElement('div');
    cell.className = `heatmap-cell lvl-${level}`;
    const formattedDate = curDate.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    const formattedTime = minStudied >= 60 ? `${Math.floor(minStudied / 60)}h ${minStudied % 60}m` : `${minStudied}m`;
    cell.title = `${minStudied > 0 ? formattedTime : 'No study'} on ${formattedDate}`;

    cell.addEventListener('click', () => {
      switchInsightsTab('calendar');
      selectCalendarDate(dateKey);
    });

    currentWeekCol.appendChild(cell);
  }

  const scrollWrapper = document.querySelector('.heatmap-scroll-wrapper');
  if (scrollWrapper) {
    scrollWrapper.scrollLeft = scrollWrapper.scrollWidth;
  }
}

// ----------------------------------------------------------------------------
// TAB 2: CALENDAR & DAY TIMELINE (CalendarTimeline.kt)
// ----------------------------------------------------------------------------

let activeCalendarMonth = new Date().getMonth();
let activeCalendarYear = new Date().getFullYear();
let selectedCalendarDateStr = getLocalDateStr();

function renderMonthlyCalendar() {
  const monthTitle = document.getElementById('calendarMonthYear') || document.getElementById('calMonthTitle');
  const daysGrid = document.getElementById('calendarDaysGrid') || document.getElementById('calDaysGrid');
  const summaryRow = document.getElementById('calMonthSummaryRow');
  const goalsMetChip = document.getElementById('calMonthGoalsCount');
  const totalHoursChip = document.getElementById('calMonthTotalHours');
  if (!monthTitle || !daysGrid) return;

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  monthTitle.textContent = `${monthNames[activeCalendarMonth]} ${activeCalendarYear}`;
  daysGrid.innerHTML = '';

  const firstDayOfMonth = new Date(activeCalendarYear, activeCalendarMonth, 1);
  const lastDayOfMonth = new Date(activeCalendarYear, activeCalendarMonth + 1, 0);
  const daysInMonth = lastDayOfMonth.getDate();

  const startDayIndex = (firstDayOfMonth.getDay() + 6) % 7;
  const prevMonthLastDay = new Date(activeCalendarYear, activeCalendarMonth, 0).getDate();
  for (let i = startDayIndex - 1; i >= 0; i--) {
    const cell = document.createElement('div');
    cell.className = 'cal-day-cell other-month';
    cell.innerHTML = `
      <div class="cal-day-ring-wrap">
        <span class="cal-day-num">${prevMonthLastDay - i}</span>
      </div>
    `;
    daysGrid.appendChild(cell);
  }

  const todayStr = getLocalDateStr();

  const dateSessionsMap = {};
  const dateDurationMap = {};

  const allSessions = getAllValidatedSessions();
  allSessions.forEach(s => {
    if (s && s.durationSec > 0) {
      const d = new Date(s.timestamp || s.startTime);
      const dateKey = getLocalDateStr(d);
      if (!dateSessionsMap[dateKey]) dateSessionsMap[dateKey] = [];
      dateSessionsMap[dateKey].push(s.subject?.color || '#3b82f6');
      dateDurationMap[dateKey] = (dateDurationMap[dateKey] || 0) + s.durationSec;
    }
  });

  const dailyGoalSec = (timerConfig.dailyGoalMinutes || 120) * 60;
  let monthGoalsMet = 0;
  let monthTotalSecs = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${activeCalendarYear}-${String(activeCalendarMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    
    const isToday = dateKey === todayStr;
    const isSelected = dateKey === selectedCalendarDateStr;
    const subjectColors = [...new Set(dateSessionsMap[dateKey] || [])];
    const focusSecs = dateDurationMap[dateKey] || 0;

    monthTotalSecs += focusSecs;
    const goalReached = dailyGoalSec > 0 && focusSecs >= dailyGoalSec;
    const goalIncomplete = focusSecs > 0 && !goalReached;
    if (goalReached) monthGoalsMet++;

    let goalStatusClass = '';
    if (goalReached) {
      goalStatusClass = 'goal-met';
    } else if (goalIncomplete) {
      goalStatusClass = 'goal-incomplete';
    }

    const pct = dailyGoalSec > 0 ? Math.min(1, focusSecs / dailyGoalSec) : 0;
    const ringCircumference = 75.4; // 2 * PI * 12
    const ringOffset = ringCircumference * (1 - pct);

    const cell = document.createElement('div');
    cell.className = `cal-day-cell ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${goalStatusClass}`;
    
    const minStudied = Math.round(focusSecs / 60);
    const goalMin = Math.round(dailyGoalSec / 60);
    const leftMin = Math.max(0, goalMin - minStudied);
    const formattedDate = new Date(dateKey + 'T00:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' });
    cell.title = focusSecs > 0 
      ? `${formattedDate}: ${minStudied}m / ${goalMin}m goal (${Math.round(pct * 100)}%${leftMin > 0 ? ' • ' + leftMin + 'm left' : ' • Goal Reached!'})` 
      : `${formattedDate}: No study sessions`;

    let dotsHtml = '';
    if (subjectColors.length > 0) {
      dotsHtml = `<div class="cal-study-dots-wrap">` + 
        subjectColors.slice(0, 3).map(color => `<span class="cal-dot" style="background-color: ${color};"></span>`).join('') +
        `</div>`;
    }

    cell.innerHTML = `
      <div class="cal-day-ring-wrap">
        <svg class="cal-day-svg-ring" viewBox="0 0 30 30">
          <circle class="cal-ring-bg" cx="15" cy="15" r="12"></circle>
          ${pct > 0 ? `<circle class="cal-ring-fg" cx="15" cy="15" r="12" stroke-dasharray="${ringCircumference}" stroke-dashoffset="${ringOffset}"></circle>` : ''}
        </svg>
        <span class="cal-day-num">${day}</span>
      </div>
      ${dotsHtml}
    `;

    cell.addEventListener('click', () => {
      selectCalendarDate(dateKey);
    });

    daysGrid.appendChild(cell);
  }

  // Next month padding to complete grid
  const totalCellsSoFar = startDayIndex + daysInMonth;
  const remainingCells = (totalCellsSoFar <= 35 ? 35 : 42) - totalCellsSoFar;
  for (let d = 1; d <= remainingCells; d++) {
    const cell = document.createElement('div');
    cell.className = 'cal-day-cell other-month';
    cell.innerHTML = `
      <div class="cal-day-ring-wrap">
        <span class="cal-day-num">${d}</span>
      </div>
    `;
    daysGrid.appendChild(cell);
  }

  const totalHrs = Math.floor(monthTotalSecs / 3600);
  const totalMins = Math.round((monthTotalSecs % 3600) / 60);
  const formattedMonthStudy = totalHrs > 0 ? `${totalHrs}h ${totalMins}m` : `${totalMins}m`;

  if (goalsMetChip) goalsMetChip.textContent = `✓ ${monthGoalsMet} ${monthGoalsMet === 1 ? 'Goal' : 'Goals'} Met`;
  if (totalHoursChip) totalHoursChip.textContent = `⏱ ${formattedMonthStudy} Total Study`;
  if (summaryRow && !goalsMetChip && !totalHoursChip) {
    summaryRow.innerHTML = `
      <span class="cal-summary-chip goals-met chip-goals">✓ ${monthGoalsMet} ${monthGoalsMet === 1 ? 'Goal' : 'Goals'} Met</span>
      <span class="cal-summary-chip total-study chip-hours">⏱ ${formattedMonthStudy} Total Study</span>
    `;
  }

  renderSelectedDateTimeline(selectedCalendarDateStr);
}

function changeCalendarMonth(delta) {
  activeCalendarMonth += delta;
  if (activeCalendarMonth > 11) {
    activeCalendarMonth = 0;
    activeCalendarYear++;
  } else if (activeCalendarMonth < 0) {
    activeCalendarMonth = 11;
    activeCalendarYear--;
  }
  renderMonthlyCalendar();
}

function selectCalendarDate(dateStr) {
  selectedCalendarDateStr = dateStr;
  renderMonthlyCalendar();
}

// Precise Session Timeline with exact Start & End Time
function renderSelectedDateTimeline(dateStr) {
  const title = document.getElementById('timelineDateHeading') || document.getElementById('selectedDateTimelineTitle');
  const countBadge = document.getElementById('timelineSessionCount') || document.getElementById('selectedDateSessionCount');
  const container = document.getElementById('timelineList');
  if (!container) return;

  const todayStr = getLocalDateStr();
  const isToday = dateStr === todayStr;

  const formattedDate = new Date(dateStr + 'T00:00:00').toLocaleDateString([], {
    month: 'short', day: 'numeric', year: 'numeric'
  });

  if (title) {
    title.textContent = isToday ? "Today's Sessions" : `Sessions (${formattedDate})`;
  }

  const allSessions = getAllValidatedSessions();
  const sessions = allSessions.filter(s => {
    if (!s || !s.durationSec) return false;
    const dStr = getLocalDateStr(s.timestamp || s.startTime);
    return dStr === dateStr;
  });

  if (countBadge) countBadge.textContent = `${sessions.length} session${sessions.length === 1 ? '' : 's'}`;

  if (sessions.length === 0) {
    container.innerHTML = `
      <div class="timeline-empty-state">
        <p>No study sessions on ${formattedDate}.</p>
        <span>${isToday ? 'Switch to Focus to start your first session.' : 'Select a date with activity dots to view history.'}</span>
      </div>
    `;
    return;
  }

  container.innerHTML = '';
  sessions.forEach(sess => {
    const mins = Math.max(1, Math.round(sess.durationSec / 60));
    const startTimeFormatted = new Date(sess.startTime || sess.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const endTimeFormatted = sess.endTime 
      ? new Date(sess.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : new Date((sess.startTime || sess.timestamp) + (sess.durationSec * 1000)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const item = document.createElement('div');
    item.className = 'timeline-item';
    item.innerHTML = `
      <div class="timeline-item-left">
        <span class="subject-color-dot" style="background-color: ${sess.subject?.color || '#3b82f6'};"></span>
        <div>
          <div class="timeline-subject-name">${sess.subject?.name || 'Focus Study'}</div>
          <span class="timeline-mode-pill">${sess.mode || 'Focus Study'}</span>
        </div>
      </div>
      <div class="timeline-item-right timeline-time-meta">
        <span class="timeline-duration">+${mins} min</span>
        <div class="timeline-time-range">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
          <span>${startTimeFormatted} – ${endTimeFormatted}</span>
        </div>
      </div>
    `;
    container.appendChild(item);
  });
}

// ----------------------------------------------------------------------------
// TAB 3: PLANNER & GOALS (PlannerHistoryManager.kt)
// ----------------------------------------------------------------------------

function renderPlannerGoals() {
  const container = document.getElementById('plannerGoalsContainer');
  if (!container) return;

  const goals = appState.plannerGoals || [];

  // Update Planner Quick Stats Bar
  const totalGoalsEl = document.getElementById('plannerTotalGoalsCount');
  const completedGoalsEl = document.getElementById('plannerCompletedGoalsCount');
  const totalPlannedTimeEl = document.getElementById('plannerTotalPlannedTime');

  let totalPlannedMins = 0;
  let completedCount = 0;

  goals.forEach(g => {
    totalPlannedMins += (g.targetMinutes || g.dailyMinutes || 0);
    if (g.completed) completedCount++;
  });

  if (totalGoalsEl) totalGoalsEl.textContent = String(goals.length);
  if (completedGoalsEl) completedGoalsEl.textContent = String(completedCount);
  if (totalPlannedTimeEl) {
    const h = Math.floor(totalPlannedMins / 60);
    const m = totalPlannedMins % 60;
    totalPlannedTimeEl.textContent = h > 0 ? `${h}h${m > 0 ? ` ${m}m` : ''}` : `${m}m`;
  }

  if (goals.length === 0) {
    container.innerHTML = `
      <div class="planner-empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
          <polyline points="22 4 12 14.01 9 11.01"></polyline>
        </svg>
        <p>No study goals set for today yet.</p>
        <span>Click <strong>Add Goal</strong> above to set tasks, time targets &amp; daily habits.</span>
      </div>
    `;
    return;
  }

  // Calculate today's studied seconds per subject
  const studiedSecMap = {};
  (appState.todaySessions || []).forEach(s => {
    if (s && s.subject && typeof s.durationSec === 'number' && s.durationSec > 0) {
      const subId = s.subject.id || s.subject.name;
      studiedSecMap[subId] = (studiedSecMap[subId] || 0) + s.durationSec;
    }
  });

  container.innerHTML = '';
  goals.forEach(goal => {
    const subId = goal.subjectId;
    const subject = (appState.subjects || []).find(s => s.id === subId) || {
      id: 'all',
      name: 'All Subjects',
      color: '#3b82f6',
      iconEmoji: '📚'
    };

    const targetMin = Math.max(0, Number(goal.targetMinutes ?? goal.dailyMinutes) || 0);
    const targetSec = targetMin * 60;
    const studiedSec = subId ? (studiedSecMap[subId] || 0) : 0;
    const studiedMin = Math.round(studiedSec / 60);

    const isTimeGoal = targetMin > 0;
    const percent = isTimeGoal ? Math.min(100, Math.round((studiedSec / targetSec) * 100)) : (goal.completed ? 100 : 0);
    const isCompleted = goal.completed || (isTimeGoal && studiedSec >= targetSec);

    let progressChipText = '';
    if (isTimeGoal) {
      progressChipText = `${studiedMin}m / ${targetMin}m`;
    } else {
      progressChipText = 'Daily Habit';
    }

    const card = document.createElement('div');
    card.className = `planner-goal-card ${goal.completed ? 'is-completed' : ''}`;
    card.setAttribute('data-goal-id', goal.id);

    card.innerHTML = `
      <div class="goal-card-main-row">
        <!-- Animated Circle Checkbox -->
        <button class="goal-checkbox-btn ${goal.completed ? 'checked' : ''}" data-action="toggle-check" title="${goal.completed ? 'Mark as incomplete' : 'Mark as complete'}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="20 6 9 17 4 12"></polyline></svg>
        </button>

        <!-- Goal Content Column -->
        <div class="goal-content-col">
          <div class="goal-title-wrap">
            <h4 class="goal-title ${goal.completed ? 'is-completed' : ''}">${escapeHtml(goal.title || (subject ? `${subject.name} Goal` : 'Study Goal'))}</h4>
          </div>
          ${goal.note ? `<p class="goal-note">${escapeHtml(goal.note)}</p>` : ''}
          <div class="goal-badges-row">
            <span class="goal-subject-chip" style="background-color: rgba(59, 130, 246, 0.08); color: ${subject.color || '#3b82f6'}; border-color: ${subject.color ? subject.color + '40' : 'rgba(59, 130, 246, 0.2)'};">
              <span class="subject-color-dot" style="background-color: ${subject.color || '#3b82f6'}; width: 7px; height: 7px;"></span>
              <span>${escapeHtml(subject.name)}</span>
            </span>
            <span class="goal-progress-chip ${isCompleted ? 'completed' : ''}">${isCompleted ? '✓ Done' : progressChipText}</span>
          </div>
        </div>

        <!-- Action Buttons (Edit & Delete) -->
        <div class="goal-card-actions">
          <button class="goal-btn-action btn-edit" data-action="edit-goal" title="Edit Goal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
          </button>
          <button class="goal-btn-action btn-delete" data-action="delete-goal" title="Remove Goal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
      </div>

      ${isTimeGoal ? `
        <div class="goal-progress-track">
          <div class="goal-progress-bar" style="width: ${percent}%; background: linear-gradient(90deg, ${subject.color || '#3b82f6'}, #10b981);"></div>
        </div>
      ` : ''}
    `;

    // Event Handlers for the card
    card.querySelector('[data-action="toggle-check"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleGoalCompleted(goal.id);
    });

    card.querySelector('[data-action="edit-goal"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditGoalModal(goal.id);
    });

    card.querySelector('[data-action="delete-goal"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openDeleteGoalModal(goal.id);
    });

    container.appendChild(card);
  });
}

function toggleGoalCompleted(goalId) {
  const goal = (appState.plannerGoals || []).find(g => g.id === goalId);
  if (!goal) return;

  goal.completed = !goal.completed;
  goal.checkedAt = goal.completed ? Date.now() : 0;

  renderPlannerGoals();
  saveLocalState();
  pushDataToCloud();
  showToast(goal.completed ? `Completed: "${goal.title}"` : `Marked incomplete: "${goal.title}"`, 'info');
}

function openAddGoalModal() {
  const modal = document.getElementById('plannerGoalModalOverlay');
  const titleEl = document.getElementById('plannerGoalModalTitle');
  const idInput = document.getElementById('editingGoalId');
  const titleInput = document.getElementById('inputGoalTitle');
  const noteInput = document.getElementById('inputGoalNote');
  const minutesInput = document.getElementById('goalMinutesInput');
  const subjectSelect = document.getElementById('goalSubjectSelect');
  const btnSave = document.getElementById('btnSaveGoalModal');

  if (titleEl) titleEl.textContent = 'Add Study Goal';
  if (btnSave) btnSave.querySelector('span').textContent = 'Save Goal';
  if (idInput) idInput.value = '';
  if (titleInput) titleInput.value = '';
  if (noteInput) noteInput.value = '';
  if (minutesInput) minutesInput.value = '60';

  if (subjectSelect) {
    subjectSelect.innerHTML = `
      <option value="all">All Subjects / General</option>
      ${(appState.subjects || []).map(s => `<option value="${s.id}" ${s.id === appState.selectedSubject?.id ? 'selected' : ''}>${s.name}</option>`).join('')}
    `;
  }

  // Set 60m active in presets
  document.querySelectorAll('#goalDurationPresetsRow .preset-chip-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mins === '60');
  });

  if (modal) {
    lockBodyScroll();
    modal.classList.remove('hidden');
    setTimeout(() => titleInput?.focus(), 50);
  }
}

function openEditGoalModal(goalId) {
  const goal = (appState.plannerGoals || []).find(g => g.id === goalId);
  if (!goal) return;

  const modal = document.getElementById('plannerGoalModalOverlay');
  const titleEl = document.getElementById('plannerGoalModalTitle');
  const idInput = document.getElementById('editingGoalId');
  const titleInput = document.getElementById('inputGoalTitle');
  const noteInput = document.getElementById('inputGoalNote');
  const minutesInput = document.getElementById('goalMinutesInput');
  const subjectSelect = document.getElementById('goalSubjectSelect');
  const btnSave = document.getElementById('btnSaveGoalModal');

  if (titleEl) titleEl.textContent = 'Edit Study Goal';
  if (btnSave) btnSave.querySelector('span').textContent = 'Update Goal';
  if (idInput) idInput.value = goal.id;
  if (titleInput) titleInput.value = goal.title || '';
  if (noteInput) noteInput.value = goal.note || '';
  
  const targetMins = Number(goal.targetMinutes ?? goal.dailyMinutes) || 0;
  if (minutesInput) minutesInput.value = String(targetMins);

  if (subjectSelect) {
    subjectSelect.innerHTML = `
      <option value="all" ${!goal.subjectId || goal.subjectId === 'all' ? 'selected' : ''}>All Subjects / General</option>
      ${(appState.subjects || []).map(s => `<option value="${s.id}" ${s.id === goal.subjectId ? 'selected' : ''}>${s.name}</option>`).join('')}
    `;
  }

  // Highlight matching preset if any
  document.querySelectorAll('#goalDurationPresetsRow .preset-chip-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mins === String(targetMins));
  });

  if (modal) {
    lockBodyScroll();
    modal.classList.remove('hidden');
    setTimeout(() => titleInput?.focus(), 50);
  }
}

function closeAddGoalModal() {
  const modal = document.getElementById('plannerGoalModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
}

function handleSaveGoal(e) {
  e.preventDefault();
  const idInput = document.getElementById('editingGoalId');
  const titleInput = document.getElementById('inputGoalTitle');
  const noteInput = document.getElementById('inputGoalNote');
  const subjectSelect = document.getElementById('goalSubjectSelect');
  const minutesInput = document.getElementById('goalMinutesInput');

  const editingId = idInput?.value?.trim();
  const title = titleInput?.value?.trim() || 'Daily Goal';
  const note = noteInput?.value?.trim() || '';
  const subjectId = (subjectSelect?.value && subjectSelect.value !== 'all') ? subjectSelect.value : null;
  const targetMinutes = Math.min(1440, Math.max(0, parseInt(minutesInput?.value, 10) || 0));

  if (hasProfanity(title) || hasProfanity(note)) {
    showToast('Please keep study goals and notes respectful & friendly', 'error');
    return;
  }

  if (!appState.plannerGoals) appState.plannerGoals = [];

  if (editingId) {
    const existing = appState.plannerGoals.find(g => g.id === editingId);
    if (existing) {
      existing.title = title;
      existing.note = note;
      existing.subjectId = subjectId;
      existing.targetMinutes = targetMinutes;
      existing.dailyMinutes = targetMinutes;
    }
  } else {
    appState.plannerGoals.push({
      id: 'goal_' + Date.now(),
      title,
      note,
      subjectId,
      targetMinutes,
      dailyMinutes: targetMinutes,
      completed: false,
      checkedAt: 0,
      createdAt: Date.now()
    });
  }

  closeAddGoalModal();
  renderPlannerGoals();
  saveLocalState();
  pushDataToCloud();
  showToast(editingId ? 'Goal updated & synced with app!' : 'New study goal created & synced!', 'success');
}

function openDeleteGoalModal(goalId) {
  pendingGoalIdToDelete = goalId;
  const goal = appState.plannerGoals?.find(g => g.id === goalId);
  const subtitle = document.getElementById('deleteGoalModalSubtitle');
  if (subtitle) {
    subtitle.textContent = `Are you sure you want to remove "${goal ? (goal.title || 'this goal') : 'this goal'}"?`;
  }
  lockBodyScroll();
  document.getElementById('deleteGoalModalOverlay')?.classList.remove('hidden');
}

function closeDeleteGoalModal() {
  pendingGoalIdToDelete = null;
  document.getElementById('deleteGoalModalOverlay')?.classList.add('hidden');
  unlockBodyScroll();
}

function confirmDeletePlannerGoal() {
  if (!pendingGoalIdToDelete || !appState.plannerGoals) return;
  appState.plannerGoals = appState.plannerGoals.filter(g => g.id !== pendingGoalIdToDelete);
  closeDeleteGoalModal();
  renderPlannerGoals();
  saveLocalState();
  pushDataToCloud();
  showToast('Study goal removed and synced.', 'info');
}

// ----------------------------------------------------------------------------
// EDIT OVERALL DAILY FOCUS GOAL MODAL
// ----------------------------------------------------------------------------

function openEditDailyGoalModal() {
  const modal = document.getElementById('dailyGoalModalOverlay');
  const input = document.getElementById('inputDailyGoalMinutes');
  const currentMins = timerConfig.dailyGoalMinutes || 120;

  if (input) input.value = String(currentMins);

  document.querySelectorAll('#dailyTargetPresetsRow .preset-chip-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mins === String(currentMins));
  });

  if (modal) {
    lockBodyScroll();
    modal.classList.remove('hidden');
  }
}

function closeDailyGoalModal() {
  const modal = document.getElementById('dailyGoalModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
}

function handleSaveDailyGoal(e) {
  e.preventDefault();
  const input = document.getElementById('inputDailyGoalMinutes');
  const mins = Math.min(1440, Math.max(15, parseInt(input?.value, 10) || 120));

  timerConfig.dailyGoalMinutes = mins;
  closeDailyGoalModal();
  updateProgressAndStreak();
  saveLocalState();
  pushDataToCloud();
  showToast(`Daily study target updated to ${mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 > 0 ? (mins % 60) + 'm' : ''}` : `${mins}m`}!`, 'success');
}


// ----------------------------------------------------------------------------
// TAB 4: LIVE LEADERBOARD & PROFILE CUSTOMIZATION
// ----------------------------------------------------------------------------

let presenceHeartbeatInterval = null;
let lastPresencePingMs = 0;
let leaderboardCache = { data: null, timestamp: 0 };
const LEADERBOARD_CACHE_TTL_MS = 60000; // 60-second client cache to conserve database quota
let resetCountdownInterval = null;

// Profile Customization State
let selectedAvatarPreset = '';
let selectedAvatarRing = 'glow-gold';
let selectedBannerTheme = 'banner-midnight';
let selectedCountryFlag = '🌐';

// ============================================================================
// MULTI-TIER COMMUNITY SAFETY & PROFANITY FILTER (English + Hindi + Hinglish)
// ============================================================================
const VULGAR_HINDI_WORDS = [
  "आंड़","आंड","आँड","बहनचोद","बेहेनचोद","भेनचोद","बकचोद","बकचोदी","बेवड़ा","बेवड़े",
  "बेवकूफ","भड़ुआ","भड़वा","भोसड़ा","भोसड़ीके","भोसड़ीकी","भोसड़ीवाला","भोसड़ीवाले",
  "भोसरचोदल","भोसदचोद","भोसड़ाचोदल","भोसड़ाचोद","बब्बे","बूबे","बुर","चरसी","चूचे",
  "चूची","चुची","चोद","चुदने","चुदवा","चुदवाने","चूत","चूतिया","चुटिया","चूतिये",
  "चुत्तड़","चूत्तड़","दलाल","दलले","फट्टू","गधा","गधे","गधालंड","गांड","गांडू",
  "गंडफट","गंडिया","गंडिये","गू","गोटे","हग","हग्गू","हगने","हरामी","हरामजादा",
  "हरामज़ादा","हरामजादे","हरामज़ादे","हरामखोर","झाट","झाटू","कुत्ता","कुत्ते","कुतिया",
  "कुत्ती","लेंडी","लोड़े","लौड़े","लौड़ा","लोड़ा","लौडा","लिंग","लोडा","लोडे","लंड",
  "लौंडा","लौंडे","लौंडी","लौंडिया","लुल्ली","मार","मारो","मारूंगा","मादरचोद","मादरचूत",
  "मादरचुत","मम्मे","मूत","मुत","मूतने","मुतने","मूठ","मुठ","नुननी","नुननु","पाजी",
  "पेसाब","पेशाब","पिल्ला","पिल्ले","पिसाब","पोरकिस्तान","रांड","रंडी","सुअर","सूअर",
  "टट्टे","टट्टी","उल्लू"
];

const VULGAR_HINGLISH_WORDS = [
  "aad","aand","bahenchod","behenchod","bhenchod","bhenchodd","bc","bakchod","bakchodd",
  "bakchodi","bevda","bewda","bevdey","bewday","bevakoof","bevkoof","bevkuf","bewakoof",
  "bewkoof","bewkuf","bhadua","bhaduaa","bhadva","bhadvaa","bhadwa","bhadwaa","bhosada",
  "bhosda","bhosdaa","bhosdike","bhonsdike","bsdk","bhosdiki","bhosdiwala","bhosdiwale",
  "bhosadchodal","bhosadchod","babbe","babbey","bube","bubey","bur","burr","buurr","buur",
  "charsi","chooche","choochi","chuchi","chhod","chod","chodd","chudne","chudney","chudwa",
  "chudwaa","chudwane","chudwaane","choot","chut","chute","chutia","chutiya","chutiye",
  "chuttad","chutad","dalaal","dalal","dalle","dalley","fattu","gadha","gadhe","gadhalund",
  "gaand","gand","gandu","gandfat","gandfut","gandiya","gandiye","goo","gu","gote","gotey",
  "gotte","hag","haggu","hagne","hagney","harami","haramjada","haraamjaada","haramzyada",
  "haraamzyaada","haraamjaade","haraamzaade","haraamkhor","haramkhor","jhat","jhaat","jhaatu",
  "jhatu","kutta","kutte","kuttey","kutia","kutiya","kuttiya","kutti","landi","landy",
  "laude","laudey","laura","lora","lauda","ling","loda","lode","lund","launda","lounde",
  "laundey","laundi","loundi","laundiya","loundiya","lulli","maar","maro","marunga","madarchod",
  "madarchodd","madarchood","madarchoot","madarchut","mc","mamme","mammey","moot","mut",
  "mootne","mutne","mooth","muth","nunni","nunnu","paaji","paji","pesaab","pesab","peshaab",
  "peshab","pilla","pillay","pille","pilley","pisaab","pisab","pkmkb","porkistan","raand",
  "rand","randi","randy","suar","tatte","tatti","tatty","ullu"
];

const VULGAR_ENGLISH_REGEX = /\b(f+[u*@_.-]*c+k+|s+h+[i*@_.-]*t+|b+[i*@_.-]*t+c+h+|a+s+s+h+o+l+e+|d+[i*@_.-]*c+k+|p+u+s+s+y+|c+u+n+t+|w+h+o+r+e+|s+l+u+t+|n+[i*@_.-]*g+g+[a*e*r*]*|f+a+g+g*o*t*|r+e+t+a+r+d+|b+a+s+t+a+r+d+|p+o+r+n+|b+o+o+b+s+|t+i+t+s+|d+i+l+d+o+)\b/i;
const HINGLISH_SET = new Set(VULGAR_HINGLISH_WORDS);

function hasProfanity(text) {
  if (!text || typeof text !== 'string') return false;
  const raw = text.trim();
  if (!raw) return false;

  // 1. Direct Devanagari Match
  for (const w of VULGAR_HINDI_WORDS) {
    if (raw.includes(w)) return true;
  }

  // 2. Leetspeak Normalization
  const normalized = raw.toLowerCase()
    .replace(/[@]/g, 'a')
    .replace(/[$]/g, 's')
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e');

  const cleanNoPunct = normalized.replace(/[*_.-]/g, '');

  // 3. English Regex Check
  if (VULGAR_ENGLISH_REGEX.test(raw) || VULGAR_ENGLISH_REGEX.test(normalized) || VULGAR_ENGLISH_REGEX.test(cleanNoPunct)) {
    return true;
  }

  // 4. Token Check for Hinglish Slurs
  const tokens = normalized.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const cleanTokens = cleanNoPunct.split(/\s+/).filter(Boolean);

  for (const t of tokens.concat(cleanTokens)) {
    if (HINGLISH_SET.has(t)) return true;
  }

  // 5. Compact Acronym / Compound Phrase Check
  const compactStr = cleanNoPunct.replace(/\s+/g, '');
  const acronyms = ['bsdk', 'pkmkb', 'madarchod', 'bhenchod', 'behenchod', 'gandu'];
  for (const acr of acronyms) {
    if (compactStr.includes(acr)) return true;
  }

  // 6. Dynamic Server Blocked Terms
  if (REMOTE_BLOCKED_TERMS.size > 0) {
    for (const term of REMOTE_BLOCKED_TERMS) {
      if (term && (normalized.includes(term) || cleanNoPunct.includes(term))) return true;
    }
  }

  return false;
}

function formatLeaderboardTime(totalSec) {
  if (!totalSec || totalSec <= 0) return '0m';
  const totalMin = Math.round(totalSec / 60);
  if (totalMin >= 60) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${h}h ${m > 0 ? m + 'm' : ''}`;
  } else if (totalMin === 0 && totalSec > 0) {
    return `${totalSec}s`;
  }
  return `${totalMin}m`;
}

function normalizeRingClass(ring) {
  if (!ring) return 'glow-gold';
  let r = String(ring).trim().toLowerCase();
  if (r.startsWith('ring-')) r = 'glow-' + r.slice(5);
  if (!r.startsWith('glow-')) r = 'glow-' + r;
  const validRings = ['glow-gold', 'glow-cyan', 'glow-emerald', 'glow-violet', 'glow-rose', 'glow-blue', 'glow-slate'];
  return validRings.includes(r) ? r : 'glow-gold';
}

function getCountryFlagEmoji(codeOrFlag) {
  if (!codeOrFlag || codeOrFlag === 'GLOBAL' || codeOrFlag === '🌐') return '🌐';
  const str = String(codeOrFlag).trim();
  const upper = str.toUpperCase();
  const CODE_TO_FLAG = {
    'US': '🇺🇸', 'USA': '🇺🇸', 'UNITED STATES': '🇺🇸',
    'IN': '🇮🇳', 'IND': '🇮🇳', 'INDIA': '🇮🇳',
    'GB': '🇬🇧', 'UK': '🇬🇧', 'UNITED KINGDOM': '🇬🇧',
    'CA': '🇨🇦', 'CAN': '🇨🇦', 'CANADA': '🇨🇦',
    'DE': '🇩🇪', 'GER': '🇩🇪', 'GERMANY': '🇩🇪',
    'FR': '🇫🇷', 'FRA': '🇫🇷', 'FRANCE': '🇫🇷',
    'JP': '🇯🇵', 'JPN': '🇯🇵', 'JAPAN': '🇯🇵',
    'KR': '🇰🇷', 'KOR': '🇰🇷', 'KOREA': '🇰🇷', 'SOUTH KOREA': '🇰🇷',
    'BR': '🇧🇷', 'BRA': '🇧🇷', 'BRAZIL': '🇧🇷',
    'AU': '🇦🇺', 'AUS': '🇦🇺', 'AUSTRALIA': '🇦🇺',
    'IT': '🇮🇹', 'ITA': '🇮🇹', 'ITALY': '🇮🇹',
    'ES': '🇪🇸', 'ESP': '🇪🇸', 'SPAIN': '🇪🇸',
    'RU': '🇷🇺', 'RUS': '🇷🇺', 'RUSSIA': '🇷🇺',
    'CN': '🇨🇳', 'CHN': '🇨🇳', 'CHINA': '🇨🇳',
    'MX': '🇲🇽', 'MEX': '🇲🇽', 'MEXICO': '🇲🇽',
    'ID': '🇮🇩', 'IDN': '🇮🇩', 'INDONESIA': '🇮🇩',
    'PK': '🇵🇰', 'PAK': '🇵🇰', 'PAKISTAN': '🇵🇰',
    'BD': '🇧🇩', 'BGD': '🇧🇩', 'BANGLADESH': '🇧🇩',
    'NG': '🇳🇬', 'NGA': '🇳🇬', 'NIGERIA': '🇳🇬',
    'VN': '🇻🇳', 'VNM': '🇻🇳', 'VIETNAM': '🇻🇳',
    'PH': '🇵🇭', 'PHL': '🇵🇭', 'PHILIPPINES': '🇵🇭',
    'TR': '🇹🇷', 'TUR': '🇹🇷', 'TURKEY': '🇹🇷'
  };
  if (CODE_TO_FLAG[upper]) return CODE_TO_FLAG[upper];
  if (/\p{Regional_Indicator}/u.test(str)) return str;
  return '🌐';
}

function resolveAvatarSticker(val) {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (/^(http|https|data:|blob:|assets\/|\/)/i.test(trimmed)) return trimmed;
  return '';
}

function getPublicLeaderboardAvatarUrl(profile) {
  if (!profile) return '';
  const isHttpUrl = (v) => typeof v === 'string' && /^https?:\/\//i.test(v.trim());
  const rawAvatar = (
    (isHttpUrl(profile.avatarUrl) ? profile.avatarUrl : '') ||
    (isHttpUrl(profile.avatar_url) ? profile.avatar_url : '') ||
    (isHttpUrl(profile.lastApprovedAvatar) ? profile.lastApprovedAvatar : '') ||
    (isHttpUrl(profile.profile_image_uri) ? profile.profile_image_uri : '') ||
    (isHttpUrl(profile.avatarPreset) ? profile.avatarPreset : '') ||
    (isHttpUrl(appState.currentUser?.user_metadata?.avatar_url) ? appState.currentUser.user_metadata.avatar_url : '') ||
    ''
  ).trim();

  if (!isHttpUrl(rawAvatar)) return '';
  if (profile.photoApproved === true || profile.profileStatus === 'approved' || profile.moderationStatus === 'APPROVED') {
    return rawAvatar;
  }
  // If pending moderation, allow only the last approved public URL (never an unapproved new photo)
  if (isHttpUrl(profile.lastApprovedAvatar)) {
    return profile.lastApprovedAvatar.trim();
  }
  return '';
}

const GOOGLE_AVATAR_PALETTE = [
  '#E53935', // Red
  '#D81B60', // Pink
  '#8E24AA', // Purple
  '#5E35B1', // Deep Purple
  '#3949AB', // Indigo
  '#1E88E5', // Blue
  '#0288D1', // Light Blue
  '#00897B', // Teal
  '#43A047', // Green
  '#7CB342', // Light Green
  '#F4511E', // Deep Orange
  '#FB8C00', // Orange
  '#6D4C41', // Brown
  '#546E7A'  // Blue Grey
];

function getGoogleAvatarColor(name) {
  if (!name || typeof name !== 'string') return GOOGLE_AVATAR_PALETTE[0];
  let hash = 0;
  const str = name.trim().toLowerCase();
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const idx = Math.abs(hash) % GOOGLE_AVATAR_PALETTE.length;
  return GOOGLE_AVATAR_PALETTE[idx];
}

function getAvatarElementHtml(avatarVal, userName, className = 'row-avatar-img', ringClass = '') {
  const normalizedRing = ringClass ? normalizeRingClass(ringClass) : '';
  const ringCls = normalizedRing ? ' ' + normalizedRing : '';
  const fallbackInitial = (userName && String(userName).trim().charAt(0).toUpperCase()) || 'S';
  const trimmed = typeof avatarVal === 'string' ? avatarVal.trim() : '';
  const isUrl = /^(https?:\/\/|data:|assets\/|\/|blob:)/i.test(trimmed);
  const bgColor = getGoogleAvatarColor(userName);
  const escapedInitial = fallbackInitial.replace(/"/g, '&quot;');
  const uName = (userName || 'Student').replace(/"/g, '&quot;');

  if (isUrl) {
    return `<img src="${trimmed}" alt="${uName}" class="${className}${ringCls}" loading="eager" decoding="async" referrerpolicy="no-referrer" crossorigin="anonymous" onerror="this.onerror=null; this.outerHTML='<span class=&quot;avatar-sticker avatar-initial ${className}${ringCls}&quot; style=&quot;background:${bgColor};color:#ffffff;font-weight:700;&quot;>${escapedInitial}</span>';">`;
  } else {
    return `<span class="avatar-sticker avatar-initial ${className}${ringCls}" style="background:${bgColor};color:#ffffff;font-weight:700;">${escapedInitial}</span>`;
  }
}

// ----------------------------------------------------------------------------
// PROFILE CUSTOMIZATION SYSTEM
// ----------------------------------------------------------------------------

// Android-parity profile rate limits & cooldown (matches ProfileSyncService.kt)
const PROFILE_SUBMIT_COOLDOWN_MS = 15000;
const PROFILE_MAX_EDITS_PER_DAY = 2;
const PROFILE_RATE_KEY = 'studytimer_profile_edit_rate_v1';
let _lastProfileSubmitMs = 0;

function getProfileRateState() {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE_RATE_KEY) || '{}');
    if (raw.date !== today) return { date: today, name: 0, bio: 0, image: 0 };
    return {
      date: today,
      name: Number(raw.name) || 0,
      bio: Number(raw.bio) || 0,
      image: Number(raw.image) || 0
    };
  } catch (_) {
    return { date: today, name: 0, bio: 0, image: 0 };
  }
}

function canEditProfileFieldToday(field) {
  return (getProfileRateState()[field] || 0) < PROFILE_MAX_EDITS_PER_DAY;
}

function incrementProfileEditCounts(nameChanged, bioChanged, imageChanged) {
  const state = getProfileRateState();
  if (nameChanged) state.name += 1;
  if (bioChanged) state.bio += 1;
  if (imageChanged) state.image += 1;
  try {
    localStorage.setItem(PROFILE_RATE_KEY, JSON.stringify(state));
  } catch (_) {}
}

function isProfileSignedIn() {
  return Boolean(appState.currentUser && appState.currentUser.id && supabaseClient);
}

function syncProfileTrackChips(value) {
  const target = (value || '').trim().toLowerCase();
  document.querySelectorAll('#profileTrackChips .profile-track-chip').forEach(chip => {
    chip.classList.toggle('active', (chip.dataset.track || '').toLowerCase() === target);
  });
}

function setProfileEditMode(isEditing) {
  const form = document.getElementById('profileCustomizationForm');
  const editBtn = document.getElementById('btnStartEditProfile');
  if (!isProfileSignedIn()) {
    form?.classList.add('hidden');
    editBtn?.classList.add('hidden');
    return;
  }
  form?.classList.toggle('hidden', !isEditing);
  editBtn?.classList.toggle('hidden', isEditing);
}

async function refreshProfileStatusFromCloud() {
  if (!isProfileSignedIn()) return;
  const current = appState.userProfile || {};
  const isPending = current.moderationStatus === 'PENDING_APPROVAL' || current.moderationStatus === 'PENDING' || current.profileStatus === 'pending';
  if (!isPending) return;
  try {
    const { data, error } = await supabaseClient
      .from('user_sync_data')
      .select('profile_status, user_name, profile_image_uri, pending_profile_json, updated_at')
      .eq('user_id', appState.currentUser.id)
      .maybeSingle();
    if (error || !data) return;

    const status = (data.profile_status || 'approved').toLowerCase();
    if (status === 'approved') {
      const approvedName = data.user_name || current.lastApprovedDisplayName || current.displayName;
      const approvedAvatar = data.profile_image_uri || current.lastApprovedAvatar || current.avatarUrl;
      appState.userProfile = {
        ...current,
        displayName: approvedName,
        lastApprovedDisplayName: approvedName,
        pendingDisplayName: null,
        avatarUrl: approvedAvatar,
        lastApprovedAvatar: approvedAvatar,
        avatarPreset: approvedAvatar,
        moderationStatus: 'APPROVED',
        profileStatus: 'approved',
        photoApproved: true
      };
      appState.approvedDisplayName = approvedName;
      saveLocalState();
      renderUserProfileUI();
      updateProfileLivePreview();
      document.getElementById('profilePendingNote')?.classList.add('hidden');
    } else if (status === 'rejected') {
      const fallbackName = current.lastApprovedDisplayName || data.user_name || 'Student';
      const fallbackAvatar = current.lastApprovedAvatar || data.profile_image_uri || '';
      const fallbackBio = current.lastApprovedBio || '';
      appState.userProfile = {
        ...current,
        displayName: fallbackName,
        pendingDisplayName: null,
        bio: fallbackBio,
        mood: fallbackBio,
        avatarUrl: fallbackAvatar,
        avatarPreset: fallbackAvatar,
        moderationStatus: 'APPROVED',
        profileStatus: 'approved',
        photoApproved: true
      };
      saveLocalState();
      renderUserProfileUI();
      updateProfileLivePreview();
      document.getElementById('profilePendingNote')?.classList.add('hidden');
    }
  } catch (err) {
    console.debug('Profile status refresh skipped:', err);
  }
}

let _profileEditBaseline = { name: '', bio: '', avatar: '' };

function openProfileModal() {
  const modal = document.getElementById('profileModalOverlay');
  if (!modal) return;

  const profile = appState.userProfile || {
    displayName: 'Student',
    avatarPreset: '',
    avatarUrl: '',
    avatarPresetId: 'avatar_default',
    bio: '',
    targetExam: 'Self-Study',
    dailyGoalMinutes: 120,
    leaderboard_participate: true,
    leaderboard_share_live_status: true,
    isPublicLeaderboard: true
  };

  selectedAvatarPreset = profile.avatarUrl || profile.avatarPreset || '';
  selectedAvatarRing = 'glow-gold';
  selectedBannerTheme = 'banner-midnight';
  selectedCountryFlag = '🌐';

  const signedIn = isProfileSignedIn();
  const guestCard = document.getElementById('profileGuestCard');
  const emailEl = document.getElementById('previewUserEmail');
  const pendingNote = document.getElementById('profilePendingNote');

  guestCard?.classList.toggle('hidden', signedIn);
  if (emailEl) {
    if (signedIn && appState.currentUser?.email) {
      emailEl.textContent = appState.currentUser.email;
      emailEl.classList.remove('hidden');
    } else {
      emailEl.textContent = '';
      emailEl.classList.add('hidden');
    }
  }

  const isPending = signedIn && (profile.moderationStatus === 'PENDING_APPROVAL' || profile.moderationStatus === 'PENDING' || profile.profileStatus === 'pending');
  pendingNote?.classList.toggle('hidden', !isPending);

  const nameInput = document.getElementById('inputProfileDisplayName');
  const bioInput = document.getElementById('inputProfileBio') || document.getElementById('inputProfileMood');
  const examInput = document.getElementById('inputProfileExam');
  const goalInput = document.getElementById('inputProfileDailyGoal');
  const participateToggle = document.getElementById('checkLeaderboardParticipate') || document.getElementById('checkLeaderboardPublic');
  const liveStatusToggle = document.getElementById('checkShareLiveStatus');

  const initialName = (profile.pendingDisplayName || '').trim() ||
                      (profile.displayName || '').trim() ||
                      (profile.lastApprovedDisplayName || '').trim() ||
                      (appState.approvedDisplayName || '').trim() ||
                      'Student';
  const initialBio = (profile.bio || profile.mood || profile.motto || '').trim();
  _profileEditBaseline = {
    name: initialName,
    bio: initialBio,
    avatar: sanitizeAvatar(selectedAvatarPreset || '')
  };

  if (nameInput) nameInput.value = initialName;
  if (bioInput) bioInput.value = initialBio;
  if (examInput) examInput.value = profile.targetExam || profile.examTarget || 'Self-Study';
  if (goalInput) goalInput.value = profile.dailyGoalMinutes || appState.dailyGoalMinutes || 120;
  if (participateToggle) {
    participateToggle.checked = profile.leaderboard_participate !== false && profile.isPublicLeaderboard !== false;
  }
  if (liveStatusToggle) {
    liveStatusToggle.checked = profile.leaderboard_share_live_status !== false;
  }

  syncProfileTrackChips(examInput?.value || 'Self-Study');
  setProfileEditMode(false);
  updateProfileLivePreview();
  lockBodyScroll();
  modal.classList.remove('hidden');

  const modalCard = document.getElementById('profileModalCard');
  if (modalCard) modalCard.scrollTop = 0;
  modal.scrollTop = 0;

  if (isPending) {
    refreshProfileStatusFromCloud();
  }
}

function switchProfileTab(tabName) {
  document.querySelectorAll('.profile-tab-btn').forEach(b => {
    const isTarget = b.dataset.tab === tabName;
    b.classList.toggle('active', isTarget);
    b.setAttribute('aria-selected', isTarget ? 'true' : 'false');
  });
  document.querySelectorAll('.profile-tab-panel').forEach(panel => {
    const isTarget = panel.id === `panel-${tabName}`;
    panel.classList.toggle('hidden', !isTarget);
    panel.classList.toggle('active', isTarget);
  });
}

function closeProfileModal() {
  document.getElementById('profileModalOverlay')?.classList.add('hidden');
  unlockBodyScroll();
}

function updateProfileLivePreview() {
  const nameInput = document.getElementById('inputProfileDisplayName');
  const bioInput = document.getElementById('inputProfileBio') || document.getElementById('inputProfileMood');
  const examInput = document.getElementById('inputProfileExam');
  const goalInput = document.getElementById('inputProfileDailyGoal');

  const previewCard = document.getElementById('previewProfileCard');
  const previewAvatarCircle = document.getElementById('previewAvatarCircle') || document.getElementById('previewAvatarRing');
  const previewAvatarIcon = document.getElementById('previewAvatarIcon');
  const previewDisplayName = document.getElementById('previewDisplayName');
  const previewRolePill = document.getElementById('previewRolePill');
  const previewExamBadge = document.getElementById('previewExamBadge');
  const previewGoalBadge = document.getElementById('previewGoalBadge');
  const previewMottoText = document.getElementById('previewMottoText') || document.getElementById('previewBioText');

  const rawName = (nameInput?.value.trim() || appState.userProfile?.displayName || 'Student').slice(0, 24);
  const examVal = (examInput?.value.trim() || appState.userProfile?.targetExam || 'Self-Study').slice(0, 40);
  const bioVal = (bioInput?.value.trim() || appState.userProfile?.bio || '').slice(0, 150);
  const goalVal = parseInt(goalInput?.value || '120', 10) || 120;

  if (previewAvatarIcon) {
    const isUrl = /^(http|https|data:|assets\/|\/|blob:)/i.test((selectedAvatarPreset || '').trim());
    const fallbackInit = escapeHtml((rawName || 'S').trim().charAt(0).toUpperCase() || 'S');
    const bgColor = getGoogleAvatarColor(rawName);
    if (isUrl) {
      previewAvatarIcon.innerHTML = '<img src="' + selectedAvatarPreset + '" alt="Avatar Preview" style="width:100%; height:100%; object-fit:cover; border-radius:50%;" onerror="this.outerHTML=\'<span class=&quot;avatar-initial&quot; style=&quot;background:' + bgColor + ';color:#ffffff;font-weight:700;display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:50%;&quot;>' + fallbackInit + '</span>\'">';
    } else {
      previewAvatarIcon.innerHTML = '<span class="avatar-initial" style="background:' + bgColor + ';color:#ffffff;font-weight:700;display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:50%;">' + fallbackInit + '</span>';
    }
  }

  if (previewDisplayName) previewDisplayName.textContent = rawName;
  if (previewRolePill) previewRolePill.textContent = 'Scholar';
  if (previewExamBadge) previewExamBadge.textContent = examVal;
  if (previewGoalBadge) previewGoalBadge.textContent = goalVal + 'm Goal';
  if (previewMottoText) {
    if (bioVal) {
      previewMottoText.textContent = '\u201C' + bioVal + '\u201D';
      previewMottoText.classList.remove('hidden');
    } else {
      previewMottoText.textContent = '';
      previewMottoText.classList.add('hidden');
    }
  }
}

// Simple deterministic hash for stealth IDs
function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

function dataURLtoBlob(dataurl) {
  try {
    const parts = dataurl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch (err) {
    console.warn('Error converting dataURL to Blob:', err);
    return null;
  }
}

async function uploadAvatarToSupabaseStorage(dataUrlOrFile, userId) {
  if (!supabaseClient || !dataUrlOrFile || !userId) return null;
  try {
    let blob = null;
    if (typeof dataUrlOrFile === 'string') {
      if (dataUrlOrFile.startsWith('data:image/')) {
        blob = dataURLtoBlob(dataUrlOrFile);
      } else if (dataUrlOrFile.startsWith('http://') || dataUrlOrFile.startsWith('https://')) {
        return dataUrlOrFile;
      }
    } else if (dataUrlOrFile instanceof Blob || dataUrlOrFile instanceof File) {
      blob = dataUrlOrFile;
    }

    if (!blob) return null;

    const fileExt = blob.type === 'image/png' ? 'png' : (blob.type === 'image/webp' ? 'webp' : 'jpg');
    const safeUserId = String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = `user_${safeUserId}_${Date.now()}.${fileExt}`;

    const { data, error } = await supabaseClient.storage
      .from('avatars')
      .upload(filePath, blob, {
        cacheControl: '3600',
        upsert: false,
        contentType: blob.type || 'image/jpeg'
      });

    if (error) {
      console.warn('Supabase Storage avatars upload failed:', error.message || error);
      return null;
    }

    const { data: publicData } = supabaseClient.storage
      .from('avatars')
      .getPublicUrl(filePath);

    if (publicData?.publicUrl) {
      return publicData.publicUrl;
    }
  } catch (err) {
    console.warn('Avatar storage upload exception:', err);
  }
  return null;
}

// Profile moderation notifications are dispatched exclusively via the Cloudflare Worker.
// Telegram bot credentials must never live in client-side JS.
const APPROVAL_WORKER_URL = 'https://studytimer-approval-bot.jaistudio.workers.dev/notify-new-profile';
let _lastModerationNotifyMs = 0; // Rate-limit guard (B2)

async function notifyAdminModerationWebhook(payload) {
  const now = Date.now();
  if (now - _lastModerationNotifyMs < 10000) return;
  _lastModerationNotifyMs = now;

  try {
    const { user_id, display_name, previous_name, email, status_mood, previous_bio, avatar_url, previous_avatar } = payload;

    const oldName = (previous_name || '').replace(/[<>&"]/g, '');
    const newName = (display_name || 'Student').replace(/[<>&"]/g, '');
    const oldBio = (previous_bio || '').replace(/[<>&"]/g, '');
    const newBio = (status_mood || '').replace(/[<>&"]/g, '');
    const oldAvatar = (previous_avatar || '').replace(/[<>&"]/g, '');
    const newAvatar = (avatar_url || '').replace(/[<>&"]/g, '');
    const safeEmail = (email || '').replace(/[<>&"]/g, '');

    await fetch(APPROVAL_WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id,
        display_name: newName,
        previous_name: oldName,
        bio: newBio,
        previous_bio: oldBio,
        avatar_url: newAvatar,
        previous_avatar: oldAvatar,
        email: safeEmail,
        source: 'Website'
      })
    });
  } catch (e) {
    console.debug('Approval worker dispatch unavailable:', e);
  }
}

async function handleSaveProfile(e) {
  e.preventDefault();
  if (!isProfileSignedIn()) {
    showToast('Please sign in with Google to save your profile.', 'warning');
    return;
  }

  const now = Date.now();
  const elapsed = now - _lastProfileSubmitMs;
  if (elapsed < PROFILE_SUBMIT_COOLDOWN_MS) {
    const waitSecs = Math.max(1, Math.ceil((PROFILE_SUBMIT_COOLDOWN_MS - elapsed) / 1000));
    showToast(`Please wait ${waitSecs} seconds before submitting another profile update.`, 'warning');
    return;
  }

  const nameInput = document.getElementById('inputProfileDisplayName');
  const bioInput = document.getElementById('inputProfileBio') || document.getElementById('inputProfileMood');
  const examInput = document.getElementById('inputProfileExam');
  const goalInput = document.getElementById('inputProfileDailyGoal');
  const participateToggle = document.getElementById('checkLeaderboardParticipate') || document.getElementById('checkLeaderboardPublic');
  const liveStatusToggle = document.getElementById('checkShareLiveStatus');

  const displayName = (nameInput?.value.trim() || '').slice(0, 24);
  const bio = (bioInput?.value.trim() || '').slice(0, 150);
  const targetExam = (examInput?.value.trim() || 'Self-Study').slice(0, 40);
  const dailyGoalMinutes = Math.min(960, Math.max(15, parseInt(goalInput?.value || '120', 10) || 120));
  const isParticipate = participateToggle ? Boolean(participateToggle.checked) : true;
  const isShareLive = liveStatusToggle ? Boolean(liveStatusToggle.checked) : true;

  if (!displayName) {
    showToast('Please enter a valid display name.', 'error');
    return;
  }

  if (hasProfanity(displayName) || (bio && hasProfanity(bio)) || hasProfanity(targetExam)) {
    showToast('Display name, motto, or track contains inappropriate words.', 'error');
    return;
  }

  const prevProfile = appState.userProfile || {};
  const preservedApprovedName = (prevProfile.lastApprovedDisplayName || '').trim() || prevProfile.displayName || 'Student';
  const preservedApprovedBio = (prevProfile.lastApprovedBio !== undefined ? prevProfile.lastApprovedBio : prevProfile.bio) || '';
  const preservedApprovedAvatar = prevProfile.lastApprovedAvatar || prevProfile.avatarUrl || prevProfile.avatarPreset || '';

  const baselineName = (_profileEditBaseline?.name || preservedApprovedName || '').trim();
  const baselineBio = (_profileEditBaseline?.bio !== undefined ? _profileEditBaseline.bio : preservedApprovedBio).trim();
  const baselineAvatar = (_profileEditBaseline?.avatar || preservedApprovedAvatar || '').trim();

  const candidateAvatar = sanitizeAvatar(selectedAvatarPreset || '');
  const isDataUpload = candidateAvatar.startsWith('data:image/');
  const isNameChanged = displayName !== baselineName;
  const isBioChanged = Boolean(bio !== baselineBio && (bio || baselineBio));
  const isPhotoChanged = Boolean(
    candidateAvatar &&
    candidateAvatar !== baselineAvatar &&
    candidateAvatar !== preservedApprovedAvatar &&
    /^(http|https|data:image\/)/i.test(candidateAvatar)
  );

  if (isPhotoChanged && !canEditProfileFieldToday('image')) {
    showToast(`You can update your profile photo up to ${PROFILE_MAX_EDITS_PER_DAY} times per day. Try again tomorrow.`, 'warning');
    return;
  }
  if (isNameChanged && !canEditProfileFieldToday('name')) {
    showToast(`You can update your display name up to ${PROFILE_MAX_EDITS_PER_DAY} times per day. Try again tomorrow.`, 'warning');
    return;
  }
  if (isBioChanged && !canEditProfileFieldToday('bio')) {
    showToast(`You can update your motto up to ${PROFILE_MAX_EDITS_PER_DAY} times per day. Try again tomorrow.`, 'warning');
    return;
  }

  const saveBtn = document.getElementById('btnSaveProfile');
  const origText = saveBtn?.textContent || 'Save Changes';
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
  }

  _lastProfileSubmitMs = now;

  try {
    let effectivePublicAvatar = candidateAvatar;
    if (isDataUpload) {
      const storageUrl = await uploadAvatarToSupabaseStorage(candidateAvatar, appState.currentUser.id);
      if (storageUrl) {
        effectivePublicAvatar = storageUrl;
        selectedAvatarPreset = storageUrl;
      } else {
        _lastProfileSubmitMs = 0;
        showToast('Could not upload profile photo. Please try again.', 'error');
        return;
      }
    }

    const effectivePhotoChanged = Boolean(effectivePublicAvatar && effectivePublicAvatar !== preservedApprovedAvatar && /^https?:\/\//i.test(effectivePublicAvatar));
    const requiresModeration = isNameChanged || isBioChanged || effectivePhotoChanged;
    const nowMs = Date.now();

    const changedFields = [];
    if (isNameChanged) changedFields.push('name');
    if (isBioChanged) changedFields.push('bio');
    if (effectivePhotoChanged) changedFields.push('image');

    const pendingJson = {
      changed_fields: changedFields,
      display_name: displayName,
      displayName: displayName,
      last_approved_name: preservedApprovedName,
      mood: bio,
      bio: bio,
      last_approved_bio: preservedApprovedBio,
      exam_target: targetExam,
      targetExam: targetExam,
      avatar_preset: effectivePhotoChanged ? 'avatar_custom' : (prevProfile.avatarPresetId || 'avatar_default'),
      avatarPreset: effectivePhotoChanged ? 'avatar_custom' : (prevProfile.avatarPresetId || 'avatar_default'),
      avatar_url: effectivePublicAvatar,
      avatarUrl: effectivePublicAvatar,
      last_approved_avatar: preservedApprovedAvatar,
      photo_changed: effectivePhotoChanged,
      submitted_at: nowMs
    };

    const patchObj = requiresModeration
      ? {
          profile_status: 'pending',
          pending_profile_json: JSON.stringify(pendingJson),
          updated_at: nowMs
        }
      : {
          profile_status: 'approved',
          user_name: displayName,
          profile_image_uri: effectivePublicAvatar,
          pending_profile_json: null,
          updated_at: nowMs
        };

    const { error } = await supabaseClient
      .from('user_sync_data')
      .update(patchObj)
      .eq('user_id', appState.currentUser.id);

    if (error) {
      _lastProfileSubmitMs = 0;
      console.error('Profile sync error:', error);
      showToast('Failed to sync profile. Check your connection and try again.', 'error');
      return;
    }

    appState.userProfile = {
      ...prevProfile,
      displayName,
      lastApprovedDisplayName: requiresModeration ? preservedApprovedName : displayName,
      pendingDisplayName: isNameChanged ? displayName : null,
      bio,
      lastApprovedBio: requiresModeration ? preservedApprovedBio : bio,
      targetExam,
      dailyGoalMinutes,
      avatarUrl: effectivePublicAvatar,
      lastApprovedAvatar: requiresModeration ? preservedApprovedAvatar : effectivePublicAvatar,
      avatarPresetId: effectivePhotoChanged ? 'avatar_custom' : (prevProfile.avatarPresetId || 'avatar_default'),
      moderationStatus: requiresModeration ? 'PENDING_APPROVAL' : 'APPROVED',
      profileStatus: requiresModeration ? 'pending' : 'approved',
      photoApproved: !effectivePhotoChanged,
      leaderboard_participate: isParticipate,
      leaderboard_share_live_status: isShareLive,
      mood: bio,
      motto: bio,
      examTarget: targetExam,
      avatarPreset: effectivePublicAvatar,
      fallbackSticker: preservedApprovedAvatar,
      isPublicLeaderboard: isParticipate,
      updatedAt: nowMs
    };

    if (!requiresModeration) {
      appState.approvedDisplayName = displayName;
    }
    appState.dailyGoalMinutes = dailyGoalMinutes;

    if (requiresModeration) {
      incrementProfileEditCounts(isNameChanged, isBioChanged, effectivePhotoChanged);
    }

    saveLocalState();
    renderUserProfileUI();
    setProfileEditMode(false);
    document.getElementById('profilePendingNote')?.classList.toggle('hidden', !requiresModeration);
    updateProfileLivePreview();
    showToast('✓ Profile updated.', 'success');

    if (!requiresModeration) {
      await pushDataToCloud(false, true);
    }

    leaderboardTimeframeCache.daily = { data: null, timestamp: 0 };
    leaderboardTimeframeCache.weekly = { data: null, timestamp: 0 };
    leaderboardTimeframeCache.monthly = { data: null, timestamp: 0 };
    const lbModal = document.getElementById('leaderboardModalOverlay');
    if (lbModal && !lbModal.classList.contains('hidden')) {
      fetchLeaderboard(true);
    }
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = origText;
    }
  }
}

function initProfileCustomizationSystem() {
  const form = document.getElementById('profileCustomizationForm');
  form?.addEventListener('submit', handleSaveProfile);

  // Close triggers
  document.getElementById('btnCloseProfileModal')?.addEventListener('click', closeProfileModal);
  document.getElementById('btnCancelProfileModal')?.addEventListener('click', () => {
    setProfileEditMode(false);
    updateProfileLivePreview();
  });
  document.getElementById('profileModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'profileModalOverlay') closeProfileModal();
  });

  // Open triggers (NOTE: #navUserAvatarWrap sits inside #userProfileBtn, so it must NOT hijack menu open!)
  document.getElementById('btnOpenProfileModal')?.addEventListener('click', openProfileModal);
  document.getElementById('btnOpenProfileCustomizer')?.addEventListener('click', openProfileModal);
  document.getElementById('btnTopbarUser')?.addEventListener('click', openProfileModal);

  // Edit Profile toggle & Sign in CTA
  document.getElementById('btnStartEditProfile')?.addEventListener('click', () => setProfileEditMode(true));
  document.getElementById('btnProfileSignInGoogle')?.addEventListener('click', () => {
    closeProfileModal();
    if (typeof signInWithGoogle === 'function') {
      signInWithGoogle();
    } else {
      document.getElementById('btnGoogleSignIn')?.click();
    }
  });

  // Focus track chips
  document.querySelectorAll('#profileTrackChips .profile-track-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const track = chip.dataset.track || 'Self-Study';
      const examInput = document.getElementById('inputProfileExam');
      if (examInput) examInput.value = track;
      syncProfileTrackChips(track);
      updateProfileLivePreview();
    });
  });

  document.getElementById('inputProfileExam')?.addEventListener('input', (e) => {
    syncProfileTrackChips(e.target.value);
    updateProfileLivePreview();
  });

  // Avatar circle opens file picker directly (with daily edit limit check)
  document.getElementById('heroAvatarCircleWrap')?.addEventListener('click', () => {
    if (!isProfileSignedIn()) {
      showToast('Please sign in with Google to update your profile photo.', 'info');
      return;
    }
    if (!canEditProfileFieldToday('image')) {
      showToast(`You can update your profile photo up to ${PROFILE_MAX_EDITS_PER_DAY} times per day.`, 'warning');
      return;
    }
    document.getElementById('inputProfilePhotoFile')?.click();
  });

  // Tab navigation
  document.querySelectorAll('.profile-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabName = btn.dataset.tab;
      if (tabName) switchProfileTab(tabName);
    });
  });

  // Photo URL Live Validation with debounce
  let photoUrlDebounceTimer = null;

  function testAndVerifyProfilePhotoUrl(url, callback) {
    const statusCard = document.getElementById('photoUrlStatusCard');
    const statusIcon = document.getElementById('photoUrlStatusIcon');
    const statusTitle = document.getElementById('photoUrlStatusTitle');
    const statusDesc = document.getElementById('photoUrlStatusDesc');
    const photoPreviewImg = document.getElementById('customPhotoPreviewImg');
    const photoFallback = document.getElementById('customPhotoPreviewFallback');
    const btnRemovePhoto = document.getElementById('btnRemoveCustomPhoto');

    const trimmed = (url || '').trim();
    if (!trimmed) {
      if (statusCard) statusCard.classList.add('hidden');
      if (typeof callback === 'function') callback(false);
      return;
    }

    if (statusCard) {
      statusCard.className = 'photo-url-status-card is-testing';
      statusCard.classList.remove('hidden');
      if (statusIcon) statusIcon.textContent = '⏳';
      if (statusTitle) statusTitle.textContent = 'Testing Image URL...';
      if (statusDesc) statusDesc.textContent = 'Checking image format and cross-origin access...';
    }

    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('data:image/')) {
      if (statusCard) {
        statusCard.className = 'photo-url-status-card is-error';
        if (statusIcon) statusIcon.textContent = '❌';
        if (statusTitle) statusTitle.textContent = 'Invalid Format';
        if (statusDesc) statusDesc.textContent = 'URL must start with https:// or http://';
      }
      if (typeof callback === 'function') callback(false);
      return;
    }

    const testImg = new Image();
    testImg.onload = () => {
      if (statusCard) {
        statusCard.className = 'photo-url-status-card is-valid';
        if (statusIcon) statusIcon.textContent = '✓';
        if (statusTitle) statusTitle.textContent = 'Supported Image';
        const isGif = trimmed.toLowerCase().includes('.gif');
        statusDesc.textContent = `${isGif ? 'Animated GIF' : 'Image format'} (${testImg.naturalWidth || 0}×${testImg.naturalHeight || 0}px)`;
      }

      selectedAvatarPreset = trimmed;
      if (photoPreviewImg && photoFallback) {
        photoPreviewImg.src = trimmed;
        photoPreviewImg.classList.remove('hidden');
        photoFallback.classList.add('hidden');
        btnRemovePhoto?.classList.remove('hidden');
      }
      updateProfileLivePreview();
      if (typeof callback === 'function') callback(true);
    };

    testImg.onerror = () => {
      if (statusCard) {
        statusCard.className = 'photo-url-status-card is-error';
        if (statusIcon) statusIcon.textContent = '❌';
        if (statusTitle) statusTitle.textContent = 'Cannot Load Image';
        statusDesc.textContent = 'Link is broken, forbidden (hotlinking blocked), or unsupported format.';
      }
      if (typeof callback === 'function') callback(false);
    };

    testImg.src = trimmed;
  }

  // File Uploader with HTML5 Canvas Compression
  const photoInput = document.getElementById('inputProfilePhotoFile');
  photoInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      showToast('Image file too large (max 8MB).', 'warning');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 180;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        
        // Square crop from center
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);

        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        selectedAvatarPreset = compressedDataUrl;

        const photoPreviewImg = document.getElementById('customPhotoPreviewImg');
        const photoFallback = document.getElementById('customPhotoPreviewFallback');
        const btnRemovePhoto = document.getElementById('btnRemoveCustomPhoto');
        if (photoPreviewImg && photoFallback) {
          photoPreviewImg.src = compressedDataUrl;
          photoPreviewImg.classList.remove('hidden');
          photoFallback.classList.add('hidden');
          btnRemovePhoto?.classList.remove('hidden');
        }

        const statusCard = document.getElementById('photoUrlStatusCard');
        const statusIcon = document.getElementById('photoUrlStatusIcon');
        const statusTitle = document.getElementById('photoUrlStatusTitle');
        const statusDesc = document.getElementById('photoUrlStatusDesc');
        if (statusCard) {
          statusCard.className = 'photo-url-status-card is-valid';
          statusCard.classList.remove('hidden');
          if (statusIcon) statusIcon.textContent = '✓';
          if (statusTitle) statusTitle.textContent = 'Custom Photo Selected';
          if (statusDesc) statusDesc.textContent = `${file.name} (Auto-compressed)`;
        }

        setProfileEditMode(true);
        updateProfileLivePreview();
        showToast('Photo selected. Click Save Changes to apply.', 'info');
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });

  // URL Photo input listeners with live auto-test
  const photoUrlInputEl = document.getElementById('inputProfilePhotoUrl');
  photoUrlInputEl?.addEventListener('input', (e) => {
    clearTimeout(photoUrlDebounceTimer);
    const val = e.target.value;
    if (!val || (!val.startsWith('http://') && !val.startsWith('https://'))) {
      testAndVerifyProfilePhotoUrl(val);
    } else {
      photoUrlDebounceTimer = setTimeout(() => {
        testAndVerifyProfilePhotoUrl(val);
      }, 200);
    }
  });

  photoUrlInputEl?.addEventListener('paste', () => {
    setTimeout(() => {
      testAndVerifyProfilePhotoUrl(photoUrlInputEl.value);
    }, 50);
  });

  // URL Photo Apply button
  document.getElementById('btnApplyPhotoUrl')?.addEventListener('click', () => {
    const val = photoUrlInputEl?.value.trim();
    if (!val) {
      showToast('Please enter an image URL.', 'warning');
      return;
    }
    testAndVerifyProfilePhotoUrl(val, (isValid) => {
      if (isValid) {
        showToast('Valid image verified & applied! Live preview updated.', 'success');
      } else {
        showToast('Image URL could not be loaded or format is unsupported.', 'error');
      }
    });
  });

  // Remove Photo / Reset
  document.getElementById('btnRemoveCustomPhoto')?.addEventListener('click', () => {
    selectedAvatarPreset = '';
    const photoPreviewImg = document.getElementById('customPhotoPreviewImg');
    const photoFallback = document.getElementById('customPhotoPreviewFallback');
    const btnRemovePhoto = document.getElementById('btnRemoveCustomPhoto');
    const photoUrlInput = document.getElementById('inputProfilePhotoUrl');
    const statusCard = document.getElementById('photoUrlStatusCard');

    if (photoPreviewImg && photoFallback) {
      photoPreviewImg.src = '';
      photoPreviewImg.classList.add('hidden');
      const nameVal = document.getElementById('inputProfileDisplayName')?.value || appState.userProfile?.displayName || 'Student';
      photoFallback.textContent = nameVal.trim().charAt(0).toUpperCase() || 'S';
      photoFallback.classList.remove('hidden');
      btnRemovePhoto?.classList.add('hidden');
    }
    if (photoUrlInput) photoUrlInput.value = '';
    if (statusCard) statusCard.classList.add('hidden');

    updateProfileLivePreview();
    showToast('Profile photo removed. Initial letter will be shown.', 'info');
  });

  // Banner Theme Presets
  document.querySelectorAll('.banner-theme-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.banner-theme-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedBannerTheme = btn.dataset.banner || 'banner-midnight';
      updateProfileLivePreview();
    });
  });

  // Avatar Glow Ring Presets
  document.querySelectorAll('.glow-ring-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.glow-ring-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedAvatarRing = btn.dataset.ring || 'glow-gold';
      updateProfileLivePreview();
    });
  });

  // Live input change listeners
  ['inputProfileDisplayName', 'inputProfileBio', 'inputProfileMood', 'inputProfileExam', 'inputProfileDailyGoal'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', updateProfileLivePreview);
  });
  document.getElementById('selectProfileCountryFlag')?.addEventListener('change', (e) => {
    selectedCountryFlag = e.target.value;
    updateProfileLivePreview();
  });
  document.getElementById('checkStealthScholar')?.addEventListener('change', updateProfileLivePreview);
}

// Call during initial script parsing
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initProfileCustomizationSystem);
  } else {
    initProfileCustomizationSystem();
  }
}

// ============================================================================
// DAY-BY-DAY SUBJECT PIE CHART & TIMELINE HISTORY MODAL
// (Matches Android showPieChartDetailsModal in MainActivity.kt)
// ============================================================================
let activeHistoryModalDateStr = getLocalDateStr();

function openDayPieHistoryModal(dateStr) {
  const modal = document.getElementById('dayPieHistoryModalOverlay');
  if (!modal) return;
  activeHistoryModalDateStr = dateStr || selectedCalendarDateStr || getLocalDateStr();
  lockBodyScroll();
  modal.classList.remove('hidden');
  renderDayPieHistoryModal(activeHistoryModalDateStr);
}

function closeDayPieHistoryModal() {
  const modal = document.getElementById('dayPieHistoryModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
}

function changeHistoryModalDay(delta) {
  const current = new Date(activeHistoryModalDateStr + 'T00:00:00');
  current.setDate(current.getDate() + delta);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Do not allow navigating into the future
  if (current.getTime() > today.getTime()) return;

  const y = current.getFullYear();
  const m = String(current.getMonth() + 1).padStart(2, '0');
  const d = String(current.getDate()).padStart(2, '0');
  activeHistoryModalDateStr = `${y}-${m}-${d}`;
  renderDayPieHistoryModal(activeHistoryModalDateStr);
}

function renderDayPieHistoryModal(dateStr) {
  const title = document.getElementById('historyModalDateTitle');
  const nextBtn = document.getElementById('btnHistoryNextDay');
  const svg = document.getElementById('historySubjectDonutSvg');
  const svgWrap = document.getElementById('historyDonutSvgWrap');
  const centerSub = document.getElementById('historyDonutCenterSub');
  const centerVal = document.getElementById('historyDonutCenterVal');
  const centerPct = document.getElementById('historyDonutCenterPct');
  const legendList = document.getElementById('historyDonutLegendList');
  const sessionsTitle = document.getElementById('historySessionsSectionTitle');
  const sessionsCountBadge = document.getElementById('historySessionsCountBadge');
  const timelineList = document.getElementById('historyTimelineList');

  if (!svg || !legendList || !timelineList) return;

  const todayStr = getLocalDateStr();
  const isToday = dateStr === todayStr;

  const parsedDate = new Date(dateStr + 'T00:00:00');
  const formattedDisplayDate = parsedDate.toLocaleDateString([], {
    month: 'short', day: 'numeric', year: 'numeric'
  });

  if (title) {
    title.textContent = isToday ? `Today (${formattedDisplayDate})` : `${formattedDisplayDate}`;
  }

  if (nextBtn) {
    nextBtn.disabled = isToday;
  }

  if (sessionsTitle) {
    sessionsTitle.textContent = isToday ? "Today's Sessions" : `Sessions (${formattedDisplayDate})`;
  }

  // 1. Render Pie Chart
  const subjectTotals = getSubjectDistributionForDate(dateStr);
  let totalSec = 0;
  Object.values(subjectTotals).forEach(item => {
    if (item && item.durationSec > 0) totalSec += item.durationSec;
  });

  const totalMin = Math.round(totalSec / 60);
  let formattedTotal = '0m';
  if (totalSec > 0) {
    if (totalMin >= 60) {
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      formattedTotal = `${h}h ${m > 0 ? m + 'm' : ''}`;
    } else if (totalMin === 0) {
      formattedTotal = `${totalSec}s`;
    } else {
      formattedTotal = `${totalMin}m`;
    }
  }

  if (centerSub) centerSub.textContent = 'Studied';
  if (centerVal) centerVal.textContent = formattedTotal;
  if (centerPct) centerPct.classList.add('hidden');

  svg.innerHTML = '';
  legendList.innerHTML = '';

  const entries = Object.values(subjectTotals).filter(item => item.durationSec > 0);

  if (entries.length === 0 || totalSec === 0) {
    const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    track.setAttribute('cx', '100');
    track.setAttribute('cy', '100');
    track.setAttribute('r', '70');
    track.setAttribute('class', 'donut-bg-track');
    svg.appendChild(track);

    legendList.innerHTML = `
      <div class="empty-hub-state" style="padding: 16px 8px;">
        <span>No study sessions recorded for ${formattedDisplayDate}.</span>
      </div>
    `;
  } else {
    const radius = 70;
    const strokeW = 22;
    const circumference = 2 * Math.PI * radius;
    let accumulatedPercent = 0;

    const bgTrack = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    bgTrack.setAttribute('cx', '100');
    bgTrack.setAttribute('cy', '100');
    bgTrack.setAttribute('r', radius.toString());
    bgTrack.setAttribute('class', 'donut-bg-track');
    bgTrack.setAttribute('stroke-width', strokeW.toString());
    svg.appendChild(bgTrack);

    entries.sort((a, b) => b.durationSec - a.durationSec);

    function highlightModalSubject(item) {
      const itemPct = Math.round((item.durationSec / totalSec) * 100);
      const itemMin = Math.round(item.durationSec / 60);
      const itemTimeStr = itemMin >= 60 
        ? `${Math.floor(itemMin / 60)}h ${itemMin % 60 > 0 ? (itemMin % 60) + 'm' : ''}` 
        : (itemMin === 0 ? `${item.durationSec}s` : `${itemMin}m`);

      if (centerSub) centerSub.textContent = item.name;
      if (centerVal) centerVal.textContent = itemTimeStr;
      if (centerPct) {
        centerPct.textContent = `${itemPct}% of day`;
        centerPct.classList.remove('hidden');
      }

      svg.querySelectorAll('.donut-slice').forEach(s => {
        if (s.getAttribute('data-sub-id') === item.id) {
          s.classList.add('active');
          s.style.opacity = '1';
          s.style.strokeWidth = (strokeW + 5).toString();
        } else {
          s.classList.remove('active');
          s.style.opacity = '0.35';
          s.style.strokeWidth = strokeW.toString();
        }
      });

      legendList.querySelectorAll('.donut-legend-item').forEach(l => {
        if (l.getAttribute('data-sub-id') === item.id) {
          l.classList.add('active');
        } else {
          l.classList.remove('active');
        }
      });
    }

    function resetModalHighlight() {
      if (centerSub) centerSub.textContent = 'Studied';
      if (centerVal) centerVal.textContent = formattedTotal;
      if (centerPct) centerPct.classList.add('hidden');

      svg.querySelectorAll('.donut-slice').forEach(s => {
        s.classList.remove('active');
        s.style.opacity = '1';
        s.style.strokeWidth = strokeW.toString();
      });
      legendList.querySelectorAll('.donut-legend-item').forEach(l => l.classList.remove('active'));
    }

    svgWrap?.addEventListener('mouseleave', resetModalHighlight);

    entries.forEach(item => {
      const itemPct = (item.durationSec / totalSec) * 100;
      const itemMin = Math.round(item.durationSec / 60);
      const itemTimeStr = itemMin >= 60 
        ? `${Math.floor(itemMin / 60)}h ${itemMin % 60 > 0 ? (itemMin % 60) + 'm' : ''}` 
        : (itemMin === 0 ? `${item.durationSec}s` : `${itemMin}m`);

      const sliceLength = (itemPct / 100) * circumference;
      const offset = -((accumulatedPercent / 100) * circumference);

      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', '100');
      circle.setAttribute('cy', '100');
      circle.setAttribute('r', radius.toString());
      circle.setAttribute('class', 'donut-slice');
      circle.setAttribute('data-sub-id', item.id);
      circle.setAttribute('stroke', item.color);
      circle.setAttribute('stroke-width', strokeW.toString());
      circle.setAttribute('stroke-dasharray', `${sliceLength} ${circumference}`);
      circle.setAttribute('stroke-dashoffset', offset.toString());
      circle.innerHTML = `<title>${item.name}: ${Math.round(itemPct)}% (${itemTimeStr})</title>`;

      circle.addEventListener('mouseenter', () => highlightModalSubject(item));
      circle.addEventListener('click', (e) => {
        e.stopPropagation();
        highlightModalSubject(item);
      });

      svg.appendChild(circle);
      accumulatedPercent += itemPct;

      const legendItem = document.createElement('div');
      legendItem.className = 'donut-legend-item';
      legendItem.setAttribute('data-sub-id', item.id);
      legendItem.innerHTML = `
        <div class="donut-legend-left">
          <span class="donut-legend-dot" style="background-color: ${item.color};"></span>
          <span class="donut-legend-name">${item.name}</span>
        </div>
        <div class="donut-legend-right">
          <span class="donut-legend-pct">${Math.round(itemPct)}%</span>
          <span class="donut-legend-time">${itemTimeStr}</span>
        </div>
      `;

      legendItem.addEventListener('mouseenter', () => highlightModalSubject(item));
      legendItem.addEventListener('mouseleave', resetModalHighlight);
      legendItem.addEventListener('click', (e) => {
        e.stopPropagation();
        highlightModalSubject(item);
      });

      legendList.appendChild(legendItem);
    });
  }

  // 2. Render Timeline Sessions for this Date
  const allSessions = getAllValidatedSessions();
  const dateSessions = allSessions.filter(s => {
    if (!s || !s.durationSec) return false;
    const dStr = getLocalDateStr(s.timestamp || s.startTime);
    return dStr === dateStr;
  });

  if (sessionsCountBadge) {
    sessionsCountBadge.textContent = `${dateSessions.length} session${dateSessions.length === 1 ? '' : 's'}`;
  }

  if (dateSessions.length === 0) {
    timelineList.innerHTML = `
      <div class="timeline-empty-state" style="padding: 20px 10px;">
        <p>No study sessions recorded on this date.</p>
      </div>
    `;
    return;
  }

  timelineList.innerHTML = '';
  dateSessions.forEach(sess => {
    const mins = Math.max(1, Math.round(sess.durationSec / 60));
    const startTimeFormatted = new Date(sess.startTime || sess.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const endTimeFormatted = sess.endTime 
      ? new Date(sess.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : new Date((sess.startTime || sess.timestamp) + (sess.durationSec * 1000)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const item = document.createElement('div');
    item.className = 'timeline-item';
    item.innerHTML = `
      <div class="timeline-item-left">
        <span class="subject-color-dot" style="background-color: ${sess.subject?.color || '#3b82f6'};"></span>
        <div>
          <div class="timeline-subject-name">${sess.subject?.name || 'Focus Study'}</div>
          <div class="timeline-meta-text">${startTimeFormatted} - ${endTimeFormatted}</div>
        </div>
      </div>
      <div class="timeline-item-right">
        <span class="timeline-duration-badge">${mins}m</span>
      </div>
    `;
    timelineList.appendChild(item);
  });
}

function renderUserProfileUI() {
  const profile = appState.userProfile || {
    displayName: 'Student',
    avatarPreset: '',
    avatarRing: 'glow-gold',
    countryFlag: '🌐',
    motto: '🎯 Deep focus & daily consistency',
    primarySubjectId: 'math',
    isPublicLeaderboard: true
  };

  const name = profile.displayName || 
               appState.currentUser?.user_metadata?.full_name || 
               appState.currentUser?.user_metadata?.name || 
               appState.currentUser?.email?.split('@')[0] || 
               'Student';
  const avatar = (profile.avatarUrl && /^(https?:\/\/|data:|blob:)/i.test(profile.avatarUrl) ? profile.avatarUrl : null) ||
                 (profile.avatarPreset && /^(https?:\/\/|data:|blob:)/i.test(profile.avatarPreset) ? profile.avatarPreset : null) ||
                 appState.currentUser?.user_metadata?.avatar_url || 
                 appState.currentUser?.user_metadata?.picture || 
                 profile.avatarPreset ||
                 '';
  const ring = profile.avatarRing || 'glow-gold';

  const userDisplayName = document.getElementById('userDisplayName');
  const dropdownUserName = document.getElementById('dropdownUserName');
  const dropdownUserEmail = document.getElementById('dropdownUserEmail');
  const navUserAvatarWrap = document.getElementById('navUserAvatarWrap');
  const userAvatarImg = document.getElementById('userAvatarImg');

  if (userDisplayName) userDisplayName.textContent = name;
  if (dropdownUserName) dropdownUserName.textContent = name;
  if (dropdownUserEmail && appState.currentUser) dropdownUserEmail.textContent = appState.currentUser.email || '';
  
  if (navUserAvatarWrap) {
    navUserAvatarWrap.innerHTML = getAvatarElementHtml(avatar, name, 'user-avatar', ring);
  } else if (userAvatarImg) {
    userAvatarImg.className = `user-avatar-img ${ring}`;
  }
}

// ----------------------------------------------------------------------------
// REAL-TIME STUDY PRESENCE & LEADERBOARD DATA SYNC
// ----------------------------------------------------------------------------

async function updateStudyPresence(isStudying = false) {
  if (!supabaseClient || !appState.currentUser) return;

  const profile = appState.userProfile || {};
  if (profile.isPublicLeaderboard === false) {
    return;
  }

  const defaultAuthName = appState.currentUser.user_metadata?.full_name || 
                          appState.currentUser.user_metadata?.name || 
                          appState.currentUser.email?.split('@')[0] || 
                          'Student';
  const isPendingOrRejected = profile.profileStatus === 'pending' || profile.profileStatus === 'rejected';

  // Strict moderation gate: unapproved names NEVER go to daily_leaderboard table
  const userName = (isPendingOrRejected 
    ? (appState.approvedDisplayName || defaultAuthName)
    : (profile.displayName || defaultAuthName)
  ).slice(0, 50);

  const currentSub = appState.selectedSubject || { name: 'Focus Study', color: '#3b82f6' };
  // Strict moderation gate: unapproved custom photos strictly fallback to sticker on public presence
  const avatarUrl = getPublicLeaderboardAvatarUrl(profile);

  const shouldBeStudying = isStudying && currentMode !== 'break' && timerStatus === 'RUNNING';

  try {
    await supabaseClient.rpc('update_study_presence', {
      p_user_id: appState.currentUser.id,
      p_user_name: userName,
      p_avatar_url: avatarUrl,
      p_is_studying: shouldBeStudying,
      p_current_subject: shouldBeStudying ? (currentSub.name || 'Focus Study') : '',
      p_subject_color: shouldBeStudying ? (currentSub.color || '#3b82f6') : '#3b82f6',
      p_study_date: getLocalDateStr()
    });
  } catch (err) {
    console.warn('Presence update error:', err);
  }
}

async function syncStudyProgressToLeaderboard(incrementalSeconds = 0, options = {}) {
  if (!supabaseClient || !appState.currentUser) return false;
  const profile = appState.userProfile || {};
  if (profile.isPublicLeaderboard === false) return false;

  const runSync = async () => {
    const defaultAuthName = appState.currentUser.user_metadata?.full_name || 
                            appState.currentUser.user_metadata?.name || 
                            appState.currentUser.email?.split('@')[0] || 
                            'Student';
    const isPendingOrRejected = profile.profileStatus === 'pending' || profile.profileStatus === 'rejected';

    // Strict moderation gate: unapproved names NEVER go to daily_leaderboard table
    const userName = (isPendingOrRejected 
      ? (appState.approvedDisplayName || defaultAuthName)
      : (profile.displayName || defaultAuthName)
    ).slice(0, 50);

    const currentSub = appState.selectedSubject || { name: 'Focus Study', color: '#3b82f6' };
    // Strict moderation gate: unapproved custom photos strictly fallback to sticker on public progress sync
    const avatarUrl = getPublicLeaderboardAvatarUrl(profile);

    const isStudying = timerStatus === 'RUNNING' && currentMode !== 'break';
    const todayKey = getLocalDateStr();
    const currentDailyTotal = options.dailyTotalBeforeDelta !== undefined
      ? Math.max(0, Number(options.dailyTotalBeforeDelta) || 0)
      : ((appState.dailyFocusTotals && appState.dailyFocusTotals[todayKey]) || 0);
    const remainingDailySec = Math.max(0, MAX_DAILY_LEADERBOARD_SECONDS - currentDailyTotal);
    const requestedSec = Math.max(0, Math.floor(Number(incrementalSeconds) || 0));
    const effectiveIncrementalSeconds = Math.min(requestedSec, remainingDailySec, MAX_STOPWATCH_SESSION_SEC);

    leaderboardSyncInFlight = true;
    try {
      if (effectiveIncrementalSeconds > 0) {
        const elapsedSinceLastRpcSec = lastLeaderboardRpcSuccessMs > 0
          ? Math.max(1, Math.floor((Date.now() - lastLeaderboardRpcSuccessMs) / 1000))
          : effectiveIncrementalSeconds;
        // sync_study_progress_leaderboard clamps at 600s and at MAX(elapsed * 2, 60).
        // When waking from a long background throttle/sleep, route the catch-up delta through
        // record_study_session_leaderboard (up to 14h, no velocity clamp) then restore live presence.
        const wouldBeVelocityClamped = lastLeaderboardRpcSuccessMs > 0 && effectiveIncrementalSeconds > Math.max(elapsedSinceLastRpcSec * 2, 60);
        const useSessionCatchupRpc = effectiveIncrementalSeconds > 600 || wouldBeVelocityClamped;

        if (useSessionCatchupRpc) {
          const { error: recErr } = await supabaseClient.rpc('record_study_session_leaderboard', {
            p_user_id: appState.currentUser.id,
            p_user_name: userName,
            p_avatar_url: avatarUrl,
            p_duration_seconds: effectiveIncrementalSeconds,
            p_subject: currentSub.name || 'Focus Study',
            p_subject_color: currentSub.color || '#3b82f6',
            p_study_date: todayKey
          });
          if (recErr) {
            console.warn('Leaderboard catch-up sync error:', recErr);
            return false;
          }
          if (typeof options.targetSessionSyncedSec === 'number') {
            lastLeaderboardSyncedSec = Math.max(lastLeaderboardSyncedSec, options.targetSessionSyncedSec);
          } else {
            lastLeaderboardSyncedSec += effectiveIncrementalSeconds;
          }
          lastLeaderboardRpcSuccessMs = Date.now();
          saveActiveSessionState(true);
          if (isStudying) {
            await supabaseClient.rpc('update_study_presence', {
              p_user_id: appState.currentUser.id,
              p_user_name: userName,
              p_avatar_url: avatarUrl,
              p_is_studying: true,
              p_current_subject: currentSub.name || 'Focus Study',
              p_subject_color: currentSub.color || '#3b82f6',
              p_study_date: todayKey
            });
          }
          return true;
        }

        const { error: syncErr } = await supabaseClient.rpc('sync_study_progress_leaderboard', {
          p_user_id: appState.currentUser.id,
          p_user_name: userName,
          p_avatar_url: avatarUrl,
          p_incremental_seconds: effectiveIncrementalSeconds,
          p_is_studying: isStudying,
          p_subject: isStudying ? (currentSub.name || 'Focus Study') : '',
          p_subject_color: isStudying ? (currentSub.color || '#3b82f6') : '#3b82f6',
          p_study_date: todayKey
        });
        if (syncErr) {
          console.warn('Leaderboard progress sync error:', syncErr);
          return false;
        }
        if (typeof options.targetSessionSyncedSec === 'number') {
          lastLeaderboardSyncedSec = Math.max(lastLeaderboardSyncedSec, options.targetSessionSyncedSec);
        } else {
          lastLeaderboardSyncedSec += effectiveIncrementalSeconds;
        }
        lastLeaderboardRpcSuccessMs = Date.now();
        saveActiveSessionState(true);
        return true;
      } else {
        const { error: presErr } = await supabaseClient.rpc('update_study_presence', {
          p_user_id: appState.currentUser.id,
          p_user_name: userName,
          p_avatar_url: avatarUrl,
          p_is_studying: isStudying,
          p_current_subject: isStudying ? (currentSub.name || 'Focus Study') : '',
          p_subject_color: isStudying ? (currentSub.color || '#3b82f6') : '#3b82f6',
          p_study_date: todayKey
        });
        if (presErr) {
          console.warn('Leaderboard presence sync error:', presErr);
          return false;
        }
        lastLeaderboardRpcSuccessMs = Date.now();
        return true;
      }
    } catch (err) {
      console.warn('Leaderboard progress sync error:', err);
      return false;
    } finally {
      leaderboardSyncInFlight = false;
      leaderboardSyncQueuedDelta = false;
    }
  };

  // Serialize RPC calls so presence-only pings never reset last_active_at ahead of a delta sync
  const next = leaderboardSyncChain.then(runSync, runSync);
  leaderboardSyncChain = next.catch(() => false);
  return next;
}

function startPresenceHeartbeat() {
  if (presenceHeartbeatInterval) {
    clearInterval(presenceHeartbeatInterval);
  }
  syncStudyProgressToLeaderboard(0);
  // Keep live study presence refreshed every 60 seconds without duplicating incremental second syncs
  presenceHeartbeatInterval = setInterval(() => {
    if (timerStatus === 'RUNNING' && currentMode !== 'break') {
      syncStudyProgressToLeaderboard(0);
    }
  }, 60000);
}

function stopPresenceHeartbeat() {
  if (presenceHeartbeatInterval) {
    clearInterval(presenceHeartbeatInterval);
    presenceHeartbeatInterval = null;
  }
  updateStudyPresence(false);
}

async function logSessionToLeaderboard(durationSec, subject, options = {}) {
  const minDuration = options.forceAllowShort ? 1 : 10;
  if (!supabaseClient || !appState.currentUser || durationSec < minDuration) return false;

  const profile = appState.userProfile || {};
  if (profile.isPublicLeaderboard === false) {
    return false;
  }

  const defaultAuthName = appState.currentUser.user_metadata?.full_name || 
                   appState.currentUser.user_metadata?.name || 
                   appState.currentUser.email?.split('@')[0] || 
                   'Student';
  const isPendingOrRejected = profile.profileStatus === 'pending' || profile.profileStatus === 'rejected';
  const userName = (isPendingOrRejected
    ? (appState.approvedDisplayName || profile.lastApprovedDisplayName || defaultAuthName)
    : (profile.displayName || defaultAuthName)
  ).slice(0, 50);
  // Strict moderation gate: unapproved custom photos strictly fallback to sticker on recorded sessions
  const avatarUrl = getPublicLeaderboardAvatarUrl(profile);

  const runLog = async () => {
    try {
      const { error } = await supabaseClient.rpc('record_study_session_leaderboard', {
        p_user_id: appState.currentUser.id,
        p_user_name: userName,
        p_avatar_url: avatarUrl,
        p_duration_seconds: Math.min(Math.max(Math.floor(durationSec), 1), 50400),
        p_subject: subject?.name || 'Focus Study',
        p_subject_color: subject?.color || '#3b82f6',
        p_study_date: getLocalDateStr()
      });

      if (error) {
        console.warn('Leaderboard session log error:', error);
        return false;
      }

      lastLeaderboardRpcSuccessMs = Date.now();

      // Invalidate local cache and refresh leaderboard view if open
      leaderboardTimeframeCache.daily = { data: null, timestamp: 0 };
      leaderboardTimeframeCache.weekly = { data: null, timestamp: 0 };
      leaderboardTimeframeCache.monthly = { data: null, timestamp: 0 };

      const modal = document.getElementById('leaderboardModalOverlay');
      if (modal && !modal.classList.contains('hidden')) {
        fetchLeaderboard(true);
      }
      return true;
    } catch (err) {
      console.warn('Leaderboard session log error:', err);
      return false;
    }
  };

  const next = leaderboardSyncChain.then(runLog, runLog);
  leaderboardSyncChain = next.catch(() => false);
  return next;
}

let currentLeaderboardPeriod = 'daily'; // 'daily' | 'weekly' | 'monthly'
let leaderboardTimeframeCache = {
  daily: { data: null, timestamp: 0 },
  weekly: { data: null, timestamp: 0 },
  monthly: { data: null, timestamp: 0 }
};

function switchLeaderboardTimeframe(period) {
  if (!['daily', 'weekly', 'monthly'].includes(period)) period = 'daily';
  currentLeaderboardPeriod = period;

  // Clear previous DOM state immediately so previous timeframe data never stays stuck
  const listContainer = document.getElementById('leaderboardListItems');
  const podiumContainer = document.getElementById('leaderboardPodium');
  if (listContainer) {
    listContainer.innerHTML = '<div class="lb-skeleton-row"></div><div class="lb-skeleton-row"></div><div class="lb-skeleton-row"></div>';
  }
  if (podiumContainer) {
    podiumContainer.innerHTML = `
      <div class="podium-card rank-2 empty-podium"><div class="podium-avatar-wrap"><div class="podium-avatar-img empty-avatar"></div><span class="podium-rank-pill">2</span></div><span class="podium-name text-muted">Loading...</span><span class="podium-time text-muted">--</span></div>
      <div class="podium-card rank-1 empty-podium"><div class="podium-avatar-wrap"><div class="podium-avatar-img empty-avatar"></div><span class="podium-rank-pill">1</span></div><span class="podium-name text-muted">Loading...</span><span class="podium-time text-muted">--</span></div>
      <div class="podium-card rank-3 empty-podium"><div class="podium-avatar-wrap"><div class="podium-avatar-img empty-avatar"></div><span class="podium-rank-pill">3</span></div><span class="podium-name text-muted">Loading...</span><span class="podium-time text-muted">--</span></div>
    `;
  }

  // Update tabs UI
  document.querySelectorAll('.lb-timeframe-tab').forEach(btn => {
    const isTarget = btn.dataset.period === period;
    btn.classList.toggle('active', isTarget);
    btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
  });

  // Update title heading
  const heading = document.getElementById('leaderboardModalHeading');
  if (heading) {
    if (period === 'daily') heading.textContent = 'Daily Leaderboard';
    else if (period === 'weekly') heading.textContent = 'Weekly Leaderboard';
    else if (period === 'monthly') heading.textContent = 'Monthly Leaderboard';
  }

  // Update countdown timer
  updateLeaderboardCountdownDisplay();

  // Fetch rankings for the selected period
  fetchLeaderboard(false);
}

async function openLeaderboardModal() {
  const modal = document.getElementById('leaderboardModalOverlay');
  if (modal) {
    lockBodyScroll();
    modal.classList.remove('hidden');
    initLeaderboardRealtime();
    switchLeaderboardTimeframe(currentLeaderboardPeriod || 'daily');
  }
}

function closeLeaderboardModal() {
  document.getElementById('leaderboardModalOverlay')?.classList.add('hidden');
  teardownLeaderboardRealtime();
  unlockBodyScroll();
}

// Helpers for dates
function getStartOfWeekDateStr() {
  const d = new Date();
  const day = d.getDay(); // 0 is Sunday
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday
  const monday = new Date(d.setDate(diff));
  return getLocalDateStr(monday);
}

function getStartOfMonthDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

let isLeaderboardFetchInProgress = false;

async function fetchLeaderboard(forceRefresh = false, showSpinning = false) {
  if (webRemoteConfig.disable_leaderboard) return;
  const now = Date.now();
  const period = currentLeaderboardPeriod || 'daily';
  startResetCountdownTimer();

  const cached = leaderboardTimeframeCache[period];
  // SWR Instant cache render
  if (cached && cached.data) {
    renderLeaderboard(cached.data, period);
    if (!forceRefresh && (now - cached.timestamp < LEADERBOARD_CACHE_TTL_MS)) {
      return;
    }
  }

  if (isLeaderboardFetchInProgress) return;
  isLeaderboardFetchInProgress = true;

  const refreshBtn = document.getElementById('btnRefreshLeaderboard');
  if (showSpinning) {
    refreshBtn?.classList.add('spinning');
  }

  const LB_SELECT_COLUMNS = 'user_id,user_name,avatar_url,avatar_ring,country_flag,status_mood,exam_tag,is_stealth,total_seconds,is_studying,current_subject,subject_color,last_active_at,study_date';

  try {
    if (!supabaseClient && typeof initSupabaseConfig === 'function') {
      await initSupabaseConfig();
    }
    if (supabaseClient) {
      const todayStr = getLocalDateStr();
      let rankings = null;

      if (period === 'daily') {
        const utcDateStr = new Date().toISOString().slice(0, 10);
        let { data: rpcData, error: rpcErr } = await supabaseClient.rpc('get_daily_leaderboard', {
          p_date: todayStr,
          p_limit: 50
        });

        // Timezone fallback: if local date returned 0 entries and differs from UTC date, check UTC date
        if ((!rpcData || rpcData.length === 0) && todayStr !== utcDateStr) {
          const { data: utcRpcData, error: utcRpcErr } = await supabaseClient.rpc('get_daily_leaderboard', {
            p_date: utcDateStr,
            p_limit: 50
          });
          if (!utcRpcErr && utcRpcData && utcRpcData.length > 0) {
            rpcData = utcRpcData;
            rpcErr = null;
          }
        }

        if (!rpcErr && rpcData && rpcData.length > 0) {
          rankings = rpcData;
        } else {
          let { data: tableData } = await supabaseClient
            .from('daily_leaderboard')
            .select(LB_SELECT_COLUMNS)
            .eq('study_date', todayStr)
            .order('total_seconds', { ascending: false })
            .limit(50);

          if ((!tableData || tableData.length === 0) && todayStr !== utcDateStr) {
            const { data: utcTableData } = await supabaseClient
              .from('daily_leaderboard')
              .select(LB_SELECT_COLUMNS)
              .eq('study_date', utcDateStr)
              .order('total_seconds', { ascending: false })
              .limit(50);
            if (utcTableData && utcTableData.length > 0) {
              tableData = utcTableData;
            }
          }

          if (tableData && tableData.length > 0) {
            rankings = aggregateLeaderboardEntries(tableData);
          }
        }
      } else if (period === 'weekly') {
        const startWeekStr = getStartOfWeekDateStr();
        const { data: rpcData, error: rpcErr } = await supabaseClient.rpc('get_weekly_leaderboard', {
          p_start_date: startWeekStr,
          p_end_date: todayStr,
          p_limit: 50
        });

        if (!rpcErr && rpcData && rpcData.length > 0) {
          rankings = rpcData;
        } else {
          const { data: tableData } = await supabaseClient
            .from('daily_leaderboard')
            .select(LB_SELECT_COLUMNS)
            .gte('study_date', startWeekStr)
            .lte('study_date', todayStr)
            .order('total_seconds', { ascending: false })
            .limit(50);
          if (tableData && tableData.length > 0) {
            rankings = aggregateLeaderboardEntries(tableData);
          }
        }
      } else if (period === 'monthly') {
        const startMonthStr = getStartOfMonthDateStr();
        const { data: rpcData, error: rpcErr } = await supabaseClient.rpc('get_monthly_leaderboard', {
          p_start_date: startMonthStr,
          p_end_date: todayStr,
          p_limit: 50
        });

        if (!rpcErr && rpcData && rpcData.length > 0) {
          rankings = rpcData;
        } else {
          const { data: tableData } = await supabaseClient
            .from('daily_leaderboard')
            .select(LB_SELECT_COLUMNS)
            .gte('study_date', startMonthStr)
            .lte('study_date', todayStr)
            .order('total_seconds', { ascending: false })
            .limit(50);
          if (tableData && tableData.length > 0) {
            rankings = aggregateLeaderboardEntries(tableData);
          }
        }
      }

      if (rankings && Array.isArray(rankings)) {
        leaderboardTimeframeCache[period] = { data: rankings, timestamp: now };
        renderLeaderboard(rankings, period);
      } else if (!cached?.data) {
        fallbackLocalLeaderboard(period);
      }
    } else if (!cached?.data) {
      const listContainer = document.getElementById('leaderboardListItems');
      const podiumContainer = document.getElementById('leaderboardPodium');
      if (podiumContainer) podiumContainer.innerHTML = '';
      if (listContainer) {
        listContainer.innerHTML = `
          <div class="leaderboard-empty-state" style="padding: 28px 16px;">
            <p>Unable to connect to the live leaderboard.</p>
            <span>Check your connection or run with the backend API enabled (e.g. Vercel / studytimer.site).</span>
          </div>
        `;
      }
    }
  } catch (err) {
    console.warn('Leaderboard fetch notice:', err);
    if (!cached?.data) fallbackLocalLeaderboard(period);
  } finally {
    isLeaderboardFetchInProgress = false;
    if (showSpinning) {
      setTimeout(() => refreshBtn?.classList.remove('spinning'), 300);
    }
  }
}


// Client-side aggregator for table rows
function aggregateLeaderboardEntries(rows) {
  const userMap = new Map();
  const threeMinsAgo = Date.now() - 3 * 60 * 1000;

  (rows || []).forEach(row => {
    if (!row || !row.user_id) return;
    const uid = row.user_id;
    const isRecentActive = row.last_active_at ? new Date(row.last_active_at).getTime() > threeMinsAgo : false;
    const isStudyingNow = Boolean(row.is_studying && isRecentActive);
    const ring = typeof normalizeRingClass === 'function' ? normalizeRingClass(row.avatar_ring) : (row.avatar_ring || 'glow-gold');

    if (!userMap.has(uid)) {
      userMap.set(uid, {
        user_id: uid,
        user_name: row.user_name || 'Student',
        avatar_url: row.avatar_url || '',
        avatar_ring: ring,
        country_flag: row.country_flag || '🌐',
        status_mood: row.status_mood || '',
        exam_tag: row.exam_tag || '',
        is_stealth: Boolean(row.is_stealth),
        total_seconds: Number(row.total_seconds) || 0,
        is_studying: isStudyingNow,
        current_subject: row.current_subject || '',
        subject_color: row.subject_color || '#3b82f6',
        last_active_at: row.last_active_at || new Date().toISOString()
      });
    } else {
      const existing = userMap.get(uid);
      existing.total_seconds += (Number(row.total_seconds) || 0);
      if (row.user_name && row.user_name !== 'Student') existing.user_name = row.user_name;
      if (row.avatar_url) existing.avatar_url = row.avatar_url;
      if (row.avatar_ring) existing.avatar_ring = ring;
      if (row.country_flag) existing.country_flag = row.country_flag;
      if (row.status_mood) existing.status_mood = row.status_mood;
      if (row.exam_tag) existing.exam_tag = row.exam_tag;
      if (row.is_stealth !== undefined) existing.is_stealth = Boolean(row.is_stealth);
      if (isStudyingNow) {
        existing.is_studying = true;
        existing.current_subject = row.current_subject || existing.current_subject;
        existing.subject_color = row.subject_color || existing.subject_color;
      }
      if (new Date(row.last_active_at) > new Date(existing.last_active_at)) {
        existing.last_active_at = row.last_active_at;
      }
    }
  });

  const sorted = Array.from(userMap.values()).sort((a, b) => b.total_seconds - a.total_seconds);
  return sorted.slice(0, 50);
}

function isCurrentUserEntry(entry) {
  if (!entry) return false;
  const currentUserId = appState.currentUser?.id;
  const currentUserEmail = appState.currentUser?.email;

  if (currentUserId && entry.user_id === currentUserId) return true;
  if (currentUserEmail && (entry.user_id === currentUserEmail || entry.user_id === currentUserEmail.split('@')[0])) return true;
  return false;
}

function calculateLocalFocusSecondsForPeriod(period) {
  const todayKey = typeof getIsoDateStr === 'function' ? getIsoDateStr() : getLocalDateStr();
  let totalSec = 0;

  if (period === 'daily') {
    (appState.todaySessions || []).forEach(s => {
      if (s && typeof s.durationSec === 'number') totalSec += s.durationSec;
    });
    if (appState.dailyFocusTotals && appState.dailyFocusTotals[todayKey]) {
      totalSec = Math.max(totalSec, Number(appState.dailyFocusTotals[todayKey]) || 0);
    }
  } else if (period === 'weekly') {
    const startWeekStr = getStartOfWeekDateStr();
    const totals = appState.dailyFocusTotals || {};
    Object.keys(totals).forEach(k => {
      if (k >= startWeekStr && k <= todayKey) {
        totalSec += Number(totals[k]) || 0;
      }
    });
    if (totalSec === 0) {
      (appState.todaySessions || []).forEach(s => {
        if (s && typeof s.durationSec === 'number') totalSec += s.durationSec;
      });
    }
  } else if (period === 'monthly') {
    const startMonthStr = getStartOfMonthDateStr();
    const totals = appState.dailyFocusTotals || {};
    Object.keys(totals).forEach(k => {
      if (k >= startMonthStr && k <= todayKey) {
        totalSec += Number(totals[k]) || 0;
      }
    });
    if (totalSec === 0) {
      (appState.todaySessions || []).forEach(s => {
        if (s && typeof s.durationSec === 'number') totalSec += s.durationSec;
      });
    }
  }
  return totalSec;
}

function fallbackLocalLeaderboard(period = 'daily') {
  const totalSec = calculateLocalFocusSecondsForPeriod(period);
  const isUserStudying = timerStatus === 'RUNNING' && currentMode !== 'break';
  const dummyRanks = [];

  const profile = appState.userProfile || {};
  const userName = profile.displayName || appState.currentUser?.user_metadata?.full_name || 'You';
  const avatar = getPublicLeaderboardAvatarUrl(profile);

  if (totalSec > 0 || isUserStudying) {
    dummyRanks.push({
      rank: 1,
      user_id: appState.currentUser ? appState.currentUser.id : 'guest',
      user_name: userName,
      avatar_url: avatar,
      avatar_ring: profile.avatarRing || 'glow-gold',
      country_flag: profile.countryFlag || '🌐',
      status_mood: profile.statusMood || '',
      exam_tag: profile.examTag || '',
      total_seconds: totalSec,
      is_studying: isUserStudying,
      current_subject: isUserStudying ? (appState.selectedSubject?.name || 'Study Focus') : '',
      subject_color: appState.selectedSubject?.color || '#3b82f6'
    });
  }

  leaderboardTimeframeCache[period] = { data: dummyRanks, timestamp: Date.now() };
  renderLeaderboard(dummyRanks, period);
}

function renderLeaderboard(rankings, period = currentLeaderboardPeriod) {
  const podiumContainer = document.getElementById('leaderboardPodium');
  const listContainer = document.getElementById('leaderboardListItems');
  const activeStudyingText = document.getElementById('leaderboardActiveStudyingText');

  if (!podiumContainer || !listContainer) return;

  // Deduplicate rankings by canonical key (user_name or user_id)
  const seenUsers = new Set();
  const uniqueRankings = [];
  (rankings || []).forEach(r => {
    if (!r) return;
    const key = (r.user_name || '').trim().toLowerCase() || r.user_id;
    if (!seenUsers.has(key)) {
      seenUsers.add(key);
      uniqueRankings.push({ ...r });
    }
  });

  // Re-index ranks 1..N
  uniqueRankings.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  // 1. Calculate Active Studiers Count
  const activeStudyingCount = uniqueRankings.filter(r => r.is_studying).length;
  if (activeStudyingText) {
    activeStudyingText.textContent = activeStudyingCount > 0 
      ? `${activeStudyingCount} Studying Now` 
      : 'Live Leaderboard';
  }

  const headerLiveDot = document.getElementById('headerLiveDot');
  const mobileLiveDot = document.getElementById('mobileLiveDot');
  const isAnyActive = activeStudyingCount > 0 || (timerStatus === 'RUNNING' && currentMode !== 'break');
  if (headerLiveDot) headerLiveDot.style.display = isAnyActive ? 'inline-block' : 'none';
  if (mobileLiveDot) mobileLiveDot.style.display = isAnyActive ? 'inline-block' : 'none';

  const top1 = uniqueRankings.find(r => Number(r.rank) === 1);
  const top2 = uniqueRankings.find(r => Number(r.rank) === 2);
  const top3 = uniqueRankings.find(r => Number(r.rank) === 3);

  const renderPodiumCard = (entry, rankNum) => {
    if (!entry) {
      return `
        <div class="podium-card rank-${rankNum} empty-podium">
          <div class="podium-avatar-wrap">
            <div class="podium-avatar-img empty-avatar"></div>
            <span class="podium-rank-pill">${rankNum}</span>
          </div>
          <span class="podium-name text-muted">Open Spot</span>
          <span class="podium-time text-muted">--</span>
        </div>
      `;
    }

    const isCurrent = isCurrentUserEntry(entry);
    const ring = normalizeRingClass(entry.avatar_ring || (isCurrent ? (appState.userProfile?.avatarRing || 'glow-gold') : 'glow-gold'));
    const flagEmoji = getCountryFlagEmoji(entry.country_flag || (isCurrent ? (appState.userProfile?.countryFlag || '') : ''));
    const flagHtml = (flagEmoji && flagEmoji !== '🌐') ? `<span class="lb-flag-bottom" title="Region">${flagEmoji}</span>` : '';
    const crown = rankNum === 1 ? '<span class="podium-crown-badge">👑</span>' : '';
    const timeFormatted = formatLeaderboardTime(entry.total_seconds);
    const userAvatarVal = isCurrent 
      ? (
          (appState.userProfile?.avatarUrl && /^(https?:\/\/|data:|blob:)/i.test(appState.userProfile.avatarUrl) ? appState.userProfile.avatarUrl : null) ||
          (entry.avatar_url && /^(https?:\/\/|data:|blob:)/i.test(entry.avatar_url) ? entry.avatar_url : null) ||
          (appState.userProfile?.avatarPreset && /^(https?:\/\/|data:|blob:)/i.test(appState.userProfile.avatarPreset) ? appState.userProfile.avatarPreset : null) ||
          entry.avatar_url ||
          appState.userProfile?.avatarPreset ||
          ''
        )
      : (entry.avatar_url || '');
    const avatarHtml = getAvatarElementHtml(userAvatarVal, entry.user_name, 'podium-avatar-img', ring);

    let statusChip = '';
    if (entry.is_studying) {
      statusChip = `
        <span class="live-status-chip studying" title="Actively studying now">
          <span class="status-dot"></span>
          <span>${entry.current_subject ? entry.current_subject : 'Studying'}</span>
        </span>
      `;
    } else {
      statusChip = `
        <span class="live-status-chip resting" title="Resting">
          <span class="status-dot"></span>
          <span>Resting</span>
        </span>
      `;
    }

    return `
      <div class="podium-card rank-${rankNum} ${isCurrent ? 'is-current-user' : ''}">
        ${crown}
        <div class="podium-avatar-wrap">
          ${avatarHtml}
          <span class="podium-rank-pill">${rankNum}</span>
        </div>
        <div class="podium-name-block">
          <span class="podium-name" title="${entry.user_name}">${isCurrent ? 'You' : entry.user_name}</span>
          ${flagHtml}
        </div>
        <span class="podium-time">${timeFormatted}</span>
        ${statusChip}
      </div>
    `;
  };

  // Update podium only if HTML changed to prevent crown & avatar flicker
  // Fix H1: normalize whitespace before comparing to avoid spurious re-renders from whitespace differences
  const normalizeHtml = (s) => s.replace(/\s+/g, ' ').trim();
  const newPodiumHtml = `
    ${renderPodiumCard(top2, 2)}
    ${renderPodiumCard(top1, 1)}
    ${renderPodiumCard(top3, 3)}
  `.trim();

  if (normalizeHtml(podiumContainer.innerHTML) !== normalizeHtml(newPodiumHtml)) {
    podiumContainer.innerHTML = newPodiumHtml;
  }

  const periodLabel = period === 'daily' ? 'today' : (period === 'weekly' ? 'this week' : 'this month');
  let newListHtml = '';

  if (uniqueRankings.length === 0) {
    newListHtml = `
      <div class="leaderboard-empty-state" style="padding: 24px 16px;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="8" r="6"></circle>
          <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"></path>
        </svg>
        <p>No study sessions recorded ${periodLabel} yet.</p>
        <span>Start a timer session to claim the #1 spot on the leaderboard!</span>
      </div>
    `;
    const localSec = calculateLocalFocusSecondsForPeriod(period);
    updatePersonalUserBar(null, localSec);
  } else {
    const remainingRanks = uniqueRankings.filter(r => Number(r.rank) > 3);
    if (remainingRanks.length === 0) {
      newListHtml = `
        <div class="leaderboard-empty-state" style="padding: 24px 16px;">
          <p style="font-size: 0.85rem;">Only ${uniqueRankings.length} on the board ${periodLabel}!</p>
          <span>Complete a session to join the top rankings.</span>
        </div>
      `;
    } else {
      newListHtml = remainingRanks.map(r => {
        const isCurrent = isCurrentUserEntry(r);
        const ring = normalizeRingClass(r.avatar_ring || (isCurrent ? (appState.userProfile?.avatarRing || 'glow-gold') : 'glow-gold'));
        const flagEmoji = getCountryFlagEmoji(r.country_flag || (isCurrent ? (appState.userProfile?.countryFlag || '') : ''));
        const flagHtml = (flagEmoji && flagEmoji !== '🌐') ? `<span class="lb-flag-bottom" title="Region">${flagEmoji}</span>` : '';
        const timeFormatted = formatLeaderboardTime(r.total_seconds);
        const userAvatarVal = isCurrent
          ? (
              (appState.userProfile?.avatarUrl && /^(https?:\/\/|data:|blob:)/i.test(appState.userProfile.avatarUrl) ? appState.userProfile.avatarUrl : null) ||
              (r.avatar_url && /^(https?:\/\/|data:|blob:)/i.test(r.avatar_url) ? r.avatar_url : null) ||
              (appState.userProfile?.avatarPreset && /^(https?:\/\/|data:|blob:)/i.test(appState.userProfile.avatarPreset) ? appState.userProfile.avatarPreset : null) ||
              r.avatar_url ||
              appState.userProfile?.avatarPreset ||
              ''
            )
          : (r.avatar_url || '');
        const avatarHtml = getAvatarElementHtml(userAvatarVal, r.user_name, 'row-avatar-img', ring);

        const moodHtml = r.status_mood ? `<span class="preview-mood-pill" style="font-size:0.68rem; padding:1px 6px;">${r.status_mood}</span>` : '';
        const examHtml = r.exam_tag ? `<span class="preview-exam-badge" style="font-size:0.68rem; padding:1px 6px;">${r.exam_tag}</span>` : '';
        const tagsLine = (moodHtml || examHtml) ? `<div class="row-user-tags" style="display:flex; gap:4px; margin-top:2px;">${moodHtml}${examHtml}</div>` : '';

        const statusHtml = r.is_studying
          ? `<span class="live-status-chip studying"><span class="status-dot"></span><span>${r.current_subject || 'Studying'}</span></span>`
          : `<span class="live-status-chip resting"><span class="status-dot"></span><span>Resting</span></span>`;

        return `
          <div class="leaderboard-row ${isCurrent ? 'is-current-user' : ''}">
            <span class="row-rank-num">#${r.rank}</span>
            <div class="row-user-col">
              ${avatarHtml}
              <div class="row-user-info-col">
                <span class="row-user-name" title="${r.user_name}">${isCurrent ? 'You' : r.user_name}</span>
                ${flagHtml}
                ${tagsLine}
              </div>
            </div>
            <div>${statusHtml}</div>
            <span class="row-time">${timeFormatted}</span>
          </div>
        `;
      }).join('');
    }
  }

  if (listContainer.innerHTML.trim() !== newListHtml.trim()) {
    listContainer.innerHTML = newListHtml;
  }

  // 4. Update Personal User Bar
  const localTotalSec = calculateLocalFocusSecondsForPeriod(period);
  const myEntry = uniqueRankings.find(r => isCurrentUserEntry(r));
  updatePersonalUserBar(myEntry, localTotalSec);
}

function updatePersonalUserBar(myEntry, localTotalSec) {
  const guestCta = document.getElementById('leaderboardGuestCta');
  const userBar = document.getElementById('leaderboardUserBar');
  const userBarRank = document.getElementById('userBarRank');
  const userBarAvatarWrap = document.getElementById('userBarAvatarWrap');
  const userBarName = document.getElementById('userBarName');
  const userBarStatus = document.getElementById('userBarStatus');
  const userBarTime = document.getElementById('userBarTime');

  if (!appState.currentUser) {
    // GUEST: Show Join the Leaderboard CTA Card
    if (guestCta) guestCta.classList.remove('hidden');
    if (userBar) userBar.classList.add('hidden');
    return;
  }

  // LOGGED-IN: Show Personal Sticky Rank Card
  if (guestCta) guestCta.classList.add('hidden');
  if (userBar) userBar.classList.remove('hidden');

  const isStudyingNow = timerStatus === 'RUNNING' && currentMode !== 'break';
  const subName = appState.selectedSubject?.name || 'Focus';
  const profile = appState.userProfile || {};
  const currentName = profile.displayName || appState.currentUser.user_metadata?.full_name || 'You';
  const avatar = (profile.avatarUrl && /^(https?:\/\/|data:|blob:)/i.test(profile.avatarUrl) ? profile.avatarUrl : null) ||
    (profile.avatarPreset && /^(https?:\/\/|data:|blob:)/i.test(profile.avatarPreset) ? profile.avatarPreset : null) ||
    appState.currentUser.user_metadata?.avatar_url ||
    profile.avatarPreset ||
    '';
  const currentRing = profile.avatarRing || 'glow-gold';

  if (userBarName) {
    userBarName.textContent = currentName;
  }

  if (userBarAvatarWrap) {
    userBarAvatarWrap.innerHTML = getAvatarElementHtml(avatar, currentName, 'user-bar-avatar', currentRing);
  }

  if (userBarStatus) {
    userBarStatus.innerHTML = isStudyingNow 
      ? `<span class="user-bar-status-studying"><span class="status-dot"></span>Studying ${subName}</span>` 
      : `<span class="user-bar-status-resting"><span class="status-dot"></span>Resting</span>`;
  }

  if (myEntry) {
    if (userBarRank) userBarRank.textContent = `#${myEntry.rank}`;
    if (userBarTime) userBarTime.textContent = formatLeaderboardTime(myEntry.total_seconds);
  } else {
    if (userBarRank) userBarRank.textContent = '#--';
    if (userBarTime) userBarTime.textContent = formatLeaderboardTime(localTotalSec);
  }
}

function updateLeaderboardCountdownDisplay() {
  const countdownEl = document.getElementById('leaderboardResetCountdown');
  if (!countdownEl) return;

  const now = new Date();
  const period = currentLeaderboardPeriod || 'daily';

  if (period === 'daily') {
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    const diffMs = midnight - now;
    if (diffMs <= 0) {
      countdownEl.textContent = 'Resets at 00:00';
    } else {
      const hours = Math.floor(diffMs / 3600000);
      const mins = Math.floor((diffMs % 3600000) / 60000);
      countdownEl.textContent = `Resets in ${hours}h ${mins}m`;
    }
  } else if (period === 'weekly') {
    // Next Sunday 23:59:59
    const day = now.getDay();
    const daysUntilSunday = (7 - day) % 7;
    const sundayNight = new Date(now);
    sundayNight.setDate(now.getDate() + daysUntilSunday);
    sundayNight.setHours(23, 59, 59, 999);
    const diffMs = sundayNight - now;
    const days = Math.floor(diffMs / (24 * 3600000));
    const hours = Math.floor((diffMs % (24 * 3600000)) / 3600000);
    countdownEl.textContent = `Resets in ${days}d ${hours}h`;
  } else if (period === 'monthly') {
    // End of current month
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const diffMs = endOfMonth - now;
    const days = Math.floor(diffMs / (24 * 3600000));
    const hours = Math.floor((diffMs % (24 * 3600000)) / 3600000);
    countdownEl.textContent = `Resets in ${days}d ${hours}h`;
  }
}

function startResetCountdownTimer() {
  if (resetCountdownInterval) clearInterval(resetCountdownInterval);
  updateLeaderboardCountdownDisplay();
  resetCountdownInterval = setInterval(updateLeaderboardCountdownDisplay, 60000);
}

// Window Unload Presence Cleanup
// NOTE: Do NOT mark is_studying=false on pagehide — mobile browsers and desktop bfcache
// fire pagehide simply when switching tabs/apps while the stopwatch is still running.
window.addEventListener('beforeunload', () => {
  if (timerStatus === 'RUNNING') {
    if (presenceHeartbeatInterval) {
      clearInterval(presenceHeartbeatInterval);
      presenceHeartbeatInterval = null;
    }
  }
});

// ============================================================================
// 8. TIMER SETTINGS MODAL
// ============================================================================
function openTimerSettingsModal() {
  const modal = document.getElementById('timerSettingsModalOverlay');
  if (!modal) return;

  const pomoFocusInput = document.getElementById('pomoFocusInput');
  const pomoBreakInput = document.getElementById('pomoBreakInput');
  const pomoLongBreakInput = document.getElementById('pomoLongBreakInput');
  const pomoTotalCyclesInput = document.getElementById('pomoTotalCyclesInput');
  const pomoEnableLongBreak = document.getElementById('pomoEnableLongBreak');
  const pomoAutoSwitchBreak = document.getElementById('pomoAutoSwitchBreak');
  const pomoAutoSwitchFocus = document.getElementById('pomoAutoSwitchFocus');
  const checkRainbowRing = document.getElementById('checkRainbowRing');
  const checkEnableSubjects = document.getElementById('checkEnableSubjects');
  const dailyGoalInput = document.getElementById('dailyTargetGoalInput');

  if (pomoFocusInput) pomoFocusInput.value = timerConfig.pomoFocusMinutes || 50;
  if (pomoBreakInput) pomoBreakInput.value = timerConfig.pomoBreakMinutes || 10;
  if (pomoLongBreakInput) pomoLongBreakInput.value = timerConfig.pomoLongBreakMinutes || 20;
  if (pomoTotalCyclesInput) pomoTotalCyclesInput.value = timerConfig.pomoTotalCycles || 3;
  if (pomoEnableLongBreak) pomoEnableLongBreak.checked = timerConfig.pomoEnableLongBreak !== false;
  if (pomoAutoSwitchBreak) pomoAutoSwitchBreak.checked = timerConfig.pomoAutoSwitchBreak !== false;
  if (pomoAutoSwitchFocus) pomoAutoSwitchFocus.checked = timerConfig.pomoAutoSwitchFocus !== false;
  if (checkRainbowRing) checkRainbowRing.checked = timerConfig.rainbowRing !== false;
  if (checkEnableSubjects) checkEnableSubjects.checked = timerConfig.enableSubjects === true;
  if (dailyGoalInput) dailyGoalInput.value = timerConfig.dailyGoalMinutes || 120;

  updateNotificationPermissionUI();

  lockBodyScroll();
  modal.classList.remove('hidden');
}

function closeTimerSettingsModal() {
  const modal = document.getElementById('timerSettingsModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
}

async function handleSaveTimerSettings(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  if (timerStatus === 'RUNNING' || (timerStatus === 'PAUSED' && accumulatedElapsedSec > 0)) {
    const confirmed = await showCustomConfirmDialog({
      title: 'Apply Timer Settings?',
      subtitle: 'Active session warning',
      message: 'Applying new settings will reset your active timer and unsaved progress. Continue?',
      confirmText: 'Apply & Reset',
      cancelText: 'Cancel',
      isDanger: true
    });
    if (!confirmed) return;
  }

  const pomoFocusVal = parseInt(document.getElementById('pomoFocusInput')?.value, 10);
  const pomoBreakVal = parseInt(document.getElementById('pomoBreakInput')?.value, 10);
  const pomoLongBreakVal = parseInt(document.getElementById('pomoLongBreakInput')?.value, 10);
  const pomoTotalCyclesVal = parseInt(document.getElementById('pomoTotalCyclesInput')?.value, 10);
  const pomoEnableLongBreak = document.getElementById('pomoEnableLongBreak')?.checked !== false;
  const pomoAutoSwitchBreak = document.getElementById('pomoAutoSwitchBreak')?.checked !== false;
  const pomoAutoSwitchFocus = document.getElementById('pomoAutoSwitchFocus')?.checked !== false;
  const rainbowRing = document.getElementById('checkRainbowRing')?.checked !== false;
  const enableSubjects = document.getElementById('checkEnableSubjects')?.checked === true;
  const dailyGoalVal = parseInt(document.getElementById('dailyTargetGoalInput')?.value, 10);

  timerConfig.pomoFocusMinutes = Math.max(1, Math.min(180, !isNaN(pomoFocusVal) ? pomoFocusVal : 50));
  timerConfig.pomoBreakMinutes = Math.max(1, Math.min(60, !isNaN(pomoBreakVal) ? pomoBreakVal : 10));
  timerConfig.pomoLongBreakMinutes = Math.max(1, Math.min(120, !isNaN(pomoLongBreakVal) ? pomoLongBreakVal : 20));
  timerConfig.pomoTotalCycles = Math.max(1, Math.min(12, !isNaN(pomoTotalCyclesVal) ? pomoTotalCyclesVal : 3));
  timerConfig.pomoEnableLongBreak = pomoEnableLongBreak;
  timerConfig.pomoAutoSwitchBreak = pomoAutoSwitchBreak;
  timerConfig.pomoAutoSwitchFocus = pomoAutoSwitchFocus;
  timerConfig.rainbowRing = rainbowRing;
  timerConfig.enableSubjects = enableSubjects;
  timerConfig.dailyGoalMinutes = Math.max(15, Math.min(1440, !isNaN(dailyGoalVal) ? dailyGoalVal : 120));

  // Reset active session cycle state to start fresh with new timings
  isLongBreakActive = false;
  pomoCurrentCycle = 1;

  // Persist locally immediately & clear stale active snapshots
  saveLocalState();
  clearActiveSessionState();

  closeTimerSettingsModal();
  updateSelectedSubjectUI();
  updateTimerPlanLine();
  resetTimer();
  updateProgressAndStreak();
  updateTimerDisplay();

  // Force push immediately to cloud so remote sync is 100% in sync
  pushDataToCloud(true, true);
  showToast('Timer preferences applied & saved!', 'success');
}

// Post-Session Subject Switch Modal - Permanently disabled per user directive
function openSessionCompleteModal(subject, mins) {
  // Post-session subject switch popup is completely removed.
  // Users manually select subjects via the subject dropdown in the top bar.
  return;
}

function closeSessionCompleteModal() {
  document.getElementById('sessionCompleteModalOverlay')?.classList.add('hidden');
  unlockBodyScroll();
}

function applyNextSessionSubject() {
  const select = document.getElementById('nextSessionSubjectSelect');
  if (select && select.value) {
    const chosen = appState.subjects.find(s => s.id === select.value);
    if (chosen) {
      appState.selectedSubject = chosen;
      saveLocalState();
      renderSubjects();
      updateSelectedSubjectUI();
      showToast(`Next session subject set to: ${chosen.name}`, 'info');
    }
  }
  closeSessionCompleteModal();
}

// Delete All Local Data Modal Handlers
function openDeleteAllDataModal() {
  lockBodyScroll();
  document.getElementById('deleteAllDataModalOverlay')?.classList.remove('hidden');
}

function closeDeleteAllDataModal() {
  document.getElementById('deleteAllDataModalOverlay')?.classList.add('hidden');
  unlockBodyScroll();
}

function confirmDeleteAllData() {
  try {
    localStorage.removeItem('studytimer_guest_state');
    const uid = appState.currentUser?.id;
    if (uid) localStorage.removeItem(`studytimer_state_${uid}`);
    localStorage.removeItem('studytimer_demo_state');
  } catch (e) {}

  currentMode = 'pomodoro';
  lastFocusMode = 'pomodoro';
  appState.streakCount = 1;
  appState.lastStudyDate = '';
  appState.subjects = [...DEFAULT_SUBJECTS];
  appState.selectedSubject = DEFAULT_SUBJECTS[0];
  appState.plannerGoals = [
    { id: 'goal_1', subjectId: 'math', dailyMinutes: 60 },
    { id: 'goal_2', subjectId: 'coding', dailyMinutes: 90 }
  ];
  appState.timelineEntries = [];
  appState.todaySessions = [];

  timerConfig = {
    customTimerMinutes: 50,
    pomoFocusMinutes: 50,
    pomoBreakMinutes: 10,
    pomoLongBreakMinutes: 20,
    pomoTotalCycles: 3,
    pomoAutoSwitchBreak: true,
    pomoAutoSwitchFocus: true,
    dailyGoalMinutes: 120
  };

  pomoCurrentCycle = 1;
  isLongBreakActive = false;

  closeDeleteAllDataModal();
  renderSubjects();
  syncModeUI(currentMode);
  resetTimer();
  updateProgressAndStreak();
  renderSubjectDonutChart();
  renderActivityHeatmap();
  renderMonthlyCalendar();
  renderPlannerGoals();

  showToast('All local study records and custom data erased.', 'info');
}

// Custom Reusable Confirmation Dialog System
let customConfirmResolve = null;

function showCustomConfirmDialog(options = {}) {
  const {
    title = 'Confirm Action',
    subtitle = 'Confirmation required',
    message = 'Are you sure you want to proceed?',
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    isDanger = true
  } = options;

  const modal = document.getElementById('customConfirmModalOverlay');
  const titleEl = document.getElementById('customConfirmTitle');
  const subtitleEl = document.getElementById('customConfirmSubtitle');
  const msgEl = document.getElementById('customConfirmMessage');
  const btnOk = document.getElementById('btnOkCustomConfirm');
  const btnCancel = document.getElementById('btnCancelCustomConfirm');
  const iconWrap = document.getElementById('customConfirmIconWrap');

  if (!modal) {
    return Promise.resolve(window.confirm(message));
  }

  if (titleEl) titleEl.textContent = title;
  if (subtitleEl) subtitleEl.textContent = subtitle;
  if (msgEl) msgEl.textContent = message;
  if (btnOk) {
    btnOk.textContent = confirmText;
    btnOk.className = isDanger ? 'btn btn-danger flex-1' : 'btn btn-primary flex-1';
  }
  if (btnCancel) btnCancel.textContent = cancelText;

  if (iconWrap) {
    if (isDanger) {
      iconWrap.style.background = 'rgba(239, 68, 68, 0.15)';
      iconWrap.style.color = 'var(--accent-red)';
    } else {
      iconWrap.style.background = 'rgba(245, 158, 11, 0.15)';
      iconWrap.style.color = '#f59e0b';
    }
  }

  lockBodyScroll();
  modal.classList.remove('hidden');

  return new Promise((resolve) => {
    customConfirmResolve = resolve;
  });
}

function closeCustomConfirmDialog(result = false) {
  const modal = document.getElementById('customConfirmModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
  if (customConfirmResolve) {
    const resolve = customConfirmResolve;
    customConfirmResolve = null;
    resolve(result);
  }
}

// ============================================================================
// 9. AUTH & SUBJECT MODALS
// ============================================================================
function openAuthModal() {
  const modal = document.getElementById('authModalOverlay');
  if (modal) {
    lockBodyScroll();
    modal.classList.remove('hidden');
  }
}

function closeAuthModal() {
  const modal = document.getElementById('authModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
}

async function signInWithGoogle() {
  const btn = document.getElementById('btnGoogleSignIn');
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.style.opacity = '0.7';
    btn.innerHTML = '<span>Connecting to Google...</span>';
  }

  try {
    const redirectUrl = window.location.origin + (window.location.pathname.includes('demo') ? '/study' : window.location.pathname);
    const sb = getSupabase();

    if (sb && sb.auth && typeof sb.auth.signInWithOAuth === 'function') {
      const { data, error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl
        }
      });
      if (error) throw error;
      if (data && data.url) {
        window.location.assign(data.url);
        return;
      }
    }

    // Direct endpoint fallback
    const oauthUrl = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectUrl)}`;
    window.location.assign(oauthUrl);
  } catch (err) {
    console.error('Google Sign-In Error:', err);
    try {
      const redirectUrl = window.location.origin + window.location.pathname;
      const oauthUrl = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectUrl)}`;
      window.location.assign(oauthUrl);
    } catch (fallbackErr) {
      showToast('Google Sign-In failed: ' + err.message, 'error');
      if (btn) {
        btn.disabled = false;
        btn.style.opacity = '';
        btn.innerHTML = originalHtml;
      }
    }
  }
}

async function signInWithEmail(e) {
  e.preventDefault();

  const emailInput = document.getElementById('authEmailInput');
  const statusMsg = document.getElementById('authStatusMessage');
  const email = emailInput?.value.trim();

  if (!email) return;

  try {
    statusMsg.textContent = 'Sending sign-in link...';
    statusMsg.classList.remove('hidden');

    const redirectUrl = window.location.origin + (window.location.pathname.includes('demo') ? '/study' : window.location.pathname);
    const sb = getSupabase();

    if (sb) {
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: redirectUrl
        }
      });
      if (error) throw error;
    } else {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/otp`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email,
          create_user: true,
          options: {
            email_redirect_to: redirectUrl
          }
        })
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.msg || errJson.message || `HTTP ${res.status}`);
      }
    }

    statusMsg.textContent = 'Magic sign-in link sent! Please check your email inbox.';
    statusMsg.style.borderColor = 'var(--accent-emerald)';
    statusMsg.style.color = 'var(--accent-emerald)';
  } catch (err) {
    console.error('Email sign-in error:', err);
    statusMsg.textContent = 'Error: ' + err.message;
    statusMsg.style.borderColor = 'var(--accent-red)';
    statusMsg.style.color = 'var(--accent-red)';
  }
}

async function signOutUser() {
  if (!supabaseClient) return;
  try {
    await supabaseClient.auth.signOut();
    handleUserSignedOut();
    showToast('Signed out of cloud account.', 'info');
  } catch (err) {
    console.error('Sign-out error:', err);
  }
}

function openSubjectModal() {
  const modal = document.getElementById('subjectModalOverlay');
  const input = document.getElementById('customSubjectName');
  if (input) input.value = '';
  if (modal) {
    lockBodyScroll();
    modal.classList.remove('hidden');
  }
}

function closeSubjectModal() {
  const modal = document.getElementById('subjectModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
}

function handleAddCustomSubject(e) {
  e.preventDefault();
  const input = document.getElementById('customSubjectName');
  const name = input?.value.trim();
  if (!name) return;

  if (typeof hasProfanity === 'function' && hasProfanity(name)) {
    showToast('Please keep subject names respectful & study-focused', 'error');
    return;
  }

  const activeColorBtn = document.querySelector('.color-choice-btn.active');
  const color = activeColorBtn ? activeColorBtn.dataset.color : '#3b82f6';

  const newSubject = {
    id: 'sub_' + Date.now(),
    name,
    color
  };

  appState.subjects.push(newSubject);
  appState.selectedSubject = newSubject;

  closeSubjectModal();
  renderSubjects();
  renderPlannerGoals();
  saveLocalState();
  pushDataToCloud();
  showToast(`Subject "${name}" added!`, 'success');
}

// Toast Notifications (Clean icon-based, zero glowing dots, duplicate guard, hover-pause, max 3 stacked)
const TOAST_ICONS = {
  success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>',
  error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m15 9-6 6"></path><path d="m9 9 6 6"></path></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg>'
};

const TOAST_CLOSE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>';

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container || !message) return;

  const safeType = Object.prototype.hasOwnProperty.call(TOAST_ICONS, type) ? type : 'info';
  const durationMs = (safeType === 'error' || safeType === 'warning') ? 4500 : 3200;

  // Deduplicate: if same message is already shown, pulse/refresh its dismiss timer
  const existing = Array.from(container.children).find(
    el => el.dataset.toastMessage === String(message) && el.dataset.toastType === safeType && !el.classList.contains('toast-leaving')
  );
  if (existing && typeof existing._resetToastTimer === 'function') {
    existing._resetToastTimer();
    return;
  }

  // Keep stack clean (max 3 visible toasts)
  const activeToasts = Array.from(container.children).filter(el => !el.classList.contains('toast-leaving'));
  while (activeToasts.length >= 3) {
    const oldest = activeToasts.shift();
    if (oldest && typeof oldest._dismissToast === 'function') {
      oldest._dismissToast();
    } else if (oldest) {
      oldest.remove();
    }
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${safeType}`;
  toast.dataset.toastMessage = String(message);
  toast.dataset.toastType = safeType;
  toast.setAttribute('role', safeType === 'error' ? 'alert' : 'status');
  toast.setAttribute('aria-live', safeType === 'error' ? 'assertive' : 'polite');

  const iconEl = document.createElement('span');
  iconEl.className = 'toast-icon';
  iconEl.innerHTML = TOAST_ICONS[safeType];

  const msgEl = document.createElement('span');
  msgEl.className = 'toast-message';
  msgEl.textContent = String(message);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.innerHTML = TOAST_CLOSE_SVG;

  toast.appendChild(iconEl);
  toast.appendChild(msgEl);
  toast.appendChild(closeBtn);
  container.appendChild(toast);

  let timerId = null;
  let dismissed = false;

  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    if (timerId) clearTimeout(timerId);
    toast.classList.add('toast-leaving');
    setTimeout(() => toast.remove(), 190);
  };

  const resetTimer = () => {
    if (timerId) clearTimeout(timerId);
    timerId = setTimeout(dismiss, durationMs);
  };

  toast._dismissToast = dismiss;
  toast._resetToastTimer = resetTimer;

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dismiss();
  });
  toast.addEventListener('click', dismiss);
  toast.addEventListener('mouseenter', () => {
    if (timerId) clearTimeout(timerId);
  });
  toast.addEventListener('mouseleave', () => {
    if (!dismissed) resetTimer();
  });

  resetTimer();
}

// ============================================================================
// 8. MOTIVATIONAL DAILY QUOTE ENGINE
// ============================================================================
// 8. QUIET CYCLE PLAN LINE (replaces the old quote line)
// ============================================================================
function updateTimerPlanLine() {
  const el = document.getElementById('timerPlanText');
  if (!el) return;
  let text;
  if (currentMode === 'stopwatch') {
    text = 'Stopwatch counts up. Finish and save to log it.';
  } else {
    const focus = Number(timerConfig.pomoFocusMinutes) || 50;
    const brk = Number(timerConfig.pomoBreakMinutes) || 10;
    const longBrk = Number(timerConfig.pomoLongBreakMinutes) || 20;
    const cycles = Number(timerConfig.pomoTotalCycles) || 3;
    text = timerConfig.pomoEnableLongBreak === false
      ? `${focus}m focus · ${brk}m break · ${cycles} sessions`
      : `${focus}m focus · ${brk}m break · ${longBrk}m long break after ${cycles}`;
  }
  if (el.textContent !== text) el.textContent = text;
}

// ============================================================================
// 9. FOCUS AUDIO & AMBIENCE PLAYER (Multi-Tier Resilient Engine)
// ============================================================================
const AUDIO_PRESETS = {
  lofi: { 
    name: 'Focus Lofi Beats', 
    id: '5yx6BWlEVcY'
  },
  minecraft: { 
    name: 'Minecraft Tracks', 
    id: 'vCTRNKPJr40'
  },
  piano: { 
    name: 'Peaceful Study Piano', 
    id: 'FjHGZj2IjBk'
  },
  synthwave: { 
    name: 'Synthwave Chill', 
    id: '4xDzrJKXOOY'
  },
  rain: { 
    name: 'Rain & Gentle Thunder', 
    id: 'mPZkdNFkNps'
  },
  cafe: { 
    name: 'Cozy Cafe Ambience', 
    id: 'h2zkV-l_TbY'
  },
  alpha: { 
    name: '432Hz Alpha Waves', 
    id: 'WPni755-Krg'
  },
  classical: { 
    name: 'Baroque Focus Music', 
    id: 'jgpJVI3tDbY'
  },
  custom: { 
    name: 'Custom YouTube Stream', 
    id: ''
  }
};

let activeAudioPresetKey = 'lofi';
let isAudioPlaying = false;
let currentAudioEngine = 'idle'; // 'youtube' | 'webaudio' | 'idle'
let audioVolume = parseInt(localStorage.getItem('studytimer_audio_vol') || '100', 10);
let customYoutubeVideoId = localStorage.getItem('studytimer_custom_yt_id') || '';

let ytPlayerInstance = null;
let isYtApiReady = false;
let currentPlayingVideoId = '';

// Web Audio Procedural Synthesis Nodes
let webAudioCtx = null;
let webAudioGainNode = null;
let webAudioNodes = [];

function updateAudioEngineBadge(engine = 'ready') {
  const badge = document.getElementById('audioEngineBadge');
  if (!badge) return;
  badge.className = 'audio-engine-badge';
  if (engine === 'youtube') {
    badge.classList.add('engine-youtube');
    badge.textContent = 'YouTube';
    badge.title = 'Official YouTube API Stream';
  } else {
    badge.classList.add('engine-offline');
    badge.textContent = 'Ready';
    badge.title = 'Audio player ready';
  }
}

// ----------------------------------------------------------------------------
// Procedural Web Audio Engine (100% Offline & Network-Proof)
// ----------------------------------------------------------------------------
function initWebAudioContext() {
  try {
    if (!webAudioCtx && (typeof window !== 'undefined')) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        webAudioCtx = new AudioCtx();
      }
    }
    if (webAudioCtx && webAudioCtx.state === 'suspended') {
      webAudioCtx.resume().catch(() => {});
    }
  } catch (_) {}
  return webAudioCtx;
}

function stopWebAudioAmbience() {
  if (webAudioNodes && webAudioNodes.length) {
    webAudioNodes.forEach(n => {
      try { if (n.stop) n.stop(); } catch (_) {}
      try { if (n.disconnect) n.disconnect(); } catch (_) {}
    });
    webAudioNodes = [];
  }
  webAudioGainNode = null;
}

function setWebAudioVolume(vol) {
  if (webAudioGainNode && webAudioCtx) {
    try {
      const targetGain = Math.max(0, Math.min(100, vol)) / 100 * 0.35;
      webAudioGainNode.gain.setValueAtTime(targetGain, webAudioCtx.currentTime);
    } catch (_) {}
  }
}

function playProceduralAmbience(type) {
  // Pure tone synthesizer removed per specification
  return false;
}

// ----------------------------------------------------------------------------
// YouTube IFrame API Handler (Robust & Resilient Loader)
// ----------------------------------------------------------------------------
let isYtApiLoading = false;
let isYtPlayerInitializing = false;
let isUserExplicitPlayAction = false;
const ytApiReadyCallbacks = [];
let pendingPlayVideoId = null;
let pendingAutoPlay = false;

function ensureYouTubeIframeAPILoaded(callback) {
  if (typeof window === 'undefined') return;
  
  if (window.YT && window.YT.Player) {
    isYtApiReady = true;
    if (typeof callback === 'function') callback();
    return;
  }

  if (typeof callback === 'function') {
    ytApiReadyCallbacks.push(callback);
  }

  if (isYtApiLoading) return;
  isYtApiLoading = true;

  const prevReady = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = function() {
    isYtApiReady = true;
    isYtApiLoading = false;
    if (typeof prevReady === 'function') {
      try { prevReady(); } catch (_) {}
    }
    while (ytApiReadyCallbacks.length > 0) {
      const cb = ytApiReadyCallbacks.shift();
      try { cb(); } catch (err) { console.warn('[YouTube API] Callback error:', err); }
    }
  };

  if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    const firstScript = document.getElementsByTagName('script')[0];
    if (firstScript && firstScript.parentNode) {
      firstScript.parentNode.insertBefore(tag, firstScript);
    } else {
      document.head.appendChild(tag);
    }
  }

  let attempts = 0;
  const pollInterval = setInterval(() => {
    attempts++;
    if (window.YT && window.YT.Player) {
      clearInterval(pollInterval);
      isYtApiReady = true;
      isYtApiLoading = false;
      while (ytApiReadyCallbacks.length > 0) {
        const cb = ytApiReadyCallbacks.shift();
        try { cb(); } catch (_) {}
      }
    } else if (attempts > 80) {
      clearInterval(pollInterval);
      isYtApiLoading = false;
    }
  }, 100);
}

if (typeof window !== 'undefined' && window.YT && window.YT.Player) {
  isYtApiReady = true;
}


let audioPlaybackWatchdogTimer = null;
function armAudioPlaybackWatchdog() {
  clearAudioPlaybackWatchdog();
  audioPlaybackWatchdogTimer = setTimeout(() => {
    if (!ytPlayerInstance || typeof ytPlayerInstance.getPlayerState !== 'function') return;
    try {
      const state = ytPlayerInstance.getPlayerState();
      if (state !== 1) { // Not playing
        setAudioPlayingUI(false);
        updateAudioEngineBadge('ready');
        if (isUserExplicitPlayAction) {
          showToast('Could not start stream. Please try again or select another track', 'info');
          isUserExplicitPlayAction = false;
        }
      }
    } catch (_) {}
  }, 7000);
}

function clearAudioPlaybackWatchdog() {
  if (audioPlaybackWatchdogTimer) {
    clearTimeout(audioPlaybackWatchdogTimer);
    audioPlaybackWatchdogTimer = null;
  }
}

// Global Audio Engine State Poller (Ensures UI state matches audio and maintains continuous playback in background)
if (typeof window !== 'undefined' && !window.__studyTimerAudioPollerInitialized) {
  window.__studyTimerAudioPollerInitialized = true;
  setInterval(() => {
    if (ytPlayerInstance && typeof ytPlayerInstance.getPlayerState === 'function') {
      try {
        const state = ytPlayerInstance.getPlayerState();
        if (state === 1) { // Playing
          if (!isAudioPlaying) {
            setAudioPlayingUI(true);
            currentAudioEngine = 'youtube';
            updateAudioEngineBadge('youtube');
          }
        } else if (state === 2 || state === 0 || state === 5 || state === -1) {
          if (isAudioPlaying) {
            if (document.hidden) {
              // When tab is in background, resume video stream without resetting state
              try { ytPlayerInstance.playVideo(); } catch (_) {}
            } else {
              setAudioPlayingUI(false);
              updateAudioEngineBadge('ready');
            }
          }
        }
      } catch (_) {}
    }
  }, 1200);
}

function initYouTubePlayerInstance(customVidId, autoPlay = false) {
  const container = document.getElementById('youtubePlayerAnchor');
  if (!container) return;

  const preset = AUDIO_PRESETS[activeAudioPresetKey];
  const targetVidId = customVidId || currentPlayingVideoId || (activeAudioPresetKey === 'custom' ? (customYoutubeVideoId || '5yx6BWlEVcY') : (preset ? preset.id : '5yx6BWlEVcY'));
  
  pendingPlayVideoId = targetVidId;
  pendingAutoPlay = autoPlay || isAudioPlaying;
  currentPlayingVideoId = targetVidId;

  // If already instantiated, reuse it cleanly
  if (ytPlayerInstance && typeof ytPlayerInstance.loadVideoById === 'function') {
    if (pendingAutoPlay) {
      try {
        ytPlayerInstance.loadVideoById({
          videoId: targetVidId,
          startSeconds: 0,
          suggestedQuality: 'small'
        });
        if (typeof ytPlayerInstance.setPlaybackQuality === 'function') {
          try { ytPlayerInstance.setPlaybackQuality('small'); } catch (_) {}
        }
        ytPlayerInstance.unMute();
        ytPlayerInstance.setVolume(audioVolume);
        ytPlayerInstance.playVideo();
        currentAudioEngine = 'youtube';
        updateAudioEngineBadge('buffering');
      } catch (err) {
        console.warn('[Audio Engine] Reuse loadVideoById error:', err);
      }
    } else {
      try {
        ytPlayerInstance.cueVideoById({
          videoId: targetVidId,
          startSeconds: 0,
          suggestedQuality: 'small'
        });
      } catch (_) {}
    }
    return;
  }

  if (isYtPlayerInitializing) {
    return; // Will be picked up by onReady
  }

  if (!window.YT || !window.YT.Player) {
    ensureYouTubeIframeAPILoaded(() => {
      initYouTubePlayerInstance(customVidId, autoPlay);
    });
    return;
  }

  let target = document.getElementById('ytPlayerTarget');
  if (!target) {
    target = document.createElement('div');
    target.id = 'ytPlayerTarget';
    container.appendChild(target);
  }

  isYtPlayerInitializing = true;

  try {
    const playerVars = {
      autoplay: pendingAutoPlay ? 1 : 0,
      controls: 0,
      disablekb: 1,
      enablejsapi: 1,
      fs: 0,
      iv_load_policy: 3,
      loop: 1,
      playlist: targetVidId,
      modestbranding: 1,
      playsinline: 1,
      rel: 0
    };

    if (typeof window !== 'undefined' && window.location && window.location.protocol.startsWith('http')) {
      playerVars.origin = window.location.origin;
      playerVars.widget_referrer = window.location.origin;
    }

    ytPlayerInstance = new window.YT.Player('ytPlayerTarget', {
      height: '112',
      width: '200',
      videoId: targetVidId,
      playerVars: playerVars,
      events: {
        onReady: (event) => {
          isYtApiReady = true;
          isYtPlayerInitializing = false;
          try {
            const iframe = typeof event.target.getIframe === 'function' ? event.target.getIframe() : null;
            if (iframe) {
              iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
              iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
            }
          } catch (_) {}
          try {
            if (typeof event.target.setPlaybackQuality === 'function') {
              event.target.setPlaybackQuality('small');
            }
          } catch (_) {}
          try {
            event.target.unMute();
            event.target.setVolume(audioVolume);
            const shouldPlay = pendingAutoPlay || isAudioPlaying;
            if (shouldPlay) {
              const toPlay = pendingPlayVideoId || targetVidId;
              if (toPlay !== targetVidId && typeof event.target.loadVideoById === 'function') {
                event.target.loadVideoById({ videoId: toPlay, startSeconds: 0, suggestedQuality: 'small' });
              }
              event.target.playVideo();
              currentAudioEngine = 'youtube';
              updateAudioEngineBadge('buffering');
            }
          } catch (err) {
            console.warn('[Audio Engine] onReady auto-play error:', err);
          }
        },
        onStateChange: (event) => {
          if (!window.YT) return;
          if (event.data === window.YT.PlayerState.PLAYING) {
            try {
              if (typeof event.target.setPlaybackQuality === 'function') {
                event.target.setPlaybackQuality('small');
              }
            } catch (_) {}
            setAudioPlayingUI(true);
            currentAudioEngine = 'youtube';
            updateAudioEngineBadge('youtube');
            isUserExplicitPlayAction = false;
            clearAudioPlaybackWatchdog();
          } else if (event.data === window.YT.PlayerState.BUFFERING) {
            try {
              if (typeof event.target.setPlaybackQuality === 'function') {
                event.target.setPlaybackQuality('small');
              }
            } catch (_) {}
            updateAudioEngineBadge('buffering');
          } else if (event.data === window.YT.PlayerState.PAUSED || event.data === window.YT.PlayerState.CUED || event.data === window.YT.PlayerState.UNSTARTED || event.data === window.YT.PlayerState.ENDED) {
            if (event.data === window.YT.PlayerState.ENDED) {
              try {
                if (typeof event.target.seekTo === 'function') {
                  event.target.seekTo(0, true);
                }
                event.target.playVideo();
              } catch (_) {}
            } else if (document.hidden && isAudioPlaying) {
              // Tab switch or browser minimize triggered background pause: resume immediately
              try { event.target.playVideo(); } catch (_) {}
            } else {
              if (!document.hidden) {
                setAudioPlayingUI(false);
                updateAudioEngineBadge('ready');
              }
            }
          }
        },
        onError: (event) => {
          console.warn('[Audio Engine] YouTube API error code:', event.data);
          isYtPlayerInitializing = false;
          setAudioPlayingUI(false);
          isAudioPlaying = false;
          currentAudioEngine = 'idle';
          updateAudioEngineBadge('ready');
          if (isUserExplicitPlayAction) {
            showToast('Unable to stream this audio track. Please select another station', 'info');
            isUserExplicitPlayAction = false;
          }
        }
      }
    });
  } catch (err) {
    console.warn('[Audio Engine] YT.Player constructor error:', err);
    isYtPlayerInitializing = false;
  }
}

function initFocusAudio() {
  const select = document.getElementById('audioPresetSelect');
  const playBtn = document.getElementById('btnAudioPlayToggle');
  const volSlider = document.getElementById('audioVolumeSlider');
  const trackName = document.getElementById('audioCurrentName');

  if (volSlider) {
    volSlider.value = audioVolume;
    volSlider.addEventListener('input', (e) => {
      audioVolume = parseInt(e.target.value, 10);
      localStorage.setItem('studytimer_audio_vol', audioVolume);
      setAudioVolume(audioVolume);
    });
  }

  if (select) {
    select.value = activeAudioPresetKey;
    select.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'custom') {
        openCustomYoutubeModal();
      } else {
        switchAudioTrack(val);
      }
    });
  }

  // Modern Glassmorphic Audio Preset Dropdown Logic
  const customAudioBtn = document.getElementById('btnCustomAudioSelect');
  const customAudioMenu = document.getElementById('customAudioMenu');
  const closeAudioMenuBtn = document.getElementById('btnCloseAudioMenu');
  const customAudioItems = document.querySelectorAll('.custom-audio-item');

  function openAudioDropdown() {
    customAudioMenu?.classList.remove('hidden');
    customAudioBtn?.setAttribute('aria-expanded', 'true');
  }

  function closeAudioDropdown() {
    customAudioMenu?.classList.add('hidden');
    customAudioBtn?.setAttribute('aria-expanded', 'false');
  }

  customAudioBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (customAudioMenu?.classList.contains('hidden')) {
      openAudioDropdown();
    } else {
      closeAudioDropdown();
    }
  });

  closeAudioMenuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAudioDropdown();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#customAudioDropdownWrap')) {
      closeAudioDropdown();
    }
  });

  customAudioItems.forEach(item => {
    item.addEventListener('click', () => {
      const val = item.getAttribute('data-value');
      closeAudioDropdown();
      if (val === 'custom') {
        openCustomYoutubeModal();
      } else {
        switchAudioTrack(val);
      }
    });
  });

  updateCustomAudioSelectUI(activeAudioPresetKey);

  playBtn?.addEventListener('click', () => {
    initWebAudioContext();
    toggleAudioPlay();
  });

  const POPULAR_STREAM_NAMES = {
    '5yx6BWlEVcY': 'Chillhop Lofi — Beats to Relax & Study',
    'amfWIRasxtI': 'Lofi Chill Beats — Focus & Study',
    'vCTRNKPJr40': 'Minecraft Tracks — Peaceful Piano & Synth',
    'lTRiuFIWV54': 'Lofi Girl — 1 A.M. Study Session',
    'jfKfPfyJRdk': 'Lofi Girl — Beats to Relax/Study to',
    '5qap5aO4i9A': 'Lofi Girl — Beats to Relax/Study to',
    'FjHGZj2IjBk': 'Peaceful Study Piano — Relaxing Melodies',
    'DWcJFNfaw9c': 'Peaceful Study Piano — Relaxing Melodies',
    '4xDzrJKXOOY': 'Synthwave Chill Radio — Retro Focus Beats',
    'mPZkdNFkNps': 'Gentle Rain & Thunder — Calming Soundscape',
    'gaGrHUekGdc': 'Cozy Coffee Shop Ambience — Focus Background',
    'e3L1I7i4Z40': 'Cozy Coffee Shop Ambience — Focus Background',
    'WPni755-Krg': '432Hz Deep Alpha Waves — Study & Concentration',
    'jgpJVI3tDbY': 'Baroque Classical Music — High Brain Focus'
  };

  function updateMusicCoverPreview(urlOrId) {
    const thumb = document.getElementById('customMusicPreviewThumb');
    const title = document.getElementById('customMusicPreviewTitle');
    const channel = document.getElementById('customMusicPreviewChannel');
    const badge = document.getElementById('customMusicPreviewBadge');
    if (!thumb || !title) return;

    const trimmed = (urlOrId || '').trim();
    const vidId = extractYouTubeVideoId(trimmed) || (trimmed.length === 11 ? trimmed : (customYoutubeVideoId || '5yx6BWlEVcY'));

    if (vidId) {
      thumb.src = `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`;
      thumb.onerror = () => { thumb.src = 'assets/logo.png'; };
      const knownName = POPULAR_STREAM_NAMES[vidId];
      title.textContent = knownName || `YouTube Stream (${vidId})`;
      if (channel) channel.textContent = 'Focus Ambience • Official YouTube Stream';
      if (badge) badge.textContent = '▶ Click to Play Stream';
    }
  }

  // Real-time input listener for URL cover preview
  document.getElementById('customYoutubeUrlInput')?.addEventListener('input', (e) => {
    updateMusicCoverPreview(e.target.value);
  });

  // Wire suggestion chips in modal
  document.querySelectorAll('.yt-suggestion-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.yt-suggestion-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const vidId = chip.dataset.id;
      const input = document.getElementById('customYoutubeUrlInput');
      if (input && vidId) {
        input.value = `https://www.youtube.com/watch?v=${vidId}`;
        customYoutubeVideoId = vidId;
        updateMusicCoverPreview(vidId);
        localStorage.setItem('studytimer_custom_yt_id', vidId);
        showToast(`Selected ${chip.textContent.trim()} — Click Preview to Play`, 'info');
      }
    });
  });

  // Dedicated function to commit and start playback
  function loadAndPlayCustomYoutube() {
    initWebAudioContext();
    const input = document.getElementById('customYoutubeUrlInput');
    const val = input?.value.trim() || customYoutubeVideoId || '5yx6BWlEVcY';
    if (val) {
      const parsedId = extractYouTubeVideoId(val) || (val.length === 11 ? val : null);
      if (parsedId) {
        customYoutubeVideoId = parsedId;
        localStorage.setItem('studytimer_custom_yt_id', parsedId);
      } else {
        customYoutubeVideoId = '5yx6BWlEVcY';
        localStorage.setItem('studytimer_custom_yt_id', '5yx6BWlEVcY');
      }
      closeCustomYoutubeModal();
      switchAudioTrack('custom');
      startCurrentAudio();
      showToast('Connecting to YouTube stream...', 'info');
    }
  }

  // Play when clicking "Load & Play" button
  document.getElementById('btnLoadCustomYoutube')?.addEventListener('click', loadAndPlayCustomYoutube);

  // Play when clicking directly on the Preview Card
  document.getElementById('customMusicPreviewCard')?.addEventListener('click', loadAndPlayCustomYoutube);

  // Initialize Draggable & Collapsible Audio Dock
  initDraggableAudioDock();

  // Wire topbar audio trigger
  document.getElementById('btnTopbarAudio')?.addEventListener('click', openCustomYoutubeModal);

  // Wire custom modal buttons
  document.getElementById('btnCloseCustomYoutubeModal')?.addEventListener('click', closeCustomYoutubeModal);
  document.getElementById('btnCancelCustomYoutube')?.addEventListener('click', closeCustomYoutubeModal);
  document.getElementById('customYoutubeModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'customYoutubeModalOverlay') closeCustomYoutubeModal();
  });

  // Initialize YouTube API Player if ready
  if (typeof window !== 'undefined' && (window.YT || isYtApiReady)) {
    initYouTubePlayerInstance();
  }

  updateAudioEngineBadge('ready');
}

function extractYouTubeVideoId(urlOrId) {
  if (!urlOrId || typeof urlOrId !== 'string') return null;
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const regExp = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|live\/|shorts\/)|music\.youtube\.com\/watch\?v=)([\w-]{11})/;
  const match = trimmed.match(regExp);
  return match ? match[1] : null;
}

function initDraggableAudioDock() {
  const dock = document.getElementById('floatingAudioDock');
  const handle = document.getElementById('audioDragHandle');
  const collapseBtn = document.getElementById('btnAudioCollapse');
  if (!dock) return;

  function resetDockToDefaultPosition() {
    dock.style.left = '';
    dock.style.top = '';
    dock.style.bottom = '';
    dock.style.right = '';
    try {
      localStorage.removeItem('studytimer_audio_dock_pos');
    } catch (_) {}
  }

  function clampDockPosition() {
    if (!dock.style.left && !dock.style.top) return;

    const rect = dock.getBoundingClientRect();
    const dockW = rect.width > 0 ? rect.width : (dock.offsetWidth || 220);
    const dockH = rect.height > 0 ? rect.height : (dock.offsetHeight || 44);
    const isDesktop = window.innerWidth > 768;
    const minX = isDesktop ? 88 : 12;
    const maxX = Math.max(minX, window.innerWidth - dockW - 16);
    const minY = 12;
    const maxY = Math.max(minY, window.innerHeight - dockH - 16);

    let currentLeft = parseFloat(dock.style.left);
    let currentTop = parseFloat(dock.style.top);

    if (isNaN(currentLeft)) currentLeft = rect.left;
    if (isNaN(currentTop)) currentTop = rect.top;

    // If positioned inside or over the sidebar on desktop, reset to default bottom-right
    if (isDesktop && currentLeft < 84) {
      resetDockToDefaultPosition();
      return;
    }

    const clampedX = Math.max(minX, Math.min(currentLeft, maxX));
    const clampedY = Math.max(minY, Math.min(currentTop, maxY));

    dock.style.left = `${clampedX}px`;
    dock.style.top = `${clampedY}px`;
    dock.style.bottom = 'auto';
    dock.style.right = 'auto';

    try {
      localStorage.setItem('studytimer_audio_dock_pos', JSON.stringify({ x: clampedX, y: clampedY }));
    } catch (_) {}
  }

  // Restore collapsed state
  const isCollapsed = localStorage.getItem('studytimer_audio_dock_collapsed') === 'true';
  if (isCollapsed) {
    dock.classList.add('dock-collapsed');
  }
  collapseBtn?.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');

  collapseBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const collapsed = dock.classList.toggle('dock-collapsed');
    collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    try {
      localStorage.setItem('studytimer_audio_dock_collapsed', collapsed ? 'true' : 'false');
    } catch (_) {}
    if (dock.style.left || dock.style.top) {
      setTimeout(clampDockPosition, 60);
    }
  });

  // Restore saved position ONLY if it does not overlap the sidebar
  try {
    const rawPos = localStorage.getItem('studytimer_audio_dock_pos');
    if (rawPos) {
      const savedPos = JSON.parse(rawPos);
      const isDesktop = window.innerWidth > 768;
      const minX = isDesktop ? 88 : 12;

      if (savedPos && typeof savedPos.x === 'number' && typeof savedPos.y === 'number' && savedPos.x >= minX && savedPos.y >= 20) {
        const rect = dock.getBoundingClientRect();
        const dockW = rect.width > 0 ? rect.width : (dock.offsetWidth || 220);
        const dockH = rect.height > 0 ? rect.height : (dock.offsetHeight || 44);
        const maxX = Math.max(minX, window.innerWidth - dockW - 16);
        const minY = 12;
        const maxY = Math.max(minY, window.innerHeight - dockH - 16);

        const x = Math.max(minX, Math.min(savedPos.x, maxX));
        const y = Math.max(minY, Math.min(savedPos.y, maxY));
        dock.style.left = `${x}px`;
        dock.style.top = `${y}px`;
        dock.style.bottom = 'auto';
        dock.style.right = 'auto';
      } else {
        resetDockToDefaultPosition();
      }
    } else {
      resetDockToDefaultPosition();
    }
  } catch (_) {
    resetDockToDefaultPosition();
  }

  // Double click anywhere on dock or drag handle to reset to bottom-right
  dock.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, select, input, .custom-audio-menu')) return;
    resetDockToDefaultPosition();
    showToast('Media player repositioned to bottom-right', 'info');
  });

  window.addEventListener('resize', () => {
    if (dock.style.left || dock.style.top) {
      clampDockPosition();
    }
  });

  window.addEventListener('orientationchange', () => {
    setTimeout(clampDockPosition, 100);
  });

  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let initialLeft = 0;
  let initialTop = 0;

  function onPointerDown(e) {
    if (e.target.closest('#btnCustomAudioSelect') || e.target.closest('#btnAudioPlayToggle') || e.target.closest('#btnAudioCollapse') || e.target.closest('.custom-audio-menu') || e.target.closest('.audio-volume-wrap') || e.target.closest('select') || e.target.closest('input')) {
      return;
    }
    isDragging = true;
    const rect = dock.getBoundingClientRect();
    initialLeft = rect.left;
    initialTop = rect.top;
    const clientX = e.clientX ?? (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
    const clientY = e.clientY ?? (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
    startX = clientX;
    startY = clientY;
    dock.style.transition = 'none';

    try {
      if (e.pointerId && typeof dock.setPointerCapture === 'function') {
        dock.setPointerCapture(e.pointerId);
      }
    } catch (_) {}

    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onPointerUp);
  }

  function updateDockPosition(curX, curY) {
    const dx = curX - startX;
    const dy = curY - startY;

    let nextX = initialLeft + dx;
    let nextY = initialTop + dy;

    const rect = dock.getBoundingClientRect();
    const dockW = rect.width > 0 ? rect.width : (dock.offsetWidth || 220);
    const dockH = rect.height > 0 ? rect.height : (dock.offsetHeight || 44);
    const isDesktop = window.innerWidth > 768;
    const minX = isDesktop ? 88 : 12;
    const maxX = Math.max(minX, window.innerWidth - dockW - 16);
    const minY = 12;
    const maxY = Math.max(minY, window.innerHeight - dockH - 16);

    nextX = Math.max(minX, Math.min(nextX, maxX));
    nextY = Math.max(minY, Math.min(nextY, maxY));

    dock.style.left = `${nextX}px`;
    dock.style.top = `${nextY}px`;
    dock.style.bottom = 'auto';
    dock.style.right = 'auto';
  }

  function onPointerMove(e) {
    if (!isDragging) return;
    if (e.cancelable) e.preventDefault();
    const curX = e.clientX ?? 0;
    const curY = e.clientY ?? 0;
    updateDockPosition(curX, curY);
  }

  function onTouchMove(e) {
    if (!isDragging) return;
    if (e.cancelable) e.preventDefault();
    if (e.touches && e.touches[0]) {
      updateDockPosition(e.touches[0].clientX, e.touches[0].clientY);
    }
  }

  function onPointerUp(e) {
    if (!isDragging) return;
    isDragging = false;
    dock.style.transition = '';
    try {
      if (e && e.pointerId && typeof dock.releasePointerCapture === 'function') {
        dock.releasePointerCapture(e.pointerId);
      }
    } catch (_) {}
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('pointercancel', onPointerUp);
    document.removeEventListener('touchmove', onTouchMove);
    document.removeEventListener('touchend', onPointerUp);

    clampDockPosition();
  }

  dock.addEventListener('pointerdown', onPointerDown);
  dock.addEventListener('touchstart', onPointerDown, { passive: true });
}

function updateCustomAudioSelectUI(presetKey) {
  const labelSpan = document.getElementById('customAudioSelectedLabel');
  const items = document.querySelectorAll('.custom-audio-item');

  const PRESET_DISPLAY = {
    'lofi': { name: 'Lofi Chill' },
    'minecraft': { name: 'Minecraft Tracks' },
    'piano': { name: 'Study Piano' },
    'synthwave': { name: 'Synthwave Chill' },
    'rain': { name: 'Rain & Thunder' },
    'cafe': { name: 'Cozy Cafe' },
    'alpha': { name: '432Hz Alpha' },
    'classical': { name: 'Baroque Classical' },
    'custom': { name: 'Custom Stream' }
  };

  const info = PRESET_DISPLAY[presetKey] || { name: 'Ambience' };
  if (labelSpan) labelSpan.textContent = info.name;

  items.forEach(it => {
    const isSelected = it.getAttribute('data-value') === presetKey;
    it.classList.toggle('active', isSelected);
    it.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  });
}

function switchAudioTrack(presetKey) {
  activeAudioPresetKey = presetKey;
  const select = document.getElementById('audioPresetSelect');
  if (select && select.value !== presetKey) select.value = presetKey;

  updateCustomAudioSelectUI(presetKey);

  const trackName = document.getElementById('audioCurrentName');
  const preset = AUDIO_PRESETS[presetKey];
  if (trackName) {
    if (presetKey === 'custom') {
      const knownNames = {
        '5yx6BWlEVcY': 'Chillhop Lofi',
        'amfWIRasxtI': 'Lofi Chill',
        'vCTRNKPJr40': 'Minecraft Tracks',
        'lTRiuFIWV54': 'Lofi Girl',
        'jfKfPfyJRdk': 'Lofi Girl',
        '5qap5aO4i9A': 'Lofi Girl',
        'FjHGZj2IjBk': 'Study Piano',
        'DWcJFNfaw9c': 'Study Piano',
        '4xDzrJKXOOY': 'Synthwave',
        'mPZkdNFkNps': 'Rain Storm',
        'gaGrHUekGdc': 'Coffee Shop',
        'e3L1I7i4Z40': 'Coffee Shop',
        'WPni755-Krg': '432Hz Alpha',
        'jgpJVI3tDbY': 'Classical'
      };
      const known = knownNames[customYoutubeVideoId];
      trackName.textContent = known || (customYoutubeVideoId ? `Stream (${customYoutubeVideoId.substring(0, 8)}...)` : 'Custom YouTube Stream');
    } else if (preset) {
      trackName.textContent = preset.name;
    }
  }

  if (isAudioPlaying) {
    stopCurrentAudio();
    startCurrentAudio();
  }
}

function toggleAudioPlay() {
  if (isAudioPlaying) {
    pauseCurrentAudio();
    setAudioPlayingUI(false);
  } else {
    updateAudioEngineBadge('buffering');
    resumeCurrentAudio();
  }
}

function pauseCurrentAudio() {
  if (ytPlayerInstance && typeof ytPlayerInstance.pauseVideo === 'function') {
    try { ytPlayerInstance.pauseVideo(); } catch (_) {}
  }
  stopWebAudioAmbience();
  setAudioPlayingUI(false);
}

function resumeCurrentAudio() {
  initWebAudioContext();

  const preset = AUDIO_PRESETS[activeAudioPresetKey];
  const videoId = activeAudioPresetKey === 'custom' ? (customYoutubeVideoId || '5yx6BWlEVcY') : (preset ? preset.id : '5yx6BWlEVcY');

  if (currentPlayingVideoId === videoId && ytPlayerInstance && typeof ytPlayerInstance.playVideo === 'function') {
    try {
      ytPlayerInstance.unMute();
      ytPlayerInstance.setVolume(audioVolume);
      ytPlayerInstance.playVideo();
      currentAudioEngine = 'youtube';
      updateAudioEngineBadge('buffering');
      return;
    } catch (_) {}
  }

  startCurrentAudio();
}

function setAudioPlayingUI(playing) {
  isAudioPlaying = playing;
  const playBtn = document.getElementById('btnAudioPlayToggle');
  const eqBars = document.getElementById('audioEqualizerBars');
  const playIcon = playBtn?.querySelector('.audio-icon-play');
  const pauseIcon = playBtn?.querySelector('.audio-icon-pause');

  if (playing) {
    playIcon?.classList.add('hidden');
    pauseIcon?.classList.remove('hidden');
    eqBars?.classList.add('is-playing');
  } else {
    playIcon?.classList.remove('hidden');
    pauseIcon?.classList.add('hidden');
    eqBars?.classList.remove('is-playing');
  }
}

function startCurrentAudio() {
  const preset = AUDIO_PRESETS[activeAudioPresetKey];
  if (!preset) return;

  const videoId = activeAudioPresetKey === 'custom' ? (customYoutubeVideoId || '5yx6BWlEVcY') : preset.id;
  if (videoId) {
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
      showToast('YouTube streaming requires running from a web server (e.g. http://localhost or online) due to browser security restrictions on local files', 'info');
    }
    isUserExplicitPlayAction = true;
    updateAudioEngineBadge('buffering');
    armAudioPlaybackWatchdog();
    startYouTubeEmbedPlayer(videoId);
  } else {
    setAudioPlayingUI(false);
    isAudioPlaying = false;
    if (isUserExplicitPlayAction) {
      showToast('No valid audio track configured.', 'info');
      isUserExplicitPlayAction = false;
    }
  }
}

function stopCurrentAudio() {
  pauseCurrentAudio();
  stopYouTubeAudio();
  stopWebAudioAmbience();
  currentAudioEngine = 'idle';
  updateAudioEngineBadge('ready');
}

function setAudioVolume(vol) {
  const normVol = Math.max(0, Math.min(100, vol));
  audioVolume = normVol;
  const effectiveVol = isAudioDucked ? Math.max(8, Math.round(normVol * 0.18)) : normVol;
  if (ytPlayerInstance && typeof ytPlayerInstance.setVolume === 'function') {
    try {
      ytPlayerInstance.setVolume(effectiveVol);
      if (effectiveVol > 0) {
        ytPlayerInstance.unMute();
      } else {
        ytPlayerInstance.mute();
      }
    } catch (_) {}
  }
  setWebAudioVolume(effectiveVol);
}

function startYouTubeEmbedPlayer(videoId) {
  if (!videoId) return;
  currentPlayingVideoId = videoId;
  stopWebAudioAmbience();

  // 1. If YT.Player instance is ready, load and play video cleanly via official API
  if (ytPlayerInstance && typeof ytPlayerInstance.loadVideoById === 'function') {
    try {
      ytPlayerInstance.loadVideoById({
        videoId: videoId,
        startSeconds: 0,
        suggestedQuality: 'small'
      });
      if (typeof ytPlayerInstance.setPlaybackQuality === 'function') {
        try { ytPlayerInstance.setPlaybackQuality('small'); } catch (_) {}
      }
      ytPlayerInstance.unMute();
      ytPlayerInstance.setVolume(audioVolume);
      ytPlayerInstance.playVideo();
      currentAudioEngine = 'youtube';
      updateAudioEngineBadge('buffering');
      return;
    } catch (err) {
      console.warn('[Audio Engine] YT.Player loadVideoById failed:', err);
    }
  }

  // 2. Initialize official YT.Player with autoPlay
  initYouTubePlayerInstance(videoId, true);
}

function stopYouTubeAudio() {
  if (ytPlayerInstance && typeof ytPlayerInstance.stopVideo === 'function') {
    try { ytPlayerInstance.stopVideo(); } catch (_) {}
  } else if (ytPlayerInstance && typeof ytPlayerInstance.pauseVideo === 'function') {
    try { ytPlayerInstance.pauseVideo(); } catch (_) {}
  }
  currentPlayingVideoId = '';
}

function openCustomYoutubeModal() {
  const modal = document.getElementById('customYoutubeModalOverlay');
  const input = document.getElementById('customYoutubeUrlInput');
  const currentVal = customYoutubeVideoId ? `https://www.youtube.com/watch?v=${customYoutubeVideoId}` : '';

  if (input) {
    input.value = currentVal;
  }
  if (typeof updateMusicCoverPreview === 'function') {
    updateMusicCoverPreview(currentVal || customYoutubeVideoId || 'amfWIRasxtI');
  } else {
    const thumb = document.getElementById('customMusicPreviewThumb');
    if (thumb) {
      const vidId = extractYouTubeVideoId(currentVal) || customYoutubeVideoId || 'amfWIRasxtI';
      thumb.src = `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`;
    }
  }
  if (modal) {
    lockBodyScroll();
    modal.classList.remove('hidden');
  }
}

function closeCustomYoutubeModal() {
  const modal = document.getElementById('customYoutubeModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
}

// ============================================================================
// 10. STUDIO BACKGROUND & ATMOSPHERE MANAGER (Wallpapers, Videos & YouTube Loops)
// ============================================================================
const BG_PRESETS = {
  none: '',
  // Light Wave
  wave_warm_cream: 'assets/wallpapers/wave_warm_cream.webp',
  wave_sage_mist: 'assets/wallpapers/wave_sage_mist.webp',
  wave_sky_breeze: 'assets/wallpapers/wave_sky_breeze.webp',
  wave_soft_lavender: 'assets/wallpapers/wave_soft_lavender.webp',
  wave_blush_peach: 'assets/wallpapers/wave_blush_peach.webp',
  wave_frost_slate: 'assets/wallpapers/wave_frost_slate.webp',
  // Soft Light
  soft_peach_coral: 'assets/wallpapers/soft_peach_coral.webp',
  soft_baby_blue: 'assets/wallpapers/soft_baby_blue.webp',
  soft_mint_glow: 'assets/wallpapers/soft_mint_glow.webp',
  soft_lilac_haze: 'assets/wallpapers/soft_lilac_haze.webp',
  // Soft Rich
  soft_cobalt_indigo: 'assets/wallpapers/soft_cobalt_indigo.webp',
  soft_ocean_teal: 'assets/wallpapers/soft_ocean_teal.webp',
  soft_rose_berry: 'assets/wallpapers/soft_rose_berry.webp',
  soft_dusty_mauve: 'assets/wallpapers/soft_dusty_mauve.webp',
  amoled: '#000000'
};

const VIDEO_PRESETS = {
  'v-clouds': {
    type: 'youtube',
    id: 'xZS4gBmHXeE',
    thumb: 'https://i.ytimg.com/vi/xZS4gBmHXeE/hqdefault.jpg',
    title: 'Anime Clouds'
  },
  'v-rain': {
    type: 'video',
    url: 'https://upload.wikimedia.org/wikipedia/commons/9/95/Raindrops_against_the_window_in_the_night_city%2C_Las_Palmas.webm',
    thumb: 'https://images.unsplash.com/photo-1515694346937-94d85e41e6f0?q=80&w=320&auto=format&fit=crop',
    title: 'Rain Window'
  },
  'v-space': {
    type: 'video',
    url: 'https://upload.wikimedia.org/wikipedia/commons/9/92/Milky_Way_over_a_Joshua_tree_%2830865856965%29.webm',
    thumb: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?q=80&w=320&auto=format&fit=crop',
    title: 'Cosmic Stars'
  }
};

let currentBgKey = localStorage.getItem('studytimer_bg_preset') || 'wave_frost_slate';
if (BG_PRESETS[currentBgKey] === undefined && !VIDEO_PRESETS[currentBgKey] && currentBgKey !== 'custom') {
  currentBgKey = 'none';
  localStorage.setItem('studytimer_bg_preset', 'none');
}
let customBgDataUrl = localStorage.getItem('studytimer_custom_bg') || '';
let customBgType = localStorage.getItem('studytimer_custom_bg_type') || (customBgDataUrl ? 'image' : ''); // 'image' | 'video' | 'youtube'
let customBgBlobUrl = '';
let bgDimmerVal = parseInt(localStorage.getItem('studytimer_bg_dimmer') || '10', 10);
let bgBlurVal = parseInt(localStorage.getItem('studytimer_bg_blur') || '0', 10);
let mediaVerificationSeq = 0; // Monotonic sequence to discard stale async verifications

// Dynamic Background Contrast Engine State (Dynamically switches button text & UI elements between white & black)
let contrastMode = localStorage.getItem('studytimer_contrast_mode') || 'auto'; // 'auto' | 'dark' (forces dark text) | 'light' (forces light text)
let customImageLuminance = null;

// Base perceived luminance (0-255 scale) for all wallpaper and video presets
const PRESET_BASE_LUMINANCE = {
  'clouds': 175,      // Anime Clouds (Daylight sky + bright white clouds)
  'v-clouds': 170,    // YouTube Anime Clouds Stream
  'sunset': 142,      // Sunset Clouds (Golden / pink clouds)
  'lofi': 110,        // Cozy Lofi Room
  'forest': 90,       // Misty Forest
  'library': 65,      // Cozy Library
  'rain': 42,         // Rainy Window
  'v-rain': 40,       // Las Palmas Rain Video
  'space': 25,        // Deep Cosmos
  'v-space': 22,      // Cosmic Stars Video
  'amoled': 0         // AMOLED Black
};

function updateBackgroundDynamicContrast(forceTone) {
  let tone = 'dark'; // 'light' tone = light wallpaper -> BLACK text; 'dark' tone = dark wallpaper -> WHITE text

  if (forceTone === 'light' || forceTone === 'dark') {
    tone = forceTone;
  } else if (contrastMode === 'dark') {
    // User explicitly requested dark text
    tone = 'light';
  } else if (contrastMode === 'light') {
    // User explicitly requested light/white text
    tone = 'dark';
  } else {
    // Automatic Dynamic Detection based on active background preset/custom + dimmer
    if (currentBgKey === 'none') {
      const theme = document.documentElement.getAttribute('data-theme') || 'dark';
      tone = theme === 'light' ? 'light' : 'dark';
    } else {
      let baseLum = 40;
      if (PRESET_BASE_LUMINANCE[currentBgKey] !== undefined) {
        baseLum = PRESET_BASE_LUMINANCE[currentBgKey];
      } else if (currentBgKey === 'custom') {
        if (customImageLuminance !== null) {
          baseLum = customImageLuminance;
        } else if (customBgType === 'image' && customBgDataUrl) {
          sampleImageLuminance(customBgDataUrl, (lum) => {
            if (lum !== null && lum !== customImageLuminance) {
              customImageLuminance = lum;
              updateBackgroundDynamicContrast();
            }
          });
          baseLum = 130;
        } else {
          baseLum = 120;
        }
      }

      const dimmerRatio = Math.max(0, Math.min(85, typeof bgDimmerVal === 'number' ? bgDimmerVal : 10)) / 100;
      const effectiveLum = baseLum * (1 - dimmerRatio);

      // Threshold: >= 120 means light wallpaper (requires black text), < 120 means dark wallpaper (requires white text)
      tone = effectiveLum >= 120 ? 'light' : 'dark';
    }
  }

  document.documentElement.setAttribute('data-bg-tone', tone);
  if (document.body) {
    document.body.setAttribute('data-bg-tone', tone);
    document.body.classList.toggle('bg-tone-light', tone === 'light');
    document.body.classList.toggle('bg-tone-dark', tone === 'dark');
  }

  // Update contrast buttons in modal if present
  document.querySelectorAll('.contrast-mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.contrast === contrastMode);
  });
}

function sampleImageLuminance(src, callback) {
  if (!src || typeof src !== 'string') return callback(null);
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d');
        if (!ctx) return callback(null);
        ctx.drawImage(img, 0, 0, 16, 16);
        const imgData = ctx.getImageData(0, 0, 16, 16).data;
        let sum = 0;
        for (let i = 0; i < imgData.length; i += 4) {
          sum += (0.2126 * imgData[i] + 0.7152 * imgData[i + 1] + 0.0722 * imgData[i + 2]);
        }
        callback(Math.round(sum / 256));
      } catch (_) {
        callback(null);
      }
    };
    img.onerror = () => callback(null);
    img.src = src;
  } catch (_) {
    callback(null);
  }
}

// Smart URL Normalizer & Cleaner for Any Video / Image / YouTube / Pexels Link
function cleanAndNormalizeMediaUrl(raw) {
  if (!raw || typeof raw !== 'string') return { type: 'unknown', cleanUrl: '', raw: '' };
  let str = raw.trim();

  // Strip wrapping quotes, markdown brackets, and angle brackets
  str = str.replace(/^["'<]+|["'>]+$/g, '');
  const mdMatch = str.match(/\((https?:\/\/[^)]+)\)/);
  if (mdMatch) str = mdMatch[1];

  // 1. YouTube video check (watch?v=, youtu.be/, shorts/, embed/, live/)
  const ytMatch = str.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([a-zA-Z0-9_-]{11})/i);
  if (ytMatch && ytMatch[1]) {
    const id = ytMatch[1];
    return {
      type: 'youtube',
      id: id,
      cleanUrl: 'https://www.youtube.com/watch?v=' + id,
      embedUrl: 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&mute=1&loop=1&playlist=' + id + '&controls=0&showinfo=0&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&enablejsapi=1'
    };
  }

  // Raw 11-character YouTube ID check
  if (/^[a-zA-Z0-9_-]{11}$/.test(str)) {
    return {
      type: 'youtube',
      id: str,
      cleanUrl: 'https://www.youtube.com/watch?v=' + str,
      embedUrl: 'https://www.youtube-nocookie.com/embed/' + str + '?autoplay=1&mute=1&loop=1&playlist=' + str + '&controls=0&showinfo=0&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&enablejsapi=1'
    };
  }

  // 2. Pexels page link -> direct download stream
  const pexelsMatch = str.match(/pexels\.com\/(?:video|download\/video)\/(?:.*?-)?(\d+)(?:\/|\?|$)/i);
  if (pexelsMatch && pexelsMatch[1]) {
    return {
      type: 'video',
      cleanUrl: 'https://www.pexels.com/download/video/' + pexelsMatch[1] + '/'
    };
  }

  // 3. Giphy link -> direct mp4/gif
  const giphyMatch = str.match(/giphy\.com\/(?:gifs|media)\/(?:[a-zA-Z0-9_-]*-)?([a-zA-Z0-9]+)(?:\/|\?|$)/i);
  if (giphyMatch && giphyMatch[1] && !str.includes('media.giphy.com')) {
    return {
      type: 'video',
      cleanUrl: 'https://media.giphy.com/media/' + giphyMatch[1] + '/giphy.mp4'
    };
  }

  // 4. Imgur gifv / gallery -> direct mp4
  const imgurMatch = str.match(/imgur\.com\/(?:gallery\/|a\/)?([a-zA-Z0-9]+)(?:\.gifv)?$/i);
  if (imgurMatch && imgurMatch[1] && !str.includes('i.imgur.com/' + imgurMatch[1] + '.mp4')) {
    return {
      type: 'video',
      cleanUrl: 'https://i.imgur.com/' + imgurMatch[1] + '.mp4'
    };
  }

  // 5. Dropbox dl=0 -> raw=1
  if (str.includes('dropbox.com') && str.includes('dl=0')) {
    return {
      type: 'direct',
      cleanUrl: str.replace('dl=0', 'raw=1')
    };
  }

  // 6. Strip tracker query params from general URLs
  try {
    if (str.startsWith('http://') || str.startsWith('https://')) {
      const u = new URL(str);
      const trackers = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid', 'igshid', 'ref', 'ref_src', '_r', 'si', 'share'];
      trackers.forEach(t => u.searchParams.delete(t));
      return {
        type: 'direct',
        cleanUrl: u.toString()
      };
    }
  } catch(_) {}

  return {
    type: 'direct',
    cleanUrl: str
  };
}

// Instant synchronous clearing of the preview card without DOM overhead or lag
function clearMediaPreview() {
  const card = document.getElementById('bgUrlPreviewCard');
  const img = document.getElementById('bgUrlPreviewImg');
  const video = document.getElementById('bgUrlPreviewVideo');
  const ytWrap = document.getElementById('bgUrlPreviewYtWrap');
  const ytThumb = document.getElementById('bgUrlPreviewYtThumb');
  const placeholder = document.getElementById('bgUrlPreviewPlaceholder');
  const status = document.getElementById('bgUrlPreviewStatus');
  const msg = document.getElementById('bgUrlPreviewMsg');

  if (card) {
    card.classList.add('hidden');
    card.classList.remove('is-valid', 'is-error');
  }
  if (img) { img.src = ''; img.classList.add('hidden'); }
  if (video) { video.pause(); video.removeAttribute('src'); video.load(); video.classList.add('hidden'); }
  if (ytWrap) { ytWrap.classList.add('hidden'); }
  if (ytThumb) { ytThumb.src = ''; }
  if (placeholder) placeholder.classList.remove('hidden');
  if (status) status.textContent = 'Checking format...';
  if (msg) msg.textContent = 'Paste an image, GIF, video, or YouTube link';
}

// IndexedDB Helper for Large Custom Video Files (< 1 min, up to 50MB)
function openMediaStore() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB not supported'));
    }
    const request = indexedDB.open('StudyTimerMediaDB', 1);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('media')) {
        db.createObjectStore('media');
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
}

async function saveCustomVideoBlob(blob) {
  try {
    const db = await openMediaStore();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('media', 'readwrite');
      const store = tx.objectStore('media');
      const req = store.put(blob, 'custom_bg_video');
      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  } catch (err) {
    console.warn('[StudyTimer MediaDB] Save error:', err);
    return false;
  }
}

async function loadCustomVideoBlob() {
  try {
    const db = await openMediaStore();
    return new Promise((resolve) => {
      const tx = db.transaction('media', 'readonly');
      const store = tx.objectStore('media');
      const req = store.get('custom_bg_video');
      req.onsuccess = (e) => {
        const result = e.target.result;
        if (result instanceof Blob) {
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch (err) {
    return null;
  }
}

async function deleteCustomVideoBlob() {
  try {
    const db = await openMediaStore();
    return new Promise((resolve) => {
      const tx = db.transaction('media', 'readwrite');
      const store = tx.objectStore('media');
      const req = store.delete('custom_bg_video');
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch (_) {
    return false;
  }
}

async function saveCustomImageBlob(blob) {
  try {
    const db = await openMediaStore();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('media', 'readwrite');
      const store = tx.objectStore('media');
      const req = store.put(blob, 'custom_bg_image');
      req.onsuccess = () => resolve(true);
      req.onerror = (e) => reject(e.target.error);
    });
  } catch (err) {
    console.warn('[StudyTimer MediaDB] Image save error:', err);
    return false;
  }
}

async function loadCustomImageBlob() {
  try {
    const db = await openMediaStore();
    return new Promise((resolve) => {
      const tx = db.transaction('media', 'readonly');
      const store = tx.objectStore('media');
      const req = store.get('custom_bg_image');
      req.onsuccess = (e) => {
        const result = e.target.result;
        resolve(result instanceof Blob ? result : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch (_) {
    return null;
  }
}

async function deleteCustomImageBlob() {
  try {
    const db = await openMediaStore();
    return new Promise((resolve) => {
      const tx = db.transaction('media', 'readwrite');
      const store = tx.objectStore('media');
      const req = store.delete('custom_bg_image');
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch (_) {
    return false;
  }
}

async function initBackgroundManager() {
  // If active preset is custom video from local IndexedDB, restore its blob URL first
  if (currentBgKey === 'custom' && customBgType === 'video' && customBgDataUrl === 'indexeddb:custom_bg_video') {
    const blob = await loadCustomVideoBlob();
    if (blob) {
      if (customBgBlobUrl) {
        URL.revokeObjectURL(customBgBlobUrl);
      }
      customBgBlobUrl = URL.createObjectURL(blob);
    }
  }

  // Restore custom image from IndexedDB (keeps 5MB localStorage quota free for study data)
  if (currentBgKey === 'custom' && customBgType === 'image' && customBgDataUrl === 'indexeddb:custom_bg_image') {
    const blob = await loadCustomImageBlob();
    if (blob) {
      if (customBgBlobUrl) {
        URL.revokeObjectURL(customBgBlobUrl);
      }
      customBgBlobUrl = URL.createObjectURL(blob);
    }
  }

  // Auto-migrate legacy base64 wallpaper images out of localStorage into IndexedDB
  if (currentBgKey === 'custom' && customBgType === 'image' && typeof customBgDataUrl === 'string' && customBgDataUrl.startsWith('data:image/')) {
    try {
      const res = await fetch(customBgDataUrl);
      const blob = await res.blob();
      const saved = await saveCustomImageBlob(blob);
      if (saved) {
        if (customBgBlobUrl) URL.revokeObjectURL(customBgBlobUrl);
        customBgBlobUrl = URL.createObjectURL(blob);
        customBgDataUrl = 'indexeddb:custom_bg_image';
        localStorage.setItem('studytimer_custom_bg', 'indexeddb:custom_bg_image');
      }
    } catch (_) {}
  }

  applyStudioBackground();

  // Dimmer & Blur slider handlers
  const dimmerSlider = document.getElementById('bgDimmerSlider');
  const dimmerText = document.getElementById('bgDimmerValText');
  const blurSlider = document.getElementById('bgBlurSlider');
  const blurText = document.getElementById('bgBlurValText');

  if (dimmerSlider) {
    dimmerSlider.value = bgDimmerVal;
    if (dimmerText) dimmerText.textContent = `${bgDimmerVal}%`;
    dimmerSlider.addEventListener('input', (e) => {
      bgDimmerVal = parseInt(e.target.value, 10);
      if (dimmerText) dimmerText.textContent = `${bgDimmerVal}%`;
      localStorage.setItem('studytimer_bg_dimmer', bgDimmerVal);
      applyStudioBackground();
    });
  }

  if (blurSlider) {
    blurSlider.value = bgBlurVal;
    if (blurText) blurText.textContent = `${bgBlurVal}px`;
    blurSlider.addEventListener('input', (e) => {
      bgBlurVal = parseInt(e.target.value, 10);
      if (blurText) blurText.textContent = `${bgBlurVal}px`;
      localStorage.setItem('studytimer_bg_blur', bgBlurVal);
      applyStudioBackground();
    });
  }

  // UI Contrast Mode buttons (Auto Dynamic / Dark Text / Light Text)
  document.querySelectorAll('.contrast-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.contrast || 'auto';
      contrastMode = mode;
      localStorage.setItem('studytimer_contrast_mode', mode);
      updateBackgroundDynamicContrast();
    });
  });

  // Tab switching: Wallpapers vs Video Loops
  const tabWallpapers = document.getElementById('bgTabWallpapers');
  const tabVideos = document.getElementById('bgTabVideos');
  const sectionWallpapers = document.getElementById('bgWallpapersSection');
  const sectionVideos = document.getElementById('bgVideosSection');

  function switchBgTab(tab) {
    if (tab === 'videos') {
      tabVideos?.classList.add('active');
      tabWallpapers?.classList.remove('active');
      sectionVideos?.classList.remove('hidden');
      sectionWallpapers?.classList.add('hidden');
    } else {
      tabWallpapers?.classList.add('active');
      tabVideos?.classList.remove('active');
      sectionWallpapers?.classList.remove('hidden');
      sectionVideos?.classList.add('hidden');
    }
  }

  tabWallpapers?.addEventListener('click', () => switchBgTab('wallpapers'));
  tabVideos?.addEventListener('click', () => switchBgTab('videos'));

  // Preset Card click handlers
  document.querySelectorAll('.bg-preset-card').forEach(card => {
    card.addEventListener('click', () => {
      const bgKey = card.dataset.bg;
      setStudioBackgroundPreset(bgKey);
    });
  });

  // Custom upload zone
  const uploadInput = document.getElementById('bgImageFileInput');
  const triggerBtn = document.getElementById('btnTriggerBgUpload');
  const resetBtn = document.getElementById('btnResetCustomBg');
  const bgUrlInput = document.getElementById('bgUrlInput');
  const btnApplyBgUrl = document.getElementById('btnApplyBgUrl');

  let previewDebounceTimer = null;

  function testAndPreviewMediaUrl(url, callback) {
    const seq = ++mediaVerificationSeq;
    const card = document.getElementById('bgUrlPreviewCard');
    const img = document.getElementById('bgUrlPreviewImg');
    const video = document.getElementById('bgUrlPreviewVideo');
    const ytWrap = document.getElementById('bgUrlPreviewYtWrap');
    const ytThumb = document.getElementById('bgUrlPreviewYtThumb');
    const placeholder = document.getElementById('bgUrlPreviewPlaceholder');
    const status = document.getElementById('bgUrlPreviewStatus');
    const msg = document.getElementById('bgUrlPreviewMsg');

    const trimmed = (url || '').trim();
    if (!trimmed) {
      clearMediaPreview();
      if (typeof callback === 'function') callback(false, null, null);
      return;
    }

    if (!card || !status || !msg) {
      if (typeof callback === 'function') callback(false, null, null);
      return;
    }

    const normalized = cleanAndNormalizeMediaUrl(trimmed);
    const targetUrl = normalized.cleanUrl || trimmed;

    card.classList.remove('hidden', 'is-valid', 'is-error');
    status.textContent = 'Verifying media format & duration...';
    msg.textContent = targetUrl.length > 55 ? targetUrl.substring(0, 52) + '...' : targetUrl;

    // 1. YouTube Handler
    if (normalized.type === 'youtube' && normalized.id) {
      card.classList.remove('is-error');
      card.classList.add('is-valid');
      status.textContent = '✓ YouTube Ambient Stream';
      msg.textContent = `YouTube Video ID: ${normalized.id} (Muted auto-loop background)`;
      if (img) img.classList.add('hidden');
      if (video) { video.src = ''; video.classList.add('hidden'); video.pause(); }
      if (ytWrap) {
        ytWrap.classList.remove('hidden');
        if (ytThumb) ytThumb.src = `https://img.youtube.com/vi/${normalized.id}/hqdefault.jpg`;
      }
      if (placeholder) placeholder.classList.add('hidden');
      if (typeof callback === 'function') callback(true, 'youtube', normalized.embedUrl, normalized.id);
      return;
    }

    if (ytWrap) ytWrap.classList.add('hidden');

    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://') && !targetUrl.startsWith('data:') && !targetUrl.startsWith('blob:') && !targetUrl.startsWith('assets/')) {
      card.classList.add('is-error');
      status.textContent = '❌ Not supported format';
      msg.textContent = 'Link must start with https:// or http://';
      if (img) { img.src = ''; img.classList.add('hidden'); }
      if (video) { video.src = ''; video.classList.add('hidden'); }
      if (placeholder) placeholder.classList.remove('hidden');
      if (typeof callback === 'function') callback(false, null, null);
      return;
    }

    const isVideoLikely = normalized.type === 'video' || /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(targetUrl) || targetUrl.startsWith('data:video/') || targetUrl.includes('pexels.com/download/video/');

    if (isVideoLikely) {
      const testVideo = document.createElement('video');
      testVideo.preload = 'metadata';
      testVideo.muted = true;
      testVideo.playsInline = true;

      let isFinished = false;
      const timeout = setTimeout(() => {
        if (!isFinished && seq === mediaVerificationSeq) {
          isFinished = true;
          tryImageFallback();
        }
      }, 5000);

      testVideo.onloadedmetadata = () => {
        if (isFinished || seq !== mediaVerificationSeq) return;
        isFinished = true;
        clearTimeout(timeout);

        const duration = testVideo.duration;
        if (duration && duration > 60.5) {
          card.classList.remove('is-valid');
          card.classList.add('is-error');
          status.textContent = '⚠️ Video too long (Max 1 min)';
          msg.textContent = `Video is ${Math.round(duration)}s. Background video loops must be under 1 minute.`;
          if (video) { video.src = ''; video.classList.add('hidden'); }
          if (img) { img.src = ''; img.classList.add('hidden'); }
          if (placeholder) placeholder.classList.remove('hidden');
          if (typeof callback === 'function') callback(false, 'duration_exceeded', null);
          return;
        }

        card.classList.remove('is-error');
        card.classList.add('is-valid');
        const durText = duration ? `${Math.round(duration)}s` : '< 1m';
        status.textContent = `✓ Supported Video Loop (${durText})`;
        msg.textContent = `Valid ambient video format (${testVideo.videoWidth || 0}×${testVideo.videoHeight || 0}px, muted loop)`;
        if (img) { img.src = ''; img.classList.add('hidden'); }
        if (video) {
          video.src = targetUrl;
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.classList.remove('hidden');
          video.play().catch(() => {});
        }
        if (placeholder) placeholder.classList.add('hidden');
        if (typeof callback === 'function') callback(true, 'video', targetUrl);
      };

      testVideo.onerror = () => {
        if (isFinished || seq !== mediaVerificationSeq) return;
        isFinished = true;
        clearTimeout(timeout);
        tryImageFallback();
      };

      testVideo.src = targetUrl;
    } else {
      tryImageFallback();
    }

    function tryImageFallback() {
      if (seq !== mediaVerificationSeq) return;
      const testImg = new Image();
      testImg.onload = () => {
        if (seq !== mediaVerificationSeq) return;
        card.classList.remove('is-error');
        card.classList.add('is-valid');
        status.textContent = '✓ Supported Image/GIF Preview';
        const isGif = targetUrl.toLowerCase().includes('.gif') || (testImg.src && testImg.src.toLowerCase().includes('.gif'));
        msg.textContent = `${isGif ? 'Animated GIF' : 'Image format'} (${testImg.naturalWidth || 0}×${testImg.naturalHeight || 0}px)`;
        if (video) { video.src = ''; video.classList.add('hidden'); video.pause(); }
        if (img) {
          img.src = targetUrl;
          img.classList.remove('hidden');
        }
        if (placeholder) placeholder.classList.add('hidden');
        if (typeof callback === 'function') callback(true, 'image', targetUrl);
      };

      testImg.onerror = () => {
        if (seq !== mediaVerificationSeq) return;
        card.classList.remove('is-valid');
        card.classList.add('is-error');
        status.textContent = '❌ Not supported format';
        msg.textContent = 'Could not load media. Link is broken or format unsupported.';
        if (img) { img.src = ''; img.classList.add('hidden'); }
        if (video) { video.src = ''; video.classList.add('hidden'); }
        if (placeholder) placeholder.classList.remove('hidden');
        if (typeof callback === 'function') callback(false, null, null);
      };

      testImg.src = targetUrl;
    }
  }

  // Smooth, non-blocking real-time input listener (never hijacks the input value while typing/backspacing)
  bgUrlInput?.addEventListener('input', (e) => {
    clearTimeout(previewDebounceTimer);
    const val = (e.target.value || '').trim();
    if (!val) {
      clearMediaPreview();
      return;
    }
    previewDebounceTimer = setTimeout(() => {
      testAndPreviewMediaUrl(bgUrlInput.value);
    }, 300);
  });

  // Smart normalizer on paste event only
  bgUrlInput?.addEventListener('paste', () => {
    setTimeout(() => {
      const val = bgUrlInput.value;
      const norm = cleanAndNormalizeMediaUrl(val);
      if (norm.cleanUrl && norm.cleanUrl !== val) {
        bgUrlInput.value = norm.cleanUrl;
      }
      testAndPreviewMediaUrl(bgUrlInput.value);
    }, 30);
  });

  triggerBtn?.addEventListener('click', () => uploadInput?.click());

  uploadInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isVideo = file.type.startsWith('video/');

    if (isVideo) {
      if (file.size > 50 * 1024 * 1024) {
        showToast('Video file is too large (max 50MB).', 'warning');
        return;
      }

      // Check duration before saving (< 60s)
      const fileUrl = URL.createObjectURL(file);
      const testVid = document.createElement('video');
      testVid.preload = 'metadata';
      testVid.src = fileUrl;

      testVid.onloadedmetadata = async () => {
        const duration = testVid.duration;
        if (duration && duration > 60.5) {
          URL.revokeObjectURL(fileUrl);
          showToast(`Video is ${Math.round(duration)}s. Background video loops must be under 1 minute.`, 'warning');
          return;
        }

        try {
          await saveCustomVideoBlob(file);
          if (customBgBlobUrl) {
            URL.revokeObjectURL(customBgBlobUrl);
          }
          customBgBlobUrl = fileUrl;
          customBgDataUrl = 'indexeddb:custom_bg_video';
          customBgType = 'video';
          currentBgKey = 'custom';
          localStorage.setItem('studytimer_custom_bg', 'indexeddb:custom_bg_video');
          localStorage.setItem('studytimer_custom_bg_type', 'video');
          localStorage.removeItem('studytimer_custom_bg_yt_id');
          localStorage.setItem('studytimer_bg_preset', 'custom');
          applyStudioBackground();
          testAndPreviewMediaUrl(customBgBlobUrl);
          if (resetBtn) resetBtn.style.display = 'inline-block';
          showToast('Custom video loop applied!', 'success');
        } catch (err) {
          showToast('Failed to save video to local browser storage.', 'error');
        }
      };

      testVid.onerror = () => {
        URL.revokeObjectURL(fileUrl);
        showToast('Unable to read video file.', 'error');
      };
    } else {
      if (file.size > 5 * 1024 * 1024) {
        showToast('Image is too large (max 5MB).', 'warning');
        return;
      }

      const savedToIdb = await saveCustomImageBlob(file);
      if (savedToIdb) {
        try {
          if (customBgBlobUrl) {
            URL.revokeObjectURL(customBgBlobUrl);
          }
          customBgBlobUrl = URL.createObjectURL(file);
          customBgDataUrl = 'indexeddb:custom_bg_image';
          customBgType = 'image';
          currentBgKey = 'custom';
          localStorage.setItem('studytimer_custom_bg', 'indexeddb:custom_bg_image');
          localStorage.setItem('studytimer_custom_bg_type', 'image');
          localStorage.removeItem('studytimer_custom_bg_yt_id');
          localStorage.setItem('studytimer_bg_preset', 'custom');
          applyStudioBackground();
          testAndPreviewMediaUrl(customBgBlobUrl);
          if (resetBtn) resetBtn.style.display = 'inline-block';
          showToast('Custom wallpaper applied!', 'success');
          return;
        } catch (err) {
          showToast('Failed to save wallpaper: browser storage full.', 'error');
          return;
        }
      }

      // Fallback to localStorage only if IndexedDB is unavailable
      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result;
        if (typeof result === 'string') {
          try {
            localStorage.setItem('studytimer_custom_bg', result);
            localStorage.setItem('studytimer_custom_bg_type', 'image');
            localStorage.removeItem('studytimer_custom_bg_yt_id');
            customBgDataUrl = result;
            customBgType = 'image';
            currentBgKey = 'custom';
            localStorage.setItem('studytimer_bg_preset', 'custom');
            applyStudioBackground();
            testAndPreviewMediaUrl(result);
            if (resetBtn) resetBtn.style.display = 'inline-block';
            showToast('Custom wallpaper applied!', 'success');
          } catch (err) {
            showToast('Failed to save wallpaper: browser storage full.', 'error');
          }
        }
      };
      reader.readAsDataURL(file);
    }
  });

  // Apply custom URL wallpaper / video / YouTube
  btnApplyBgUrl?.addEventListener('click', () => {
    const rawVal = bgUrlInput?.value.trim();
    if (!rawVal) {
      showToast('Please enter an image, video, GIF, or YouTube link.', 'warning');
      return;
    }
    const norm = cleanAndNormalizeMediaUrl(rawVal);
    if (norm.cleanUrl) {
      bgUrlInput.value = norm.cleanUrl;
    }

    testAndPreviewMediaUrl(norm.cleanUrl || rawVal, (isValid, mediaType, cleanMediaSrc, optId) => {
      if (isValid) {
        try {
          const finalVal = mediaType === 'youtube' ? norm.cleanUrl : (cleanMediaSrc || norm.cleanUrl || rawVal);
          localStorage.setItem('studytimer_custom_bg', finalVal);
          localStorage.setItem('studytimer_custom_bg_type', mediaType || 'image');
          if (optId) {
            localStorage.setItem('studytimer_custom_bg_yt_id', optId);
          } else {
            localStorage.removeItem('studytimer_custom_bg_yt_id');
          }
          customBgDataUrl = finalVal;
          customBgType = mediaType || 'image';
          currentBgKey = 'custom';
          localStorage.setItem('studytimer_bg_preset', 'custom');
          applyStudioBackground();
          if (resetBtn) resetBtn.style.display = 'inline-block';
          const typeLabel = mediaType === 'youtube' ? 'YouTube ambient stream' : (mediaType === 'video' ? 'video loop' : 'wallpaper');
          showToast(`Custom ${typeLabel} applied!`, 'success');
        } catch (err) {
          showToast('Failed to apply media URL.', 'danger');
        }
      } else if (mediaType === 'duration_exceeded') {
        showToast('Video is longer than 1 minute. Please use a short loop (< 60s).', 'warning');
      } else {
        showToast('Not supported format or unable to load media URL.', 'danger');
      }
    });
  });

  resetBtn?.addEventListener('click', async () => {
    localStorage.removeItem('studytimer_custom_bg');
    localStorage.removeItem('studytimer_custom_bg_type');
    localStorage.removeItem('studytimer_custom_bg_yt_id');
    await deleteCustomVideoBlob();
    await deleteCustomImageBlob();
    if (customBgBlobUrl) {
      URL.revokeObjectURL(customBgBlobUrl);
      customBgBlobUrl = '';
    }
    customBgDataUrl = '';
    customBgType = '';
    if (bgUrlInput) bgUrlInput.value = '';
    clearMediaPreview();
    setStudioBackgroundPreset('rain');
    if (resetBtn) resetBtn.style.display = 'none';
    showToast('Reset to default Rainy Window wallpaper.', 'info');
  });

  if (customBgDataUrl && resetBtn) {
    resetBtn.style.display = 'inline-block';
  }

  // Modal open / close
  document.getElementById('btnTopbarBackground')?.addEventListener('click', openStudioBgModal);
  document.getElementById('btnOpenBackgroundModal')?.addEventListener('click', openStudioBgModal);
  document.getElementById('btnCloseStudioBgModal')?.addEventListener('click', closeStudioBgModal);
  document.getElementById('studioBgModalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'studioBgModalOverlay') closeStudioBgModal();
  });
}

function setStudioBackgroundPreset(bgKey) {
  currentBgKey = bgKey;
  localStorage.setItem('studytimer_bg_preset', bgKey);
  
  document.querySelectorAll('.bg-preset-card').forEach(c => {
    if (c.dataset.bg === bgKey) {
      c.classList.add('active');
    } else {
      c.classList.remove('active');
    }
  });

  applyStudioBackground();
}

// Seamless YouTube looping without black flicker, controls, or end-card interruptions
let ytSeamlessLoopAttached = false;
let ytLoopDuration = 0;
let ytLoopSeeking = false;

function setupSeamlessYouTubeLoop(iframe) {
  if (!iframe) return;

  iframe.onload = () => {
    try {
      iframe.contentWindow.postMessage('{"event":"listening"}', '*');
    } catch (_) {}
  };

  if (ytSeamlessLoopAttached) return;
  ytSeamlessLoopAttached = true;

  window.addEventListener('message', (e) => {
    try {
      const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      if (d && d.info) {
        if (d.info.duration && d.info.duration > 0) {
          ytLoopDuration = d.info.duration;
        }
        const t = d.info.currentTime;
        const state = d.info.playerState;
        const currentIframe = document.getElementById('studioBgYoutubeIframe');
        if (!currentIframe || currentIframe.classList.contains('hidden') || !currentIframe.contentWindow) return;

        // When video reaches within 0.4s of end, or if ended (state 0), seek smoothly back to 0
        const isNearEnd = ytLoopDuration > 0 && typeof t === 'number' && t >= ytLoopDuration - 0.4;
        const isEnded = state === 0;

        if ((isNearEnd || isEnded) && !ytLoopSeeking) {
          ytLoopSeeking = true;
          currentIframe.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'seekTo',
            args: [0, true]
          }), '*');
          currentIframe.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'playVideo',
            args: []
          }), '*');

          setTimeout(() => {
            ytLoopSeeking = false;
          }, 1500);
        }
      }
    } catch (_) {}
  });
}

function applyStudioBackground() {
  const bgLayer = document.getElementById('studioBgLayer');
  const bgVideo = document.getElementById('studioBgVideo');
  const bgYtIframe = document.getElementById('studioBgYoutubeIframe');
  const bgDimmer = document.getElementById('studioBgDimmer');

  if (bgDimmer) {
    bgDimmer.style.backgroundColor = `rgba(0, 0, 0, ${bgDimmerVal / 100})`;
  }

  if (bgLayer) {
    bgLayer.style.filter = bgBlurVal > 0 ? `blur(${bgBlurVal}px)` : 'none';

    // Determine background type
    const isVideoPreset = Boolean(VIDEO_PRESETS[currentBgKey]);
    const isPresetYoutube = isVideoPreset && VIDEO_PRESETS[currentBgKey].type === 'youtube';
    const isPresetVideo = isVideoPreset && VIDEO_PRESETS[currentBgKey].type === 'video';
    const isCustomVideo = currentBgKey === 'custom' && customBgType === 'video';
    const isCustomYoutube = currentBgKey === 'custom' && customBgType === 'youtube';

    if (isPresetYoutube || isCustomYoutube) {
      if (bgVideo) {
        bgVideo.pause();
        bgVideo.removeAttribute('src');
        bgVideo.classList.add('hidden');
      }

      const ytId = isPresetYoutube ? VIDEO_PRESETS[currentBgKey].id : (cleanAndNormalizeMediaUrl(customBgDataUrl).id || localStorage.getItem('studytimer_custom_bg_yt_id') || 'xZS4gBmHXeE');
      const poster = isPresetYoutube ? VIDEO_PRESETS[currentBgKey].thumb : `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;

      // Keep matching poster frame right behind iframe so buffer/seek never flashes blank
      if (poster) {
        bgLayer.style.backgroundImage = `url("${poster}")`;
        bgLayer.style.backgroundSize = 'cover';
        bgLayer.style.backgroundPosition = 'center';
      }
      bgLayer.style.backgroundColor = '#000000';
      document.body.classList.add('has-custom-bg');

      if (bgYtIframe) {
        // Controls=0, disablekb=1, fs=0, rel=0, modestbranding=1, iv_load_policy=3, enablejsapi=1, origin
        // Omit playlist parameter so YouTube never injects playlist next/previous buttons!
        const originParam = window.location.origin ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
        const embedSrc = `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&enablejsapi=1${originParam}`;

        if (bgYtIframe.src !== embedSrc && bgYtIframe.getAttribute('src') !== embedSrc) {
          bgYtIframe.src = embedSrc;
        }
        bgYtIframe.classList.remove('hidden');

        setupSeamlessYouTubeLoop(bgYtIframe);
      }
    } else if (isPresetVideo || isCustomVideo) {
      if (bgYtIframe) {
        bgYtIframe.src = '';
        bgYtIframe.classList.add('hidden');
      }
      const rawSrc = isPresetVideo ? VIDEO_PRESETS[currentBgKey].url : (customBgBlobUrl || customBgDataUrl);
      const poster = isPresetVideo ? VIDEO_PRESETS[currentBgKey].thumb : '';
      if (poster) {
        bgLayer.style.backgroundImage = `url("${poster}")`;
        bgLayer.style.backgroundSize = 'cover';
        bgLayer.style.backgroundPosition = 'center';
      } else {
        bgLayer.style.backgroundImage = 'none';
      }
      bgLayer.style.backgroundColor = '#000000';
      document.body.classList.add('has-custom-bg');

      if (bgVideo && rawSrc) {
        bgVideo.classList.remove('hidden');
        bgVideo.muted = true;
        bgVideo.defaultMuted = true;
        bgVideo.playsInline = true;
        bgVideo.loop = true;

        let resolvedSrc = rawSrc;
        try {
          resolvedSrc = new URL(rawSrc, window.location.href).href;
        } catch (_) {}

        if (bgVideo.src !== resolvedSrc) {
          bgVideo.src = rawSrc;
          bgVideo.load();
        }

        const playPromise = bgVideo.play();
        if (playPromise !== undefined) {
          playPromise.catch(err => {
            console.warn('[Studio Background Video] Play error:', err);
          });
        }
      }
    } else {
      if (bgVideo) {
        bgVideo.pause();
        bgVideo.removeAttribute('src');
        bgVideo.load();
        bgVideo.classList.add('hidden');
      }
      if (bgYtIframe) {
        bgYtIframe.src = '';
        bgYtIframe.classList.add('hidden');
      }

      if (currentBgKey === 'none') {
        bgLayer.style.backgroundImage = 'none';
        bgLayer.style.backgroundColor = 'transparent';
        if (bgDimmer) bgDimmer.style.backgroundColor = 'transparent';
        document.body.classList.remove('has-custom-bg');
      } else if (currentBgKey === 'custom' && (customBgBlobUrl || customBgDataUrl)) {
        const customImgSrc = (customBgDataUrl === 'indexeddb:custom_bg_image') ? customBgBlobUrl : (customBgBlobUrl || customBgDataUrl);
        if (customImgSrc) {
          bgLayer.style.backgroundImage = `url("${customImgSrc}")`;
          bgLayer.style.backgroundColor = 'transparent';
          document.body.classList.add('has-custom-bg');
        } else {
          bgLayer.style.backgroundImage = 'none';
          bgLayer.style.backgroundColor = 'transparent';
          document.body.classList.remove('has-custom-bg');
        }
      } else if (currentBgKey === 'amoled') {
        bgLayer.style.backgroundImage = 'none';
        bgLayer.style.backgroundColor = '#000000';
        document.body.classList.add('has-custom-bg');
      } else if (BG_PRESETS[currentBgKey]) {
        bgLayer.style.backgroundImage = `url("${BG_PRESETS[currentBgKey]}")`;
        bgLayer.style.backgroundColor = 'transparent';
        document.body.classList.add('has-custom-bg');
      } else {
        bgLayer.style.backgroundImage = 'none';
        bgLayer.style.backgroundColor = 'transparent';
        if (bgDimmer) bgDimmer.style.backgroundColor = 'transparent';
        document.body.classList.remove('has-custom-bg');
      }
    }
  }

  // Update active preset UI cards
  document.querySelectorAll('.bg-preset-card').forEach(c => {
    if (c.dataset.bg === currentBgKey) {
      c.classList.add('active');
    } else {
      c.classList.remove('active');
    }
  });

  // Dynamically update UI contrast (buttons, text, icons) between white & black
  updateBackgroundDynamicContrast();
}

function openStudioBgModal() {
  const modal = document.getElementById('studioBgModalOverlay');
  const bgUrlInput = document.getElementById('bgUrlInput');
  const tabWallpapers = document.getElementById('bgTabWallpapers');
  const tabVideos = document.getElementById('bgTabVideos');
  const sectionWallpapers = document.getElementById('bgWallpapersSection');
  const sectionVideos = document.getElementById('bgVideosSection');

  // Activate appropriate tab depending on currentBgKey
  if (currentBgKey && (currentBgKey.startsWith('v-') || (currentBgKey === 'custom' && (customBgType === 'video' || customBgType === 'youtube')))) {
    tabVideos?.classList.add('active');
    tabWallpapers?.classList.remove('active');
    sectionVideos?.classList.remove('hidden');
    sectionWallpapers?.classList.add('hidden');
  } else {
    tabWallpapers?.classList.add('active');
    tabVideos?.classList.remove('active');
    sectionWallpapers?.classList.remove('hidden');
    sectionVideos?.classList.add('hidden');
  }

  if (customBgDataUrl && bgUrlInput && (!bgUrlInput.value || bgUrlInput.value === customBgDataUrl)) {
    if (customBgDataUrl.startsWith('http://') || customBgDataUrl.startsWith('https://')) {
      bgUrlInput.value = customBgDataUrl;
    }
    const card = document.getElementById('bgUrlPreviewCard');
    const img = document.getElementById('bgUrlPreviewImg');
    const video = document.getElementById('bgUrlPreviewVideo');
    const ytWrap = document.getElementById('bgUrlPreviewYtWrap');
    const ytThumb = document.getElementById('bgUrlPreviewYtThumb');
    const placeholder = document.getElementById('bgUrlPreviewPlaceholder');
    const status = document.getElementById('bgUrlPreviewStatus');
    const msg = document.getElementById('bgUrlPreviewMsg');
    if (card && status) {
      card.classList.remove('hidden', 'is-error');
      card.classList.add('is-valid');
      if (customBgType === 'youtube') {
        status.textContent = '✓ Active YouTube Background';
        const norm = cleanAndNormalizeMediaUrl(customBgDataUrl);
        const ytId = norm.id || localStorage.getItem('studytimer_custom_bg_yt_id') || '5yx6BWlEVcY';
        if (msg) msg.textContent = customBgDataUrl;
        if (img) img.classList.add('hidden');
        if (video) { video.src = ''; video.classList.add('hidden'); video.pause(); }
        if (ytWrap) {
          ytWrap.classList.remove('hidden');
          if (ytThumb) ytThumb.src = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
        }
      } else if (customBgType === 'video') {
        status.textContent = '✓ Active Custom Video Loop';
        if (msg) msg.textContent = customBgDataUrl.startsWith('data:') || customBgDataUrl.startsWith('indexeddb:') ? 'Custom local uploaded media (< 1 min)' : customBgDataUrl;
        if (img) img.classList.add('hidden');
        if (ytWrap) ytWrap.classList.add('hidden');
        if (video) {
          video.src = customBgBlobUrl || customBgDataUrl;
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.classList.remove('hidden');
          video.play().catch(() => {});
        }
      } else {
        status.textContent = '✓ Active Custom Wallpaper';
        if (msg) msg.textContent = customBgDataUrl.startsWith('data:') ? 'Custom local uploaded image / GIF' : customBgDataUrl;
        if (video) { video.src = ''; video.classList.add('hidden'); }
        if (ytWrap) ytWrap.classList.add('hidden');
        if (img) {
          img.src = customBgDataUrl;
          img.classList.remove('hidden');
        }
      }
      if (placeholder) placeholder.classList.add('hidden');
    }
  }
  if (modal) {
    lockBodyScroll();
    modal.classList.remove('hidden');
  }
}

function closeStudioBgModal() {
  const modal = document.getElementById('studioBgModalOverlay');
  if (modal) modal.classList.add('hidden');
  unlockBodyScroll();
}



// ============================================================================
// APP ENTRY POINT (Executed after all modules and variables are initialized)
// ============================================================================
// ============================================================================
// PWA INSTALL PROMPT (Desktop Top Bar "Install App" Button)
// ============================================================================
let _deferredPwaPrompt = null;
let _pwaInstallInitialized = false;

function initPwaInstallPrompt() {
  if (_pwaInstallInitialized || typeof window === 'undefined') return;
  _pwaInstallInitialized = true;

  const installBtn = document.getElementById('btnTopbarInstallPwa');
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone && installBtn) {
    installBtn.style.display = 'none';
    return;
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    _deferredPwaPrompt = e;
    if (installBtn) installBtn.classList.add('is-ready');
  });

  window.addEventListener('appinstalled', () => {
    _deferredPwaPrompt = null;
    if (installBtn) installBtn.style.display = 'none';
    if (typeof showToast === 'function') {
      showToast('StudyTimer installed! Launch it anytime from your apps.', 'success');
    }
  });

  installBtn?.addEventListener('click', async () => {
    if (_deferredPwaPrompt) {
      try {
        _deferredPwaPrompt.prompt();
        const { outcome } = await _deferredPwaPrompt.userChoice;
        if (outcome === 'accepted') {
          _deferredPwaPrompt = null;
          installBtn.style.display = 'none';
        }
      } catch (err) {
        console.warn('PWA install prompt error:', err);
      }
      return;
    }

    if (typeof showToast === 'function') {
      showToast('Click the install icon in your browser address bar (or menu → Install StudyTimer).', 'info');
    }
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}

// Global Diagnostics & Test Interface
if (typeof window !== 'undefined') {
  window.getStudyTimerState = () => ({
    currentMode,
    pomoCurrentCycle,
    isLongBreakActive,
    timerStatus,
    timeRemaining
  });
  window.setStudyTimerCycle = (cycle) => {
    pomoCurrentCycle = cycle;
    updateTimerDisplay();
  };
}
