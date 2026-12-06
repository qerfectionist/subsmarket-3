import { DealRatingPrompt } from "../marketplace/DealRatingPrompt";
import { EmptyState } from "../layout";
import type { PendingRatingPrompt } from "../../types";

export function ActionsRatingsDrawer({
  isOpen,
  deals
}: {
  isOpen: boolean;
  deals: PendingRatingPrompt[];
}) {
  return (
    <div
      id="actions-ratings-disclosure"
      className={`actions-archive-disclosure${isOpen ? " is-open" : ""}`}
      aria-hidden={!isOpen}
      inert={!isOpen}
    >
      <div className="actions-archive-disclosure-content">
        <section
          className="my-history-section actions-archive-section"
          data-testid="actions-ratings-section"
        >
          <div className="my-family-filter-row my-generic-section-heading">
            <div className="my-family-section-heading">
              <h2 className="my-family-section-title">Оценки сделок</h2>
              <span className="my-family-section-count">{deals.length}</span>
            </div>
          </div>

          <div className="actions-ratings-scroll my-feed-scroll">
            {deals.length === 0 ? (
              <EmptyState
                icon={
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M11.05 2.93c.39-.79 1.51-.79 1.9 0l2.22 4.5c.15.31.45.53.79.58l4.97.72c.87.13 1.22 1.2.59 1.81l-3.6 3.5c-.25.24-.36.59-.3.93l.85 4.95c.15.87-.76 1.53-1.54 1.12l-4.44-2.34a1.06 1.06 0 0 0-.99 0l-4.44 2.34c-.78.41-1.69-.25-1.54-1.12l.85-4.95a1.06 1.06 0 0 0-.3-.93l-3.6-3.5c-.63-.61-.28-1.68.59-1.81l4.97-.72c.34-.05.64-.27.79-.58l2.23-4.5Z" />
                  </svg>
                }
                title="Все сделки оценены"
              >
                <span className="actions-empty-state-text">
                  После завершения покупки здесь появится запрос на оценку продавца.
                </span>
              </EmptyState>
            ) : (
              <div className="sm-market-family-list" data-testid="pending-deal-ratings">
                {deals.map((deal) => (
                  <DealRatingPrompt
                    key={`${deal.deal_kind}:${deal.deal_id}`}
                    deal={deal}
                    variant="card"
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
