import type { ReactNode } from "react";

import { ListingAuthor } from "./ListingAuthor";
import { SystemSymbol } from "./SystemSymbol";
import { CapacityDots } from "./ui";
import { ServiceLogo } from "./branding";
import { formatAccountCardHeader } from "./marketplace/accountPlans";
import { familyTitle, formatDate } from "../format";
import type { AccountListing, Family, MarketplaceListing, PublicOwner } from "../types";

type Author = Pick<PublicOwner, "avatar_name"> & { photo_url?: string | null };

export function ListingCard({
  title, displayTitle, titleTestId, subtitle, price, unit, serviceSlug, serviceName, owner, detail,
  onClick, testId, familyId, familyType, label, isOwner, ownerLabel, isClosing
}: {
  title: string;
  displayTitle?: ReactNode;
  titleTestId?: string;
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
  ownerLabel?: string;
  isClosing?: boolean;
}) {
  return (
    <button
      className={`sm-listing${isClosing ? " is-closing" : ""}`}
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
          <strong title={title} data-testid={titleTestId}>{displayTitle ?? title}</strong>
          {subtitle ? <span>{subtitle}</span> : null}
        </span>
        <span className="sm-listing-price">
          <strong>{price.toLocaleString("ru-KZ")} ₸</strong>
          {unit ? <span>{unit}</span> : null}
        </span>
      </span>
      <span className={`sm-listing-footer${isOwner ? " is-owner" : ""}`}>
        <ListingAuthor owner={owner} isOwner={isOwner} ownerLabel={ownerLabel} />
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
  const isClosingOrClosed = family.status === "closing" || family.status === "closed";
  const closingLabel =
    family.status === "closed"
      ? "Закрыта"
      : family.status === "closing"
        ? family.closes_at
          ? `Закрывается ${formatDate(family.closes_at.slice(0, 10))}`
          : "Закрывается"
        : null;
  const effectiveStatusLabel = status || closingLabel;
  const detailNode = status ? (
    status
  ) : closingLabel ? (
    <span className="sm-listing-status-closing">
      <span className="sm-listing-status-dot" aria-hidden="true" />
      <span>{closingLabel}</span>
    </span>
  ) : null;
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
      isClosing={isClosingOrClosed}
      onClick={onClick}
      testId={testId}
      familyId={family.id}
      familyType={family.family_type}
      label={`Открыть ${kind.toLowerCase()} ${title}, ${family.member_share_kzt} ₸ ${unit}, владелец ${family.owner.avatar_name}, ${capacityLabel}${effectiveStatusLabel ? ", " + effectiveStatusLabel : ""}`}
      detail={detailNode || <CapacityDots total={capacity} free={free} />}
    />
  );
}

const listingStatus = { active: "Опубликовано", paused: "Скрыто", expired: "Срок истёк", archived: "В архиве" };

export function AccountListingCard({
  listing,
  onClick,
  showStatus = false,
  isOwner,
  testId = "account-listing-card",
  titleTestId,
  formatLabel = "Готовый аккаунт"
}: {
  listing: AccountListing;
  onClick: () => void;
  showStatus?: boolean;
  isOwner?: boolean;
  testId?: string;
  titleTestId?: string;
  formatLabel?: string;
}) {
  const description = listing.description?.trim().toLocaleLowerCase();
  const detectedFormat =
    listing.delivery === "own_account"
      ? "На действующий аккаунт"
      : listing.delivery === "ready_account"
        ? "Готовый аккаунт"
        : description === "на личный аккаунт"
          ? "На личный аккаунт"
          : description === "готовый аккаунт"
            ? "Готовый аккаунт"
            : formatLabel;
  const ownerFlag = isOwner ?? showStatus;
  const { visibleTitle, hiddenSuffix, subtitle } = formatAccountCardHeader(listing);
  const displayTitle = hiddenSuffix ? (
    <>
      {visibleTitle}
      <span className="visually-hidden">{hiddenSuffix}</span>
    </>
  ) : (
    visibleTitle
  );
  return (
    <ListingCard
      title={listing.title}
      displayTitle={displayTitle}
      titleTestId={titleTestId}
      subtitle={subtitle}
      serviceName={listing.service.name}
      serviceSlug={listing.service.slug}
      price={listing.price_kzt}
      owner={listing.owner}
      isOwner={ownerFlag}
      ownerLabel="Ваше объявление"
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
  isOwner,
  testId = "gigabytes-listing-card"
}: {
  listing: MarketplaceListing;
  onClick: () => void;
  showStatus?: boolean;
  isOwner?: boolean;
  testId?: string;
}) {
  const days = listing.operator.validity_days;
  const validity = days
    ? `${days} ${days % 10 === 1 && days % 100 !== 11 ? "день" : days % 10 >= 2 && days % 10 <= 4 && (days % 100 < 12 || days % 100 > 14) ? "дня" : "дней"}`
    : undefined;
  const ownerFlag = isOwner ?? showStatus;
  const isBundle = listing.sale_mode === "bundle" && Boolean(listing.bundle_price_kzt);
  const subtitle = isBundle
    ? listing.max_gb
      ? `${listing.max_gb} ГБ`
      : "Гигабайты"
    : listing.max_gb
      ? `до ${listing.max_gb} ГБ`
      : "Гигабайты";
  return (
    <ListingCard
      title={listing.operator.name}
      subtitle={subtitle}
      serviceSlug={`${listing.operator.slug}-family-tariff`}
      serviceName={listing.operator.name}
      price={isBundle ? listing.bundle_price_kzt! : listing.price_per_gb_kzt}
      unit={isBundle ? "за пакет" : "за 1 ГБ"}
      owner={listing.owner}
      isOwner={ownerFlag}
      ownerLabel="Ваше объявление"
      detail={showStatus ? listingStatus[listing.status] : validity ? `Действует ${validity}` : undefined}
      onClick={onClick}
      testId={testId}
    />
  );
}
