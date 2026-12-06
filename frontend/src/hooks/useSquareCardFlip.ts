import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

interface RectSnapshot {
  left: number;
  top: number;
  right: number;
  width: number;
  height: number;
}

function snapshotRect(el: HTMLElement): RectSnapshot {
  const r = el.getBoundingClientRect();
  return {
    left: r.left,
    top: r.top,
    right: r.right,
    width: r.width,
    height: r.height
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Creates an inert visual clone of the currently expanded card so we can run
 * the exact reverse `clip-path: inset(... round 20px)` fold-in animation after
 * React swaps the real node back to its 1-column collapsed square layout.
 */
function buildCollapseClone(el: HTMLElement): HTMLElement {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.setAttribute("aria-hidden", "true");
  clone.removeAttribute("id");
  clone.removeAttribute("data-testid");
  clone.querySelectorAll<HTMLElement>("[id], [data-testid]").forEach((node) => {
    node.removeAttribute("id");
    node.removeAttribute("data-testid");
  });
  clone.querySelectorAll<HTMLElement>(".sm-listing-main, .sm-listing-footer").forEach((node) => {
    node.style.animation = "none";
  });
  return clone;
}

/**
 * Smooth GPU-composited FLIP animation for 2-column square cards expanding
 * to full-width (`grid-column: 1 / -1`) and collapsing back into their column.
 *
 * Uses `clip-path: inset(... round 20px)` in BOTH directions:
 * - Expand: unfurls the full-width card from its square silhouette.
 * - Collapse: folds a fixed visual clone of the expanded card back into the
 *   exact square silhouette while cross-fading to the stationary collapsed card.
 */
export function useSquareCardFlip(
  cardRef: RefObject<HTMLElement | null>,
  expanded: boolean,
  enabled: boolean
) {
  const prevExpandedRef = useRef(expanded);
  const prevRectRef = useRef<RectSnapshot | null>(null);
  const prevCloneRef = useRef<HTMLElement | null>(null);
  const activeAnimRef = useRef<Animation | null>(null);
  const activeCloneRef = useRef<HTMLElement | null>(null);
  const activeCloneAnimRef = useRef<Animation | null>(null);

  const cleanupActive = useCallback(() => {
    activeAnimRef.current?.cancel();
    activeAnimRef.current = null;
    activeCloneAnimRef.current?.cancel();
    activeCloneAnimRef.current = null;
    activeCloneRef.current?.remove();
    activeCloneRef.current = null;
  }, []);

  const captureRect = useCallback(() => {
    if (!enabled || !cardRef.current) return;
    prevRectRef.current = snapshotRect(cardRef.current);
    prevCloneRef.current = expanded ? buildCollapseClone(cardRef.current) : null;
  }, [cardRef, enabled, expanded]);

  // Capture open card rect + visual clone on any pointerdown so backdrop-click
  // or sibling-click closes also get the exact reverse clip-path fold animation.
  useEffect(() => {
    if (!enabled || !expanded) return;
    const onPointerDown = () => {
      if (cardRef.current) {
        prevRectRef.current = snapshotRect(cardRef.current);
        prevCloneRef.current = buildCollapseClone(cardRef.current);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
    };
  }, [cardRef, enabled, expanded]);

  useLayoutEffect(() => {
    const wasExpanded = prevExpandedRef.current;
    prevExpandedRef.current = expanded;

    if (!enabled || wasExpanded === expanded || prefersReducedMotion()) {
      prevCloneRef.current = null;
      return;
    }
    const el = cardRef.current;
    const prev = prevRectRef.current;
    const collapseClone = prevCloneRef.current;
    prevRectRef.current = null;
    prevCloneRef.current = null;
    if (!el || !prev || typeof el.animate !== "function") return;

    cleanupActive();
    const next = snapshotRect(el);
    if (next.width <= 0 || next.height <= 0) return;

    if (expanded) {
      // Expanding: unfurl from exact square card silhouette via GPU clip-path
      const insetLeft = Math.max(0, Math.round(prev.left - next.left));
      const insetRight = Math.max(0, Math.round(next.right - prev.right));
      const insetBottom = Math.max(0, Math.round(next.height - prev.height));
      const dy = Math.max(-96, Math.min(96, Math.round(prev.top - next.top)));

      activeAnimRef.current = el.animate(
        [
          {
            clipPath: `inset(0px ${insetRight}px ${insetBottom}px ${insetLeft}px round 20px)`,
            transform: `translate3d(0, ${dy}px, 0)`,
            opacity: 0.94
          },
          {
            clipPath: "inset(0px 0px 0px 0px round 20px)",
            transform: "translate3d(0, 0, 0)",
            opacity: 1
          }
        ],
        {
          duration: 340,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)"
        }
      );
    } else if (collapseClone && typeof collapseClone.animate === "function") {
      // Collapsing: exact reverse GPU clip-path fold from expanded card into square slot
      const insetLeft = Math.max(0, Math.round(next.left - prev.left));
      const insetRight = Math.max(0, Math.round(prev.right - next.right));
      const insetBottom = Math.max(0, Math.round(prev.height - next.height));
      const dy = Math.max(-120, Math.min(120, Math.round(next.top - prev.top)));

      collapseClone.style.position = "fixed";
      collapseClone.style.left = `${prev.left}px`;
      collapseClone.style.top = `${prev.top}px`;
      collapseClone.style.width = `${prev.width}px`;
      collapseClone.style.height = `${prev.height}px`;
      collapseClone.style.margin = "0";
      collapseClone.style.zIndex = "50";
      collapseClone.style.pointerEvents = "none";
      collapseClone.style.boxSizing = "border-box";
      collapseClone.style.transition = "none";
      collapseClone.style.transform = "none";
      collapseClone.style.willChange = "clip-path, transform, opacity";

      const mountHost = el.closest(".app-shell") ?? document.body;
      mountHost.appendChild(collapseClone);
      activeCloneRef.current = collapseClone;

      const duration = 310;
      const easing = "cubic-bezier(0.16, 1, 0.3, 1)";

      const cloneAnim = collapseClone.animate(
        [
          {
            clipPath: "inset(0px 0px 0px 0px round 20px)",
            transform: "translate3d(0, 0, 0)",
            opacity: 1,
            offset: 0
          },
          {
            clipPath: `inset(0px ${Math.round(insetRight * 0.9)}px ${Math.round(insetBottom * 0.9)}px ${Math.round(insetLeft * 0.9)}px round 20px)`,
            transform: `translate3d(0, ${Math.round(dy * 0.9)}px, 0)`,
            opacity: 0.92,
            offset: 0.68
          },
          {
            clipPath: `inset(0px ${insetRight}px ${insetBottom}px ${insetLeft}px round 20px)`,
            transform: `translate3d(0, ${dy}px, 0)`,
            opacity: 0,
            offset: 1
          }
        ],
        { duration, easing }
      );
      activeCloneAnimRef.current = cloneAnim;

      const removeClone = () => {
        if (activeCloneRef.current === collapseClone) {
          collapseClone.remove();
          activeCloneRef.current = null;
          activeCloneAnimRef.current = null;
        }
      };
      cloneAnim.onfinish = removeClone;
      cloneAnim.oncancel = removeClone;

      // Real collapsed square card stays 100% stationary and reveals smoothly beneath the folding clone
      activeAnimRef.current = el.animate(
        [
          { opacity: 0, offset: 0 },
          { opacity: 0.35, offset: 0.35 },
          { opacity: 1, offset: 0.85 },
          { opacity: 1, offset: 1 }
        ],
        { duration, easing }
      );
    } else {
      // Fallback if clone wasn't captured
      const dy = Math.max(-72, Math.min(72, Math.round((prev.top - next.top) * 0.45)));
      activeAnimRef.current = el.animate(
        [
          { transform: `translate3d(0, ${dy}px, 0)`, opacity: 0.86 },
          { transform: "translate3d(0, 0, 0)", opacity: 1 }
        ],
        { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
    }

    return cleanupActive;
  }, [cardRef, cleanupActive, enabled, expanded]);

  return { captureRect };
}
