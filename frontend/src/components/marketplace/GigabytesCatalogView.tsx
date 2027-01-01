import { useMemo, useState } from "react";
import { useFeedSnap } from "../../hooks/useFeedSnap";
import { Button as AppButton } from "../ui";
import { ScrollToTopButton } from "../ScrollToTopButton";
import { SquareCardSkeletonGrid } from "../skeleton";
import { ExpandablePublicGigabytesCard } from "./ExpandablePublicGigabytesCard";
import { getDevPreviewSalesCount } from "./SellerTierBadge";
import type { FilterMenuOption } from "../FilterMenu";
import { CatalogHeader } from "../market/CatalogHeader";
import { SystemSymbol } from "../SystemSymbol";
import type { MarketplaceListing, MarketplaceOperator, MarketplaceSort } from "../../types";

const sortOptions: FilterMenuOption[] = [
  { value: "all", label: "По умолчанию" },
  { value: "recent", label: "Новое" },
  { value: "price_asc", label: "Дешевле" }
];

export function GigabytesCatalogView({
  operators,
  listings,
  onBack,
  searchTerm,
  onSearchTerm,
  operator,
  sort,
  loading,
  loadingMore,
  hasMore,
  onOperator,
  onSort,
  onListing,
  expandedId = null,
  busy = null,
  onBuy,
  onEdit,
  onPause,
  onResume,
  onOpenProfile,
  onLoadMore,
  onCreate,
  onRefresh
}: {
  operators: MarketplaceOperator[] | undefined;
  listings: MarketplaceListing[];
  onBack: () => void;
  searchTerm: string;
  onSearchTerm: (value: string) => void;
  operator: string | null;
  sort: MarketplaceSort | "all";
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onOperator: (value: string | null) => void;
  onSort: (value: MarketplaceSort | "all") => void;
  onListing: (id: string) => void;
  expandedId?: string | null;
  busy?: string | null;
  onBuy: (id: string, amountGb: string) => Promise<void>;
  onEdit?: (listing: MarketplaceListing) => void;
  onPause?: (id: string) => void | Promise<unknown>;
  onResume?: (id: string) => void | Promise<unknown>;
  onOpenProfile?: (publicName: string) => void;
  onLoadMore: () => unknown;
  onCreate: () => void;
  onRefresh?: () => void;
}) {
  const operatorOptions: FilterMenuOption[] = useMemo(() => {
    return [
      { value: "all", label: "Все операторы", count: listings.length },
      ...(operators ?? []).map((item) => ({
        value: item.slug,
        label: item.name,
        count: listings.filter((l) => l.operator.slug === item.slug).length
      }))
    ];
  }, [listings, operators]);

  const displayedListings = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return listings;
    return listings.filter(
      (item) =>
        item.operator.name.toLowerCase().includes(term) ||
        (item.description && item.description.toLowerCase().includes(term))
    );
  }, [listings, searchTerm]);

  const feedSnap = useFeedSnap({
    enabled: true,
    itemCount: displayedListings.length
  });

  return (
    <section className="gb-stack sm-market-catalog-stack">
      <CatalogHeader
        title="Гигабайты"
        count={displayedListings.length}
        onBack={onBack}
        search={{
          value: searchTerm,
          placeholder: "Оператор или описание",
          ariaLabel: "Поиск гигабайтов",
          testId: "gigabytes-search-input",
          onChange: onSearchTerm
        }}
        filterTestId="gigabytes-filter-button"
        filterGroups={[
          {
            label: "Оператор",
            options: operatorOptions,
            value: operator ?? "all",
            testIdPrefix: "gigabytes-operator-option",
            onSelect: (value) => onOperator(value === "all" ? null : value)
          },
          {
            label: "Порядок",
            options: sortOptions,
            value: sort,
            testIdPrefix: "gigabytes-sort-option",
            onSelect: (value) => {
              onSort(value as MarketplaceSort | "all");
            }
          }
        ]}
        note={{
          id: "gigabytes-safety-disclosure",
          testId: "gigabytes-safety-note",
          panelTestId: "gigabytes-safety-alert",
          text: "Передача происходит напрямую между номерами. SubsMarket не принимает оплату, не хранит реквизиты и не несёт ответственности за сделки."
        }}
      />

      <div className="my-feed-wrap">
        <div
          className="sm-market-catalog-feed-scroll"
          ref={feedSnap.containerRef}
          {...feedSnap.scrollHandlers}
        >
          {loading ? (
            <SquareCardSkeletonGrid count={4} label="Загружаем объявления" />
          ) : null}

          {!loading && displayedListings.length === 0 ? (
            <div className="sm-market-empty" data-testid="gigabytes-catalog-empty">
              <SystemSymbol name="magnifyingglass" size={28} />
              <h3>{searchTerm ? "Ничего не найдено" : "Доступных гигабайтов пока нет"}</h3>
              <p>
                {searchTerm
                  ? "Попробуйте изменить поисковый запрос или сбросить фильтры."
                  : "Можно опубликовать первое предложение или вернуться позже."}
              </p>
              <div className="sm-market-empty-actions">
                <button
                  type="button"
                  className="sm-market-button sm-market-button-secondary"
                  onClick={() => (searchTerm ? onSearchTerm("") : void onRefresh?.())}
                >
                  <SystemSymbol name={searchTerm ? "xmark.circle" : "repeat"} size={15} />
                  <span>{searchTerm ? "Сбросить поиск" : "Обновить"}</span>
                </button>
                {!searchTerm ? (
                  <button
                    type="button"
                    className="sm-market-button sm-market-button-primary"
                    onClick={onCreate}
                  >
                    <SystemSymbol name="plus" size={16} />
                    <span>Продать ГБ</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : !loading ? (
            <div className="sm-market-family-list sm-catalog-square-grid">
              {displayedListings.map((listing, index) => {
                const devSales = getDevPreviewSalesCount(index);
                return (
                  <ExpandablePublicGigabytesCard
                    key={listing.id}
                    listing={listing}
                    expanded={expandedId === listing.id}
                    busy={busy}
                    variant="square"
                    previewSalesCount={devSales}
                    isRecommended={devSales !== undefined && index === 2}
                    onToggle={() => onListing(listing.id)}
                    onBuy={onBuy}
                    onEdit={onEdit}
                    onPause={onPause}
                    onResume={onResume}
                    onOpenProfile={onOpenProfile}
                  />
                );
              })}
            </div>
          ) : null}

          {hasMore ? (
            <AppButton type="button" variant="tertiary" fullWidth disabled={loadingMore} onClick={onLoadMore}>
              <SystemSymbol name="chevron.down" size={15} />
              <span>{loadingMore ? "Загружаем…" : "Показать ещё"}</span>
            </AppButton>
          ) : null}
        </div>
        {displayedListings.length > 0 && (
          <ScrollToTopButton
            containerRef={feedSnap.containerRef}
            testId="gigabytes-catalog-scroll-to-top-btn"
          />
        )}
      </div>
    </section>
  );
}
