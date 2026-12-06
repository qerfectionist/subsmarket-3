export const SCROLL_CONTAINER_SELECTOR =
  ".my-feed-scroll, .my-history-disclosure-content, .actions-tab-content, .actions-archive-content, .sm-market-home-feed-scroll, .sm-market-catalog-feed-scroll, .sm-market-catalog-swipe-pane, .subs-screen-scroll, .wizard-scroll, .create-service-sections, .app-shell";

export const FADE_WRAP_SELECTOR =
  ".actions-scope-swipe-pane, .my-feed-wrap, .my-calendar-disclosure, .sm-market-home-feed-wrap, .sm-market-catalog-swipe-viewport, .sm-profile-feed-wrap";

/**
 * Temporarily suppresses the top scroll-fade overlay on programmatic scroll or
 * card collapse clamping so closing/opening a card never flashes a dark gradient.
 */
export function suppressScrollFade(container: HTMLElement | null, durationMs = 450) {
  if (!container) return;
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  const existing = Number(container.dataset.suppressFadeUntil || 0);
  const nextUntil = Math.max(existing, now + durationMs);
  container.dataset.suppressFadeUntil = String(nextUntil);
  container.removeAttribute("data-scrolling");
  const fadeWrap = container.closest<HTMLElement>(FADE_WRAP_SELECTOR);
  fadeWrap?.removeAttribute("data-scrolling");
}

export function isScrollFadeSuppressed(container: HTMLElement): boolean {
  if (
    container.dataset.closingScroll === "true" ||
    container.dataset.autoScrolling === "true"
  ) {
    return true;
  }
  const until = Number(container.dataset.suppressFadeUntil || 0);
  if (!until) return false;
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (now < until) return true;
  delete container.dataset.suppressFadeUntil;
  return false;
}

interface ActiveScrollState {
  rafId: number;
  goal: number;
  cleanup: () => void;
}

export interface SmoothScrollOptions {
  preservePaddingOnShrink?: boolean;
  onFinish?: () => void;
}

const activeScrolls = new WeakMap<HTMLElement, ActiveScrollState>();

function easeOutQuartic(t: number): number {
  return 1 - Math.pow(1 - t, 3.6);
}

/**
 * Smoothly glides a scroll container using exponential deceleration while temporarily
 * pausing CSS scroll-snap so programmatic scroll and CSS transitions stay in lockstep.
 */
export function smoothScrollContainerTo(
  container: HTMLElement,
  targetTop: number,
  durationMs = 390,
  options: SmoothScrollOptions = {}
) {
  const goal = Math.max(0, Math.round(targetTop));
  const existing = activeScrolls.get(container);

  if (existing && Math.abs(existing.goal - goal) <= 6) {
    return;
  }

  const reducedMotion =
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  if (reducedMotion || Math.abs(goal - container.scrollTop) < 2) {
    existing?.cleanup();
    suppressScrollFade(container, 260);
    const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
    container.scrollTop = Math.min(maxTop, goal);
    options.onFinish?.();
    return;
  }

  existing?.cleanup();

  const startTop = container.scrollTop;
  const distance = goal - startTop;
  const startTime = performance.now();
  const initialScrollHeight = container.scrollHeight;
  let state: ActiveScrollState;

  const stop = (interrupted = false) => {
    cancelAnimationFrame(state.rafId);
    delete container.dataset.autoScrolling;
    container.removeEventListener("wheel", onUserInput);
    container.removeEventListener("touchstart", onUserInput);
    container.removeEventListener("pointerdown", onUserInput);
    if (activeScrolls.get(container) === state) {
      activeScrolls.delete(container);
    }
    if (!interrupted) {
      suppressScrollFade(container, 260);
      options.onFinish?.();
    } else {
      delete container.dataset.suppressFadeUntil;
      if (options.preservePaddingOnShrink) {
        delete container.dataset.closingScroll;
      }
    }
  };

  const onUserInput = () => stop(true);

  if (options.preservePaddingOnShrink) {
    const curPad = parseFloat(window.getComputedStyle(container).paddingBottom) || 0;
    // Lock current scrollHeight at frame 0 so closing panel collapse never clamps scrollTop.
    const deficit = Math.max(0, initialScrollHeight - container.scrollHeight);
    if (deficit > 0) {
      container.style.paddingBottom = `${Math.round(curPad + deficit)}px`;
    }
  }

  container.dataset.autoScrolling = "true";
  suppressScrollFade(container, durationMs + 260);
  container.addEventListener("wheel", onUserInput, { passive: true, once: true });
  container.addEventListener("touchstart", onUserInput, { passive: true, once: true });
  container.addEventListener("pointerdown", onUserInput, { passive: true, once: true });

  const tick = (now: number) => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / durationMs);
    const desired = Math.round(startTop + distance * easeOutQuartic(progress));
    if (options.preservePaddingOnShrink) {
      const neededHeight = container.clientHeight + desired;
      if (container.scrollHeight < neededHeight) {
        const curPad = parseFloat(window.getComputedStyle(container).paddingBottom) || 0;
        container.style.paddingBottom = `${Math.ceil(curPad + (neededHeight - container.scrollHeight))}px`;
      }
    }
    // Re-read maxTop every frame because CSS grid-template-rows grows scrollHeight over ~360ms.
    const currentMaxTop = Math.max(0, container.scrollHeight - container.clientHeight);
    container.scrollTop = Math.min(currentMaxTop, Math.max(0, desired));
    if (progress < 1 && activeScrolls.get(container) === state) {
      state.rafId = requestAnimationFrame(tick);
    } else {
      const finalMaxTop = Math.max(0, container.scrollHeight - container.clientHeight);
      container.scrollTop = Math.min(finalMaxTop, goal);
      stop(false);
    }
  };

  state = {
    rafId: requestAnimationFrame(tick),
    goal,
    cleanup: () => stop(true)
  };
  activeScrolls.set(container, state);
}

