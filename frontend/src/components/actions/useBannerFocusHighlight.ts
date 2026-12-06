import { useEffect, type RefObject } from "react";
import type { MarketBannerActionTarget } from "../market";
import type { ActionsTab } from "./ActionsScopePager";
import type { ActionsCategoryFilter, ActionsStatusFilter } from "./actionsFilterTypes";

interface UseBannerFocusHighlightOptions {
  target?: MarketBannerActionTarget | null;
  inboxContainerRef: RefObject<HTMLDivElement | null>;
  outboxContainerRef: RefObject<HTMLDivElement | null>;
  setActionsTab: (tab: ActionsTab) => void;
  setActionsCategory: (filter: ActionsCategoryFilter) => void;
  setActionsStatus: (filter: ActionsStatusFilter) => void;
  setIsArchiveOpen: (open: boolean) => void;
  setIsRatingsOpen?: (open: boolean) => void;
}

function escapeSelectorValue(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/"/g, '\\"');
}

function findBannerTargetCard(
  container: HTMLElement,
  target: MarketBannerActionTarget
): HTMLElement | null {
  if (target.requestId) {
    const byReq = container.querySelector<HTMLElement>(
      `[data-request-id="${escapeSelectorValue(target.requestId)}"]`
    );
    if (byReq) return byReq;
  }
  if (target.familyId) {
    const byFamily = container.querySelector<HTMLElement>(
      `[data-family-id="${escapeSelectorValue(target.familyId)}"]`
    );
    if (byFamily) return byFamily;
  }
  if (target.serviceName) {
    const needle = target.serviceName.toLocaleLowerCase("ru-RU");
    const candidates = container.querySelectorAll<HTMLElement>(
      ".my-trade-request, [data-family-id], .sm-listing"
    );
    for (const el of candidates) {
      if ((el.textContent ?? "").toLocaleLowerCase("ru-RU").includes(needle)) {
        return el;
      }
    }
  }
  // Never fall back to an unrelated card when a specific request/family/service was targeted.
  if (target.requestId || target.familyId || target.serviceName) {
    return null;
  }
  return container.querySelector<HTMLElement>(".my-trade-request, [data-family-id], .sm-listing");
}

export function useBannerFocusHighlight({
  target,
  inboxContainerRef,
  outboxContainerRef,
  setActionsTab,
  setActionsCategory,
  setActionsStatus,
  setIsArchiveOpen,
  setIsRatingsOpen
}: UseBannerFocusHighlightOptions) {
  useEffect(() => {
    if (!target) return;
    const desiredTab: ActionsTab = target.tab ?? "outbox";
    setIsArchiveOpen(false);
    setIsRatingsOpen?.(false);
    setActionsCategory("all");
    setActionsStatus("all");
    setActionsTab(desiredTab);

    let highlightedEl: HTMLElement | null = null;
    let focusedContainer: HTMLElement | null = null;
    let clearBlurTimer: number | null = null;
    let releaseScrollTimer: number | null = null;
    let observerTimeout: number | null = null;
    let observer: MutationObserver | null = null;
    let found = false;

    const clearBlur = () => {
      if (focusedContainer) {
        focusedContainer.classList.remove("has-banner-focus");
        focusedContainer = null;
      }
    };

    const clearCardGlow = () => {
      if (highlightedEl) {
        highlightedEl.classList.remove("is-banner-focused");
        delete highlightedEl.dataset.highlightTone;
        highlightedEl = null;
      }
    };

    const clearHighlight = () => {
      clearBlur();
      clearCardGlow();
    };

    const stopObserving = () => {
      observer?.disconnect();
      observer = null;
      if (observerTimeout !== null) {
        window.clearTimeout(observerTimeout);
        observerTimeout = null;
      }
    };

    const tryFocus = () => {
      if (found) return true;
      const container =
        desiredTab === "inbox" ? inboxContainerRef.current : outboxContainerRef.current;
      if (!container) return false;
      const card = findBannerTargetCard(container, target);
      if (!card) return false;

      found = true;
      stopObserving();
      clearHighlight();

      const containerRect = container.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const targetTop = Math.max(
        0,
        Math.round(container.scrollTop + (cardRect.top - containerRect.top) - 12)
      );

      container.dataset.autoScrolling = "true";
      container.scrollTo({ top: targetTop, behavior: "smooth" });
      if (releaseScrollTimer !== null) window.clearTimeout(releaseScrollTimer);
      releaseScrollTimer = window.setTimeout(() => {
        delete container.dataset.autoScrolling;
      }, 650);

      focusedContainer = container;
      highlightedEl = card;
      card.dataset.highlightTone = target.tone;
      container.classList.add("has-banner-focus");
      card.classList.add("is-banner-focused");

      // Clean up both card glow and sibling blur after their full 3s smooth dissolve finishes.
      if (clearBlurTimer !== null) window.clearTimeout(clearBlurTimer);
      clearBlurTimer = window.setTimeout(clearHighlight, 3150);
      return true;
    };

    const frame = requestAnimationFrame(() => {
      if (tryFocus()) return;
      const container =
        desiredTab === "inbox" ? inboxContainerRef.current : outboxContainerRef.current;
      if (container && typeof MutationObserver !== "undefined") {
        observer = new MutationObserver(() => {
          tryFocus();
        });
        observer.observe(container, { childList: true, subtree: true });
        observerTimeout = window.setTimeout(stopObserving, 2600);
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      stopObserving();
      if (clearBlurTimer !== null) window.clearTimeout(clearBlurTimer);
      if (releaseScrollTimer !== null) window.clearTimeout(releaseScrollTimer);
      clearHighlight();
    };
  }, [
    inboxContainerRef,
    outboxContainerRef,
    setActionsCategory,
    setActionsStatus,
    setActionsTab,
    setIsArchiveOpen,
    setIsRatingsOpen,
    target
  ]);
}
