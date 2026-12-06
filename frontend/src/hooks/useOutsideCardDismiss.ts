import { useEffect, useRef, type RefObject } from "react";

const IGNORED_OUTSIDE_SELECTOR =
  '.sm-badge-tooltip, [role="dialog"], [role="alertdialog"], [role="menu"], .dev-toolbar, [data-agentation-root], .agentation';

const SIBLING_CARD_SELECTOR =
  ".my-expandable-card:not(.is-expanded), .sm-sq-card, .sm-listing:not(.is-expanded)";

/**
 * Collapses an expanded card when the user taps anywhere outside it.
 * - Ignores scroll/swipe gestures (pointer travel > 10px).
 * - Ignores taps inside the card itself, anchored tooltips, dialogs, menus, or dev toolbars.
 * - Consumes taps on blurred sibling cards so tapping a blurred card closes the open card
 *   instead of accidentally opening the card underneath.
 * - Lets navigation, back, tab, and filter controls execute normally while also closing the card.
 */
export function useOutsideCardDismiss(
  cardRef: RefObject<HTMLElement | null>,
  expanded: boolean,
  onClose: () => void
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!expanded) return;

    let downX = 0;
    let downY = 0;
    let moved = false;

    const handlePointerDown = (event: PointerEvent) => {
      downX = event.clientX;
      downY = event.clientY;
      moved = false;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - downX, event.clientY - downY) > 10) {
        moved = true;
      }
    };

    const handleClickCapture = (event: MouseEvent) => {
      if (moved) {
        moved = false;
        return;
      }
      const target = event.target as HTMLElement | null;
      const card = cardRef.current;
      if (!target || !card) return;
      if (card.contains(target)) return;
      if (target.closest(IGNORED_OUTSIDE_SELECTOR)) return;

      if (target.closest(SIBLING_CARD_SELECTOR)) {
        event.preventDefault();
        event.stopPropagation();
      }
      onCloseRef.current();
    };

    const timer = window.setTimeout(() => {
      document.addEventListener("pointerdown", handlePointerDown, true);
      document.addEventListener("pointermove", handlePointerMove, true);
      document.addEventListener("click", handleClickCapture, true);
    }, 0);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("pointermove", handlePointerMove, true);
      document.removeEventListener("click", handleClickCapture, true);
    };
  }, [cardRef, expanded]);
}
