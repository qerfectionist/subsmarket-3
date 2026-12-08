import { useEffect, useLayoutEffect, useRef } from "react";
import { ListingAuthor } from "../ListingAuthor";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { ServiceLogo } from "../branding";
import { CatalogOwnListingActions, CatalogOwnListingFacts } from "./CatalogOwnListingPanel";
import {
  ExpandableBadgesBar,
  FamilyReliableBadge,
  FastReplyBadge,
  RecommendedBadge,
  SellerTierBadge,
  SquareBadgeStack,
  getDevPreviewSalesCount,
  getSellerTierBySales
} from "./SellerTierBadge";
import { SquareCatalogCardBody, isSquareProOwner } from "../market/SquareCatalogCard";
import { useAccountListing } from "../../hooks/useApi";
import { useOutsideCardDismiss } from "../../hooks/useOutsideCardDismiss";
import { useSquareCardFlip } from "../../hooks/useSquareCardFlip";
import { triggerTelegramImpact } from "../../telegram";
import { smoothCollapseCardScroll } from "../../utils/feedSnapHelpers";
import { scrollElementAboveDock } from "../../utils/scrollIntoViewAboveDock";
import type { AccountListing } from "../../types";
import { formatAccountCardHeader, periodTitle, splitTitlePeriod } from "./accountPlans";

function formatKzt(value: number) {
  return `${new Intl.NumberFormat("ru-RU").format(value)} ₸`;
}

function getDetectedFormat(listing: AccountListing) {
  const description = listing.description?.trim().toLocaleLowerCase();
  if (listing.delivery === "own_account") return "На действующий аккаунт";
  if (listing.delivery === "ready_account") return "Готовый аккаунт";
  if (description === "на личный аккаунт") return "На личный аккаунт";
  if (description === "готовый аккаунт") return "Готовый аккаунт";
  return "Готовый аккаунт";
}

function getDeliveryFull(listing: AccountListing) {
  if (listing.is_owner) {
    return listing.delivery === "ready_account" ? "Готовый аккаунт" : "На действующий аккаунт";
  }
  return listing.delivery === "ready_account"
    ? "Готовый аккаунт с подпиской"
    : "Подписку оформят на ваш аккаунт";
}

function scrollAccountCardAboveDock(card: HTMLElement, body: HTMLElement | null) {
  const cardRect = card.getBoundingClientRect();
  const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
  const panelHeight = panel?.getBoundingClientRect().height ?? 0;
  const bodyHeight = body?.scrollHeight ?? 0;
  const pendingPanelGrowth = Math.max(0, bodyHeight - panelHeight);

  scrollElementAboveDock(card, {
    expectedBottom: cardRect.bottom + pendingPanelGrowth,
    cardSelector: ".sm-listing"
  });
}

/**
 * Inline-expanding public account offer card inside the «Аккаунты» catalog
 * so buyers can inspect delivery format, duration, and seller profile in-place.
 */
