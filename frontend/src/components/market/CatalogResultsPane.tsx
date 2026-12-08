import { FamilyListingCard } from "../ListingCard";
import { ExpandablePublicFamilyCard } from "../families/ExpandablePublicFamilyCard";
import { getDevPreviewSalesCount } from "../marketplace/SellerTierBadge";
import { SquareAccountCard, SquareGigabytesCard } from "./SquareCatalogCard";
import { SquareCardSkeletonGrid } from "../skeleton";
import { SystemSymbol } from "../SystemSymbol";
import type { Offer } from "./types";

export function CatalogResultsPane({
  displayed,
  isActive,
  isLoading,
  error,
  isSearching,
  emptyTitle,
  pending,
  joined,
  owned,
  showTestIds,
  hasMoreFamilies,
  isLoadingMoreFamilies,
  onRefresh,
  onResetSearch,
  onCreateFamily,
  onLoadMoreFamilies,
  expandedFamilyId = null,
  onToggleFamilyExpand,
  onOpenFamily,
  onOpenOrganizerProfile,
  onOpenGigabytes,
  onOpenAccounts
}: {
  displayed: Offer[];
  isActive: boolean;
  isLoading: boolean;
  error?: string;
  isSearching: boolean;
  emptyTitle: string;
  pending: Set<string>;
  joined: Set<string>;
  owned?: Set<string>;
  showTestIds: boolean;
  hasMoreFamilies: boolean;
  isLoadingMoreFamilies: boolean;
  onRefresh?: () => void;
  onResetSearch: () => void;
  onCreateFamily: () => void;
  onLoadMoreFamilies?: () => void;
  expandedFamilyId?: string | null;
  onToggleFamilyExpand?: (id: string) => void;
  onOpenFamily: (id: string) => void;
  onOpenOrganizerProfile?: (publicName: string) => void;
  onOpenGigabytes: (id?: string) => void;
  onOpenAccounts: (id?: string) => void;
}) {
  return (
    <div className="sm-market-catalog-results" aria-live={isActive ? "polite" : undefined}>
      {error ? (
        <div className="sm-market-empty" role="alert">
          <h3>Не удалось загрузить предложения</h3>
          <p>{error}</p>
          <button
            className="sm-market-button sm-market-button-secondary"
            type="button"
            onClick={onRefresh}
          >
            <SystemSymbol name="repeat" size={15} />
            <span>Повторить</span>
          </button>
        </div>
      ) : isLoading && displayed.length === 0 ? (
        <SquareCardSkeletonGrid count={4} label="Загружаем предложения" />
      ) : displayed.length === 0 ? (
        <div
          className="sm-market-empty"
          data-testid={showTestIds ? "market-empty-state" : undefined}
        >
          <SystemSymbol name="magnifyingglass" size={28} />
          <h3>{isSearching ? "Ничего не найдено" : emptyTitle}</h3>
          <p>
            {isSearching
              ? "Попробуйте другое название сервиса или оператора."
              : "Можно создать свою семью или вернуться позже."}
          </p>
          <div className="sm-market-empty-actions">
            <button
              type="button"
              className="sm-market-button sm-market-button-secondary"
              onClick={() => (isSearching ? onResetSearch() : onRefresh?.())}
            >
              <SystemSymbol name={isSearching ? "xmark.circle" : "repeat"} size={15} />
              <span>{isSearching ? "Сбросить поиск" : "Обновить"}</span>
            </button>
            {!isSearching ? (
              <button
                type="button"
                data-testid={showTestIds ? "empty-create-family-button" : undefined}
                className="sm-market-button sm-market-button-primary"
                onClick={onCreateFamily}
              >
                <SystemSymbol name="plus" size={16} />
                <span>Создать семью</span>
              </button>
            ) : null}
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
              if (onToggleFamilyExpand) {
                const devSales = getDevPreviewSalesCount(index);
                return (
                  <ExpandablePublicFamilyCard
                    key={f.id}
                    family={f}
                    status={status}
                    expanded={expandedFamilyId === f.id}
                    isOwner={owned?.has(f.id)}
                    variant="square"
                    previewSalesCount={devSales}
                    isRecommended={devSales !== undefined && index === 2}
                    testId={showTestIds ? "family-card" : ""}
                    onToggle={() => onToggleFamilyExpand(f.id)}
                    onOpenProfile={onOpenOrganizerProfile}
                    onOpenFullFamily={onOpenFamily}
                  />
                );
              }
              return (
                <FamilyListingCard
                  key={f.id}
                  family={f}
                  status={status}
                  testId={showTestIds ? "family-card" : ""}
                  onClick={() => onOpenFamily(f.id)}
                />
              );
            }
            if (offer.kind === "gigabytes")
              return (
                <SquareGigabytesCard
                  key={offer.item.id}
                  listing={offer.item}
                  previewSalesCount={getDevPreviewSalesCount(index)}
                  testId={showTestIds ? "market-popular-gigabytes" : undefined}
                  onClick={() => onOpenGigabytes(offer.item.id)}
                />
              );
            return (
              <SquareAccountCard
                key={offer.item.id}
                listing={offer.item}
                previewSalesCount={getDevPreviewSalesCount(index)}
                testId={showTestIds ? "market-popular-account" : undefined}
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
          {isLoadingMoreFamilies ? "Загружаем…" : "Показать ещё"}
        </button>
      ) : null}
    </div>
  );
}
