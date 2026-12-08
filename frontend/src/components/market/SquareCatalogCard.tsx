import type { ReactNode } from "react";
import { getListingPresence } from "../ListingAuthor";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { ServiceLogo } from "../branding";
import { formatAccountCardHeader, splitTitlePeriod } from "../marketplace/accountPlans";
import { CapacityDots } from "../ui";
import { familyTitle } from "../../format";
import { familyKindLabels } from "../../labels";
import {
  FamilyReliableBadge,
  FastReplyBadge,
  SellerTierBadge,
  SquareBadgeStack,
  getSellerTierBySales
} from "../marketplace/SellerTierBadge";
import type {
  AccountListing,
  Family,
  FamilyType,
  MarketplaceListing,
  PublicOwner
} from "../../types";

type SquareOwner = Pick<PublicOwner, "avatar_name"> & {
  photo_url?: string | null;
  is_trusted_organizer?: boolean;
  rating_avg?: number | null;
  ratings_count?: number;
};

export function isSquareProOwner(owner: SquareOwner): boolean {
  return Boolean(
    owner.is_trusted_organizer ||
      ((owner.ratings_count ?? 0) >= 2 && (owner.rating_avg ?? 0) >= 4.8)
  );
}

export function SquareCatalogCardBody({
  serviceSlug,
  serviceName,
  familyType,
  title,
  subtitle,
  price,
  unit,
  owner,
  isOwner = false,
  ownerLabel = "Вы",
  isPro = false,
  verifiedLabel = "Проверенный организатор",
  meritBadge,
  rightFoot
}: {
  serviceSlug?: string | null;
  serviceName: string;
  familyType?: FamilyType;
  title: ReactNode;
  subtitle: ReactNode;
  price: number;
  unit?: string;
  owner: SquareOwner;
  isOwner?: boolean;
  ownerLabel?: string;
  isPro?: boolean;
  verifiedLabel?: string;
  meritBadge?: ReactNode;
  rightFoot?: ReactNode;
}) {
  const presence = getListingPresence(owner.avatar_name);

  return (
    <>
      <div className="sm-sq-main">
        <div className="sm-sq-top">
          <ServiceLogo
            serviceSlug={serviceSlug}
            serviceName={serviceName}
            familyType={familyType}
            size={33.5}
          />
          <span className="sm-sq-price">
            <strong>{price.toLocaleString("ru-KZ")} ₸</strong>
            {unit ? <span>{unit}</span> : null}
          </span>
        </div>

        <div className="sm-sq-copy">
          <span className="sm-sq-title">{title}</span>
          {typeof subtitle === "string" ? (
            <span className="sm-sq-sub">{subtitle}</span>
          ) : (
            subtitle
          )}
          {meritBadge}
        </div>
      </div>

      <div className="sm-sq-foot">
        <span className="sm-sq-owner">
          <UserAvatar
            name={owner.avatar_name}
            photoUrl={owner.photo_url}
            size={16}
            presence={presence}
          />
          <span className="sm-sq-owner-name">
            {isOwner ? ownerLabel : owner.avatar_name}
          </span>
          {isPro ? (
            <span className="sm-sq-verified" title={verifiedLabel} aria-hidden="true">
              <SystemSymbol name="verified.check" size={13} />
            </span>
          ) : null}
        </span>
        {rightFoot ? <span className="sm-sq-foot-right">{rightFoot}</span> : null}
      </div>
    </>
  );
}

export function SquareFamilyCard({
  family,
  isOwner = false,
  status,
  subtitleOverride,
  onClick,
  testId = "family-card"
}: {
  family: Family;
  isOwner?: boolean;
  status?: string | null;
  subtitleOverride?: string;
  onClick: () => void;
  testId?: string;
}) {
  const isPro = isSquareProOwner(family.owner);
  const isClosingOrClosed = family.status === "closing" || family.status === "closed";
  const closingLabel =
    family.status === "closed"
      ? "Закрыта"
      : family.status === "closing"
        ? "Закрывается"
        : null;
  const title =
    family.family_type === "tariff"
      ? family.plan_name || family.service_variant || family.service_name
      : familyTitle(family);
  const subtitle = subtitleOverride ?? familyKindLabels[family.family_type];
  const unit = family.period === "yearly" ? "в год" : "в месяц";
  const rightFoot = status ?? (
    closingLabel ? (
      <span className="sm-listing-status-closing">
        <span className="sm-listing-status-dot" aria-hidden="true" />
        <span>{closingLabel}</span>
      </span>
    ) : (
      <CapacityDots total={family.max_members} free={family.free_slots} />
    )
  );

  return (
    <button
      type="button"
      className={`sm-sq-card${isClosingOrClosed ? " is-closing" : ""}`}
      onClick={onClick}
      data-testid={testId || undefined}
    >
      <SquareCatalogCardBody
        serviceSlug={family.service_slug}
        serviceName={family.service_name}
        familyType={family.family_type}
        title={title}
        subtitle={subtitle}
        price={family.member_share_kzt}
        unit={unit}
        owner={family.owner}
        isOwner={isOwner}
        ownerLabel="Вы"
        isPro={isPro}
        rightFoot={rightFoot}
      />
    </button>
  );
}

