import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

function getFocusable(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    el => el.getAttribute('aria-hidden') !== 'true' && el.offsetParent !== null
  );
}

/**
 * Traps keyboard focus inside `overlayRef` while `active` is true and
 * restores focus to the previously focused element on cleanup.
 * The first focusable element receives focus when the trap activates.
 */
export function useFocusTrap(
  active: boolean,
  overlayRef: RefObject<HTMLElement | null>
): void {
  const prevFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!active) return;

    prevFocus.current = document.activeElement as HTMLElement | null;

    const overlay = overlayRef.current;
    if (overlay) {
      const first = getFocusable(overlay)[0];
      if (first) first.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const container = overlayRef.current;
      if (!container) return;
      const focusables = getFocusable(container);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const activeEl = document.activeElement;

      if (event.shiftKey && (activeEl === first || !container.contains(activeEl))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeEl === last || !container.contains(activeEl))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      prevFocus.current?.focus?.();
    };
  }, [active, overlayRef]);
}
