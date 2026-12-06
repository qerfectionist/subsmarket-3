import { useEffect, useRef } from "react";
import { smoothScrollContainerTo } from "../utils/scrollIntoViewAboveDock";

const SCROLL_HOST_SELECTOR = ".family-nav-push-layer, .app-shell, .market-shell";
const BASE_BOTTOM_PAD_PX = 24;

/**
 * Adds scroll-driven swipe state (`data-scrolling="true"`) for the sticky preview
 * fade-blur overlay, preserves enough scroll travel for the tail section to dock
 * cleanly under the pinned preview card, and snaps sections into alignment once
 * user scrolling settles.
 */
export function useEditFormMagnet() {
  const formRef = useRef<HTMLFormElement | null>(null);
  const pinnedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const scrollEl = form.closest<HTMLElement>(SCROLL_HOST_SELECTOR);
    if (!scrollEl) return;

    const body = form.querySelector<HTMLElement>(".create-terms");
    let dragging = false;
    let programmaticScroll = false;
    let ignoreScrollUntil = 0;
    let lastSettledTop = Math.round(scrollEl.scrollTop);
    let appliedExtraPad = 0;
    let fadeTimer: number | null = null;
    let snapTimer: number | null = null;

    const clearScrollFlag = () => {
      form.removeAttribute("data-scrolling");
      scrollEl.removeAttribute("data-scrolling");
    };

    const getAnchorBottom = () => {
      const pinned = pinnedRef.current;
      return pinned ? pinned.getBoundingClientRect().bottom + 12 : 0;
    };

    /** Ensure overflow forms can scroll far enough so a snap section rests cleanly under the pinned card. */
    const updateTailPadding = () => {
      if (!body || programmaticScroll || scrollEl.dataset.autoScrolling === "true") return;
      if (document.documentElement.hasAttribute("data-keyboard-open")) {
        if (appliedExtraPad !== 0) {
          appliedExtraPad = 0;
          body.style.paddingBottom = `${BASE_BOTTOM_PAD_PX}px`;
        }
        return;
      }

      const pinned = pinnedRef.current;
      if (!pinned) return;

      const naturalMaxScroll = Math.max(0, scrollEl.scrollHeight - appliedExtraPad - scrollEl.clientHeight);
      if (naturalMaxScroll <= 4) {
        if (appliedExtraPad !== 0) {
          appliedExtraPad = 0;
          body.style.paddingBottom = `${BASE_BOTTOM_PAD_PX}px`;
        }
        return;
      }

      const blocks = Array.from(form.querySelectorAll<HTMLElement>("[data-edit-snap]"));
      if (blocks.length < 2) return;

      const anchorBottom = getAnchorBottom();
      const footer = form.querySelector<HTMLElement>(".create-wizard-footer");
      const visibleBottom = footer
        ? footer.getBoundingClientRect().top
        : scrollEl.getBoundingClientRect().bottom - 80;
      const availableHeight = Math.max(120, visibleBottom - anchorBottom);

      const tailAnchorEl = body.lastElementChild as HTMLElement | null;
      const contentBottom = tailAnchorEl
        ? tailAnchorEl.getBoundingClientRect().bottom
        : body.getBoundingClientRect().bottom - appliedExtraPad;

      let tailTargetBlock = blocks[blocks.length - 1];
      for (let i = 1; i < blocks.length; i += 1) {
        const tailHeight = contentBottom - blocks[i].getBoundingClientRect().top;
        if (tailHeight <= availableHeight) {
          tailTargetBlock = blocks[i];
          break;
        }
      }

      const neededScrollTop = Math.ceil(
        scrollEl.scrollTop + (tailTargetBlock.getBoundingClientRect().top - anchorBottom)
      );
      const nextExtraPad = Math.max(0, neededScrollTop - naturalMaxScroll);
      if (Math.abs(nextExtraPad - appliedExtraPad) >= 2) {
        appliedExtraPad = nextExtraPad;
        body.style.paddingBottom = `${BASE_BOTTOM_PAD_PX + nextExtraPad}px`;
      }
    };

    const runProgrammaticSnap = (targetTop: number, durationMs: number) => {
      programmaticScroll = true;
      lastSettledTop = targetTop;
      smoothScrollContainerTo(scrollEl, targetTop, durationMs, {
        onFinish: () => {
          programmaticScroll = false;
          lastSettledTop = Math.round(scrollEl.scrollTop);
          ignoreScrollUntil = performance.now() + 260;
        }
      });
    };

    const snapToNearestBlock = () => {
      if (dragging || programmaticScroll || scrollEl.dataset.autoScrolling === "true") return;
      if (document.documentElement.hasAttribute("data-keyboard-open")) return;
      const pinned = pinnedRef.current;
      if (!pinned) return;

      updateTailPadding();
      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      if (maxScroll <= 4) return;

      const currentTop = scrollEl.scrollTop;
      if (currentTop > 2 && currentTop < 24) {
        runProgrammaticSnap(0, 220);
        return;
      }

      const blocks = Array.from(form.querySelectorAll<HTMLElement>("[data-edit-snap]"));
      if (blocks.length === 0) return;

      const anchorBottom = getAnchorBottom();
      let bestTarget = currentTop;
      let bestDist = Infinity;

      blocks.forEach((block, index) => {
        if (index === 0) {
          const dist = -currentTop;
          if (Math.abs(dist) < Math.abs(bestDist)) {
            bestDist = dist;
            bestTarget = 0;
          }
          return;
        }
        const dist = block.getBoundingClientRect().top - anchorBottom;
        const candidate = Math.round(currentTop + dist);
        if (candidate < 0 || candidate > maxScroll + 6) return;
        if (Math.abs(dist) < Math.abs(bestDist)) {
          bestDist = dist;
          bestTarget = Math.min(maxScroll, Math.max(0, candidate));
        }
      });

      if (Math.abs(bestTarget - currentTop) >= 4) {
        runProgrammaticSnap(bestTarget, 240);
      } else {
        lastSettledTop = Math.round(currentTop);
      }
    };

    const scheduleSnap = (delayMs: number) => {
      if (snapTimer !== null) window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => {
        snapTimer = null;
        snapToNearestBlock();
      }, delayMs);
    };

    const onScroll = () => {
      const currentTop = scrollEl.scrollTop;
      const scrolled = currentTop > 2;
      if (scrolled) {
        form.setAttribute("data-scrolled", "true");
      } else {
        form.removeAttribute("data-scrolled");
      }

      if (programmaticScroll) {
        if (scrollEl.dataset.autoScrolling === "true") return;
        programmaticScroll = false;
      }
      if (performance.now() <= ignoreScrollUntil) return;

      if (scrolled) {
        form.setAttribute("data-scrolling", "true");
        scrollEl.setAttribute("data-scrolling", "true");
        if (fadeTimer !== null) window.clearTimeout(fadeTimer);
        fadeTimer = window.setTimeout(() => {
          fadeTimer = null;
          clearScrollFlag();
        }, 220);
      } else {
        if (fadeTimer !== null) {
          window.clearTimeout(fadeTimer);
          fadeTimer = null;
        }
        clearScrollFlag();
      }

      if (!dragging && Math.abs(currentTop - lastSettledTop) >= 2) {
        scheduleSnap(150);
      }
    };

    const onWheel = () => {
      programmaticScroll = false;
      ignoreScrollUntil = 0;
      scheduleSnap(160);
    };

    const onTouchStart = () => {
      dragging = true;
      programmaticScroll = false;
      ignoreScrollUntil = 0;
      if (snapTimer !== null) {
        window.clearTimeout(snapTimer);
        snapTimer = null;
      }
    };

    const onTouchEnd = () => {
      dragging = false;
      if (Math.abs(scrollEl.scrollTop - lastSettledTop) >= 2) {
        scheduleSnap(150);
      }
    };

    updateTailPadding();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        updateTailPadding();
      });
      observer.observe(scrollEl);
      if (body) observer.observe(body);
    }

    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    scrollEl.addEventListener("wheel", onWheel, { passive: true });
    scrollEl.addEventListener("touchstart", onTouchStart, { passive: true });
    scrollEl.addEventListener("touchend", onTouchEnd, { passive: true });
    scrollEl.addEventListener("touchcancel", onTouchEnd, { passive: true });
    window.addEventListener("resize", updateTailPadding);

    return () => {
      observer?.disconnect();
      scrollEl.removeEventListener("scroll", onScroll);
      scrollEl.removeEventListener("wheel", onWheel);
      scrollEl.removeEventListener("touchstart", onTouchStart);
      scrollEl.removeEventListener("touchend", onTouchEnd);
      scrollEl.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("resize", updateTailPadding);
      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
      if (snapTimer !== null) window.clearTimeout(snapTimer);
      if (body) body.style.paddingBottom = "";
      clearScrollFlag();
      form.removeAttribute("data-scrolled");
    };
  }, []);

  return { formRef, pinnedRef };
}
