import { useEffect } from "react";

const FADE_WRAP_SELECTOR =
  ".actions-scope-swipe-pane, .my-feed-wrap, .my-calendar-disclosure, .sm-market-home-feed-wrap, .sm-market-catalog-swipe-viewport";

/**
 * Marks scrolled scroll-containers with data-scrolled="true"
 * and data-scrolling="true" for swipe panes to apply visual headers and prevent conflicts.
 */
export function useAppScrollCapture() {
  useEffect(() => {
    const scrollTimeouts = new Map<HTMLElement, number>();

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
      if (fadeWrap) {
        const pendingTimeout = scrollTimeouts.get(fadeWrap);
        if (pendingTimeout) {
          window.clearTimeout(pendingTimeout);
          scrollTimeouts.delete(fadeWrap);
        }
        if (isScrolled) {
          target.setAttribute("data-scrolling", "true");
          fadeWrap.setAttribute("data-scrolling", "true");
          const timerId = window.setTimeout(() => {
            target.removeAttribute("data-scrolling");
            fadeWrap.removeAttribute("data-scrolling");
            scrollTimeouts.delete(fadeWrap);
          }, 200);
          scrollTimeouts.set(fadeWrap, timerId);
        } else {
          target.removeAttribute("data-scrolling");
          fadeWrap.removeAttribute("data-scrolling");
        }
      }
    };

    window.addEventListener("scroll", handleScrollCapture, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", handleScrollCapture, { capture: true });
      scrollTimeouts.forEach((timerId) => window.clearTimeout(timerId));
      scrollTimeouts.clear();
    };
  }, []);
}
