import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnchoredTooltip } from "../AnchoredTooltip";
import { ListingAuthor } from "../ListingAuthor";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { ListingMetaFacts } from "../marketplace/ListingMetaFacts";
import { SquareCatalogCardBody } from "../market/SquareCatalogCard";
import { formatAccountCardHeader, periodTitle, splitTitlePeriod } from "../marketplace/accountPlans";
import { formatDate } from "../../format";
import { useOutsideCardDismiss } from "../../hooks/useOutsideCardDismiss";
import { useSquareCardFlip } from "../../hooks/useSquareCardFlip";
import { triggerTelegramImpact } from "../../telegram";
import {
  SCROLL_CONTAINER_SELECTOR,
  scrollElementAboveDock,
  suppressScrollFade
} from "../../utils/scrollIntoViewAboveDock";
import type { AccountListing, MarketplaceListing, PublicOwner } from "../../types";

const LISTING_STATUS_LABEL = {
  active: "Опубликовано",
  paused: "Скрыто",
  expired: "Срок истёк",
  archived: "В архиве"
} as const;

const DELIVERY_META = {
  ready_account: {
    label: "Готовый аккаунт",
    note: "Вы передаёте покупателю готовый аккаунт с уже оформленной подпиской. Данные для входа отправляются в чате Telegram после принятия заявки."
  },
  own_account: {
    label: "На действующий аккаунт",
    note: "Вы оформляете подписку на действующий аккаунт покупателя. Способ передачи доступа обсуждается в чате Telegram после принятия заявки."
  }
} as const;

function FactInfoTrigger({
  open,
  label,
  testId,
  buttonRef,
  onToggle,
  children
}: {
  open: boolean;
  label: string;
  testId?: string;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  onToggle: (rect: DOMRect) => void;
  children: ReactNode;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`my-expandable-fact-trigger${open ? " is-active" : ""}`}
      data-testid={testId}
      aria-label={label}
      aria-expanded={open}
      title={label}
      onClick={(e) => {
        triggerTelegramImpact("light");
        onToggle(e.currentTarget.getBoundingClientRect());
      }}
    >
      {children}
      <SystemSymbol name="exclamationmark.circle" size={16} />
    </button>
  );
}

function scrollExpandableCardAboveDock(card: HTMLElement, body: HTMLElement | null) {
  const cardRect = card.getBoundingClientRect();
  const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
  const panelHeight = panel?.getBoundingClientRect().height ?? 0;
  const bodyHeight = body?.scrollHeight ?? 0;
  const pendingPanelGrowth = Math.max(0, bodyHeight - panelHeight);

  scrollElementAboveDock(card, {
    expectedBottom: cardRect.bottom + pendingPanelGrowth,
    cardSelector: ".my-expandable-card"
  });
}

function ExpandableInfoTooltip({
  anchorRect,
  anchorRef,
  onClose,
  title,
  lines
}: {
  anchorRect: DOMRect | null;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  title: string;
  lines: (string | null | undefined)[];
}) {
  const visibleLines = lines.filter((line): line is string => Boolean(line));
  return (
    <AnchoredTooltip
      anchorRect={anchorRect}
      anchorContainerRef={anchorRef}
      maxWidth={268}
      onClose={onClose}
    >
      <strong className="sm-badge-tooltip-title">{title}</strong>
      {visibleLines.map((line, index) => (
        <p key={index} className="sm-badge-tooltip-text">
          {line}
        </p>
      ))}
    </AnchoredTooltip>
  );
}

function formatKzt(value: number) {
  return `${value.toLocaleString("ru-KZ")} ₸`;
}

