import { onLocaleChange, t } from './i18n';

export interface WindowControlsDeps {
  isDebugMode: boolean;
  isMuted: () => boolean;
  onToggleMute: () => void;
  onResetProgress: () => void;
  onRestartRound: () => void;
  onTogglePause: () => void;
  onResize: () => void;
  onFlushSave: () => void;
}

/**
 * Binds corner settings menu popover, mute toggle, progress reset,
 * resize handling, lifecycle save flushes, and dev hotkeys.
 */
export function initWindowControls(deps: WindowControlsDeps): void {
  const menuBtn = document.querySelector<HTMLButtonElement>('#btn-mobile-menu');
  const menuPopover = document.querySelector<HTMLElement>('#mobile-menu-popover');
  const toggleMuteBtn = document.querySelector<HTMLButtonElement>('#btn-toggle-mute');
  const muteBtnText = document.querySelector<HTMLElement>('#mute-btn-text');
  const resetProgressBtn = document.querySelector<HTMLButtonElement>('#btn-reset-progress');
  const resetConfirmBackdrop = document.querySelector<HTMLElement>('#reset-confirm-backdrop');
  const resetConfirmXBtn = document.querySelector<HTMLButtonElement>('#btn-reset-confirm-x');
  const resetCancelBtn = document.querySelector<HTMLButtonElement>('#btn-reset-cancel');
  const resetConfirmBtn = document.querySelector<HTMLButtonElement>('#btn-reset-confirm');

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

  const setMenuOpen = (open: boolean): void => {
    if (!menuPopover || !menuBtn) return;
    menuPopover.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  updateMuteButton();

  onLocaleChange(() => {
    updateMuteButton();
  });

  menuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = menuPopover ? !menuPopover.hidden : false;
    setMenuOpen(!isOpen);
  });

  toggleMuteBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    deps.onToggleMute();
    updateMuteButton();
  });

  const setResetConfirmOpen = (open: boolean): void => {
    if (!resetConfirmBackdrop) return;
    resetConfirmBackdrop.hidden = !open;
  };

  resetProgressBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(false);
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
    if (menuPopover && !menuPopover.hidden) {
      const target = e.target as Node | null;
      if (target && !menuPopover.contains(target) && !menuBtn?.contains(target)) {
        setMenuOpen(false);
      }
    }
  });

  window.addEventListener('resize', () => {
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
