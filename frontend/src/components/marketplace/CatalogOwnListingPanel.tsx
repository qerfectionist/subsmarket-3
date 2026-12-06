import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramImpact } from "../../telegram";
import type { MarketplaceListing } from "../../types";

const LISTING_STATUS_META: Record<
  MarketplaceListing["status"],
  { label: string; color: string }
> = {
  active: { label: "В поиске", color: "var(--app-success, #30d158)" },
  paused: { label: "Скрыто", color: "var(--app-muted, #8e8e93)" },
  expired: { label: "Срок истёк", color: "#ff9f0a" },
  archived: { label: "В архиве", color: "var(--app-muted, #8e8e93)" }
};

/**
 * Status badge and unique views count shown inside an owner's own expanded catalog card.
 */
export function CatalogOwnListingFacts({
  status,
  viewsCount = 0
}: {
  status: MarketplaceListing["status"];
  viewsCount?: number;
}) {
  const statusMeta = LISTING_STATUS_META[status];

  return (
    <>
      <div className="my-expandable-fact-row">
        <span className="my-expandable-fact-label">Статус</span>
        <span className="my-expandable-fact-value" data-testid="listing-owner-status">
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
            <circle cx="4" cy="4" r="4" fill={statusMeta.color} />
          </svg>
          <span>{statusMeta.label}</span>
        </span>
      </div>
      <div className="my-expandable-fact-row">
        <span className="my-expandable-fact-label">Просмотры</span>
        <span className="my-expandable-fact-value">
          <SystemSymbol name="eye" size={14} className="listing-views-icon" />
          <span data-testid="listing-views-count">{viewsCount}</span>
        </span>
      </div>
    </>
  );
}

/**
 * Inline edit and visibility controls shown for the owner's own card in public catalogs.
 */
export function CatalogOwnListingActions({
  status,
  busy,
  onEdit,
  onPause,
  onResume
}: {
  status: MarketplaceListing["status"];
  busy: boolean;
  onEdit: () => void;
  onPause?: () => void;
  onResume?: () => void;
}) {
  return (
    <div className="my-expandable-actions">
      <div className="my-expandable-actions-row">
        <button
          type="button"
          className="my-expandable-pill-btn"
          data-testid="catalog-own-edit"
          disabled={busy}
          onClick={() => {
            triggerTelegramImpact("light");
            onEdit();
          }}
        >
          <SystemSymbol name="pencil" size={15} />
          <span>Изменить</span>
        </button>

        {status === "active" && onPause ? (
          <button
            type="button"
            className="my-expandable-pill-btn"
            data-testid="catalog-own-pause"
            disabled={busy}
            onClick={() => {
              triggerTelegramImpact("light");
              onPause();
            }}
          >
            <SystemSymbol name="pause.circle" size={15} />
            <span>Скрыть</span>
          </button>
        ) : null}

        {status === "paused" && onResume ? (
          <button
            type="button"
            className="my-expandable-pill-btn"
            data-testid="catalog-own-resume"
            disabled={busy}
            onClick={() => {
              triggerTelegramImpact("light");
              onResume();
            }}
          >
            <SystemSymbol name="play.rectangle" size={15} />
            <span>Показать</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