function ExpandableCardShell({
  testId,
  listingId,
  layout = "square",
  expanded,
  onToggle,
  title,
  displayTitle,
  subtitle,
  price,
  unit,
  serviceSlug,
  serviceName,
  owner,
  statusLabel,
  footerAction,
  children
}: {
  testId: string;
  listingId?: string;
  layout?: "square" | "row";
  expanded: boolean;
  onToggle: () => void;
  title: string;
  displayTitle?: ReactNode;
  subtitle?: string;
  price: number;
  unit?: string;
  serviceSlug?: string;
  serviceName: string;
  owner: Pick<PublicOwner, "avatar_name"> & { photo_url?: string | null };
  statusLabel: ReactNode;
  footerAction?: ReactNode;
  children: ReactNode;
}) {
  const isRow = layout === "row";
  const cardRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const wasExpandedRef = useRef(expanded);
  const { captureRect } = useSquareCardFlip(cardRef, expanded, !isRow);

  useOutsideCardDismiss(cardRef, expanded, () => {
    captureRect();
    triggerTelegramImpact("light");
    onToggle();
  });

  useLayoutEffect(() => {
    const wasExpanded = wasExpandedRef.current;
    wasExpandedRef.current = expanded;
    if (wasExpanded && !expanded) {
      suppressScrollFade(cardRef.current?.closest<HTMLElement>(SCROLL_CONTAINER_SELECTOR) ?? null, 480);
    }
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const card = cardRef.current;
    if (!card) return;
    const frame = requestAnimationFrame(() => {
      scrollExpandableCardAboveDock(card, bodyRef.current);
    });
    const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "grid-template-rows") {
        scrollExpandableCardAboveDock(card, bodyRef.current);
      }
    };
    panel?.addEventListener("transitionend", onTransitionEnd);
    return () => {
      cancelAnimationFrame(frame);
      panel?.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [expanded]);

  return (
    <article
      ref={cardRef}
      className={`my-expandable-card ${isRow ? "is-row-layout" : "sm-sq-my"}${expanded ? " is-expanded" : ""}${footerAction ? " has-footer-action" : ""}`}
      data-listing-id={listingId}
      data-expanded={expanded ? "true" : "false"}
    >
      <button
        type="button"
        className="my-expandable-card-trigger"
        data-testid={testId}
        aria-expanded={expanded}
        onClick={() => {
          captureRect();
          triggerTelegramImpact("light");
          onToggle();
        }}
      >
        {!expanded && !isRow ? (
          <SquareCatalogCardBody
            serviceSlug={serviceSlug}
            serviceName={serviceName}
            title={displayTitle ?? title}
            subtitle={subtitle ?? ""}
            price={price}
            unit={unit}
            owner={owner}
            isOwner
            ownerLabel="Вы"
            rightFoot={statusLabel}
          />
        ) : (
          <>
            <span className="sm-listing-main">
              <ServiceLogo serviceSlug={serviceSlug} serviceName={serviceName} size={40} />
              <span className="sm-listing-copy">
                <strong title={title}>{displayTitle ?? title}</strong>
                {subtitle ? <span>{subtitle}</span> : null}
              </span>
              <span className="sm-listing-price">
                <strong>{formatKzt(price)}</strong>
                {unit ? <span>{unit}</span> : null}
              </span>
            </span>
            {!isRow ? (
              <span className="sm-listing-footer is-owner">
                <ListingAuthor owner={owner} isOwner ownerLabel="Ваше объявление" />
                <span className="my-expandable-card-status">
                  <span>{statusLabel}</span>
                  <SystemSymbol
                    name="chevron.down"
                    size={14}
                    className="my-expandable-card-chevron"
                  />
                </span>
              </span>
            ) : null}
          </>
        )}
      </button>

      <div
        className="my-expandable-card-panel"
        data-open={expanded || undefined}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="my-expandable-card-clip">
          <div ref={bodyRef} className="my-expandable-card-body">
            {children}
          </div>
        </div>
      </div>

      {footerAction ? (
        <div className="my-expandable-card-footer-action">{footerAction}</div>
      ) : null}
    </article>
  );
}

