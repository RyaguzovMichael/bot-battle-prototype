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
