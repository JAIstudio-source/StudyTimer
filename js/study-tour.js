/* ==========================================================================
   STUDYTIMER - FIRST-USER QUICK TOUR
   Soft invite pill + spotlight walkthrough (zero external dependencies).
   - Modes step highlights only Stopwatch/Pomodoro/Break (excludes Subject).
   - Sidebar step opens/expands sidebar & highlights all nav tabs.
   - Wallpaper step runs after Sidebar step so the sidebar button is visible.
   ========================================================================== */

(function () {
  'use strict';

  var TOUR_STORAGE_KEY = 'studytimer_tour_done_v1';
  var INVITE_DELAY_MS = 900;
  var SPOTLIGHT_PADDING = 8;
  var VIEWPORT_MARGIN = 14;
  var SIDEBAR_TRACK_MS = 320;

  var inviteEl = null;
  var overlayEl = null;
  var spotlightEl = null;
  var cardEl = null;
  var activeSteps = [];
  var currentIndex = 0;
  var isRunning = false;
  var lastFocusedEl = null;
  var rafId = null;
  var trackEndTime = 0;
  var trackRafId = null;

  // Track sidebar state we changed so we restore it cleanly on exit
  var didOpenMobileSidebar = false;
  var didExpandDesktopSidebar = false;
  var sidebarHadCollapsed = false;

  function isMobileViewport() {
    return window.innerWidth <= 980;
  }

  function isElementVisible(el) {
    if (!el) return false;
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function getUnionRect(elements) {
    var left = Infinity;
    var top = Infinity;
    var right = -Infinity;
    var bottom = -Infinity;

    for (var i = 0; i < elements.length; i++) {
      var r = elements[i].getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (r.left < left) left = r.left;
      if (r.top < top) top = r.top;
      if (r.right > right) right = r.right;
      if (r.bottom > bottom) bottom = r.bottom;
    }

    if (left === Infinity) return null;
    return {
      left: left,
      top: top,
      right: right,
      bottom: bottom,
      width: right - left,
      height: bottom - top
    };
  }

  function findTargetInfo(step) {
    if (step.unionSelectors && step.unionSelectors.length) {
      var matched = [];
      for (var u = 0; u < step.unionSelectors.length; u++) {
        var nodes = document.querySelectorAll(step.unionSelectors[u]);
        for (var n = 0; n < nodes.length; n++) {
          if (isElementVisible(nodes[n])) matched.push(nodes[n]);
        }
      }
      if (matched.length) {
        var unionRect = getUnionRect(matched);
        if (unionRect) return { el: matched[0], rect: unionRect };
      }
    }

    if (step.selectors && step.selectors.length) {
      for (var i = 0; i < step.selectors.length; i++) {
        var el = document.querySelector(step.selectors[i]);
        if (isElementVisible(el)) {
          return { el: el, rect: el.getBoundingClientRect() };
        }
      }
    }
    return null;
  }

  function buildSteps() {
    return [
      {
        id: 'modes',
        unionSelectors: ['#tabModeStopwatch', '#tabModePomodoro', '#tabModeBreak'],
        selectors: ['#tabModePomodoro', '#tabModeStopwatch'],
        title: 'Choose your study mode',
        body: 'Switch between Stopwatch, Pomodoro, or Break anytime.',
        radius: 9999,
        padding: 4,
        needsSidebar: false
      },
      {
        id: 'subject',
        selectors: ['#metricCardSubject'],
        title: 'Tag a subject',
        body: 'Pick or add a subject so your study hours stay cleanly organized.',
        radius: 9999,
        padding: 6,
        needsSidebar: false
      },
      {
        id: 'timer',
        selectors: ['#btnToggleTimer'],
        title: 'Start & save sessions',
        body: 'Hit Start to focus. When you wrap up, use Finish to log the session.',
        radius: 9999,
        padding: 8,
        needsSidebar: false
      },
      {
        id: 'sound',
        selectors: ['#topbarAudioCluster', '#btnAudioPlayToggle', '#btnCustomAudioSelect'],
        title: 'Focus soundscapes',
        body: 'Play lofi, rain, or ambient audio right from the top bar.',
        radius: 9999,
        padding: 6,
        needsSidebar: false
      },
      {
        id: 'sidebar',
        unionSelectors: ['.sidebar-nav-item'],
        selectors: ['.sidebar-nav-menu', '#appSidebar'],
        title: 'All workspace tabs',
        body: 'Jump between Focus, Overview, Calendar, Planner, and Leaderboard here.',
        radius: 14,
        padding: 6,
        needsSidebar: true
      },
      {
        id: 'wallpaper',
        selectors: ['#btnOpenBackgroundModal', '#btnTopbarBackground'],
        title: 'Wallpapers',
        body: 'Switch backgrounds anytime to customize your study space.',
        radius: 12,
        padding: 6,
        needsSidebar: true
      }
    ];
  }

  function openSidebarForTour() {
    var sidebar = document.getElementById('appSidebar');
    if (!sidebar) return false;

    if (isMobileViewport()) {
      if (!sidebar.classList.contains('open')) {
        sidebarHadCollapsed = sidebar.classList.contains('collapsed');
        if (typeof window.openMobileSidebar === 'function') {
          window.openMobileSidebar();
        } else {
          var menuBtn = document.getElementById('btnMobileMenuToggle');
          if (menuBtn) {
            menuBtn.click();
          } else {
            sidebar.classList.remove('collapsed');
            sidebar.classList.add('open');
            var backdrop = document.getElementById('sidebarBackdrop');
            if (backdrop) backdrop.classList.remove('hidden');
            document.body.style.overflow = 'hidden';
          }
        }
        didOpenMobileSidebar = true;
        return true;
      }
      return false;
    }

    if (sidebar.classList.contains('collapsed')) {
      var toggleBtn = document.getElementById('btnToggleSidebarCollapse') || document.getElementById('btnTopSidebarToggle');
      if (toggleBtn) {
        toggleBtn.click();
        didExpandDesktopSidebar = true;
        return true;
      }
    }
    return false;
  }

  function restoreSidebarState() {
    var sidebar = document.getElementById('appSidebar');
    if (!sidebar) {
      didOpenMobileSidebar = false;
      didExpandDesktopSidebar = false;
      sidebarHadCollapsed = false;
      return;
    }

    if (didOpenMobileSidebar) {
      didOpenMobileSidebar = false;
      if (typeof window.closeMobileSidebar === 'function') {
        window.closeMobileSidebar();
      } else {
        sidebar.classList.remove('open');
        var backdrop = document.getElementById('sidebarBackdrop');
        if (backdrop) backdrop.classList.add('hidden');
        document.body.style.overflow = '';
      }
      if (sidebarHadCollapsed) {
        sidebar.classList.add('collapsed');
      }
      sidebarHadCollapsed = false;
    }

    if (didExpandDesktopSidebar) {
      didExpandDesktopSidebar = false;
      if (!sidebar.classList.contains('collapsed')) {
        var toggleBtn = document.getElementById('btnToggleSidebarCollapse') || document.getElementById('btnTopSidebarToggle');
        if (toggleBtn) toggleBtn.click();
      }
    }
  }

  function hasExistingSessions() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key) continue;
        if (key === 'studytimer_guest_state' || key.indexOf('studytimer_state_') === 0) {
          var parsed = JSON.parse(localStorage.getItem(key) || '{}');
          if (parsed && Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
            return true;
          }
        }
      }
    } catch (_) {}
    return false;
  }

  function isModalOpen() {
    return Boolean(document.querySelector('.modal-overlay:not(.hidden)'));
  }

  function shouldAutoShowInvite() {
    try {
      if (localStorage.getItem(TOUR_STORAGE_KEY)) return false;
      if (localStorage.getItem('studytimer_active_session')) return false;
    } catch (_) {
      return false;
    }
    if (hasExistingSessions()) return false;
    if (isModalOpen()) return false;
    var focusView = document.getElementById('viewFocusStudio');
    if (focusView && focusView.classList.contains('hidden')) return false;
    return true;
  }

  function markTourSeen() {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch (_) {}
  }

  function removeInvite() {
    if (!inviteEl) return;
    var el = inviteEl;
    inviteEl = null;
    el.classList.remove('is-visible');
    window.setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 240);
  }

  function showInvite() {
    if (inviteEl || isRunning || !shouldAutoShowInvite()) return;

    inviteEl = document.createElement('div');
    inviteEl.className = 'st-tour-invite';
    inviteEl.setAttribute('role', 'status');
    inviteEl.setAttribute('aria-live', 'polite');

    inviteEl.innerHTML =
      '<span class="st-tour-invite-dot" aria-hidden="true"></span>' +
      '<span class="st-tour-invite-text">New here? Quick 20s tour</span>' +
      '<button type="button" class="st-tour-invite-start" id="stTourInviteStart">Start</button>' +
      '<button type="button" class="st-tour-invite-dismiss" id="stTourInviteDismiss" aria-label="Dismiss tour suggestion">&times;</button>';

    document.body.appendChild(inviteEl);

    var startBtn = inviteEl.querySelector('#stTourInviteStart');
    var dismissBtn = inviteEl.querySelector('#stTourInviteDismiss');

    startBtn.addEventListener('click', function () {
      removeInvite();
      startTour();
    });

    dismissBtn.addEventListener('click', function () {
      markTourSeen();
      removeInvite();
    });

    // If user starts the timer directly, gently hide the invite pill
    var toggleTimerBtn = document.getElementById('btnToggleTimer');
    if (toggleTimerBtn) {
      toggleTimerBtn.addEventListener('click', function onFirstStart() {
        removeInvite();
      }, { once: true });
    }

    window.requestAnimationFrame(function () {
      if (inviteEl) inviteEl.classList.add('is-visible');
    });
  }

  function ensureOverlay() {
    if (overlayEl) return;

    overlayEl = document.createElement('div');
    overlayEl.className = 'st-tour-overlay';
    overlayEl.setAttribute('role', 'dialog');
    overlayEl.setAttribute('aria-modal', 'true');
    overlayEl.setAttribute('aria-labelledby', 'stTourTitle');
    overlayEl.setAttribute('aria-describedby', 'stTourBody');

    overlayEl.innerHTML =
      '<div class="st-tour-backdrop-click" id="stTourBackdrop"></div>' +
      '<div class="st-tour-spotlight" id="stTourSpotlight"></div>' +
      '<div class="st-tour-card" id="stTourCard">' +
        '<div class="st-tour-card-top">' +
          '<span class="st-tour-step-badge" id="stTourStepBadge">Step 1 of 6</span>' +
          '<button type="button" class="st-tour-close" id="stTourClose" aria-label="Close tour">&times;</button>' +
        '</div>' +
        '<h3 class="st-tour-title" id="stTourTitle"></h3>' +
        '<p class="st-tour-body" id="stTourBody"></p>' +
        '<div class="st-tour-footer">' +
          '<div class="st-tour-dots" id="stTourDots" aria-hidden="true"></div>' +
          '<div class="st-tour-actions">' +
            '<button type="button" class="st-tour-btn st-tour-btn-ghost" id="stTourBack">Back</button>' +
            '<button type="button" class="st-tour-btn st-tour-btn-primary" id="stTourNext">Next</button>' +
          '</div>' +
        '</div>' +
        '<div class="st-tour-confirm" id="stTourConfirm" aria-hidden="true">' +
          '<div class="st-tour-confirm-inner">' +
            '<div class="st-tour-confirm-content">' +
              '<span class="st-tour-confirm-text">Skip the quick tour?</span>' +
              '<div class="st-tour-confirm-actions">' +
                '<button type="button" class="st-tour-btn st-tour-btn-ghost st-tour-btn-sm" id="stTourConfirmContinue">Continue</button>' +
                '<button type="button" class="st-tour-btn st-tour-btn-danger st-tour-btn-sm" id="stTourConfirmSkip">Skip</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(overlayEl);

    spotlightEl = overlayEl.querySelector('#stTourSpotlight');
    cardEl = overlayEl.querySelector('#stTourCard');

    overlayEl.querySelector('#stTourBackdrop').addEventListener('click', showSkipConfirm);
    overlayEl.querySelector('#stTourClose').addEventListener('click', endTour);
    overlayEl.querySelector('#stTourConfirmContinue').addEventListener('click', hideSkipConfirm);
    overlayEl.querySelector('#stTourConfirmSkip').addEventListener('click', endTour);
    overlayEl.querySelector('#stTourBack').addEventListener('click', function () {
      hideSkipConfirm();
      if (currentIndex > 0) {
        currentIndex -= 1;
        renderStep();
      }
    });
    overlayEl.querySelector('#stTourNext').addEventListener('click', function () {
      hideSkipConfirm();
      if (currentIndex < activeSteps.length - 1) {
        currentIndex += 1;
        renderStep();
      } else {
        endTour();
      }
    });
  }

  function nudgeTourCard() {
    if (!cardEl) return;
    cardEl.classList.remove('is-nudging');
    void cardEl.offsetWidth;
    cardEl.classList.add('is-nudging');
  }

  function showSkipConfirm() {
    if (!overlayEl || !cardEl) return;
    var confirmEl = overlayEl.querySelector('#stTourConfirm');
    if (!confirmEl) return;
    if (confirmEl.classList.contains('is-open')) {
      nudgeTourCard();
      return;
    }
    confirmEl.classList.add('is-open');
    confirmEl.setAttribute('aria-hidden', 'false');
    nudgeTourCard();
    var continueBtn = confirmEl.querySelector('#stTourConfirmContinue');
    if (continueBtn) {
      window.setTimeout(function () {
        if (confirmEl.classList.contains('is-open')) {
          continueBtn.focus({ preventScroll: true });
        }
      }, 60);
    }
    window.requestAnimationFrame(scheduleReposition);
  }

  function hideSkipConfirm() {
    if (!overlayEl) return;
    var confirmEl = overlayEl.querySelector('#stTourConfirm');
    if (!confirmEl || !confirmEl.classList.contains('is-open')) return;
    confirmEl.classList.remove('is-open');
    confirmEl.setAttribute('aria-hidden', 'true');
    window.requestAnimationFrame(scheduleReposition);
  }

  function positionStep(step, rect) {
    if (!spotlightEl || !cardEl || !rect) return;

    var pad = typeof step.padding === 'number' ? step.padding : SPOTLIGHT_PADDING;
    var top = Math.max(4, rect.top - pad);
    var left = Math.max(4, rect.left - pad);
    var width = Math.min(window.innerWidth - 8, rect.width + pad * 2);
    var height = Math.min(window.innerHeight - 8, rect.height + pad * 2);

    spotlightEl.style.top = top + 'px';
    spotlightEl.style.left = left + 'px';
    spotlightEl.style.width = width + 'px';
    spotlightEl.style.height = height + 'px';
    spotlightEl.style.borderRadius = (step.radius || 14) + 'px';

    if (window.innerWidth <= 640) {
      return;
    }

    var cardRect = cardEl.getBoundingClientRect();
    var cardW = cardRect.width || 320;
    var cardH = cardRect.height || 170;
    var gap = 14;

    var cardTop;
    var cardLeft;

    // For sidebar steps, prefer placing the card to the right of the sidebar
    if (step.needsSidebar && rect.right + gap + cardW < window.innerWidth - VIEWPORT_MARGIN) {
      cardLeft = rect.right + gap;
      cardTop = Math.max(
        VIEWPORT_MARGIN,
        Math.min(window.innerHeight - cardH - VIEWPORT_MARGIN, rect.top + rect.height / 2 - cardH / 2)
      );
    } else {
      cardTop = rect.bottom + gap;
      cardLeft = rect.left + rect.width / 2 - cardW / 2;

      // If not enough room below, try above
      if (cardTop + cardH > window.innerHeight - VIEWPORT_MARGIN) {
        cardTop = rect.top - cardH - gap;
      }

      // If still clipped vertically, place to the right or left
      if (cardTop < VIEWPORT_MARGIN) {
        cardTop = Math.max(VIEWPORT_MARGIN, Math.min(window.innerHeight - cardH - VIEWPORT_MARGIN, rect.top));
        if (rect.right + gap + cardW < window.innerWidth - VIEWPORT_MARGIN) {
          cardLeft = rect.right + gap;
        } else if (rect.left - gap - cardW > VIEWPORT_MARGIN) {
          cardLeft = rect.left - gap - cardW;
        }
      }
    }

    cardLeft = Math.max(VIEWPORT_MARGIN, Math.min(window.innerWidth - cardW - VIEWPORT_MARGIN, cardLeft));

    cardEl.style.top = Math.round(cardTop) + 'px';
    cardEl.style.left = Math.round(cardLeft) + 'px';
  }

  function stopTracking() {
    trackEndTime = 0;
    if (trackRafId) {
      window.cancelAnimationFrame(trackRafId);
      trackRafId = null;
    }
  }

  function startTracking(step) {
    stopTracking();
    trackEndTime = performance.now() + SIDEBAR_TRACK_MS;

    function tick() {
      if (!isRunning || activeSteps[currentIndex] !== step) {
        stopTracking();
        return;
      }
      var info = findTargetInfo(step);
      if (info) {
        positionStep(step, info.rect);
      }
      if (performance.now() < trackEndTime) {
        trackRafId = window.requestAnimationFrame(tick);
      } else {
        trackRafId = null;
      }
    }

    trackRafId = window.requestAnimationFrame(tick);
  }

  function updateCardContent(step) {
    var badgeEl = overlayEl.querySelector('#stTourStepBadge');
    var titleEl = overlayEl.querySelector('#stTourTitle');
    var bodyEl = overlayEl.querySelector('#stTourBody');
    var dotsEl = overlayEl.querySelector('#stTourDots');
    var backBtn = overlayEl.querySelector('#stTourBack');
    var nextBtn = overlayEl.querySelector('#stTourNext');

    badgeEl.textContent = 'Step ' + (currentIndex + 1) + ' of ' + activeSteps.length;
    titleEl.textContent = step.title;
    bodyEl.textContent = step.body;

    var dotsHtml = '';
    for (var i = 0; i < activeSteps.length; i++) {
      dotsHtml += '<span class="st-tour-dot' + (i === currentIndex ? ' is-active' : '') + '"></span>';
    }
    dotsEl.innerHTML = dotsHtml;

    backBtn.style.visibility = currentIndex === 0 ? 'hidden' : 'visible';
    nextBtn.textContent = currentIndex === activeSteps.length - 1 ? 'Done' : 'Next';
    cardEl.classList.add('is-visible');
    nextBtn.focus({ preventScroll: true });
  }

  function renderStep() {
    stopTracking();

    var step = activeSteps[currentIndex];
    if (!step) {
      endTour();
      return;
    }

    var changedSidebar = false;
    if (step.needsSidebar) {
      changedSidebar = openSidebarForTour();
    } else if (didOpenMobileSidebar || didExpandDesktopSidebar) {
      restoreSidebarState();
      changedSidebar = true;
    }

    // Update card copy, step count, and dots immediately (zero delay)
    updateCardContent(step);

    var info = findTargetInfo(step);
    if (!info && !changedSidebar) {
      if (currentIndex < activeSteps.length - 1) {
        currentIndex += 1;
        renderStep();
      } else {
        endTour();
      }
      return;
    }

    if (info && !step.needsSidebar) {
      var rect = info.rect;
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        info.el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    }

    if (info) {
      positionStep(step, info.rect);
    }

    if (changedSidebar) {
      // Smoothly track the spotlight & card during the sidebar transition
      startTracking(step);
    } else {
      window.requestAnimationFrame(function () {
        var freshInfo = findTargetInfo(step) || info;
        if (freshInfo) positionStep(step, freshInfo.rect);
      });
    }
  }

  function scheduleReposition() {
    if (!isRunning || rafId) return;
    rafId = window.requestAnimationFrame(function () {
      rafId = null;
      var step = activeSteps[currentIndex];
      if (!step) return;
      var info = findTargetInfo(step);
      if (info) positionStep(step, info.rect);
    });
  }

  function handleKeydown(e) {
    if (!isRunning) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      endTour();
    } else if (e.key === 'ArrowRight') {
      hideSkipConfirm();
      if (currentIndex < activeSteps.length - 1) {
        currentIndex += 1;
        renderStep();
      }
    } else if (e.key === 'ArrowLeft') {
      hideSkipConfirm();
      if (currentIndex > 0) {
        currentIndex -= 1;
        renderStep();
      }
    }
  }

  function startTour() {
    removeInvite();

    // Ensure Focus Studio view is active so timer controls are visible
    var focusNavBtn = document.getElementById('navItemTimer');
    var focusView = document.getElementById('viewFocusStudio');
    if (focusView && focusView.classList.contains('hidden') && focusNavBtn) {
      focusNavBtn.click();
    }

    didOpenMobileSidebar = false;
    didExpandDesktopSidebar = false;
    sidebarHadCollapsed = false;
    activeSteps = buildSteps();
    if (!activeSteps.length) return;

    lastFocusedEl = document.activeElement;
    currentIndex = 0;
    isRunning = true;

    ensureOverlay();
    overlayEl.classList.add('is-visible');

    window.addEventListener('resize', scheduleReposition);
    window.addEventListener('scroll', scheduleReposition, true);
    document.addEventListener('keydown', handleKeydown);

    renderStep();
  }

  function endTour() {
    if (!isRunning) return;
    isRunning = false;
    markTourSeen();

    stopTracking();

    window.removeEventListener('resize', scheduleReposition);
    window.removeEventListener('scroll', scheduleReposition, true);
    document.removeEventListener('keydown', handleKeydown);

    restoreSidebarState();

    if (overlayEl) {
      var el = overlayEl;
      overlayEl = null;
      spotlightEl = null;
      cardEl = null;
      el.classList.remove('is-visible');
      window.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 220);
    }

    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      try { lastFocusedEl.focus({ preventScroll: true }); } catch (_) {}
    }

    // Notify user they're ready to start and where they can replay the tour anytime
    if (typeof window.showToast === 'function') {
      window.showToast('All set! Start your timer whenever you\'re ready — replay anytime from "Quick Tour" at the bottom.', 'success');
    }

    var replayBtn = document.getElementById('btnReplayTour');
    if (replayBtn) {
      replayBtn.classList.remove('st-tour-replay-pulse');
      void replayBtn.offsetWidth;
      replayBtn.classList.add('st-tour-replay-pulse');
      window.setTimeout(function () {
        replayBtn.classList.remove('st-tour-replay-pulse');
      }, 2400);
    }
  }

  function bindReplayTriggers() {
    var replayBtn = document.getElementById('btnReplayTour');
    if (replayBtn) {
      replayBtn.addEventListener('click', function () {
        startTour();
      });
    }
  }

  function init() {
    bindReplayTriggers();
    window.setTimeout(showInvite, INVITE_DELAY_MS);
  }

  window.StudyTour = {
    start: startTour,
    end: endTour,
    reset: function () {
      try { localStorage.removeItem(TOUR_STORAGE_KEY); } catch (_) {}
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
