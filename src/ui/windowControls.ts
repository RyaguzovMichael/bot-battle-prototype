import { onLocaleChange, t } from './i18n';

/**
 * Detects whether the app is opened on a mobile/touch device
 * (including browser DevTools mobile emulation).
 */
export function detectMobileDevice(): boolean {
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch =
    'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  const mobileUA =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent,
    );

  if (mobileUA) return true;
  if (coarsePointer && hasTouch) return true;
  if (hasTouch && window.innerWidth <= 900) return true;

  return false;
}

export interface WindowControlsDeps {
  isDebugMode: boolean;
  isMuted: () => boolean;
  onToggleMute: () => void;
  onResetMatch: () => void;
  onResetProgress: () => void;
  onRestartRound: () => void;
  onTogglePause: () => void;
  onDeviceModeChange: (isMobile: boolean) => void;
  onResize: () => void;
  onFlushSave: () => void;
}

function isFullscreenSupported(): boolean {
  return Boolean(
    document.fullscreenEnabled &&
      typeof document.documentElement.requestFullscreen === 'function',
  );
}

function isStandaloneDisplay(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    nav.standalone === true
  );
}

/**
 * Binds corner menu popover, mute toggle, match reset, fullscreen button/auto-enter,
 * responsive desktop/mobile synchronization, lifecycle save flushes, and dev hotkeys.
 */
export function initWindowControls(deps: WindowControlsDeps): void {
  const fullscreenBtn = document.querySelector<HTMLButtonElement>('#btn-fullscreen');
  const mobileMenuBtn = document.querySelector<HTMLButtonElement>('#btn-mobile-menu');
  const mobileMenuPopover = document.querySelector<HTMLElement>('#mobile-menu-popover');
  const toggleMuteBtn = document.querySelector<HTMLButtonElement>('#btn-toggle-mute');
  const muteBtnText = document.querySelector<HTMLElement>('#mute-btn-text');
  const resetMatchBtn = document.querySelector<HTMLButtonElement>('#btn-reset-match');
  const resetProgressBtn = document.querySelector<HTMLButtonElement>('#btn-reset-progress');
  const resetConfirmBackdrop = document.querySelector<HTMLElement>('#reset-confirm-backdrop');
  const resetConfirmXBtn = document.querySelector<HTMLButtonElement>('#btn-reset-confirm-x');
  const resetCancelBtn = document.querySelector<HTMLButtonElement>('#btn-reset-cancel');
  const resetConfirmBtn = document.querySelector<HTMLButtonElement>('#btn-reset-confirm');

  const updateFullscreenButton = (isMobile: boolean): void => {
    if (!fullscreenBtn) return;
    const inFullscreen = Boolean(document.fullscreenElement);
    const show =
      isMobile &&
      isFullscreenSupported() &&
      (inFullscreen || !isStandaloneDisplay());
    fullscreenBtn.classList.toggle('visible', show);
    fullscreenBtn.classList.toggle('is-fullscreen', inFullscreen);
    const label = inFullscreen ? t('fullscreen.exit') : t('fullscreen.enter');
    fullscreenBtn.title = label;
    fullscreenBtn.setAttribute('aria-label', label);
  };

  const tryEnterFullscreen = (): void => {
    if (!detectMobileDevice() || isStandaloneDisplay() || !isFullscreenSupported()) return;
    if (document.fullscreenElement) return;
    document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .catch(() => {});
  };

  const toggleFullscreen = (): void => {
    if (!isFullscreenSupported()) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      document.documentElement
        .requestFullscreen({ navigationUI: 'hide' })
        .catch(() => {});
    }
  };

  const updateMuteButton = (): void => {
    if (!toggleMuteBtn) return;
    const muted = deps.isMuted();
    toggleMuteBtn.classList.toggle('is-on', !muted);
    toggleMuteBtn.classList.toggle('is-muted', muted);
    toggleMuteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    if (muteBtnText) {
      muteBtnText.textContent = muted ? t('menu.soundOff') : t('menu.soundOn');
    }
  };

  const setMobileMenuOpen = (open: boolean): void => {
    if (!mobileMenuPopover || !mobileMenuBtn) return;
    mobileMenuPopover.hidden = !open;
    mobileMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  const syncDeviceMode = (): void => {
    const isMobile = detectMobileDevice();
    document.documentElement.classList.toggle('is-mobile', isMobile);
    deps.onDeviceModeChange(isMobile);
    updateFullscreenButton(isMobile);
  };

  syncDeviceMode();
  updateMuteButton();

  onLocaleChange(() => {
    updateFullscreenButton(detectMobileDevice());
    updateMuteButton();
  });

  fullscreenBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFullscreen();
  });

  mobileMenuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = mobileMenuPopover ? !mobileMenuPopover.hidden : false;
    setMobileMenuOpen(!isOpen);
  });

  toggleMuteBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    deps.onToggleMute();
    updateMuteButton();
  });

  resetMatchBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    deps.onResetMatch();
    setMobileMenuOpen(false);
  });

  const setResetConfirmOpen = (open: boolean): void => {
    if (!resetConfirmBackdrop) return;
    resetConfirmBackdrop.hidden = !open;
  };

  resetProgressBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setMobileMenuOpen(false);
    setResetConfirmOpen(true);
  });

  resetConfirmXBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setResetConfirmOpen(false);
  });

  resetCancelBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setResetConfirmOpen(false);
  });

  resetConfirmBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setResetConfirmOpen(false);
    deps.onResetProgress();
  });

  resetConfirmBackdrop?.addEventListener('click', (e) => {
    if (e.target === resetConfirmBackdrop) {
      setResetConfirmOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && resetConfirmBackdrop && !resetConfirmBackdrop.hidden) {
      setResetConfirmOpen(false);
    }
  });

  window.addEventListener('pointerdown', (e) => {
    if (mobileMenuPopover && !mobileMenuPopover.hidden) {
      const target = e.target as Node | null;
      if (
        target &&
        !mobileMenuPopover.contains(target) &&
        !mobileMenuBtn?.contains(target)
      ) {
        setMobileMenuOpen(false);
      }
    }
  });

  window.addEventListener(
    'pointerdown',
    (e) => {
      const target = e.target as Node | null;
      if (target && fullscreenBtn?.contains(target)) return;
      tryEnterFullscreen();
    },
    { once: true, capture: true },
  );

  document.addEventListener('fullscreenchange', () => {
    updateFullscreenButton(detectMobileDevice());
    deps.onResize();
  });

  window.addEventListener('resize', () => {
    syncDeviceMode();
    deps.onResize();
  });

  window.addEventListener('orientationchange', () => {
    syncDeviceMode();
    deps.onResize();
  });

  window.addEventListener('pagehide', () => deps.onFlushSave());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      deps.onFlushSave();
    }
  });

  if (deps.isDebugMode) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyP') {
        deps.onTogglePause();
      } else if (e.code === 'Backspace') {
        deps.onRestartRound();
      }
    });
  }
}
