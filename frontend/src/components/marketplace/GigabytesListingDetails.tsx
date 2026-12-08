import { useEffect, useState } from "react";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { ListingMetaFacts } from "./ListingMetaFacts";
import { formatDate } from "../../format";
import { triggerTelegramImpact } from "../../telegram";
import type { MarketplaceListing } from "../../types";

const MINIMUM_GB_ORDER = 1;

const BUYER_OPERATOR_NOTES: Record<string, string> = {
  activ: "Перевод приходит только на номера activ и Kcell — до 20 ГБ за раз.",
  tele2: "Перевод работает только на номера Tele2 — до 50 ГБ в месяц на один номер. Продлить полученные ГБ на 7 дней у оператора — 290 ₸.",
  beeline: "Перевод приходит через приложение Janymda. Услуга оператора действует до 10.12.2026."
};

function formatKzt(value: number) {
  return `${value.toLocaleString("ru-KZ")} ₸`;
}

export function GigabytesListingDetails({
  listing,
  loading,
  busy,
  conditionsOpen = false,
  onCloseConditions,
  onBuy,
  onEdit,
  onRenew,
  onArchive,
  onOpenProfile
}: {
  listing: MarketplaceListing | null;
  loading: boolean;
  busy: string | null;
  conditionsOpen?: boolean;
  onCloseConditions?: () => void;
  onBuy: (id: string, amountGb: string) => Promise<void>;
  onEdit: (listing: MarketplaceListing) => void;
  onRenew: (id: string) => void;
  onArchive: (id: string) => void;
  onOpenProfile?: (publicName: string) => void;
}) {
  const [amountGb, setAmountGb] = useState("5");
  useEffect(() => {
    if (!listing) return;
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
  }, [listing?.id, listing?.max_gb, listing?.sale_mode]);

  if (loading || !listing) {
    return (
      <div className="gb-empty sm-market-empty">
        <SystemSymbol name="clock" size={28} />
        <h3>Открываем объявление...</h3>
      </div>
    );
  }

  const isBundle = listing.sale_mode === "bundle" && Boolean(listing.bundle_price_kzt);
  const minimumAmount = Math.max(
    MINIMUM_GB_ORDER,
    Math.ceil(Number(listing.operator.min_lot_gb ?? 0))
  );
  const limits = [listing.max_gb, listing.operator.max_lot_gb]
    .filter((value) => value !== null && value !== undefined)
    .map(Number);
  const maximumAmount = limits.length > 0 ? Math.min(...limits) : null;
  const presets = [3, 5, 10].filter(
    (amount) => amount >= minimumAmount && (maximumAmount === null || amount <= maximumAmount)
  );
  const selectedAmount = isBundle && listing.max_gb ? String(listing.max_gb) : amountGb;
  const totalPrice = isBundle && listing.bundle_price_kzt
    ? listing.bundle_price_kzt
    : Math.round(Number(selectedAmount) * listing.price_per_gb_kzt);

  const hasConditions = listing.is_owner
    ? Boolean(listing.operator.conditions || listing.operator.fee_note)
    : Boolean(BUYER_OPERATOR_NOTES[listing.operator.slug] || listing.operator.conditions);

  return (
    <section className="gb-stack gigabytes-detail-view">
      {hasConditions ? (
        <div
          id="gb-detail-conditions-disclosure"
          className={`sm-market-info-disclosure${conditionsOpen ? " is-open" : ""}`}
          aria-hidden={!conditionsOpen}
          inert={!conditionsOpen}
        >
          <div className="sm-market-info-disclosure-content">
            <div className="sm-market-alert-disclosure gb-detail-conditions-alert">
              <div className="sm-market-alert-content">
                <strong>
                  {listing.is_owner ? "Условия перевода" : "Условия получения"} {listing.operator.name}
                </strong>
                {listing.is_owner ? (
                  <>
                    {listing.operator.conditions ? <p>{listing.operator.conditions}</p> : null}
                    {listing.operator.fee_note ? <p>{listing.operator.fee_note}</p> : null}
                  </>
                ) : (
                  <p>{BUYER_OPERATOR_NOTES[listing.operator.slug] ?? listing.operator.conditions}</p>
                )}
              </div>
              {onCloseConditions ? (
                <button
                  type="button"
                  className="sm-market-alert-close"
                  aria-label="Закрыть условия"
                  onClick={() => {
                    triggerTelegramImpact("light");
                    onCloseConditions();
                  }}
                >
                  <SystemSymbol name="xmark" size={14} />
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* 1. Main Inset Grouped Detail Card (Stageshow & Apple HIG Standard) */}
      <article
        className="gb-detail-card family-sub-card gigabytes-detail-hero-card"
        data-testid="gigabytes-detail-card"
      >
        {/* Hero: Logo, Titles, and Price */}
        <div className="family-sub-hero gigabytes-detail-hero">
          <ServiceLogo
            serviceSlug={listing.operator.slug + "-family-tariff"}
            serviceName={listing.operator.name}
            size={44}
          />
          <div className="family-sub-hero-titles">
            <h2>{listing.operator.name}</h2>
            <span className="family-sub-hero-subtitle">
              {isBundle ? `Пакет ${listing.max_gb} ГБ` : "Интернет-трафик"}
            </span>
          </div>
          <div className="family-sub-hero-price">
            <strong>{formatKzt(isBundle ? listing.bundle_price_kzt! : listing.price_per_gb_kzt)}</strong>
            <span>{isBundle ? `за ${listing.max_gb} ГБ` : "за 1 ГБ"}</span>
          </div>
        </div>

        {/* Inset Grouped Facts */}
        <div className="family-sub-facts gigabytes-detail-facts">
          {isBundle ? (
            <div className="family-sub-fact-row">
              <span className="family-fact-label">Цена за 1 ГБ</span>
              <span className="family-fact-value">≈ {formatKzt(listing.price_per_gb_kzt)}</span>
            </div>
          ) : null}
          {/* Row 1: Срок действия переданных ГБ */}
          {listing.operator.validity_days ? (
            <div className="family-sub-fact-row">
              <span className="family-fact-label">Срок действия</span>
              <span className="family-fact-value">
                {listing.operator.validity_days} дней
              </span>
            </div>
          ) : null}

          {/* Row 2: Объявление до (только владельцу) */}
          {listing.is_owner ? (
            <div className="family-sub-fact-row">
              <span className="family-fact-label">Объявление до</span>
              <span className="family-fact-value">{formatDate(listing.expires_at)}</span>
            </div>
          ) : null}

          <ListingMetaFacts
            isOwner={listing.is_owner}
            status={listing.status}
            viewsCount={listing.views_count}
            owner={listing.owner}
            onOpenProfile={onOpenProfile}
          />
        </div>
      </article>

      {/* 2. Optional Seller Comment */}
      {listing.description ? (
        <div className="gigabytes-detail-note-card">
          <div className="gigabytes-detail-note-head">
            <SystemSymbol name="message" size={14} />
            <span>Комментарий продавца</span>
          </div>
          <p className="gigabytes-detail-note-text">{listing.description}</p>
        </div>
      ) : null}

      {/* 3. Buyer Buy Form or Owner Actions */}
      {!listing.is_owner ? (
        <div className="gb-buy-box gigabytes-buyer-box">
          {isBundle ? (
            <small className="field-helper" data-testid="gb-detail-max">
              Пакет {listing.max_gb} ГБ продаётся целиком
            </small>
          ) : (
            <>
              <label className="ui-field">
                <span>Сколько ГБ</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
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
              </label>

              <div className="gb-amount-presets" aria-label="Быстрый выбор количества">
                {presets.map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    className={selectedAmount === String(amount) ? "active" : ""}
                    onClick={() => setAmountGb(String(amount))}
                  >
                    {amount} ГБ
                  </button>
                ))}
              </div>

              <small className="field-helper" data-testid="gb-detail-max">
                {maximumAmount
                  ? `От ${minimumAmount} до ${maximumAmount} ГБ за раз`
                  : `От ${minimumAmount} ГБ за раз`}
              </small>
            </>
          )}

          <div className="gb-total-price">Итого: {formatKzt(totalPrice)}</div>

          <button
            className="gb-primary-button gigabytes-buyer-cta"
            data-testid="marketplace-submit-request"
            type="button"
            disabled={
              busy !== null ||
              listing.status !== "active" ||
              !selectedAmount ||
              (isBundle
                ? !listing.max_gb
                : Number(selectedAmount) < minimumAmount ||
                  (maximumAmount !== null && Number(selectedAmount) > maximumAmount))
            }
            onClick={() => {
              void onBuy(listing.id, selectedAmount);
            }}
          >
            <SystemSymbol name="paperplane" size={16} />
            <span>Отправить заявку</span>
          </button>
          <div className="gigabytes-buyer-safety">
            <SystemSymbol name="checkmark.shield" size={15} />
            <p>
              Покупатель платит первым. SubsMarket не принимает оплату и не подтверждает перевод ГБ. После принятия заявки продавец и покупатель договариваются в Telegram.
            </p>
          </div>
        </div>
      ) : (
        <div className="gigabytes-owner-card">
          {listing.can_renew ? (
            <button
              className="gigabytes-owner-btn listing-owner-renew-btn"
              type="button"
              disabled={busy !== null}
              onClick={() => onRenew(listing.id)}
            >
              <SystemSymbol name="repeat" size={16} />
              <span>Продлить на 7 дней</span>
            </button>
          ) : null}
          <div className="listing-owner-actions-row">
            <button
              type="button"
              className="listing-owner-edit-btn"
              data-testid="listing-settings-toggle"
              disabled={busy !== null}
              onClick={() => {
                triggerTelegramImpact("light");
                onEdit(listing);
              }}
            >
              <SystemSymbol name="pencil" size={16} />
              <span>Редактировать</span>
            </button>
            <button
              type="button"
              className="listing-owner-delete-btn"
              aria-label="Убрать объявление"
              title="Убрать объявление"
              disabled={busy !== null}
              onClick={() => {
                triggerTelegramImpact("light");
                onArchive(listing.id);
              }}
            >
              <SystemSymbol name="trash" size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
