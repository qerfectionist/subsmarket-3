import { Button as AppButton } from "../ui";
import { ScrollToTopButton } from "../ScrollToTopButton";
import { SystemSymbol } from "../SystemSymbol";
import { AccountListingCard as ListingRow } from "../ListingCard";
import type { AccountListing } from "../../types";

export function AccountsMyListingsView({
  listings,
  loading = false,
  loadingMore,
  hasMore,
  onCreate,
  onOpen,
  onLoadMore
}: {
  listings: AccountListing[];
  loading?: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onLoadMore: () => unknown;
}) {
  return (
    <section className="gb-stack">
      <AppButton fullWidth onClick={onCreate}>
        <SystemSymbol name="plus" size={18} />
        Продать аккаунт
      </AppButton>
      {loading ? (
        <div className="sm-market-family-list" aria-label="Загружаем" role="status">
          {[0, 1].map((n) => (
            <div key={n} className="sm-listing-skeleton" aria-hidden>
              <span />
              <div />
              <span />
            </div>
          ))}
        </div>
      ) : listings.length === 0 ? (
        <div className="gb-empty sm-market-empty">
          <SystemSymbol name="clipboard.list" size={28} />
          <h3>Объявлений пока нет</h3>
          <p>Ваши опубликованные предложения появятся здесь.</p>
        </div>
      ) : (
        <div className="sm-market-family-list">
          {listings.map((item) => (
            <ListingRow
              key={item.id}
              listing={item}
              onClick={() => onOpen(item.id)}
              showStatus
            />
          ))}
        </div>
      )}
      {hasMore ? (
        <AppButton
          variant="tertiary"
          fullWidth
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? "Загружаем…" : "Показать ещё"}
        </AppButton>
      ) : null}
      {listings.length > 0 && (
        <ScrollToTopButton testId="accounts-my-scroll-to-top-btn" />
      )}
    </section>
  );
}