function RepeatListingButton({
  busy,
  onRepeat
}: {
  busy: boolean;
  onRepeat: () => void;
}) {
  return (
    <button
      type="button"
      className="my-expandable-pill-btn"
      data-testid="listing-repeat-btn"
      disabled={busy}
      onClick={() => {
        triggerTelegramImpact("light");
        onRepeat();
      }}
    >
      <SystemSymbol name="repeat" size={15} />
      <span>Опубликовать снова</span>
    </button>
  );
}

/** Shared single-row action bar: Edit primary pill + circular Renew / Archive. */
function ExpandableListingActions({
  isEditable,
  canRenew,
  renewLabel,
  busy,
  onEdit,
  onRenew,
  onArchive,
  onRepeat
}: {
  isEditable: boolean;
  canRenew: boolean;
  renewLabel: string;
  busy: boolean;
  onEdit: () => void;
  onRenew: () => void;
  onArchive: () => void;
  onRepeat?: () => void;
}) {
  if (!isEditable && !canRenew && !onRepeat) {
    return null;
  }

  return (
    <div className="my-expandable-actions">
      {isEditable ? (
        <div className="my-expandable-actions-row">
          <button
            type="button"
            className="my-expandable-pill-btn"
            data-testid="listing-settings-toggle"
            disabled={busy}
            onClick={() => {
              triggerTelegramImpact("light");
              onEdit();
            }}
          >
            <SystemSymbol name="pencil" size={15} />
            <span>Редактировать</span>
          </button>

          {canRenew ? (
            <button
              type="button"
              className="my-expandable-circle-btn my-expandable-circle-btn--primary"
              aria-label={renewLabel}
              title={renewLabel}
              data-testid="listing-renew-btn"
              disabled={busy}
              onClick={() => {
                triggerTelegramImpact("light");
                onRenew();
              }}
            >
              <SystemSymbol name="repeat" size={16} />
            </button>
          ) : null}

          <button
            type="button"
            className="my-expandable-circle-btn my-expandable-circle-btn--danger"
            aria-label="Убрать объявление"
            title="Убрать объявление"
            disabled={busy}
            onClick={() => {
              triggerTelegramImpact("light");
              onArchive();
            }}
          >
            <SystemSymbol name="trash" size={16} />
          </button>
        </div>
      ) : canRenew ? (
        <button
          type="button"
          className="my-expandable-pill-btn my-expandable-pill-btn--primary"
          data-testid="listing-renew-btn"
          disabled={busy}
          onClick={() => {
            triggerTelegramImpact("light");
            onRenew();
          }}
        >
          <SystemSymbol name="repeat" size={15} />
          <span>{renewLabel}</span>
        </button>
      ) : onRepeat ? (
        <RepeatListingButton busy={busy} onRepeat={onRepeat} />
      ) : null}
    </div>
  );
}

function renderListingCornerMeta(
  status: keyof typeof LISTING_STATUS_LABEL,
  viewsCount?: number | null
): ReactNode {
  if (status === "active") {
    const count = viewsCount ?? 0;
    return (
      <span className="sm-sq-views" aria-label={`Просмотры: ${count}`}>
        <SystemSymbol name="eye" size={12} />
        <span>{count}</span>
      </span>
    );
  }
  return LISTING_STATUS_LABEL[status];
}