export function resolveVisibleBottomAboveDock(
  scrollContainer: HTMLElement,
  clearance = 10
): number {
  const dock = document.querySelector<HTMLElement>(".subs-dock");
  const dockRect = dock?.getBoundingClientRect();
  const scrollRect = scrollContainer.getBoundingClientRect();
  const dockTop =
    dockRect && dockRect.height > 0 && dockRect.top > scrollRect.top + 40
      ? dockRect.top
      : Infinity;
  return Math.min(scrollRect.bottom, dockTop) - clearance;
}

/**
 * Scrolls the nearest feed/screen container so an expanding card or panel
 * remains cleanly visible above the bottom dock and aligned to card edges.
 */
export function scrollElementAboveDock(
  element: HTMLElement | null,
  options?: {
    expectedBottom?: number;
    cardSelector?: string;
    clearance?: number;
  }
) {
  if (!element) return;
  const scrollContainer = element.closest<HTMLElement>(SCROLL_CONTAINER_SELECTOR);
  if (!scrollContainer) return;

  const scrollRect = scrollContainer.getBoundingClientRect();
  const visibleBottom = resolveVisibleBottomAboveDock(scrollContainer, options?.clearance ?? 10);

  const rect = element.getBoundingClientRect();
  const padTop = parseFloat(window.getComputedStyle(scrollContainer).paddingTop) || 0;
  const anchorTop = scrollRect.top + padTop;

  // If the card's top header was already scrolled above the top edge, scroll back up into view.
  if (rect.top < anchorTop - 4) {
    const deltaUp = Math.round(rect.top - anchorTop);
    smoothScrollContainerTo(scrollContainer, scrollContainer.scrollTop + deltaUp);
    return;
  }

  const expectedBottom = options?.expectedBottom ?? rect.bottom;
  const overflow = expectedBottom - visibleBottom;
  if (overflow <= 4) return;

  const maxDelta = Math.max(0, rect.top - anchorTop);
  if (maxDelta <= 0) return;

  let snapDelta: number | null = null;
  if (options?.cardSelector) {
    scrollContainer.querySelectorAll<HTMLElement>(options.cardSelector).forEach((candidate) => {
      const distance = candidate.getBoundingClientRect().top - anchorTop;
      if (distance >= overflow - 8 && distance <= maxDelta + 2) {
        if (snapDelta === null || distance < snapDelta) {
          snapDelta = distance;
        }
      }
    });
  }

  const delta = Math.round(snapDelta ?? Math.min(overflow, maxDelta));
  if (delta <= 0) return;

  smoothScrollContainerTo(scrollContainer, scrollContainer.scrollTop + delta);
}
