import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ListingAuthor } from "../ListingAuthor";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { ServiceLogo } from "../branding";
import { useMarketplaceListing } from "../../hooks/useApi";
import { triggerTelegramImpact } from "../../telegram";
import { smoothCollapseCardScroll } from "../../utils/feedSnapHelpers";
import { scrollElementAboveDock } from "../../utils/scrollIntoViewAboveDock";
import type { MarketplaceListing } from "../../types";

const MINIMUM_GB_ORDER = 1;

const BUYER_OPERATOR_NOTES: Record<string, string> = {
  activ: "Перевод приходит только на номера activ и Kcell — до 20 ГБ за раз.",
  tele2:
    "Перевод работает только на номера Tele2 — до 50 ГБ в месяц на один номер. Продлить полученные ГБ на 7 дней у оператора — 290 ₸.",
  beeline: "Перевод приходит через приложение Janymda. Услуга оператора действует до 10.12.2026."
};

function formatKzt(value: number) {
  return `${value.toLocaleString("ru-KZ")} ₸`;
}

function formatValidity(days: number) {
  const mod10 = days % 10;
  const mod100 = days % 100;
  const unit =
    mod10 === 1 && mod100 !== 11
      ? "день"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "дня"
        : "дней";
  return `${days} ${unit}`;
}

function scrollGigabytesCardAboveDock(card: HTMLElement, body: HTMLElement | null) {
  const cardRect = card.getBoundingClientRect();
  const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
  const panelHeight = panel?.getBoundingClientRect().height ?? 0;
  const bodyHeight = body?.scrollHeight ?? 0;
  const rulesFold = card.querySelector<HTMLElement>(".my-expandable-rules-fold[data-open]");
  const rulesText = rulesFold?.querySelector<HTMLElement>(".my-expandable-rules-text");
  const pendingFoldGrowth =
    rulesFold && rulesText
      ? Math.max(0, rulesText.scrollHeight - rulesFold.getBoundingClientRect().height + 12)
      : 0;
  const pendingPanelGrowth = Math.max(0, bodyHeight - panelHeight);

  scrollElementAboveDock(card, {
    expectedBottom: cardRect.bottom + pendingPanelGrowth + pendingFoldGrowth,
    cardSelector: ".sm-listing"
  });
}

/**
 * Inline-expanding public gigabytes offer card inside the «Гигабайты» catalog
 * so buyers can inspect operator conditions, choose GB volume and send a request in-place.
 */
