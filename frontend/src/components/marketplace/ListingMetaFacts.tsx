import { ListingAuthor } from "../ListingAuthor";
import { SystemSymbol } from "../SystemSymbol";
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
 * Owner sees visibility status and unique views; buyer sees the clickable seller profile.
 */
export function ListingMetaFacts({
  isOwner,
  status,
  viewsCount = 0,
  owner,
  onOpenProfile
}: {
  isOwner: boolean;
  status: MarketplaceListing["status"];
  viewsCount?: number;
  owner: MarketplaceListing["owner"];
  onOpenProfile?: (publicName: string) => void;
}) {
  if (!isOwner) {
    return (
      <div className="family-sub-fact-row">
        <span className="family-fact-label">Продавец</span>
        <div className="family-fact-value">
          {onOpenProfile && owner.avatar_name ? (
            <button
              type="button"
              className="sm-profile-author-trigger"
              data-testid="listing-author-profile-btn"
              onClick={() => onOpenProfile(owner.avatar_name)}
            >
              <ListingAuthor className="gb-detail-author" owner={owner} />
              <SystemSymbol name="chevron.forward" size={14} className="sm-profile-author-chev" />
            </button>
          ) : (
            <ListingAuthor className="gb-detail-author" owner={owner} />
          )}
        </div>
      </div>
    );
  }

  const statusMeta = LISTING_STATUS_META[status];

  return (
    <>
      <div className="family-sub-fact-row">
        <span className="family-fact-label">Статус</span>
        <div className="family-fact-value" data-testid="listing-owner-status">
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
            <circle cx="4" cy="4" r="4" fill={statusMeta.color} />
          </svg>
          <span>{statusMeta.label}</span>
        </div>
      </div>
      <div className="family-sub-fact-row">
        <span className="family-fact-label">Просмотры</span>
        <div className="family-fact-value">
          <SystemSymbol name="eye" size={14} className="listing-views-icon" />
          <span data-testid="listing-views-count">{viewsCount}</span>
        </div>
      </div>
    </>
  );
}