export function SquareGigabytesCard({
  listing,
  previewSalesCount,
  onClick,
  testId = "market-popular-gigabytes"
}: {
  listing: MarketplaceListing;
  previewSalesCount?: number;
  onClick: () => void;
  testId?: string;
}) {
  const isBundle = listing.sale_mode === "bundle" && Boolean(listing.bundle_price_kzt);
  const price = isBundle ? listing.bundle_price_kzt! : listing.price_per_gb_kzt;
  const unit = isBundle ? "за пакет" : "за 1 ГБ";
  const rightFoot = listing.max_gb
    ? isBundle
      ? `${listing.max_gb} ГБ`
      : `до ${listing.max_gb} ГБ`
    : "Гигабайты";
  const isPro = isSquareProOwner(listing.owner);
  const serviceSlug = `${listing.operator.slug}-family-tariff`;
  const showSalesBadges =
    previewSalesCount !== undefined && getSellerTierBySales(previewSalesCount) !== null;

  return (
    <button
      type="button"
      className="sm-sq-card"
      onClick={onClick}
      data-testid={testId}
    >
      <SquareCatalogCardBody
        serviceSlug={serviceSlug}
        serviceName={listing.operator.name}
        familyType="tariff"
        title={listing.operator.name}
        subtitle="Передача гигабайтов"
        price={price}
        unit={unit}
        owner={listing.owner}
        isPro={isPro}
        verifiedLabel="Проверенный продавец"
        meritBadge={
          showSalesBadges ? (
            <SquareBadgeStack
              badges={[]}
              iconBadge={
                <>
                  <FamilyReliableBadge iconOnly label="Проверенный продавец" />
                  <SellerTierBadge salesCount={previewSalesCount} compact />
                  <FastReplyBadge iconOnly />
                </>
              }
            />
          ) : undefined
        }
        rightFoot={rightFoot}
      />
    </button>
  );
}

export function SquareAccountCard({
  listing,
  previewSalesCount,
  onClick,
  testId = "market-popular-account"
}: {
  listing: AccountListing;
  previewSalesCount?: number;
  onClick: () => void;
  testId?: string;
}) {
  const { visibleTitle, hiddenSuffix } = formatAccountCardHeader(listing);
  const { main: mainTitle, period: titlePeriod } = splitTitlePeriod(visibleTitle);
  const isOwn = listing.delivery === "own_account";
  const subtitle = isOwn ? "На действующий аккаунт" : "Готовый аккаунт";
  const unit =
    listing.period_months == null
      ? undefined
      : listing.period_months === 1
        ? "за месяц"
        : `за ${listing.period_months} мес.`;
  const isPro = isSquareProOwner(listing.owner);
  const showSalesBadges =
    previewSalesCount !== undefined && getSellerTierBySales(previewSalesCount) !== null;
  const titleNode =
    titlePeriod || hiddenSuffix ? (
      <>
        {mainTitle}
        {titlePeriod ? (
          <>
            {" "}
            <span className="sm-title-period">{titlePeriod}</span>
          </>
        ) : null}
        {hiddenSuffix ? <span className="visually-hidden">{hiddenSuffix}</span> : null}
      </>
    ) : (
      mainTitle
    );
  const rightFoot = listing.is_owner
    ? "Ваше"
    : listing.owner.rating_avg
      ? `★ ${listing.owner.rating_avg.toFixed(1)}`
      : undefined;

  return (
    <button
      type="button"
      className="sm-sq-card"
      onClick={onClick}
      data-testid={testId}
    >
      <SquareCatalogCardBody
        serviceSlug={listing.service.slug}
        serviceName={listing.service.name}
        title={titleNode}
        subtitle={subtitle}
        price={listing.price_kzt}
        unit={unit}
        owner={listing.owner}
        isPro={isPro}
        verifiedLabel="Проверенный продавец"
        meritBadge={
          showSalesBadges ? (
            <SquareBadgeStack
              badges={[]}
              iconBadge={
                <>
                  <FamilyReliableBadge iconOnly label="Проверенный продавец" />
                  <SellerTierBadge salesCount={previewSalesCount} compact />
                  <FastReplyBadge iconOnly />
                </>
              }
            />
          ) : undefined
        }
        rightFoot={rightFoot}
      />
    </button>
  );
}
