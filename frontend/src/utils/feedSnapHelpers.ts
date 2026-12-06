import {
  SCROLL_CONTAINER_SELECTOR,
  resolveVisibleBottomAboveDock,
  smoothScrollContainerTo,
  suppressScrollFade
} from "./scrollIntoViewAboveDock";

const DEFAULT_FEED_CARD_SELECTOR = ".sm-listing, .sm-sq-card";

export interface MarketFeedPaddingOptions {
  cardSelector?: string;
  tailCount?: 1 | 2 | 3;
  minClearance?: number;
}

function resolveDockClearance(container: HTMLElement, fallback: number): number {
  const dock = document.querySelector<HTMLElement>(".subs-dock");
  if (!dock) return fallback;
  const dockRect = dock.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  if (dockRect.height <= 0 || dockRect.top <= containerRect.top + 40) return fallback;
  return Math.max(fallback, Math.round(containerRect.bottom - dockRect.top + 14));
}

function getExpandedFeedCard(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>(
    '.my-expandable-card[data-expanded="true"], .sm-family-expandable-card.is-expanded'
  );
}

/**
 * Returns true when an open card exceeds the visible viewport and the user scrolled into it.
 */
function shouldPauseSnapForExpandedCard(
  container: HTMLElement,
  expanded: HTMLElement | null,
  anchorTop: number,
  effectiveClearance: number
): boolean {
  if (!expanded) return false;
  const rect = expanded.getBoundingClientRect();
  return (
    rect.height > container.clientHeight - effectiveClearance &&
    rect.top < anchorTop - 4 &&
    rect.bottom > anchorTop + 140
  );
}

function sumExpandedPanelHeight(cards: NodeListOf<HTMLElement>, startIndex: number): number {
  let height = 0;
  for (let i = startIndex; i < cards.length; i += 1) {
    const panel = cards[i].querySelector<HTMLElement>(".my-expandable-card-panel");
    if (panel) {
      height += panel.getBoundingClientRect().height;
    }
  }
  return height;
}

function computeRequiredSnapPadding(
  container: HTMLElement,
  cards: NodeListOf<HTMLElement>,
  expanded: HTMLElement | null,
  effectiveClearance: number
): number {
  if (!expanded) return 0;
  const expandedIndex = Array.from(cards).indexOf(expanded);
  if (expandedIndex <= 0) return 0;

  const firstCardRect = cards[0].getBoundingClientRect();
  const lastCardRect = cards[cards.length - 1].getBoundingClientRect();
  const padTop = parseFloat(window.getComputedStyle(container).paddingTop) || 0;
  const containerRect = container.getBoundingClientRect();
  const visibleHeightAboveDock = Math.max(
    0,
    resolveVisibleBottomAboveDock(container, 10) - (containerRect.top + padTop)
  );

  const panel = expanded.querySelector<HTMLElement>(".my-expandable-card-panel");
  const body = expanded.querySelector<HTMLElement>(".my-expandable-card-body");
  const pendingPanelGrowth = Math.max(
    0,
    (body?.scrollHeight ?? 0) - (panel?.getBoundingClientRect().height ?? 0)
  );
  const rulesFold = expanded.querySelector<HTMLElement>(".my-expandable-rules-fold[data-open]");
  const rulesText = rulesFold?.querySelector<HTMLElement>(".my-expandable-rules-text");
  const pendingFoldGrowth =
    rulesFold && rulesText
      ? Math.max(0, rulesText.scrollHeight - rulesFold.getBoundingClientRect().height + 12)
      : 0;
  const pendingGrowth = pendingPanelGrowth + pendingFoldGrowth;

  const expandedTargetBottomRel =
    expanded.getBoundingClientRect().bottom - firstCardRect.top + pendingGrowth;
  const expandedIndexFallback = Math.max(
    0,
    Math.round(expanded.getBoundingClientRect().top - firstCardRect.top)
  );

  let minSnapOffset = expandedIndexFallback;
  for (let i = 0; i <= expandedIndex; i += 1) {
    const candidateRelTop = Math.max(
      0,
      Math.round(cards[i].getBoundingClientRect().top - firstCardRect.top)
    );
    if (expandedTargetBottomRel - candidateRelTop <= visibleHeightAboveDock + 6) {
      minSnapOffset = candidateRelTop;
      break;
    }
  }

  if (minSnapOffset <= 0) return 0;
  const currentContentHeight = padTop + (lastCardRect.bottom - firstCardRect.top);
  return Math.max(
    effectiveClearance,
    Math.ceil(container.clientHeight + minSnapOffset - currentContentHeight)
  );
}

