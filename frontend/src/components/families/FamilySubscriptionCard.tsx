import { useState, useEffect, useId } from "react";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { familyTitle, formatDate } from "../../format";
import { triggerTelegramImpact } from "../../telegram";
import type { Family, FamilyInvite } from "../../types";

interface FamilySubscriptionCardProps {
  family: Family;
  invite: FamilyInvite | null;
  isOwner: boolean;
  ownerUsername: string | null;
  rules?: string[];
  busy: string | null;
  onRotateInvite: (familyId: string) => void;
  onUpdateVisibility: (familyId: string, isVisible: boolean) => void;
  onCopyInvite: (code: string) => void;
  onOpenOwnerChat: () => void;
  onOpenProfile?: (publicName: string) => void;
}

export function FamilySubscriptionCard({
  family,
  isOwner,
  ownerUsername,
  rules = [],
  onUpdateVisibility,
  onOpenOwnerChat,
  onOpenProfile
}: FamilySubscriptionCardProps) {
  const capacity = Math.max(0, family.max_members);
  const free = Math.min(capacity, Math.max(0, family.free_slots));
  const capacityLabel = `Свободно ${free} из ${capacity} мест`;

  const unit = family.period === "yearly" ? "в год" : "в месяц";
  const kind = family.family_type === "tariff" ? "Семейный тариф" : "Семейная подписка";

  // Оптимистичное локальное состояние для мгновенного (0ms) сдвига плашки
  const [optimisticVisible, setOptimisticVisible] = useState<boolean | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const rulesPanelId = useId();

  useEffect(() => {
    setOptimisticVisible(null);
  }, [family.is_search_visible]);

  useEffect(() => {
    setRulesOpen(false);
  }, [family.id]);

  const currentVisible = optimisticVisible !== null ? optimisticVisible : family.is_search_visible;

  const handleToggleVisibility = () => {
    const next = !currentVisible;
    triggerTelegramImpact("light");
    setOptimisticVisible(next);
    onUpdateVisibility(family.id, next);
  };

  return (
    <article className="family-sub-card" data-testid="family-card">
      {/* 1. Hero Block: Logo, Titles, Badges and Price */}
      <div className="family-sub-hero">
        <ServiceLogo
          serviceSlug={family.service_slug}
          serviceName={family.service_name}
          familyType={family.family_type}
          size={44}
        />
        <div className="family-sub-hero-titles">
          <div className="family-sub-hero-title-row">
            <h2 title={familyTitle(family)}>{familyTitle(family)}</h2>
            {rules.length > 0 ? (
              <button
                type="button"
                className={`family-card-rules-trigger${rulesOpen ? " is-active" : ""}`}
                data-testid="family-rules-toggle"
                aria-label="Правила сервиса"
                aria-expanded={rulesOpen}
                aria-controls={rulesPanelId}
                title="Правила сервиса"
                onClick={() => {
                  triggerTelegramImpact("light");
                  setRulesOpen((prev) => !prev);
                }}
              >
                <SystemSymbol name="exclamationmark.circle" size={16} />
              </button>
            ) : null}
          </div>
          <div className="family-sub-hero-subtitle-row">
            <span className="family-sub-hero-subtitle">{kind}</span>
            {family.payment_verified ? (
              <span className="family-badge family-badge--verified" title="Чек оплаты проверен администратором">
                ✓ Оплата подтверждена
              </span>
            ) : null}
            {family.status === "pending_review" ? (
              <span className="family-badge family-badge--pending" title="Чек на проверке у администратора">
                На проверке
              </span>
            ) : null}
          </div>
        </div>
        <div className="family-sub-hero-price">
          <strong>{family.member_share_kzt.toLocaleString("ru-KZ")} ₸</strong>
          <span>{unit}</span>
        </div>
      </div>

      {rules.length > 0 ? (
        <div
          id={rulesPanelId}
          className={`family-card-rules-disclosure${rulesOpen ? " is-open" : ""}`}
          aria-hidden={!rulesOpen}
          inert={!rulesOpen}
        >
          <div className="family-card-rules-disclosure-inner">
            <div className="family-card-rules-box" data-testid="join-request-rules">
              <div className="family-card-rules-head">
                <strong>Правила сервиса</strong>
                <button
                  type="button"
                  className="family-card-rules-close"
                  aria-label="Закрыть правила сервиса"
                  onClick={() => {
                    triggerTelegramImpact("light");
                    setRulesOpen(false);
                  }}
                >
                  <SystemSymbol name="xmark" size={13} />
                </button>
              </div>
              <ul className="family-card-rules-list">
                {rules.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      <div className="family-sub-divider" />

      {/* 2. Inset Grouped Facts List (strictly 3 facts, no redundant invite code) */}
      <div className="family-sub-facts">
        {/* Row 1: Свободные места */}
        <div className="family-sub-fact-row">
          <span className="family-fact-label">Свободные места</span>
          <div className="family-fact-value">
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
            <span className="family-fact-capacity-text">{free} из {capacity}</span>
          </div>
        </div>

        {/* Row 2: Оплата тарифа / Оплачено до */}
        {family.period === "yearly" ? (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Оплачено до</span>
            <span className="family-fact-value">
              {formatDate(family.next_payment_date)}
            </span>
          </div>
        ) : (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Оплата тарифа</span>
            <span className="family-fact-value">
              Каждого {family.payment_day}-го числа
            </span>
          </div>
        )}

        {/* Row 3: Следующее списание (только для ежемесячных) */}
        {family.period !== "yearly" && family.next_payment_date && (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Следующее списание</span>
            <span className="family-fact-value">
              {formatDate(family.next_payment_date)}
            </span>
          </div>
        )}

        {/* Row 3: Общая стоимость тарифа (единообразный формат без слэша) */}
        <div className="family-sub-fact-row">
          <span className="family-fact-label">Общая стоимость</span>
          <span className="family-fact-value">
            {family.total_price_kzt.toLocaleString("ru-KZ")} ₸ {unit}
          </span>
        </div>

        {/* Row 4: Видимость в Маркете (для владельца) — SpaceX Telemetry Segmented с понятными индикаторами состояний */}
        {isOwner && (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Видимость в Маркете</span>
            <div className="family-fact-value">
              <div
                className={`family-visibility-segmented ${currentVisible ? "is-visible" : "is-hidden"}`}
                role="button"
                tabIndex={0}
                data-testid="toggle-family-visibility-button"
                aria-pressed={currentVisible}
                title={currentVisible ? "Скрыть из поиска" : "Показать в поиске"}
                onClick={handleToggleVisibility}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleToggleVisibility();
                  }
                }}
              >
                <span className="family-seg-glider" aria-hidden="true" />
                <span className={`family-seg-item ${!currentVisible ? "is-active" : ""}`}>
                  <svg className="family-seg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                    <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                    <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                    <line x1="2" y1="2" x2="22" y2="22" />
                  </svg>
                  <span>Скрыта</span>
                </span>
                <span className={`family-seg-item ${currentVisible ? "is-active" : ""}`}>
                  <span className="family-seg-live-dot" aria-hidden="true" />
                  <span>В поиске</span>
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Guest & Member View: Organizer row (clickable to inspect profile) */}
        {!isOwner && (ownerUsername || family.owner?.avatar_name) && (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Организатор</span>
            <div className="family-fact-value">
              {onOpenProfile && family.owner?.avatar_name ? (
                <button
                  type="button"
                  className="sm-profile-author-trigger"
                  data-testid="family-owner-profile-btn"
                  onClick={() => onOpenProfile(family.owner.avatar_name)}
                >
                  <UserAvatar
                    name={ownerUsername ? `@${ownerUsername}` : family.owner.avatar_name}
                    photoUrl={ownerUsername ? family.owner.photo_url : null}
                    size={22}
                  />
                  <span>{ownerUsername ? `@${ownerUsername}` : family.owner.avatar_name}</span>
                  <SystemSymbol name="chevron.forward" size={14} className="sm-profile-author-chev" />
                </button>
              ) : ownerUsername ? (
                <span>@{ownerUsername}</span>
              ) : (
                <span>{family.owner?.avatar_name}</span>
              )}
              {ownerUsername ? (
                <button
                  type="button"
                  data-testid="owner-chat-button"
                  onClick={onOpenOwnerChat}
                  className="family-fact-btn-tg"
                >
                  <SystemSymbol name="paperplane" size={14} />
                  <span>Написать</span>
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