export function ExpandablePublicGigabytesCard({
  listing: preview,
  expanded,
  busy,
  onToggle,
  onBuy,
  onOpenProfile
}: {
  listing: MarketplaceListing;
  expanded: boolean;
  busy: string | null;
  onToggle: () => void;
  onBuy: (id: string, amountGb: string) => Promise<void>;
  onOpenProfile?: (publicName: string) => void;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const rulesFoldRef = useRef<HTMLDivElement | null>(null);
  const wasExpandedRef = useRef(expanded);
  const rulesPanelId = useId();
  const amountInputId = useId();
  const [showRules, setShowRules] = useState(false);

  // Fetch full listing details when expanded (also records a listing view on the backend).
  const detailQuery = useMarketplaceListing(expanded ? preview.id : null);
  const listing = detailQuery.data ?? preview;

  const [amountGb, setAmountGb] = useState("5");
  useEffect(() => {
    if (listing.sale_mode === "bundle" && listing.max_gb) {
      setAmountGb(String(listing.max_gb));
      return;
    }
    const minLot = Math.max(MINIMUM_GB_ORDER, Math.ceil(Number(listing.operator.min_lot_gb ?? 0)));
    const maxCandidates = [listing.max_gb, listing.operator.max_lot_gb]
      .filter((v): v is number | string => v !== null && v !== undefined)
      .map(Number);
    const maxLot = maxCandidates.length > 0 ? Math.min(...maxCandidates) : null;
    const initial = maxLot !== null ? Math.min(5, maxLot) : 5;
    setAmountGb(String(Math.max(minLot, initial)));
  }, [listing.id, listing.max_gb, listing.operator.max_lot_gb, listing.operator.min_lot_gb, listing.sale_mode]);

  useLayoutEffect(() => {
    const wasExpanded = wasExpandedRef.current;
    wasExpandedRef.current = expanded;
    if (wasExpanded && !expanded) {
      smoothCollapseCardScroll(cardRef.current);
    }
  }, [expanded]);

  useEffect(() => {
    if (!expanded) setShowRules(false);
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const card = cardRef.current;
    if (!card) return;
    const frame = requestAnimationFrame(() => {
      scrollGigabytesCardAboveDock(card, bodyRef.current);
    });
    const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "grid-template-rows") {
        scrollGigabytesCardAboveDock(card, bodyRef.current);
      }
    };
    panel?.addEventListener("transitionend", onTransitionEnd);
    return () => {
      cancelAnimationFrame(frame);
      panel?.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [expanded, listing.description]);

  useEffect(() => {
    if (!showRules) return;
    const fold = rulesFoldRef.current;
    const card = cardRef.current;
    if (!fold || !card) return;
    const frame = requestAnimationFrame(() => {
      scrollGigabytesCardAboveDock(card, bodyRef.current);
    });
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === fold && event.propertyName === "grid-template-rows") {
        scrollGigabytesCardAboveDock(card, bodyRef.current);
      }
    };
    fold.addEventListener("transitionend", onTransitionEnd);
    return () => {
      cancelAnimationFrame(frame);
      fold.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [showRules]);

  const isBundle = listing.sale_mode === "bundle" && Boolean(listing.bundle_price_kzt);
  const subtitle = isBundle
    ? listing.max_gb
      ? `${listing.max_gb} ГБ`
      : "Гигабайты"
    : listing.max_gb
      ? `до ${listing.max_gb} ГБ`
      : "Гигабайты";
  const validity = listing.operator.validity_days
    ? `Действует ${formatValidity(listing.operator.validity_days)}`
    : undefined;

  const minimumAmount = Math.max(
    MINIMUM_GB_ORDER,
    Math.ceil(Number(listing.operator.min_lot_gb ?? 0))
  );
  const limits = [listing.max_gb, listing.operator.max_lot_gb]
    .filter((value) => value !== null && value !== undefined)
    .map(Number);
  const maximumAmount = limits.length > 0 ? Math.min(...limits) : null;
  const selectedAmount = isBundle && listing.max_gb ? String(listing.max_gb) : amountGb;
  const numericAmount = selectedAmount ? Number(selectedAmount) : 0;
  const isAmountBelowMin = !isBundle && selectedAmount !== "" && numericAmount < minimumAmount;
  const isAmountAboveMax =
    !isBundle && selectedAmount !== "" && maximumAmount !== null && numericAmount > maximumAmount;
  const isAmountInvalid = !isBundle && (selectedAmount === "" || isAmountBelowMin || isAmountAboveMax);
  const totalPrice =
    isBundle && listing.bundle_price_kzt
      ? listing.bundle_price_kzt
      : Math.round(numericAmount * listing.price_per_gb_kzt);

  const buyerConditionText = BUYER_OPERATOR_NOTES[listing.operator.slug] ?? listing.operator.conditions;
  const hasConditions = Boolean(buyerConditionText);

  return (
    <article
      ref={cardRef}
      className={`sm-listing my-expandable-card sm-family-expandable-card${expanded ? " is-expanded" : ""}`}
      data-listing-id={listing.id}
      data-expanded={expanded ? "true" : "false"}
    >
      <div className="sm-family-expandable-header" data-testid="gigabytes-listing-card">
        <button
          type="button"
          className="sm-family-expandable-hitarea"
          aria-expanded={expanded}
          aria-label={`Открыть предложение ${listing.operator.name}, ${subtitle}, ${(isBundle ? listing.bundle_price_kzt! : listing.price_per_gb_kzt).toLocaleString("ru-KZ")} ₸ ${isBundle ? "за пакет" : "за 1 ГБ"}`}
          onClick={() => {
            triggerTelegramImpact("light");
            onToggle();
          }}
        />
        <div className="sm-listing-main">
          <ServiceLogo
            serviceSlug={`${listing.operator.slug}-family-tariff`}
            serviceName={listing.operator.name}
            size={40}
          />
          <div className="sm-listing-copy">
            <div className="sm-expandable-title-row">
              <strong title={listing.operator.name}>{listing.operator.name}</strong>
              {expanded && hasConditions ? (
                <button
                  type="button"
                  className={`family-card-rules-trigger${showRules ? " is-active" : ""}`}
                  data-testid="gb-conditions-trigger"
                  aria-label={`Условия получения ${listing.operator.name}`}
                  aria-expanded={showRules}
                  aria-controls={rulesPanelId}
                  title={`Условия получения ${listing.operator.name}`}
                  onClick={() => {
                    triggerTelegramImpact("light");
                    setShowRules((prev) => !prev);
                  }}
                >
                  <SystemSymbol name="exclamationmark.circle" size={16} />
                </button>
              ) : null}
            </div>
            <span>{subtitle}</span>
          </div>
          <span className="sm-listing-price">
            <strong>{formatKzt(isBundle ? listing.bundle_price_kzt! : listing.price_per_gb_kzt)}</strong>
            <span>{isBundle ? "за пакет" : "за 1 ГБ"}</span>
          </span>
        </div>

        <div className="sm-listing-footer">
          <ListingAuthor owner={listing.owner} />
          <span className="sm-listing-detail sm-family-expandable-footer-right">
            {validity ? <span>{validity}</span> : null}
            <SystemSymbol
              name="chevron.down"
              size={14}
              className="my-expandable-card-chevron"
            />
          </span>
        </div>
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
            data-testid={expanded ? "gigabytes-detail-card" : undefined}
          >
            {hasConditions ? (
              <div
                ref={rulesFoldRef}
                id={rulesPanelId}
                className="my-expandable-rules-fold"
                data-open={showRules || undefined}
                aria-hidden={!showRules}
                inert={!showRules}
              >
                <div className="my-expandable-card-clip">
                  <div className="my-expandable-rules-text">
                    <strong>Условия получения {listing.operator.name}</strong>
                    <p>{buyerConditionText}</p>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="my-expandable-facts">
              {isBundle ? (
                <div className="my-expandable-fact-row">
                  <span className="my-expandable-fact-label">Цена за 1 ГБ</span>
                  <span className="my-expandable-fact-value">≈ {formatKzt(listing.price_per_gb_kzt)}</span>
                </div>
              ) : null}

              {listing.operator.validity_days ? (
                <div className="my-expandable-fact-row">
                  <span className="my-expandable-fact-label">Срок действия</span>
                  <span className="my-expandable-fact-value">
                    {formatValidity(listing.operator.validity_days)}
                  </span>
                </div>
              ) : null}

              <div className="my-expandable-fact-row">
                <span className="my-expandable-fact-label">Продавец</span>
                <span className="my-expandable-fact-value">
                  {onOpenProfile ? (
                    <button
                      type="button"
                      className="sm-profile-author-trigger sm-profile-author-trigger--pill"
                      data-testid="listing-author-profile-btn"
                      aria-label={`Открыть профиль ${listing.owner.avatar_name}`}
                      onClick={() => {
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
                    </button>
                  ) : (
                    <span>{listing.owner.avatar_name}</span>
                  )}
                </span>
              </div>
            </div>

            {listing.description ? (
              <p className="my-expandable-comment">{listing.description}</p>
            ) : null}

            <div className="my-expandable-actions gb-expandable-buy">
              {isBundle ? (
                <div className="my-expandable-fact-row">
                  <span className="my-expandable-fact-label">Объём</span>
                  <span className="my-expandable-fact-value" data-testid="gb-detail-max">
                    Пакет {listing.max_gb} ГБ · целиком
                  </span>
                </div>
              ) : (
                <div className="gb-expandable-amount-row">
                  <div className="gb-expandable-amount-copy">
                    <label htmlFor={amountInputId}>Количество ГБ</label>
                    <small
                      className="gb-expandable-amount-limit"
                      data-testid="gb-detail-max"
                      data-invalid={isAmountBelowMin || isAmountAboveMax || undefined}
                    >
                      {maximumAmount
                        ? `от ${minimumAmount} до ${maximumAmount} ГБ`
                        : `от ${minimumAmount} ГБ`}
                    </small>
                  </div>
                  <div className="gb-expandable-stepper">
                    <button
                      type="button"
                      className="gb-expandable-stepper-btn"
                      data-testid="gb-amount-decrease"
                      aria-label="Уменьшить количество ГБ"
                      disabled={numericAmount <= minimumAmount}
                      onClick={() => {
                        triggerTelegramImpact("light");
                        const base = selectedAmount === "" ? minimumAmount : numericAmount;
                        const clamped =
                          maximumAmount !== null ? Math.min(maximumAmount, base - 1) : base - 1;
                        setAmountGb(String(Math.max(minimumAmount, clamped)));
                      }}
                    >
                      <SystemSymbol name="minus" size={15} />
                    </button>
                    <input
                      id={amountInputId}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label="Количество ГБ"
                      value={selectedAmount}
                      onKeyDown={(event) => {
                        if (event.key.length === 1 && !/\d/.test(event.key)) {
                          event.preventDefault();
                        }
                      }}
                      onChange={(event) => {
                        const integerValue = event.target.value.match(/^\d*/)?.[0] ?? "";
                        setAmountGb(integerValue);
                      }}
                    />
                    <button
                      type="button"
                      className="gb-expandable-stepper-btn"
                      data-testid="gb-amount-increase"
                      aria-label="Увеличить количество ГБ"
                      disabled={maximumAmount !== null && numericAmount >= maximumAmount}
                      onClick={() => {
                        triggerTelegramImpact("light");
                        const next =
                          selectedAmount === "" ? minimumAmount : Math.max(minimumAmount, numericAmount + 1);
                        const clamped =
                          maximumAmount !== null ? Math.min(maximumAmount, next) : next;
                        setAmountGb(String(clamped));
                      }}
                    >
                      <SystemSymbol name="plus" size={15} />
                    </button>
                  </div>
                </div>
              )}

              <div className="gb-expandable-total-row">
                <span className="gb-expandable-total-label">Итого</span>
                <span className="gb-expandable-total-value" data-testid="gb-total-price">
                  {formatKzt(totalPrice)}
                </span>
              </div>

              <div className="my-expandable-actions-row">
                <button
                  type="button"
                  className="my-expandable-pill-btn"
                  data-testid="marketplace-submit-request"
                  disabled={
                    busy !== null ||
                    listing.status !== "active" ||
                    (isBundle ? !listing.max_gb : isAmountInvalid)
                  }
                  onClick={() => {
                    triggerTelegramImpact("medium");
                    void onBuy(listing.id, selectedAmount);
                  }}
                >
                  <SystemSymbol name="paperplane" size={15} />
                  <span>Отправить заявку</span>
                </button>
              </div>
              <small className="sm-expandable-helper">
                Сначала оплата продавцу, затем перевод ГБ
              </small>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
