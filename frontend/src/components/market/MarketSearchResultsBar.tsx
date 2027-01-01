import { useState, type RefObject } from "react";
import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramSelection } from "../../telegram";
import { FilterMenu } from "../FilterMenu";
import { priceSortOptions, type FilterMenuOption, type PriceSort } from "./index";

/** «Результаты поиска» on the Market home, with the order of the results beside it. */
export function MarketSearchResultsBar({
  isSearching,
  priceSort,
  onSelectPriceSort,
  activePriceSort,
  showPriceSort,
  scrollRef
}: {
  isSearching: boolean;
  priceSort: PriceSort;
  onSelectPriceSort: (sort: PriceSort) => void;
  activePriceSort: FilterMenuOption;
  showPriceSort: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const [isSortOpen, setIsSortOpen] = useState(false);
  if (!isSearching) return null;

  return (
    <div className="sm-market-section-heading">
      <div className="sm-market-section-heading-copy">
        <h2>Результаты поиска</h2>
      </div>
      <div className="sm-market-filter-actions">
        {showPriceSort ? (
          <button
            type="button"
            data-testid="market-price-sort-button"
            className={`sm-market-filter-chip${priceSort !== "all" ? " is-active" : ""}`}
            aria-haspopup="menu"
            aria-expanded={isSortOpen}
            aria-controls="market-price-sort-menu"
            aria-label={`Сортировка: ${activePriceSort.label}`}
            title="Выбрать сортировку"
            onClick={() => {
              triggerTelegramSelection();
              setIsSortOpen((current) => !current);
            }}
          >
            <SystemSymbol name="round-sort-vertical" size={14} className="sm-market-filter-icon-price" />
            <span data-testid="market-price-sort-label">{activePriceSort.label}</span>
          </button>
        ) : null}
        <FilterMenu
          id="market-price-sort-menu"
          label="Порядок объявлений"
          open={isSortOpen}
          options={priceSortOptions}
          selectedValue={priceSort}
          testIdPrefix="market-price-option"
          onSelect={(value) => {
            onSelectPriceSort(value as PriceSort);
            setIsSortOpen(false);
            scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
          }}
          onClose={() => setIsSortOpen(false)}
        />
      </div>
    </div>
  );
}
