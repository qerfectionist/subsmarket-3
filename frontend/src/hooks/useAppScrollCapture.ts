import { useEffect } from "react";
import {
  FADE_WRAP_SELECTOR,
  SCROLL_CONTAINER_SELECTOR,
  isScrollFadeSuppressed
} from "../utils/scrollIntoViewAboveDock";

interface ActiveFadeEntry {
  timerId: number;
  targets: Set<HTMLElement>;
}

/**
 * Marks scrolled scroll-containers with data-scrolled="true"
 * and data-scrolling="true" for swipe panes to apply visual headers and prevent conflicts.
 */
export function useAppScrollCapture() {
  useEffect(() => {
    const scrollEntries = new Map<HTMLElement, ActiveFadeEntry>();

    const clearFadeWrap = (fadeWrap: HTMLElement) => {
      const existing = scrollEntries.get(fadeWrap);
      if (existing) {
        window.clearTimeout(existing.timerId);
        existing.targets.forEach((el) => el.removeAttribute("data-scrolling"));
        scrollEntries.delete(fadeWrap);
      }
      fadeWrap.removeAttribute("data-scrolling");
    };

    const handleUserScrollIntent = (event: Event) => {
      const node = event.target;
      if (!(node instanceof HTMLElement)) return;
      const scroller = node.closest<HTMLElement>(SCROLL_CONTAINER_SELECTOR);
      if (scroller?.dataset.suppressFadeUntil) {
        delete scroller.dataset.suppressFadeUntil;
      }
    };

    const handleScrollCapture = (event: Event) => {
      const target = event.target;
      if (!target || !(target instanceof HTMLElement)) return;
      const isScrolled = target.scrollTop > 2;
      const current = target.getAttribute("data-scrolled") === "true";
      if (isScrolled !== current) {
        if (isScrolled) {
          target.setAttribute("data-scrolled", "true");
          target
            .closest<HTMLElement>(
              ".actions-scope-swipe-pane, .my-product-scope-swipe-pane, .my-feed-wrap, .sm-market-home-feed-wrap, .sm-market-catalog-swipe-viewport, .sm-market-catalog-stack, .gb-stack, .actions-archive-content, .my-calendar-disclosure, .family-details-page, .app-shell"
            )
            ?.setAttribute("data-scrolled", "true");
        } else {
          target.removeAttribute("data-scrolled");
          target
            .closest<HTMLElement>(
              ".actions-scope-swipe-pane, .my-product-scope-swipe-pane, .my-feed-wrap, .sm-market-home-feed-wrap, .sm-market-catalog-swipe-viewport, .sm-market-catalog-stack, .gb-stack, .actions-archive-content, .my-calendar-disclosure, .family-details-page, .app-shell"
            )
            ?.removeAttribute("data-scrolled");
        }
      }

      const fadeWrap = target.closest<HTMLElement>(FADE_WRAP_SELECTOR);
      if (!fadeWrap) return;

      if (!isScrolled || isScrollFadeSuppressed(target)) {
        target.removeAttribute("data-scrolling");
        clearFadeWrap(fadeWrap);
        return;
      }

      const existing = scrollEntries.get(fadeWrap);
      const targets = existing?.targets ?? new Set<HTMLElement>();
      if (existing) {
        window.clearTimeout(existing.timerId);
      }
      targets.add(target);
      target.setAttribute("data-scrolling", "true");
      fadeWrap.setAttribute("data-scrolling", "true");
      const timerId = window.setTimeout(() => {
        targets.forEach((el) => el.removeAttribute("data-scrolling"));
        fadeWrap.removeAttribute("data-scrolling");
        scrollEntries.delete(fadeWrap);
      }, 200);
      scrollEntries.set(fadeWrap, { timerId, targets });
    };

    window.addEventListener("scroll", handleScrollCapture, { capture: true, passive: true });
    window.addEventListener("wheel", handleUserScrollIntent, { capture: true, passive: true });
    window.addEventListener("touchmove", handleUserScrollIntent, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", handleScrollCapture, { capture: true });
      window.removeEventListener("wheel", handleUserScrollIntent, { capture: true });
      window.removeEventListener("touchmove", handleUserScrollIntent, { capture: true });
      scrollEntries.forEach(({ timerId }) => window.clearTimeout(timerId));
      scrollEntries.clear();
    };
  }, []);
}
