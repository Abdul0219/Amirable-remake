import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useFocusTrap } from './useFocusTrap';

/**
 * Focus trap + Escape-to-close + background focus restoration for modal overlays.
 * Set `active` to false to temporarily disable trapping (e.g. while a nested
 * dialog is open inside this modal).
 */
export function useModalA11y(
  onClose: () => void,
  active: boolean,
  overlayRef: RefObject<HTMLElement | null>
): void {
  useFocusTrap(active, overlayRef);

  useEffect(() => {
    if (!active) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [active, onClose]);
}