export function MyExpandableGigabytesCard({
  listing,
  layout = "square",
  expanded,
  busy,
  onToggle,
  onEdit,
  onRenew,
  onArchive,
  onRepeat
}: {
  listing: MarketplaceListing;
  layout?: "square" | "row";
  expanded: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: (listing: MarketplaceListing) => void;
  onRenew: (id: string) => void;
  onArchive: (id: string) => void;
  onRepeat?: (listing: MarketplaceListing) => void;
}) {
  const [rulesAnchorRect, setRulesAnchorRect] = useState<DOMRect | null>(null);
  const rulesTriggerRef = useRef<HTMLButtonElement | null>(null);
  const showRules = rulesAnchorRect !== null;
  const isBundle = listing.sale_mode === "bundle" && Boolean(listing.bundle_price_kzt);
  const isEditable = listing.status === "active" || listing.status === "paused";
  const showRepeatInFooter = listing.status === "archived" && Boolean(onRepeat);
  const hasRules = Boolean(listing.operator.conditions || listing.operator.fee_note);
  const subtitle = isBundle
    ? listing.max_gb
      ? `${listing.max_gb} ГБ`
      : "Гигабайты"
    : listing.max_gb
      ? `до ${listing.max_gb} ГБ`
      : "Гигабайты";

  return (
    <ExpandableCardShell
      testId="my-gigabytes-listing-card"
      listingId={listing.id}
      layout={layout}
      expanded={expanded}
      onToggle={() => {
        if (expanded) setRulesAnchorRect(null);
        onToggle();
      }}
      title={listing.operator.name}
      subtitle={subtitle}
      price={isBundle ? listing.bundle_price_kzt! : listing.price_per_gb_kzt}
      unit={isBundle ? "за пакет" : "за 1 ГБ"}
      serviceSlug={`${listing.operator.slug}-family-tariff`}
      serviceName={listing.operator.name}
      owner={listing.owner}
      statusLabel={renderListingCornerMeta(listing.status, listing.views_count)}
      footerAction={
        showRepeatInFooter && onRepeat ? (
          <RepeatListingButton busy={busy} onRepeat={() => onRepeat(listing)} />
        ) : undefined
      }
    >
      <div className="my-expandable-facts">
        {listing.operator.validity_days || hasRules ? (
          <div className="my-expandable-fact-row">
            <span className="my-expandable-fact-label">
              {listing.operator.validity_days ? "Срок действия" : "Условия перевода"}
            </span>
            <span className="my-expandable-fact-value">
              {hasRules ? (
                <FactInfoTrigger
                  open={showRules}
                  label={`Условия перевода ${listing.operator.name}`}
                  testId="my-listing-rules-toggle"
                  buttonRef={rulesTriggerRef}
                  onToggle={(rect) => setRulesAnchorRect((prev) => (prev ? null : rect))}
                >
                  <span>
                    {listing.operator.validity_days
                      ? `${listing.operator.validity_days} дней`
                      : listing.operator.name}
                  </span>
                </FactInfoTrigger>
              ) : (
                `${listing.operator.validity_days} дней`
              )}
            </span>
          </div>
        ) : null}
        {listing.expires_at ? (
          <div className="my-expandable-fact-row">
            <span className="my-expandable-fact-label">Объявление до</span>
            <span className="my-expandable-fact-value">{formatDate(listing.expires_at)}</span>
          </div>
        ) : null}
        <ListingMetaFacts
          isOwner
          status={listing.status}
          viewsCount={listing.views_count}
          owner={listing.owner}
        />
      </div>

      {listing.description ? (
        <p className="my-expandable-comment">{listing.description}</p>
      ) : null}

      {hasRules ? (
        <ExpandableInfoTooltip
          anchorRect={rulesAnchorRect}
          anchorRef={rulesTriggerRef}
          onClose={() => setRulesAnchorRect(null)}
          title={`Условия перевода ${listing.operator.name}`}
          lines={[listing.operator.conditions, listing.operator.fee_note]}
        />
      ) : null}

      <ExpandableListingActions
        isEditable={isEditable}
        canRenew={listing.can_renew}
        renewLabel="Продлить на 7 дней"
        busy={busy}
        onEdit={() => onEdit(listing)}
        onRenew={() => onRenew(listing.id)}
        onArchive={() => onArchive(listing.id)}
        onRepeat={!showRepeatInFooter && onRepeat ? () => onRepeat(listing) : undefined}
      />
    </ExpandableCardShell>
  );
}

