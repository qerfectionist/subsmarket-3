import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { ListingMetaFacts } from "./ListingMetaFacts";
import { periodTitle } from "./accountPlans";
import { formatDate } from "../../format";
import { triggerTelegramImpact } from "../../telegram";
import type { AccountListing } from "../../types";

const formatKzt = (value: number) => `${new Intl.NumberFormat("ru-RU").format(value)} ₸`;

export function AccountsListingDetails({
  listing,
  loading,
  busy,
  onRequest,
  onEdit,
  onRenew,
  onArchive,
  onOpenProfile
}: {
  listing: AccountListing | null;
  loading: boolean;
  busy: string | null;
  onRequest: (id: string) => void;
  onEdit: (listing: AccountListing) => void;
  onRenew: (id: string) => void;
  onArchive: (id: string) => void;
  onOpenProfile?: (publicName: string) => void;
}) {
  if (loading || !listing) {
    return (
      <div className="gb-empty sm-market-empty">
        <SystemSymbol name="clock" size={28} />
        <h3>Открываем объявление...</h3>
      </div>
    );
  }

  const deliveryFull = listing.is_owner
    ? listing.delivery === "ready_account"
      ? "Готовый аккаунт"
      : "На действующий аккаунт"
    : listing.delivery === "ready_account"
      ? "Готовый аккаунт с подпиской"
      : "Подписку оформят на ваш аккаунт";

  const heroTitle =
    listing.plan_name?.trim() ||
    listing.title.split(" · ")[0]?.trim() ||
    listing.service.name;

  const periodLabel = listing.period_months ? periodTitle(listing.period_months) : null;
  const priceUnit =
    listing.period_months === 12
      ? "за 1 год"
      : listing.period_months
        ? `за ${listing.period_months} мес.`
        : "разово";

  return (
    <section className="gb-stack account-detail-view">
      {/* 1. Main Inset Grouped Detail Card (Stageshow & Apple HIG Standard) */}
      <article
        className="gb-detail-card family-sub-card account-detail-hero-card"
        data-testid="account-detail-card"
      >
        {/* Hero: Logo, Titles, and Price */}
        <div className="family-sub-hero account-detail-hero">
          <ServiceLogo
            serviceSlug={listing.service.slug}
            serviceName={listing.service.name}
            size={44}
          />
          <div className="family-sub-hero-titles">
            <h2 title={listing.title}>{heroTitle}</h2>
            <span className="family-sub-hero-subtitle">Подписка</span>
          </div>
          <div className="family-sub-hero-price">
            <strong>{formatKzt(listing.price_kzt)}</strong>
            <span>{priceUnit}</span>
          </div>
        </div>

        {/* Inset Grouped Facts */}
        <div className="family-sub-facts account-detail-facts">
          {/* Row 1: Способ выдачи */}
          {listing.delivery ? (
            <div className="family-sub-fact-row">
              <span className="family-fact-label">Формат</span>
              <div className="family-fact-value">
                <SystemSymbol
                  name={listing.delivery === "ready_account" ? "key" : "person.crop.circle"}
                  size={15}
                />
                <span data-testid="account-detail-delivery">{deliveryFull}</span>
              </div>
            </div>
          ) : null}

          {/* Row 2: Срок действия */}
          {periodLabel ? (
            <div className="family-sub-fact-row">
              <span className="family-fact-label">Срок действия</span>
              <span className="family-fact-value">{periodLabel}</span>
            </div>
          ) : null}

          {/* Row 3: Объявление до (только владельцу) */}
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

      {/* 2. Optional Seller Description */}
      {listing.description ? (
        <div className="account-detail-note-card">
          <div className="account-detail-note-head">
            <SystemSymbol name="message" size={14} />
            <span>Комментарий продавца</span>
          </div>
          <p className="account-detail-note-text">{listing.description}</p>
        </div>
      ) : null}

      {/* 3. Buyer CTA or Owner Actions */}
      {!listing.is_owner ? (
        <div className="gb-buy-box account-buyer-box">
          <button
            className="gb-primary-button account-buyer-cta"
            data-testid="account-submit-request"
            disabled={busy !== null || listing.status !== "active"}
            onClick={() => onRequest(listing.id)}
            type="button"
          >
            <SystemSymbol name="paperplane" size={16} />
            <span>Связаться с продавцом</span>
          </button>
          <div className="account-buyer-safety">
            <SystemSymbol name="checkmark.shield" size={15} />
            <p>
              Связь напрямую в Telegram. SubsMarket не удерживает комиссии и не хранит пароли.
            </p>
          </div>
        </div>
      ) : (
        <div className="account-owner-card">
          {listing.can_renew ? (
            <button
              className="account-owner-btn listing-owner-renew-btn"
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
