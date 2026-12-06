import { useCallback, useEffect, useRef } from "react";
import { isScrollFadeSuppressed } from "../utils/scrollIntoViewAboveDock";

interface UseFeedSnapOptions {
  enabled?: boolean;
  itemCount?: number;
  tailCardTarget?: "third" | "second" | "first";
  enableScrollSnap?: boolean;
  /** What counts as a card to snap to; market and «Мои» cards by default. */
  cardSelector?: string;
}

function sumExpandablePanelHeight(cards: NodeListOf<HTMLElement>, startIndex: number) {
  let height = 0;
  for (let i = startIndex; i < cards.length; i++) {
    const panel = cards[i].querySelector<HTMLElement>(".my-expandable-card-panel");
    if (panel) {
      height += panel.getBoundingClientRect().height;
    }
  }
  return height;
}

export function useFeedSnap({
  enabled = true,
  itemCount = 0,
  tailCardTarget = "third",
  enableScrollSnap = true,
  cardSelector = ".sm-listing, .sm-sq-card"
}: UseFeedSnapOptions = {}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const touchStartScrollTopRef = useRef(0);
  const snapTimeoutRef = useRef<number | null>(null);
  const scrollingTimeoutRef = useRef<number | null>(null);
  const isScrolledRef = useRef(false);

  const updateScrollAttribute = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const isScrolled = container.scrollTop > 2;
    const pane = container.closest<HTMLElement>(
      ".actions-scope-swipe-pane, .my-product-scope-swipe-pane, .my-feed-wrap, .sm-market-home-feed-wrap, .sm-market-catalog-swipe-viewport, .sm-market-catalog-stack, .gb-stack, .actions-archive-content, .my-calendar-disclosure"
    );

    if (isScrolled !== isScrolledRef.current) {
      isScrolledRef.current = isScrolled;
      if (isScrolled) {
        container.setAttribute("data-scrolled", "true");
        pane?.setAttribute("data-scrolled", "true");
      } else {
        container.removeAttribute("data-scrolled");
        pane?.removeAttribute("data-scrolled");
      }
    }
  }, []);

  const markActiveScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const isScrolled = container.scrollTop > 2;
    const pane = container.closest<HTMLElement>(
      ".actions-scope-swipe-pane, .my-product-scope-swipe-pane, .my-feed-wrap, .sm-market-home-feed-wrap, .sm-market-catalog-swipe-viewport, .sm-market-catalog-stack, .gb-stack, .my-calendar-disclosure"
    );

    if (isScrolled && !isScrollFadeSuppressed(container)) {
      container.setAttribute("data-scrolling", "true");
      pane?.setAttribute("data-scrolling", "true");
      if (scrollingTimeoutRef.current) {
        window.clearTimeout(scrollingTimeoutRef.current);
      }
      scrollingTimeoutRef.current = window.setTimeout(() => {
        container.removeAttribute("data-scrolling");
        pane?.removeAttribute("data-scrolling");
        scrollingTimeoutRef.current = null;
      }, 200);
    } else {
      if (scrollingTimeoutRef.current) {
        window.clearTimeout(scrollingTimeoutRef.current);
        scrollingTimeoutRef.current = null;
      }
      container.removeAttribute("data-scrolling");
      pane?.removeAttribute("data-scrolling");
    }
  }, []);

  const updatePadding = useCallback(() => {
    updateScrollAttribute();
    const container = containerRef.current;
    if (!container || !enabled) return;
    if (container.dataset.closingScroll || container.dataset.autoScrolling) return;
    const cards = container.querySelectorAll<HTMLElement>(cardSelector);
    if (cards.length === 0) {
      container.style.paddingBottom = "0px";
      return;
    }
    const firstCard = cards[0];
    const lastCard = cards[cards.length - 1];
    const lastCardRect = lastCard.getBoundingClientRect();
    const totalContentHeight =
      lastCardRect.bottom -
      firstCard.getBoundingClientRect().top -
      sumExpandablePanelHeight(cards, 0);
    const minClearance = 104;
    if (cards.length <= 1) {
      container.style.paddingBottom = `${minClearance}px`;
      return;
    }
    if (tailCardTarget !== "first" && totalContentHeight <= container.clientHeight - minClearance) {
      container.style.paddingBottom = `${minClearance}px`;
      return;
    }

    // Keep at least the last 3 (or 2 / 1) cards visible when scrolled to the end of the feed,
    // stepping down automatically when tall cards (e.g. cards with action bars) exceed
    // the visible viewport above the bottom dock.
    let tailCount =
      tailCardTarget === "first" ? 1 : tailCardTarget === "third" ? 3 : 2;
    const maxVisibleTail = Math.max(0, container.clientHeight - minClearance);
    let tailHeight = 0;
    while (tailCount > 1) {
      const refIndex = Math.max(0, cards.length - tailCount);
      const refRect = cards[refIndex].getBoundingClientRect();
      tailHeight =
        lastCardRect.bottom - refRect.top - sumExpandablePanelHeight(cards, refIndex);
      if (tailHeight <= maxVisibleTail) break;
      tailCount -= 1;
    }
    if (tailCount === 1) {
      const refIndex = cards.length - 1;
      const refRect = cards[refIndex].getBoundingClientRect();
      tailHeight =
        lastCardRect.bottom - refRect.top - sumExpandablePanelHeight(cards, refIndex);
    }
    const diff = container.clientHeight - tailHeight;
    const targetPadding = Math.max(minClearance, diff);
    container.style.paddingBottom = `${Math.round(targetPadding)}px`;
  }, [cardSelector, enabled, tailCardTarget, updateScrollAttribute]);

  const snapToNearestCard = useCallback(() => {
    if (!enableScrollSnap) return;
    const container = containerRef.current;
    if (!container || !enabled || isDraggingRef.current) return;
    if (container.dataset.closingScroll || container.dataset.autoScrolling) return;
    if (container.querySelector(".my-expandable-card.is-expanded")) return;

    updatePadding();

    const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
    if (maxScrollTop <= 1) return;

    const currentScrollTop = container.scrollTop;
    if (currentScrollTop <= 0) return;

    if (currentScrollTop < 30) {
      container.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const padTop = parseFloat(window.getComputedStyle(container).paddingTop) || 0;
    const anchorTop = containerRect.top + padTop;
    const cards = container.querySelectorAll<HTMLElement>(cardSelector);
    if (!cards.length) return;

    let closestTargetScrollTop = currentScrollTop;
    let minDistance = Infinity;

    cards.forEach((card) => {
      const cardRect = card.getBoundingClientRect();
      const distance = cardRect.top - anchorTop;
      const targetScroll = currentScrollTop + distance;
      if (targetScroll < -10 || targetScroll > maxScrollTop + 10) return;

      if (Math.abs(distance) < Math.abs(minDistance)) {
        minDistance = distance;
        closestTargetScrollTop = targetScroll;
      }
    });

    if (minDistance !== Infinity && Math.abs(minDistance) >= 2) {
      const target = Math.min(maxScrollTop, Math.max(0, Math.round(closestTargetScrollTop)));
      if (Math.abs(target - currentScrollTop) >= 2) {
        container.scrollTo({ top: target, behavior: "smooth" });
      }
    }
  }, [cardSelector, enabled, enableScrollSnap, updatePadding]);

  useEffect(() => {
    if (!enabled) return;
    updatePadding();
    const transitionTimer = window.setTimeout(updatePadding, 320);
    const container = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        updatePadding();
      });
      observer.observe(container);
      if (container.firstElementChild) {
        observer.observe(container.firstElementChild);
      }
    }
    window.addEventListener("resize", updatePadding);
    return () => {
      window.clearTimeout(transitionTimer);
      observer?.disconnect();
      window.removeEventListener("resize", updatePadding);
    };
  }, [enabled, itemCount, updatePadding]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    updateScrollAttribute();
    const onScroll = () => {
      updateScrollAttribute();
      markActiveScroll();
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      container.removeEventListener("scroll", onScroll);
      if (scrollingTimeoutRef.current) {
        window.clearTimeout(scrollingTimeoutRef.current);
        scrollingTimeoutRef.current = null;
      }
      container.removeAttribute("data-scrolling");
      const pane = container.closest<HTMLElement>(
        ".actions-scope-swipe-pane, .my-product-scope-swipe-pane, .my-feed-wrap, .sm-market-home-feed-wrap, .sm-market-catalog-swipe-viewport, .sm-market-catalog-stack, .gb-stack, .my-calendar-disclosure"
      );
      pane?.removeAttribute("data-scrolling");
    };
  }, [markActiveScroll, updateScrollAttribute]);

  useEffect(() => {
    return () => {
      if (snapTimeoutRef.current) {
        window.clearTimeout(snapTimeoutRef.current);
        snapTimeoutRef.current = null;
      }
      if (scrollingTimeoutRef.current) {
        window.clearTimeout(scrollingTimeoutRef.current);
        scrollingTimeoutRef.current = null;
      }
    };
  }, []);

  const handleScroll = useCallback(() => {
    updateScrollAttribute();
    markActiveScroll();
    if (!enabled || isDraggingRef.current) return;
    if (snapTimeoutRef.current) window.clearTimeout(snapTimeoutRef.current);
    snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 140);
  }, [enabled, markActiveScroll, snapToNearestCard, updateScrollAttribute]);

  const handleTouchStart = useCallback(() => {
    isDraggingRef.current = true;
    touchStartScrollTopRef.current = containerRef.current?.scrollTop ?? 0;
    if (snapTimeoutRef.current) window.clearTimeout(snapTimeoutRef.current);
  }, []);

  const handleTouchEnd = useCallback(() => {
    isDraggingRef.current = false;
    if (!enabled) return;
    const currentTop = containerRef.current?.scrollTop ?? 0;
    if (Math.abs(currentTop - touchStartScrollTopRef.current) < 3) return;
    if (snapTimeoutRef.current) window.clearTimeout(snapTimeoutRef.current);
    snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 140);
  }, [enabled, snapToNearestCard]);

  const handleWheel = useCallback(() => {
    if (!enabled) return;
    if (snapTimeoutRef.current) window.clearTimeout(snapTimeoutRef.current);
    snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 150);
  }, [enabled, snapToNearestCard]);

  return {
    containerRef,
    updatePadding,
    snapToNearestCard,
    scrollHandlers: enableScrollSnap
      ? {
          onScroll: handleScroll,
          onTouchStart: handleTouchStart,
          onTouchEnd: handleTouchEnd,
          onTouchCancel: handleTouchEnd,
          onWheel: handleWheel
        }
      : {}
  };
}
