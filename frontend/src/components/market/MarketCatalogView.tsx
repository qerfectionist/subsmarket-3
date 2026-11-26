import { MarketSearchField } from "./MarketSearchField";
import {
  type ReactNode
} from "react";
import { SystemSymbol } from "../SystemSymbol";
import { ScrollToTopButton } from "../ScrollToTopButton";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import type { FamilyType } from "../../types";
import {
  type CatalogFilter,
  type FilterMenuOption,
  type Offer,
  type PriceSort,
  type ScreenPulseHandle,
  ScreenEventPulse,
  CatalogResultsPane
} from "./index";
import { useFeedCardSnap } from "./useFeedCardSnap";
import { useCatalogSwipePager } from "./useCatalogSwipePager";
import { useSegmentSwitchSwipe } from "../../hooks/useSegmentSwitchSwipe";
import { MarketCatalogFilterBar } from "./MarketCatalogFilterBar";
import { MarketPopularFeed } from "./MarketPopularFeed";

export type MarketCatalogViewProps = {
  userName: string;
  firstName?: string;
  familyType: FamilyType;
  isCatalog: boolean;
  isSearching: boolean;
  searchTerm: string;
  onSearchTermChange: (term: string) => void;
  isInvite: boolean;
  onOpenInvite: (code: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll?: (scrollTop: number) => void;
  onOpenFamilyCatalog: (type: FamilyType) => void;
  onBack?: () => void;
  catalogTitle: string;
  catalogSectionTitle: string;
  catalogSearchPlaceholder: string;
  catalogSectionCount: number;
  hasMoreFamilies?: boolean;
  isLoadingMoreFamilies?: boolean;
  catalogFilterMenuOptions: FilterMenuOption[];
  effectiveCatalogFilter: CatalogFilter;
  onSelectCatalogFilter: (filter: CatalogFilter) => void;
  priceSort: PriceSort;
  onSelectPriceSort: (sort: PriceSort) => void;
  activeCatalogFilter: FilterMenuOption;
  activePriceSort: FilterMenuOption;
  showPriceSort: boolean;
  catalogDisplayedByType: Record<FamilyType, Offer[]>;
  familyLoading?: { subscription: boolean; tariff: boolean };
  isLoading?: boolean;
  error?: string;
  displayed: Offer[];
  pending: Set<string>;
  joined: Set<string>;
  onRefresh?: () => void;
  onLoadMoreFamilies?: () => void;
  onCreateFamily: (type: FamilyType) => void;
  expandedFamilyId?: string | null;
  onToggleFamilyExpand?: (id: string) => void;
  onOpenFamily: (id: string) => void;
  onOpenFamilyInCatalog?: (id: string, type: FamilyType) => void;
  onOpenOrganizerProfile?: (publicName: string) => void;
  onOpenGigabytes: (id?: string) => void;
  onOpenAccounts: (id?: string) => void;
  onOpenProfile?: () => void;
  onOpenMine?: () => void;
  screenPulseRef: React.RefObject<ScreenPulseHandle | null>;
};

export function MarketCatalogView({
  userName,
  firstName,
  familyType,
  isCatalog,
  isSearching,
  searchTerm,
  onSearchTermChange,
  isInvite,
  onOpenInvite,
  searchInputRef,
  scrollRef,
  onScroll,
  onOpenFamilyCatalog,
  onBack,
  catalogTitle,
  catalogSectionTitle,
  catalogSearchPlaceholder,
  catalogSectionCount,
  hasMoreFamilies,
  isLoadingMoreFamilies,
  catalogFilterMenuOptions,
  effectiveCatalogFilter,
  onSelectCatalogFilter,
  priceSort,
  onSelectPriceSort,
  activeCatalogFilter,
  activePriceSort,
  showPriceSort,
  catalogDisplayedByType,
  familyLoading,
  isLoading = false,
  error,
  displayed,
  pending,
  joined,
  onRefresh,
  onLoadMoreFamilies,
  onCreateFamily,
  expandedFamilyId = null,
  onToggleFamilyExpand,
  onOpenFamily,
  onOpenFamilyInCatalog,
  onOpenOrganizerProfile,
  onOpenGigabytes,
  onOpenAccounts,
  onOpenProfile,
  onOpenMine,
  screenPulseRef
}: MarketCatalogViewProps) {
  const term = searchTerm.trim().toLocaleLowerCase("ru-RU");

  const {
    isFeedDraggingRef,
    snapTimeoutRef,
    snapToNearestCard,
    handleFeedTouchStart,
    handleFeedTouchMove,
    handleFeedTouchEnd,
    handleFeedWheel
  } = useFeedCardSnap({
    isCatalog,
    scrollRef,
    displayedLength: displayed.length,
    familyType
  });

  const {
    catalogViewportRef,
    catalogTrackRef,
    catalogPositionRef,
    catalogPointerRef,
    catalogAnimationFrame,
    familyTypeSwitchRef,
    catalogWasSwiped,
    setCatalogPosition,
    animateCatalogTo,
    handleCatalogPointerDown,
    handleCatalogPointerMove,
    handleCatalogPointerEnd
  } = useCatalogSwipePager({
    familyType,
    isCatalog,
    scrollRef,
    onSelectCatalogFilter,
    onOpenFamilyCatalog
  });

  const marketSwitchSwipe = useSegmentSwitchSwipe<FamilyType>({
    items: (["subscription", "tariff"] as const),
    value: familyType,
    onChange: (nextType) => {
      onSelectCatalogFilter("all");
      onOpenFamilyCatalog(nextType);
    },
    onPositionChange: (pos, dragging) => {
      setCatalogPosition(pos);
      if (!dragging) {
        animateCatalogTo(pos, 0, "gesture");
      }
    }
  });

  const openInvite = () => {
    if (isInvite) onOpenInvite(term);
  };

  return (
    <div
      ref={isCatalog || isSearching ? undefined : scrollRef}
      onScroll={isCatalog || isSearching ? undefined : event => onScroll?.(event.currentTarget.scrollTop)}
      className={`sm-market-screen ${isCatalog || isSearching ? "sm-market-screen-catalog is-searching" : "subs-screen-scroll"}`}
      data-testid={isCatalog ? "family-catalog-screen" : "market-screen"}
    >
      <ScreenEventPulse ref={screenPulseRef} />
      {isCatalog ? (
        <header className="sm-market-catalog-header">
          {onBack ? (
            <button
              type="button"
              className="gb-back sm-market-catalog-back"
              aria-label="Назад"
              data-testid="catalog-back-btn"
              onClick={() => {
                triggerTelegramImpact("light");
                onBack();
              }}
            >
              <SystemSymbol name="chevron.backward" size={20} />
            </button>
          ) : null}
          <h1 data-long={catalogTitle.length > 14 || undefined}>{catalogTitle}</h1>
        </header>
      ) : (
        <header className="sm-market-header">
          <div className="sm-market-heading-copy">
            <h1>SubsMarket</h1>
          </div>
          <button
            type="button"
            className="sm-market-avatar-button"
            aria-label="Мой профиль"
            data-testid="market-profile-avatar-btn"
            onClick={() => (onOpenProfile ?? onOpenMine)?.()}
          >
            {(firstName || userName || "SM").slice(0, 2).toUpperCase()}
          </button>
        </header>
      )}

      <MarketSearchField
        inputRef={searchInputRef}
        ariaLabel={isCatalog ? `Поиск: ${catalogTitle.toLowerCase()}` : "Поиск сервиса или семьи"}
        testId={isCatalog ? "family-catalog-search-input" : "market-search-input"}
        placeholder={isCatalog ? catalogSearchPlaceholder : "Сервис, оператор или аккаунт"}
        value={searchTerm}
        onChange={onSearchTermChange}
        onEnter={() => openInvite()}
      />

      {isCatalog ? (
        <nav
          ref={(node) => {
            familyTypeSwitchRef.current = node;
            marketSwitchSwipe.switchRef.current = node;
          }}
          className="sm-market-family-type-switch"
          aria-label="Тип семейных предложений"
          {...marketSwitchSwipe.handlers}
        >
          <button
            type="button"
            data-testid="family-type-subscription"
            aria-pressed={familyType === "subscription"}
            className={familyType === "subscription" ? "is-active" : undefined}
            onClick={() => {
              triggerTelegramSelection();
              onOpenFamilyCatalog("subscription");
            }}
          >
            Подписки
          </button>
          <button
            type="button"
            data-testid="family-type-tariff"
            aria-pressed={familyType === "tariff"}
            className={familyType === "tariff" ? "is-active" : undefined}
            onClick={() => {
              triggerTelegramSelection();
              onOpenFamilyCatalog("tariff");
            }}
          >
            Тарифы
          </button>
        </nav>
      ) : null}

      <section
        className="sm-market-family-section"
        aria-label={isSearching ? "Результаты поиска" : isCatalog ? catalogSectionTitle : "Популярные предложения"}
      >
        <MarketCatalogFilterBar
          isCatalog={isCatalog}
          isSearching={isSearching}
          catalogSectionTitle={catalogSectionTitle}
          catalogSectionCount={catalogSectionCount}
          hasMoreFamilies={hasMoreFamilies}
          familyType={familyType}
          catalogFilterMenuOptions={catalogFilterMenuOptions}
          effectiveCatalogFilter={effectiveCatalogFilter}
          onSelectCatalogFilter={onSelectCatalogFilter}
          priceSort={priceSort}
          onSelectPriceSort={onSelectPriceSort}
          activeCatalogFilter={activeCatalogFilter}
          activePriceSort={activePriceSort}
          showPriceSort={showPriceSort}
          scrollRef={scrollRef}
        />

        {isCatalog ? (
          <div
            className="sm-market-catalog-swipe-viewport"
            ref={catalogViewportRef}
            role="group"
            aria-label="Каталоги подписок и тарифов"
            onPointerDown={handleCatalogPointerDown}
            onPointerMove={handleCatalogPointerMove}
            onPointerUp={event => handleCatalogPointerEnd(event)}
            onPointerCancel={event => handleCatalogPointerEnd(event, true)}
            onClickCapture={event => {
              if (!catalogWasSwiped.current) return;
              event.preventDefault();
              event.stopPropagation();
              catalogWasSwiped.current = false;
            }}
          >
            <div
              className="sm-market-catalog-swipe-track"
              ref={catalogTrackRef}
              style={{
                transform: `translate3d(calc(${-(catalogPointerRef.current !== null || catalogAnimationFrame.current !== null ? catalogPositionRef.current : (familyType === "tariff" ? 1 : 0)) * 50}% - ${(catalogPointerRef.current !== null || catalogAnimationFrame.current !== null ? catalogPositionRef.current : (familyType === "tariff" ? 1 : 0)) * 8}px), 0, 0)`
              }}
            >
              {(["subscription", "tariff"] as const).map(paneType => (
                <div
                  key={paneType}
                  ref={paneType === familyType ? scrollRef : undefined}
                  onScroll={
                    paneType === familyType
                      ? event => {
                          const container = event.currentTarget;
                          const top = container.scrollTop;
                          const isScrolled = top > 2;
                          const viewport = container.closest<HTMLElement>(".sm-market-catalog-swipe-viewport");
                          if (isScrolled) {
                            container.setAttribute("data-scrolled", "true");
                            viewport?.setAttribute("data-scrolled", "true");
                          } else {
                            container.removeAttribute("data-scrolled");
                            viewport?.removeAttribute("data-scrolled");
                          }
                          onScroll?.(top);
                          if (!isFeedDraggingRef.current && container.dataset.autoScrolling !== "true") {
                            if (snapTimeoutRef.current) {
                              window.clearTimeout(snapTimeoutRef.current);
                            }
                            snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 140);
                          }
                        }
                      : undefined
                  }
                  onTouchStart={paneType === familyType ? handleFeedTouchStart : undefined}
                  onTouchMove={paneType === familyType ? handleFeedTouchMove : undefined}
                  onTouchEnd={paneType === familyType ? handleFeedTouchEnd : undefined}
                  onTouchCancel={paneType === familyType ? handleFeedTouchEnd : undefined}
                  onWheel={paneType === familyType ? handleFeedWheel : undefined}
                  className="sm-market-catalog-swipe-pane"
                  aria-hidden={paneType !== familyType}
                  data-catalog-type={paneType}
                  onClick={event => {
                    if (paneType !== familyType || !expandedFamilyId) return;
                    const target = event.target as HTMLElement | null;
                    if (target?.closest(".sm-listing, button, a, input")) return;
                    onToggleFamilyExpand?.(expandedFamilyId);
                  }}
                >
                  <CatalogResultsPane
                    displayed={catalogDisplayedByType[paneType]}
                    isActive={paneType === familyType}
                    isLoading={Boolean(familyLoading?.[paneType] ?? (paneType === familyType && isLoading))}
                    error={paneType === familyType ? error : undefined}
                    isSearching={isSearching}
                    emptyTitle={paneType === "tariff" ? "Доступных тарифов пока нет" : "Доступных подписок пока нет"}
                    pending={pending}
                    joined={joined}
                    showTestIds={paneType === familyType}
                    hasMoreFamilies={paneType === familyType && Boolean(hasMoreFamilies)}
                    isLoadingMoreFamilies={Boolean(isLoadingMoreFamilies)}
                    onRefresh={onRefresh}
                    onResetSearch={() => onSearchTermChange("")}
                    onCreateFamily={() => onCreateFamily(paneType)}
                    onLoadMoreFamilies={onLoadMoreFamilies}
                    expandedFamilyId={expandedFamilyId}
                    onToggleFamilyExpand={onToggleFamilyExpand}
                    onOpenFamily={onOpenFamily}
                    onOpenOrganizerProfile={onOpenOrganizerProfile}
                    onOpenGigabytes={onOpenGigabytes}
                    onOpenAccounts={onOpenAccounts}
                  />
                </div>
              ))}
            </div>
            {catalogDisplayedByType[familyType].length > 0 && (
              <ScrollToTopButton
                key={familyType}
                containerRef={scrollRef}
                testId="market-catalog-scroll-to-top-btn"
              />
            )}
          </div>
        ) : (
          <>
            <div
              className="sm-market-catalog-feed-scroll"
              ref={scrollRef}
              onScroll={event => {
                const container = event.currentTarget;
                const top = container.scrollTop;
                const isScrolled = top > 2;
                const stack = container.closest<HTMLElement>(".sm-market-catalog-stack, .sm-market-family-section");
                if (isScrolled) {
                  container.setAttribute("data-scrolled", "true");
                  stack?.setAttribute("data-scrolled", "true");
                } else {
                  container.removeAttribute("data-scrolled");
                  stack?.removeAttribute("data-scrolled");
                }
                onScroll?.(top);
                if (!isFeedDraggingRef.current && container.dataset.autoScrolling !== "true") {
                  if (snapTimeoutRef.current) {
                    window.clearTimeout(snapTimeoutRef.current);
                  }
                  snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 140);
                }
              }}
              onTouchStart={handleFeedTouchStart}
              onTouchMove={handleFeedTouchMove}
              onTouchEnd={handleFeedTouchEnd}
              onTouchCancel={handleFeedTouchEnd}
              onWheel={handleFeedWheel}
            >
              <MarketPopularFeed
                displayed={displayed}
                isLoading={isLoading}
                error={error}
                pending={pending}
                joined={joined}
                hasMoreFamilies={!isCatalog && Boolean(hasMoreFamilies)}
                isLoadingMoreFamilies={isLoadingMoreFamilies}
                onRefresh={onRefresh}
                onSearchTermChange={onSearchTermChange}
                onLoadMoreFamilies={onLoadMoreFamilies}
                onOpenFamily={onOpenFamily}
                onOpenFamilyInCatalog={onOpenFamilyInCatalog}
                onOpenGigabytes={onOpenGigabytes}
                onOpenAccounts={onOpenAccounts}
              />
            </div>
            {displayed.length > 0 && (
              <ScrollToTopButton
                containerRef={scrollRef}
                testId="market-popular-scroll-to-top-btn"
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}
