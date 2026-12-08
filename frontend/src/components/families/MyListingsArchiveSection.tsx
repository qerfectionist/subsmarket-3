import { useEffect, useState } from "react";
import { EmptyState } from "../layout";
import { MyExpandableAccountCard, MyExpandableGigabytesCard } from "./MyExpandableListingCard";
import type { AccountListing, MarketplaceListing } from "../../types";

type MyListingsArchiveSectionProps =
  | {
      scope: "accounts";
      isOpen: boolean;
      listings: AccountListing[];
      onOpenListing: (listingId: string) => void;
      onRepeatListing?: (listing: AccountListing) => void;
      onCloseArchive?: () => void;
    }
  | {
      scope: "gigabytes";
      isOpen: boolean;
      listings: MarketplaceListing[];
      onOpenListing: (listingId: string) => void;
      onRepeatListing?: (listing: MarketplaceListing) => void;
      onCloseArchive?: () => void;
    };

/**
 * Archived listings shelf rendered inside the top-right Archive disclosure
 * for «Мои → Аккаунты» and «Мои → ГБ».
 */
export function MyListingsArchiveSection(props: MyListingsArchiveSectionProps) {
  const { scope, isOpen, listings, onOpenListing, onCloseArchive } = props;
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) setExpandedId(null);
  }, [isOpen, scope]);

  return (
    <section className="my-history-section" data-testid={`my-${scope}-archive-section`}>
      <div className="my-family-filter-row my-generic-section-heading">
        <div className="my-family-section-heading">
          <h2 className="my-family-section-title">Архив</h2>
          <span className="my-family-section-count">{listings.length}</span>
        </div>
      </div>
      <div className="my-history-content">
        {listings.length === 0 ? (
          <EmptyState
            className="my-account-orders-empty-state"
            title="В архиве пока пусто"
          >
            Убранные объявления появятся здесь.
          </EmptyState>
        ) : scope === "accounts" ? (
          <div className="sm-market-family-list">
            {props.listings.map((listing) => (
              <MyExpandableAccountCard
                key={listing.id}
                listing={listing}
                layout="row"
                expanded={expandedId === listing.id}
                busy={false}
                onToggle={() =>
                  setExpandedId((prev) => (prev === listing.id ? null : listing.id))
                }
                onEdit={(item) => onOpenListing(item.id)}
                onRenew={() => undefined}
                onArchive={() => undefined}
                onRepeat={
                  props.onRepeatListing
                    ? (item) => {
                        onCloseArchive?.();
                        props.onRepeatListing?.(item);
                      }
                    : undefined
                }
              />
            ))}
          </div>
        ) : (
          <div className="sm-market-family-list">
            {props.listings.map((listing) => (
              <MyExpandableGigabytesCard
                key={listing.id}
                listing={listing}
                layout="row"
                expanded={expandedId === listing.id}
                busy={false}
                onToggle={() =>
                  setExpandedId((prev) => (prev === listing.id ? null : listing.id))
                }
                onEdit={(item) => onOpenListing(item.id)}
                onRenew={() => undefined}
                onArchive={() => undefined}
                onRepeat={
                  props.onRepeatListing
                    ? (item) => {
                        onCloseArchive?.();
                        props.onRepeatListing?.(item);
                      }
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
