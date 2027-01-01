import { MarketSearchField } from "./MarketSearchField";
import {
  type ReactNode
} from "react";
import { SegmentCount } from "../layout";
import { UserAvatar } from "../UserAvatar";
import { ScrollToTopButton } from "../ScrollToTopButton";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import type { FamilyType } from "../../types";
import {
  type CatalogFilter,
  type FilterMenuOption,
  type Offer,
  type PriceSort,
  CatalogResultsPane,
  priceSortOptions
} from "./index";
import { useFeedCardSnap } from "./useFeedCardSnap";
import { useCatalogSwipePager } from "./useCatalogSwipePager";
import { useSegmentSwitchSwipe } from "../../hooks/useSegmentSwitchSwipe";
import { CatalogHeader } from "./CatalogHeader";
import { MarketSearchResultsBar } from "./MarketSearchResultsBar";
import { MarketPopularFeed } from "./MarketPopularFeed";

export type MarketCatalogViewProps = {
  userName: string;
  firstName?: string;
  avatarName?: string;
  photoUrl?: string | null;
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
  owned?: Set<string>;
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
};

export function MarketCatalogView({
  userName,
  firstName,
  avatarName,
  photoUrl,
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
  owned,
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
  onOpenMine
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
      {isCatalog ? (
        <CatalogHeader
          title={catalogTitle}
          onBack={onBack}
          search={{
            value: searchTerm,
            placeholder: catalogSearchPlaceholder,
            ariaLabel: `Поиск: ${familyType === "tariff" ? "семейные тарифы" : "семейные подписки"}`,
            testId: "family-catalog-search-input",
            onChange: onSearchTermChange,
            onEnter: openInvite
          }}
          filterTestId="market-filter-menu-button"
          filterGroups={[
            {
              label: familyType === "tariff" ? "Оператор" : "Категория",
              options: catalogFilterMenuOptions,
              value: effectiveCatalogFilter,
              testIdPrefix: "market-category-option",
              onSelect: (value) => {
                onSelectCatalogFilter(value as CatalogFilter);
                scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
              }
            },
            {
              label: "Порядок",
              options: priceSortOptions,
              value: priceSort,
              testIdPrefix: "market-price-option",
              onSelect: (value) => {
                onSelectPriceSort(value as PriceSort);
                scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
              }
            }
          ]}
        />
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
            <UserAvatar
              name={avatarName || userName || firstName || "subsmarket"}
              photoUrl={photoUrl ?? null}
              size={40}
            />
          </button>
        </header>
      )}

      {isCatalog ? null : (
        <MarketSearchField
          inputRef={searchInputRef}
          ariaLabel="Поиск сервиса или семьи"
          testId="market-search-input"
          placeholder="Сервис, оператор или аккаунт"
          value={searchTerm}
          onChange={onSearchTermChange}
          onEnter={() => openInvite()}
        />
      )}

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
            {familyType === "subscription" ? <SegmentCount count={catalogSectionCount} /> : null}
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
            {familyType === "tariff" ? <SegmentCount count={catalogSectionCount} /> : null}
          </button>
        </nav>
      ) : null}

      <section
        className="sm-market-family-section"
        aria-label={isSearching ? "Результаты поиска" : isCatalog ? catalogSectionTitle : "Популярные предложения"}
      >
        {isCatalog ? null : (
          <MarketSearchResultsBar
            isSearching={isSearching}
            priceSort={priceSort}
            onSelectPriceSort={onSelectPriceSort}
            activePriceSort={activePriceSort}
            showPriceSort={showPriceSort}
            scrollRef={scrollRef}
          />
        )}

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
                    owned={owned}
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
