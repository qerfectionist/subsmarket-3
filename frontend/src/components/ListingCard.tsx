import type { ReactNode } from "react";

import { ListingAuthor } from "./ListingAuthor";
import { SystemSymbol } from "./SystemSymbol";
import { ServiceLogo } from "./branding";
import { familyTitle } from "../format";
import type { AccountListing, Family, MarketplaceListing, PublicOwner } from "../types";

type Author = Pick<PublicOwner, "avatar_name"> & { photo_url?: string | null };

export function ListingCard({
  title, subtitle, price, unit, serviceSlug, serviceName, owner, detail,
  onClick, testId, familyId, familyType, label, isOwner
}: {
  title: string;
  subtitle?: string;
  price: number;
  unit?: string;
  serviceSlug?: string;
  serviceName: string;
  owner: Author;
  detail?: ReactNode;
  onClick: () => void;
  testId?: string;
  familyId?: string;
  familyType?: string;
  label?: string;
  isOwner?: boolean;
}) {
  return (
    <button
      className="sm-listing"
      type="button"
      onClick={onClick}
      data-testid={testId}
      data-family-id={familyId}
      data-family-type={familyType}
      aria-label={label}
    >
      <span className="sm-listing-main">
        <ServiceLogo serviceSlug={serviceSlug} serviceName={serviceName} size={40} />
        <span className="sm-listing-copy">
          <strong title={title}>{title}</strong>
          {subtitle ? <span>{subtitle}</span> : null}
        </span>
        <span className="sm-listing-price">
          <strong>{price.toLocaleString("ru-KZ")} ₸</strong>
          {unit ? <span>{unit}</span> : null}
        </span>
      </span>
      <span className={`sm-listing-footer${isOwner ? " is-owner" : ""}`}>
        <ListingAuthor owner={owner} isOwner={isOwner} />
        {detail ? (
          <span className="sm-listing-detail" title={typeof detail === "string" ? detail : undefined}>
            {detail}
          </span>
        ) : null}
      </span>
    </button>
  );
}

export function FamilyListingCard({
  family, status, isOwner, onClick, testId = "family-card"
}: {
  family: Family;
  status?: string | null;
  isOwner?: boolean;
  onClick: () => void;
  testId?: string;
}) {
  const title = family.family_type === "tariff"
    ? family.plan_name || family.service_variant || family.service_name
    : familyTitle(family);
  const capacity = Math.max(0, family.max_members);
  const free = Math.min(capacity, Math.max(0, family.free_slots));
  const capacityLabel = `Свободно ${free} из ${capacity} мест`;
  const kind = family.family_type === "tariff" ? "Семейный тариф" : "Семейная подписка";
  const unit = family.period === "yearly" ? "в год" : "в месяц";
  return (
    <ListingCard
      title={title}
      subtitle={kind}
      price={family.member_share_kzt}
      unit={unit}
      serviceSlug={family.service_slug}
      serviceName={family.service_name}
      owner={family.owner}
      isOwner={isOwner}
      onClick={onClick}
      testId={testId}
      familyId={family.id}
      familyType={family.family_type}
      label={`Открыть ${kind.toLowerCase()} ${title}, ${family.member_share_kzt} ₸ ${unit}, владелец ${family.owner.avatar_name}, ${capacityLabel}${status ? ", " + status : ""}`}
      detail={status || (
        <span className="sm-capacity" role="img" aria-label={capacityLabel} title={capacityLabel}>
          {capacity > 8 ? (
            <small>{free}/{capacity}</small>
          ) : (
            Array.from({ length: capacity }, (_, index) => {
              const isFree = index >= capacity - free;
              return (
                <svg
                  key={index}
                  width="8"
                  height="8"
                  viewBox="0 0 8 8"
                  className={`sm-capacity-dot ${isFree ? "is-free" : ""}`}
                  aria-hidden="true"
                >
                  <circle
                    cx="4"
                    cy="4"
                    r="4"
                    fill={isFree ? "var(--app-success, #30d158)" : "var(--app-muted, #8e8e93)"}
                    opacity={isFree ? 1 : 0.35}
                  />
                </svg>
              );
            })
          )}
        </span>
      )}
    />
  );
}

const listingStatus = { active: "Опубликовано", paused: "Скрыто", expired: "Срок истёк", archived: "В архиве" };

export function AccountListingCard({
  listing,
  onClick,
  showStatus = false,
  testId = "account-listing-card",
  formatLabel = "Готовый аккаунт"
}: {
  listing: AccountListing;
  onClick: () => void;
  showStatus?: boolean;
  testId?: string;
  formatLabel?: string;
}) {
  const description = listing.description?.trim().toLocaleLowerCase();
  const detectedFormat = description === "на личный аккаунт"
    ? "На личный аккаунт"
    : description === "готовый аккаунт"
      ? "Готовый аккаунт"
      : formatLabel;
  return (
    <ListingCard
      title={listing.title}
      subtitle="Подписка"
      serviceName={listing.service.name}
      serviceSlug={listing.service.slug}
      price={listing.price_kzt}
      owner={listing.owner}
      onClick={onClick}
      testId={testId}
      detail={showStatus ? listingStatus[listing.status] : detectedFormat}
    />
  );
}

export function GigabytesListingCard({
  listing,
  onClick,
  showStatus = false,
  testId = "gigabytes-listing-card"
}: {
  listing: MarketplaceListing;
  onClick: () => void;
  showStatus?: boolean;
  testId?: string;
}) {
  const days = listing.operator.validity_days;
  const validity = days
    ? `${days} ${days % 10 === 1 && days % 100 !== 11 ? "день" : days % 10 >= 2 && days % 10 <= 4 && (days % 100 < 12 || days % 100 > 14) ? "дня" : "дней"}`
    : undefined;
  return (
    <ListingCard
      title={listing.operator.name}
      subtitle={listing.max_gb ? `до ${listing.max_gb} ГБ` : "Гигабайты"}
      serviceSlug={`${listing.operator.slug}-family-tariff`}
      serviceName={listing.operator.name}
      price={listing.price_per_gb_kzt}
      unit="за 1 ГБ"
      owner={listing.owner}
      detail={showStatus ? listingStatus[listing.status] : validity ? `Действует ${validity}` : undefined}
      onClick={onClick}
      testId={testId}
    />
  );
}