export function MyExpandableAccountCard({
  listing,
  layout = "square",
  expanded,
  busy,
  onToggle,
  onEdit,
  onRenew,
  onArchive,
  onRepeat
}: {
  listing: AccountListing;
  layout?: "square" | "row";
  expanded: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: (listing: AccountListing) => void;
  onRenew: (id: string) => void;
  onArchive: (id: string) => void;
  onRepeat?: (listing: AccountListing) => void;
}) {
  const [deliveryAnchorRect, setDeliveryAnchorRect] = useState<DOMRect | null>(null);
  const deliveryTriggerRef = useRef<HTMLButtonElement | null>(null);
  const showDeliveryInfo = deliveryAnchorRect !== null;
  const isEditable = listing.status === "active" || listing.status === "paused";
  const showRepeatInFooter = listing.status === "archived" && Boolean(onRepeat);
  const periodLabel = listing.period_months ? periodTitle(listing.period_months) : null;
  const deliveryMeta =
    listing.delivery === "ready_account"
      ? DELIVERY_META.ready_account
      : listing.delivery === "own_account"
        ? DELIVERY_META.own_account
        : null;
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

  return (
    <ExpandableCardShell
      testId="my-account-listing-card"
      listingId={listing.id}
      layout={layout}
      expanded={expanded}
      onToggle={() => {
        if (expanded) setDeliveryAnchorRect(null);
        onToggle();
      }}
      title={listing.title}
      displayTitle={displayTitle}
      subtitle={subtitle}
      price={listing.price_kzt}
      serviceSlug={listing.service.slug}
      serviceName={listing.service.name}
      owner={listing.owner}
      statusLabel={renderListingCornerMeta(listing.status, listing.views_count)}
      footerAction={
        showRepeatInFooter && onRepeat ? (
          <RepeatListingButton busy={busy} onRepeat={() => onRepeat(listing)} />
        ) : undefined
      }
    >
      <div className="my-expandable-facts">
        {deliveryMeta ? (
          <div className="my-expandable-fact-row">
            <span className="my-expandable-fact-label">Формат</span>
            <span className="my-expandable-fact-value">
              <FactInfoTrigger
                open={showDeliveryInfo}
                label={`Формат: ${deliveryMeta.label}`}
                testId="account-delivery-info-toggle"
                buttonRef={deliveryTriggerRef}
                onToggle={(rect) => setDeliveryAnchorRect((prev) => (prev ? null : rect))}
              >
                <span data-testid="account-detail-delivery">{deliveryMeta.label}</span>
              </FactInfoTrigger>
            </span>
          </div>
        ) : null}
        {periodLabel ? (
          <div className="my-expandable-fact-row">
            <span className="my-expandable-fact-label">Срок действия</span>
            <span className="my-expandable-fact-value">{periodLabel}</span>
          </div>
        ) : null}
        {listing.expires_at ? (
          <div className="my-expandable-fact-row">
            <span className="my-expandable-fact-label">Объявление до</span>
            <span className="my-expandable-fact-value">{formatDate(listing.expires_at)}</span>
          </div>
        ) : null}
        <ListingMetaFacts
          isOwner
          status={listing.status}
          viewsCount={listing.views_count}
          owner={listing.owner}
        />
      </div>

      {listing.description ? (
        <p className="my-expandable-comment">{listing.description}</p>
      ) : null}

      {deliveryMeta ? (
        <ExpandableInfoTooltip
          anchorRect={deliveryAnchorRect}
          anchorRef={deliveryTriggerRef}
          onClose={() => setDeliveryAnchorRect(null)}
          title={deliveryMeta.label}
          lines={[deliveryMeta.note]}
        />
      ) : null}

      <ExpandableListingActions
        isEditable={isEditable}
        canRenew={listing.can_renew}
        renewLabel="Продлить на 30 дней"
        busy={busy}
        onEdit={() => onEdit(listing)}
        onRenew={() => onRenew(listing.id)}
        onArchive={() => onArchive(listing.id)}
        onRepeat={!showRepeatInFooter && onRepeat ? () => onRepeat(listing) : undefined}
      />
    </ExpandableCardShell>
  );
}