export function ExpandablePublicAccountCard({
  listing: preview,
  expanded,
  busy,
  variant = "wide",
  previewSalesCount,
  isRecommended = false,
  onToggle,
  onRequest,
  onEdit,
  onPause,
  onResume,
  onOpenProfile
}: {
  listing: AccountListing;
  expanded: boolean;
  busy: string | null;
  variant?: "wide" | "square";
  previewSalesCount?: number;
  isRecommended?: boolean;
  onToggle: () => void;
  onRequest: (id: string) => void | Promise<unknown>;
  onEdit?: (listing: AccountListing) => void;
  onPause?: (id: string) => void | Promise<unknown>;
  onResume?: (id: string) => void | Promise<unknown>;
  onOpenProfile?: (publicName: string) => void;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const wasExpandedRef = useRef(expanded);
  const { captureRect } = useSquareCardFlip(cardRef, expanded, variant === "square");

  useOutsideCardDismiss(cardRef, expanded, () => {
    captureRect();
    triggerTelegramImpact("light");
    onToggle();
  });

  // Fetch full listing details when expanded (also records a listing view on the backend).
  const detailQuery = useAccountListing(expanded ? preview.id : null);
  const listing = detailQuery.data ?? preview;

  useLayoutEffect(() => {
    const wasExpanded = wasExpandedRef.current;
    wasExpandedRef.current = expanded;
    if (wasExpanded && !expanded) {
      smoothCollapseCardScroll(cardRef.current);
    }
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const card = cardRef.current;
    if (!card) return;
    const frame = requestAnimationFrame(() => {
      scrollAccountCardAboveDock(card, bodyRef.current);
    });
    const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "grid-template-rows") {
        scrollAccountCardAboveDock(card, bodyRef.current);
      }
    };
    panel?.addEventListener("transitionend", onTransitionEnd);
    return () => {
      cancelAnimationFrame(frame);
      panel?.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [expanded, listing.description]);

  const { visibleTitle, hiddenSuffix, subtitle } = formatAccountCardHeader(listing);
  const { main: mainTitle, period: titlePeriod } = splitTitlePeriod(visibleTitle);
  const displayTitle =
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

  const detectedFormat = getDetectedFormat(listing);
  const deliveryFull = getDeliveryFull(listing);
  const periodLabel = listing.period_months ? periodTitle(listing.period_months) : null;
  const isSquareCollapsed = variant === "square" && !expanded;
  const isSquarePro = variant === "square" && isSquareProOwner(listing.owner);
  const isDevPreview = getDevPreviewSalesCount(0) !== undefined;
  const showDevBadges = isDevPreview && (previewSalesCount !== undefined || isRecommended);
  const hasTierBadge = getSellerTierBySales(previewSalesCount) !== null;
  const squareUnit =
    listing.period_months === 12
      ? "в год"
      : listing.period_months === 1
        ? "в месяц"
        : listing.period_months
          ? `за ${listing.period_months} мес.`
          : "разово";
  const squareRightFoot = listing.is_owner
    ? "Ваше"
    : listing.owner.rating_avg
      ? `★ ${listing.owner.rating_avg.toFixed(1)}`
      : undefined;

  return (
    <article
      ref={cardRef}
      className={`sm-listing my-expandable-card sm-family-expandable-card${variant === "square" ? " sm-sq-family" : ""}${isRecommended ? " is-recommended" : ""}${expanded ? " is-expanded" : ""}`}
      data-listing-id={listing.id}
      data-expanded={expanded ? "true" : "false"}
    >
      <div className="sm-family-expandable-header" data-testid="account-listing-card">
        <button
          type="button"
          className="sm-family-expandable-hitarea"
          aria-expanded={expanded}
          aria-label={`Открыть предложение ${listing.title}, ${formatKzt(listing.price_kzt)}`}
          onClick={() => {
            captureRect();
            triggerTelegramImpact("light");
            onToggle();
          }}
        />
        {isSquareCollapsed ? (
          <SquareCatalogCardBody
            serviceSlug={listing.service.slug}
            serviceName={listing.service.name}
            title={displayTitle}
            subtitle={detectedFormat}
            price={listing.price_kzt}
            unit={squareUnit}
            owner={listing.owner}
            isOwner={listing.is_owner}
            ownerLabel="Вы"
            isPro={isSquarePro}
            verifiedLabel="Проверенный продавец"
            meritBadge={
              isRecommended || showDevBadges ? (
                <SquareBadgeStack
                  badges={[isRecommended ? <RecommendedBadge key="recommended" /> : null]}
                  iconBadge={
                    showDevBadges ? (
                      <>
                        <FamilyReliableBadge iconOnly label="Проверенный продавец" />
                        {!isRecommended && hasTierBadge ? (
                          <SellerTierBadge salesCount={previewSalesCount} compact />
                        ) : null}
                        <FastReplyBadge iconOnly />
                      </>
                    ) : null
                  }
                />
              ) : undefined
            }
            rightFoot={squareRightFoot}
          />
        ) : (
          <>
            <div className="sm-listing-main">
              <ServiceLogo
                serviceSlug={listing.service.slug}
                serviceName={listing.service.name}
                size={40}
              />
              <div className="sm-listing-copy">
                <strong title={listing.title}>{displayTitle}</strong>
                <span>{subtitle}</span>
              </div>
              <span className="sm-listing-price">
                <strong>{formatKzt(listing.price_kzt)}</strong>
              </span>
            </div>

            <div className="sm-listing-footer">
              {!listing.is_owner && onOpenProfile ? (
                <button
                  type="button"
                  className="sm-profile-author-trigger sm-profile-author-trigger--pill"
                  data-testid="listing-author-profile-btn"
                  aria-label={`Открыть профиль ${listing.owner.avatar_name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerTelegramImpact("light");
                    onOpenProfile(listing.owner.avatar_name);
                  }}
                >
                  <UserAvatar
                    name={listing.owner.avatar_name}
                    photoUrl={listing.owner.photo_url ?? null}
                    size={20}
                  />
                  <span>{listing.owner.avatar_name}</span>
                  <span className="sm-profile-author-chevron" aria-hidden="true">›</span>
                </button>
              ) : (
                <ListingAuthor owner={listing.owner} />
              )}
              <span className="sm-listing-detail sm-family-expandable-footer-right">
                <span>{detectedFormat}</span>
                <SystemSymbol
                  name="chevron.down"
                  size={14}
                  className="my-expandable-card-chevron"
                />
              </span>
            </div>
          </>
        )}
      </div>

      <div
        className="my-expandable-card-panel"
        data-open={expanded || undefined}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="my-expandable-card-clip">
          <div
            ref={bodyRef}
            className="my-expandable-card-body gb-detail-card"
            data-testid={expanded ? "account-detail-card" : undefined}
          >
            <ExpandableBadgesBar
              expanded={expanded}
              isRecommended={isRecommended}
              showReliable={showDevBadges}
              reliableRole="seller"
              salesCount={previewSalesCount}
              showFastReply={showDevBadges}
            />

            <div className="my-expandable-facts">
              {listing.delivery ? (
                <div className="my-expandable-fact-row">
                  <span className="my-expandable-fact-label">Формат</span>
                  <span
                    className="my-expandable-fact-value"
                    data-testid="account-detail-delivery"
                  >
                    {deliveryFull}
                  </span>
                </div>
              ) : null}

              {periodLabel ? (
                <div className="my-expandable-fact-row">
                  <span className="my-expandable-fact-label">Срок действия</span>
                  <span className="my-expandable-fact-value">{periodLabel}</span>
                </div>
              ) : null}

              {listing.is_owner ? (
                <CatalogOwnListingFacts status={listing.status} viewsCount={listing.views_count} />
              ) : null}
            </div>

            {listing.description ? (
              <p className="my-expandable-comment">{listing.description}</p>
            ) : null}

            {listing.is_owner ? (
              <CatalogOwnListingActions
                status={listing.status}
                busy={busy !== null}
                onEdit={() => onEdit?.(listing)}
                onPause={onPause ? () => void onPause(listing.id) : undefined}
                onResume={onResume ? () => void onResume(listing.id) : undefined}
              />
            ) : (
              <div className="my-expandable-actions">
                <div className="my-expandable-actions-row">
                  <button
                    type="button"
                    className="my-expandable-pill-btn"
                    data-testid="account-submit-request"
                    disabled={busy !== null || listing.status !== "active"}
                    onClick={() => {
                      triggerTelegramImpact("medium");
                      void onRequest(listing.id);
                    }}
                  >
                    <SystemSymbol name="paperplane" size={15} />
                    <span>Связаться с продавцом</span>
                  </button>
                </div>
                <small className="sm-expandable-helper">
                  Связь напрямую в Telegram. SubsMarket не удерживает комиссии и не хранит пароли.
                </small>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