function computeCollapsedRestPadding(
  container: HTMLElement,
  cards: NodeListOf<HTMLElement>,
  tailCount: number,
  effectiveClearance: number
): number {
  const firstCard = cards[0];
  const lastCard = cards[cards.length - 1];
  const lastCardRect = lastCard.getBoundingClientRect();
  const totalContentHeight =
    lastCardRect.bottom -
    firstCard.getBoundingClientRect().top -
    sumExpandedPanelHeight(cards, 0);

  if (totalContentHeight <= container.clientHeight - effectiveClearance) {
    return effectiveClearance;
  }

  const maxVisibleTail = Math.max(0, container.clientHeight - effectiveClearance);
  let activeTailCount: number = tailCount;
  let tailHeight = 0;

  while (activeTailCount > 1) {
    const refIndex = Math.max(0, cards.length - activeTailCount);
    const refRect = cards[refIndex].getBoundingClientRect();
    tailHeight =
      lastCardRect.bottom - refRect.top - sumExpandedPanelHeight(cards, refIndex);
    if (tailHeight <= maxVisibleTail) break;
    activeTailCount -= 1;
  }

  if (activeTailCount === 1) {
    const refIndex = cards.length - 1;
    const refRect = cards[refIndex].getBoundingClientRect();
    tailHeight =
      lastCardRect.bottom - refRect.top - sumExpandedPanelHeight(cards, refIndex);
  }

  return Math.max(effectiveClearance, Math.round(container.clientHeight - tailHeight));
}

/**
 * Maintains collapsed-based tail padding so opening a top card never injects
 * artificial blank scroll space below short feeds, while guaranteeing room
 * for lower expanded cards to magnetically snap to a clean card edge.
 */
export function updateMarketFeedPadding(
  container: HTMLElement | null,
  { cardSelector = DEFAULT_FEED_CARD_SELECTOR, tailCount = 3, minClearance = 104 }: MarketFeedPaddingOptions = {}
) {
  if (!container || container.dataset.closingScroll === "true") return;
  const cards = container.querySelectorAll<HTMLElement>(cardSelector);
  if (cards.length === 0) {
    container.style.paddingBottom = "";
    return;
  }

  const effectiveClearance = resolveDockClearance(container, minClearance);
  const expanded = getExpandedFeedCard(container);
  const requiredSnapPadding = computeRequiredSnapPadding(
    container,
    cards,
    expanded,
    effectiveClearance
  );
  const collapsedRestPadding = computeCollapsedRestPadding(
    container,
    cards,
    tailCount,
    effectiveClearance
  );
  container.style.paddingBottom = `${Math.max(collapsedRestPadding, requiredSnapPadding)}px`;
}

/**
 * Smoothly scrolls scrollContainer back to its collapsed resting position while holding
 * bottom padding steady during the panel close transition so scrollTop never clamps in 1 frame.
 */
