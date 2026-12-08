import { MarketSearchField } from "./MarketSearchField";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import {
  SquareAccountCard,
  SquareFamilyCard,
  SquareGigabytesCard
} from "./SquareCatalogCard";
import { getDevPreviewSalesCount } from "../marketplace/SellerTierBadge";
import { ScrollToTopButton } from "../ScrollToTopButton";
import { SquareCardSkeletonGrid } from "../skeleton";
import { Ios27CategoryMenu } from "../Ios27CategoryMenu";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { snapFeedToNearestCard, updateMarketFeedPadding } from "../../utils/feedSnapHelpers";
import type { FamilyType } from "../../types";
import {
  type MarketBanner,
  type MarketBannerActionTarget,
  type MarketFilter,
  type Offer,
  MarketBannerCarousel,
  MarketTile,
  CategoryIconGradientDefs
} from "./index";

export type MarketHomeViewProps = {
  userName: string;
  firstName?: string;
  avatarName?: string;
  photoUrl?: string | null;
  searchTerm: string;
  onSearchTermChange: (term: string) => void;
  isInvite: boolean;
  onOpenInvite: (code: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll?: (scrollTop: number) => void;
  pendingActionsCount: number;
  bannerItems: MarketBanner[];
  menuVariant: "classic" | "ios27";
  marketFilter: MarketFilter;
  activeMarketFilterLabel: string;
  onCycleMarketFilter: () => void;
  displayed: Offer[];
  isLoading?: boolean;
  error?: string;
  pending: Set<string>;
  joined: Set<string>;
  hasMoreFamilies?: boolean;
  isLoadingMoreFamilies?: boolean;
  onRefresh?: () => void;
  onLoadMoreFamilies?: () => void;
  onOpenFamily: (id: string) => void;
  onOpenFamilyInCatalog?: (id: string, type: FamilyType) => void;
  onOpenFamilyCatalog: (type: FamilyType) => void;
  onOpenGigabytes: (id?: string) => void;
  onOpenAccounts: (id?: string) => void;
  onOpenProfile?: () => void;
  onOpenMine?: () => void;
  onOpenActions?: (targetTab?: "inbox" | "outbox", target?: MarketBannerActionTarget) => void;
  resetToken?: number;
};

export function MarketHomeView({
  userName,
  firstName,
  avatarName,
  photoUrl,
  searchTerm,
  onSearchTermChange,
  isInvite,
  onOpenInvite,
  searchInputRef,
  scrollRef,
  onScroll,
  pendingActionsCount,
  bannerItems,
  menuVariant,
  marketFilter,
  activeMarketFilterLabel,
  onCycleMarketFilter,
  displayed,
  isLoading = false,
  error,
  pending,
  joined,
  hasMoreFamilies,
  isLoadingMoreFamilies,
  onRefresh,
  onLoadMoreFamilies,
  onOpenFamily,
  onOpenFamilyInCatalog,
  onOpenFamilyCatalog,
  onOpenGigabytes,
  onOpenAccounts,
  onOpenProfile,
  onOpenMine,
  onOpenActions,
  resetToken
}: MarketHomeViewProps) {
  const [isHeaderCollapsed, setIsHeaderCollapsed] = useState(false);
  const [isFeedScrolled, setIsFeedScrolled] = useState(false);
  const isFeedScrolledRef = useRef(false);
  const isHeaderCollapsedRef = useRef(isHeaderCollapsed);
  isHeaderCollapsedRef.current = isHeaderCollapsed;

  const pinnedTouchStartY = useRef<number | null>(null);
  const pinnedTouchStartX = useRef<number | null>(null);
  const feedTouchStartY = useRef<number | null>(null);
  const feedTouchStartX = useRef<number | null>(null);
  const isFeedDraggingRef = useRef(false);
  const snapTimeoutRef = useRef<number | null>(null);

  const term = searchTerm.trim().toLocaleLowerCase("ru-RU");

  // Reset header collapse state when filter or resetToken changes
  useEffect(() => {
    setIsHeaderCollapsed(false);
    setIsFeedScrolled(false);
    isFeedScrolledRef.current = false;
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      scrollRef.current.removeAttribute("data-scrolled");
      scrollRef.current.closest<HTMLElement>(".sm-market-home-feed-wrap")?.removeAttribute("data-scrolled");
    }
  }, [marketFilter, resetToken, scrollRef]);

  const handlePinnedTouchStart = (e: React.TouchEvent) => {
    pinnedTouchStartY.current = e.touches[0].clientY;
    pinnedTouchStartX.current = e.touches[0].clientX;
  };

  const handlePinnedTouchMove = (e: React.TouchEvent) => {
    if (pinnedTouchStartY.current === null || pinnedTouchStartX.current === null) return;
    const deltaY = e.touches[0].clientY - pinnedTouchStartY.current;
    const deltaX = e.touches[0].clientX - pinnedTouchStartX.current;
    if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 15) {
      if (deltaY > 20 && isHeaderCollapsed) {
        setIsHeaderCollapsed(false);
        setIsFeedScrolled(false);
        isFeedScrolledRef.current = false;
        if (scrollRef.current) {
          scrollRef.current.scrollTop = 0;
        }
      } else if (deltaY < -15 && !isHeaderCollapsed) {
        setIsHeaderCollapsed(true);
        if (scrollRef.current) {
          scrollRef.current.scrollTop = 0;
        }
      }
    }
  };

  const handlePinnedTouchEnd = () => {
    pinnedTouchStartY.current = null;
    pinnedTouchStartX.current = null;
  };

  const handlePinnedWheel = (e: React.WheelEvent) => {
    if (e.deltaY > 15 && !isHeaderCollapsed) {
      setIsHeaderCollapsed(true);
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }
    } else if (e.deltaY < -15 && isHeaderCollapsed) {
      setIsHeaderCollapsed(false);
      setIsFeedScrolled(false);
      isFeedScrolledRef.current = false;
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }
    }
  };

  const updateFeedPadding = useCallback(() => {
    updateMarketFeedPadding(scrollRef.current, { tailCount: 2, minClearance: 104 });
  }, [scrollRef]);

  const snapToNearestCard = useCallback(() => {
    const container = scrollRef.current;
    if (!container || isFeedDraggingRef.current) return;
    snapFeedToNearestCard(container, { tailCount: 2, minClearance: 104 });
  }, [scrollRef]);

  useEffect(() => {
    return () => {
      if (snapTimeoutRef.current) {
        window.clearTimeout(snapTimeoutRef.current);
        snapTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    updateFeedPadding();
    const frame = requestAnimationFrame(() => {
      updateFeedPadding();
    });
    window.addEventListener("resize", updateFeedPadding);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateFeedPadding);
    };
  }, [displayed.length, updateFeedPadding]);

  const handleFeedTouchStart = (e: React.TouchEvent) => {
    isFeedDraggingRef.current = true;
    if (snapTimeoutRef.current) {
      window.clearTimeout(snapTimeoutRef.current);
      snapTimeoutRef.current = null;
    }
    feedTouchStartY.current = e.touches[0].clientY;
    feedTouchStartX.current = e.touches[0].clientX;
  };

  const handleFeedTouchMove = (e: React.TouchEvent) => {
    if (feedTouchStartY.current === null || feedTouchStartX.current === null) return;
    const deltaY = e.touches[0].clientY - feedTouchStartY.current;
    const deltaX = e.touches[0].clientX - feedTouchStartX.current;
    if (Math.abs(deltaY) > Math.abs(deltaX)) {
      if (deltaY < -15 && !isHeaderCollapsed) {
        setIsHeaderCollapsed(true);
        if (scrollRef.current) {
          scrollRef.current.scrollTop = 0;
        }
      } else if (deltaY > 25 && isHeaderCollapsed) {
        if (scrollRef.current && scrollRef.current.scrollTop <= 2) {
          setIsHeaderCollapsed(false);
          setIsFeedScrolled(false);
          isFeedScrolledRef.current = false;
          if (scrollRef.current) {
            scrollRef.current.scrollTop = 0;
          }
        }
      }
    }
  };

  const handleFeedTouchEnd = () => {
    feedTouchStartY.current = null;
    feedTouchStartX.current = null;
    isFeedDraggingRef.current = false;
    if (snapTimeoutRef.current) {
      window.clearTimeout(snapTimeoutRef.current);
    }
    snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 140);
  };

  const handleFeedWheel = (e: React.WheelEvent) => {
    if (e.deltaY > 15 && !isHeaderCollapsed) {
      setIsHeaderCollapsed(true);
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }
    } else if (e.deltaY < -15 && isHeaderCollapsed && scrollRef.current && scrollRef.current.scrollTop <= 2) {
      setIsHeaderCollapsed(false);
      setIsFeedScrolled(false);
      isFeedScrolledRef.current = false;
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }
    }
    if (snapTimeoutRef.current) {
      window.clearTimeout(snapTimeoutRef.current);
    }
    snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 150);
  };

  const openInvite = () => {
    if (isInvite) onOpenInvite(term);
  };

  return (
    <div
      className="subs-screen-scroll sm-market-screen sm-market-screen-home"
      data-testid="market-screen"
    >
      <div
        className={`sm-market-home-top-collapsible${isHeaderCollapsed ? " is-collapsed" : ""}`}
        onTouchStart={handlePinnedTouchStart}
        onTouchMove={handlePinnedTouchMove}
        onTouchEnd={handlePinnedTouchEnd}
      >
        <div className="sm-market-home-top-collapsible-inner">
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

          <MarketSearchField
            inputRef={searchInputRef}
            ariaLabel="Поиск сервиса или семьи"
            testId="market-search-input"
            placeholder="Сервис, оператор или аккаунт"
            value={searchTerm}
            onChange={onSearchTermChange}
            onEnter={() => openInvite()}
          />
        </div>
      </div>

      {isInvite ? (
        <button className="sm-market-button sm-market-button-primary" type="button" onClick={openInvite}>
          Открыть семью по коду {term}
        </button>
      ) : null}

      <div
        className="sm-market-home-pinned-section"
        onTouchStart={handlePinnedTouchStart}
        onTouchMove={handlePinnedTouchMove}
        onTouchEnd={handlePinnedTouchEnd}
        onWheel={handlePinnedWheel}
      >
        <MarketBannerCarousel
          bannerItems={bannerItems}
          onOpenActions={onOpenActions}
          resetToken={resetToken}
        />

        {menuVariant === "ios27" ? (
          <Ios27CategoryMenu
            onOpenFamilyCatalog={onOpenFamilyCatalog}
            onOpenGigabytes={onOpenGigabytes}
            onOpenAccounts={onOpenAccounts}
          />
        ) : (
          <section className="sm-market-service-grid sm-market-category-hub" aria-label="Категории">
            <CategoryIconGradientDefs />
            <div className="sm-market-category-heading">
              <div>
                <span>Каталог</span>
                <strong>Выберите направление</strong>
              </div>
              <small>4 раздела</small>
            </div>
            <div className="sm-market-category-family-group">
              <div className="sm-market-category-family-heading">
                <span className="sm-market-category-family-icon" aria-hidden>
                  <SystemSymbol name="person.2.badge.plus" size={22} />
                </span>
                <span className="sm-market-category-family-copy">
                  <small>Семьи</small>
                  <strong>Подписки и тарифы</strong>
                </span>
                <span className="sm-market-category-family-count">2 раздела</span>
              </div>
              <div className="sm-market-category-family-actions">
                <MarketTile
                  category="subscription"
                  title="Семейные подписки"
                  ariaLabel="Семейные подписки"
                  icon={<SystemSymbol name="person.2" />}
                  testId="family-type-subscription"
                  onClick={() => onOpenFamilyCatalog("subscription")}
                />
                <MarketTile
                  category="tariff"
                  title="Семейные тарифы"
                  ariaLabel="Семейные тарифы"
                  icon={<SystemSymbol name="antenna.radiowaves.left.and.right" />}
                  testId="family-type-tariff"
                  onClick={() => onOpenFamilyCatalog("tariff")}
                />
              </div>
            </div>
            <div className="sm-market-category-direct-actions">
              <MarketTile
                category="gigabytes"
                title="Гигабайты"
                icon={<SystemSymbol name="globe" />}
                testId="market-buy-gigabytes"
                onClick={() => onOpenGigabytes()}
              />
              <MarketTile
                category="accounts"
                title="Аккаунты"
                icon={<SystemSymbol name="key" />}
                testId="market-buy-accounts"
                onClick={() => onOpenAccounts()}
              />
            </div>
          </section>
        )}

        <div className="sm-market-section-heading">
          <div className="sm-market-section-heading-copy">
            <h2>Популярное сейчас</h2>
          </div>
          <div className="sm-market-filter-actions">
            <button
              type="button"
              data-testid="market-filter-button"
              className={`sm-market-filter-chip${marketFilter !== "all" ? " is-active" : ""}`}
              aria-label={`Фильтр объявлений: ${activeMarketFilterLabel}`}
              title="Сменить тип объявлений"
              onClick={onCycleMarketFilter}
            >
              <SystemSymbol name="sort" size={14} />
              <span data-testid="market-filter-label">{activeMarketFilterLabel}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="sm-market-home-feed-wrap">
        <div
          ref={scrollRef}
          className={`sm-market-home-feed-scroll${!isHeaderCollapsed ? " is-locked" : ""}`}
          onScroll={event => {
            const container = event.currentTarget;
            const top = container.scrollTop;
            const isScrolled = top > 2;
            if (isScrolled !== isFeedScrolledRef.current) {
              isFeedScrolledRef.current = isScrolled;
              setIsFeedScrolled(isScrolled);
              const wrap = container.closest<HTMLElement>(".sm-market-home-feed-wrap");
              if (isScrolled) {
                container.setAttribute("data-scrolled", "true");
                wrap?.setAttribute("data-scrolled", "true");
              } else {
                container.removeAttribute("data-scrolled");
                wrap?.removeAttribute("data-scrolled");
              }
            }
            onScroll?.(top);
            if (top > 12 && !isHeaderCollapsed) {
              setIsHeaderCollapsed(true);
            }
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
          <section className="sm-market-family-section" aria-label="Популярные предложения">
            {error ? (
              <div className="sm-market-empty" role="alert">
                <h3>Не удалось загрузить предложения</h3>
                <p>{error}</p>
                <button className="sm-market-button sm-market-button-secondary" type="button" onClick={onRefresh}>
                  <SystemSymbol name="repeat" size={15} />
                  <span>Повторить</span>
                </button>
              </div>
            ) : isLoading && displayed.length === 0 ? (
              <SquareCardSkeletonGrid count={4} label="Загружаем предложения" />
            ) : displayed.length === 0 ? (
              <div className="sm-market-empty" data-testid="market-empty-state">
                <SystemSymbol name="magnifyingglass" size={28} />
                <h3>Предложений пока нет</h3>
                <p>Можно создать своё предложение или вернуться позже.</p>
                <div className="sm-market-empty-actions">
                  <button type="button" className="sm-market-button sm-market-button-secondary" onClick={() => onRefresh?.()}>
                    <SystemSymbol name="repeat" size={15} />
                    <span>Обновить</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="sm-market-family-list sm-catalog-square-grid">
                {displayed.map((offer, index) => {
                  if (offer.kind === "family") {
                    const f = offer.item;
                    const isJoined = joined.has(f.id);
                    const status = pending.has(f.id)
                      ? "Заявка"
                      : isJoined
                      ? "Вы в семье"
                      : f.free_slots <= 0
                      ? "Мест нет"
                      : null;
                    return (
                      <SquareFamilyCard
                        key={f.id}
                        family={f}
                        status={status}
                        onClick={() => {
                          if (onOpenFamilyInCatalog) {
                            onOpenFamilyInCatalog(f.id, f.family_type);
                          } else {
                            onOpenFamily(f.id);
                          }
                        }}
                      />
                    );
                  }
                  if (offer.kind === "gigabytes") {
                    return (
                      <SquareGigabytesCard
                        key={offer.item.id}
                        listing={offer.item}
                        previewSalesCount={getDevPreviewSalesCount(index)}
                        testId="market-popular-gigabytes"
                        onClick={() => onOpenGigabytes(offer.item.id)}
                      />
                    );
                  }
                  return (
                    <SquareAccountCard
                      key={offer.item.id}
                      listing={offer.item}
                      previewSalesCount={getDevPreviewSalesCount(index)}
                      testId="market-popular-account"
                      onClick={() => onOpenAccounts(offer.item.id)}
                    />
                  );
                })}
              </div>
            )}
            {hasMoreFamilies ? (
              <button
                className="sm-market-button sm-market-button-secondary sm-market-button-full"
                type="button"
                disabled={isLoadingMoreFamilies}
                onClick={onLoadMoreFamilies}
              >
                <SystemSymbol name="chevron.down" size={15} />
                <span>{isLoadingMoreFamilies ? "Загружаем…" : "Показать ещё"}</span>
              </button>
            ) : null}
          </section>
        </div>
        {displayed.length > 0 && (
          <ScrollToTopButton
            containerRef={scrollRef}
            onClick={() => {
              scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
              setIsHeaderCollapsed(false);
              setIsFeedScrolled(false);
            }}
            testId="market-home-scroll-to-top-btn"
          />
        )}
      </div>
    </div>
  );
}