export function smoothCollapseCardScroll(
  card: HTMLElement | null,
  options: MarketFeedPaddingOptions = {}
) {
  if (!card) return;
  const scrollContainer = card.closest<HTMLElement>(SCROLL_CONTAINER_SELECTOR);
  if (!scrollContainer) return;
  // Suppress top fade across the entire CSS collapse transition so browser scroll clamping never flashes it.
  suppressScrollFade(scrollContainer, 480);
  if (scrollContainer.scrollTop <= 1) return;
  if (getExpandedFeedCard(scrollContainer)) return;

  const cards = scrollContainer.querySelectorAll<HTMLElement>(options.cardSelector ?? DEFAULT_FEED_CARD_SELECTOR);
  if (cards.length === 0) return;

  const tailCount =
    options.tailCount ?? (scrollContainer.classList.contains("sm-market-home-feed-scroll") ? 2 : 3);
  const effectiveClearance = resolveDockClearance(scrollContainer, options.minClearance ?? 104);
  const collapsedRestPadding = computeCollapsedRestPadding(
    scrollContainer,
    cards,
    tailCount,
    effectiveClearance
  );
  const padTop = parseFloat(window.getComputedStyle(scrollContainer).paddingTop) || 0;
  const firstRect = cards[0].getBoundingClientRect();
  const lastRect = cards[cards.length - 1].getBoundingClientRect();
  const collapsedContentHeight =
    padTop + (lastRect.bottom - firstRect.top) - sumExpandedPanelHeight(cards, 0);
  const collapsedMaxScroll = Math.max(
    0,
    Math.round(collapsedContentHeight + collapsedRestPadding - scrollContainer.clientHeight)
  );
  const targetScroll = Math.min(scrollContainer.scrollTop, collapsedMaxScroll);
  if (scrollContainer.scrollTop - targetScroll <= 2) return;

  scrollContainer.dataset.closingScroll = "true";
  smoothScrollContainerTo(scrollContainer, targetScroll, 280, {
    preservePaddingOnShrink: true,
    onFinish: () => {
      delete scrollContainer.dataset.closingScroll;
      suppressScrollFade(scrollContainer, 280);
      updateMarketFeedPadding(scrollContainer, { ...options, tailCount });
    }
  });
}

/**
 * Snaps collapsed feed scroll to the nearest card header while protecting open cards
 * from being snapped back down behind the bottom dock.
 */
export function snapFeedToNearestCard(
  container: HTMLElement | null,
  options: MarketFeedPaddingOptions = {}
) {
  if (!container) return;
  updateMarketFeedPadding(container, options);

  const effectiveClearance = resolveDockClearance(container, options.minClearance ?? 104);
  const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
  if (maxScrollTop <= 1) return;

  const currentScrollTop = container.scrollTop;
  const expanded = getExpandedFeedCard(container);
  const expandedRect = expanded?.getBoundingClientRect();
  const dockClearBottom = resolveVisibleBottomAboveDock(container, 8);
  const wouldHideExpandedBehindDock = (targetScroll: number) =>
    Boolean(
      expandedRect &&
        targetScroll < currentScrollTop &&
        expandedRect.bottom + (currentScrollTop - targetScroll) > dockClearBottom + 4
    );

  if (currentScrollTop > 0 && currentScrollTop < 30 && !wouldHideExpandedBehindDock(0)) {
    smoothScrollContainerTo(container, 0, 260);
    return;
  }

  const containerRect = container.getBoundingClientRect();
  const padTop = parseFloat(window.getComputedStyle(container).paddingTop) || 0;
  const anchorTop = containerRect.top + padTop;
  if (shouldPauseSnapForExpandedCard(container, expanded, anchorTop, effectiveClearance)) return;
  const cards = container.querySelectorAll<HTMLElement>(options.cardSelector ?? DEFAULT_FEED_CARD_SELECTOR);
  if (!cards.length) return;

  let closestTargetScrollTop = currentScrollTop;
  let minDistance = Infinity;

  cards.forEach((card) => {
    const cardRect = card.getBoundingClientRect();
    const distance = cardRect.top - anchorTop;
    const targetScroll = currentScrollTop + distance;
    if (targetScroll < -10 || targetScroll > maxScrollTop + 10) return;
    if (wouldHideExpandedBehindDock(targetScroll)) return;

    if (Math.abs(distance) < Math.abs(minDistance)) {
      minDistance = distance;
      closestTargetScrollTop = targetScroll;
    }
  });

  if (minDistance !== Infinity && Math.abs(minDistance) >= 2) {
    const target = Math.min(maxScrollTop, Math.max(0, Math.round(closestTargetScrollTop)));
    if (Math.abs(target - currentScrollTop) >= 2) {
      smoothScrollContainerTo(container, target, 280);
    }
  }
}
