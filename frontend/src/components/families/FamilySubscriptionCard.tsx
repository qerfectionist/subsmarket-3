import { useState, useEffect, useId, useRef } from "react";
import { AnchoredTooltip } from "../AnchoredTooltip";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { CapacityDots } from "../ui";
import { familyTitle, formatDate } from "../../format";
import { triggerTelegramImpact } from "../../telegram";
import type { Family, FamilyChat, FamilyInvite } from "../../types";
import { FamilyChatButton } from "./FamilyChatPanel";

interface FamilySubscriptionCardProps {
  family: Family;
  invite: FamilyInvite | null;
  /** The server sends the link only to the owner and added members. */
  chat?: FamilyChat | null;
  isOwner: boolean;
  showSlotsRow?: boolean;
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
  chat = null,
  isOwner,
  showSlotsRow = true,
  ownerUsername,
  rules = [],
  onUpdateVisibility,
  onOpenOwnerChat,
  onOpenProfile
}: FamilySubscriptionCardProps) {
  const capacity = Math.max(0, family.max_members);
  const free = Math.min(capacity, Math.max(0, family.free_slots));

  const unit = family.period === "yearly" ? "в год" : "в месяц";
  const kind = family.family_type === "tariff" ? "Семейный тариф" : "Семейная подписка";
  const isClosingOrClosed = family.status === "closing" || family.status === "closed";
  const closesDateIso = (family.closes_at ?? family.next_payment_date ?? "").slice(0, 10);
  const closesDateFormatted = closesDateIso ? formatDate(closesDateIso) : "";

  // Оптимистичное локальное состояние для мгновенного (0ms) сдвига плашки
  const [optimisticVisible, setOptimisticVisible] = useState<boolean | null>(null);
  const [rulesAnchorRect, setRulesAnchorRect] = useState<DOMRect | null>(null);
  const rulesTriggerRef = useRef<HTMLButtonElement | null>(null);
  const rulesPanelId = useId();
  const rulesOpen = rulesAnchorRect !== null;

  useEffect(() => {
    setOptimisticVisible(null);
  }, [family.is_search_visible]);

  useEffect(() => {
    setRulesAnchorRect(null);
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
                ref={rulesTriggerRef}
                type="button"
                className={`family-card-rules-trigger${rulesOpen ? " is-active" : ""}`}
                data-testid="family-rules-toggle"
                aria-label="Правила сервиса"
                aria-expanded={rulesOpen}
                aria-controls={rulesPanelId}
                title="Правила сервиса"
                onClick={(e) => {
                  triggerTelegramImpact("light");
                  const rect = e.currentTarget.getBoundingClientRect();
                  setRulesAnchorRect((prev) => (prev ? null : rect));
                }}
              >
                <SystemSymbol name="exclamationmark.circle" size={16} />
              </button>
            ) : null}
          </div>
          <div className="family-sub-hero-subtitle-row">
            <span className="family-sub-hero-subtitle">{kind}</span>
            {!isClosingOrClosed && family.payment_verified ? (
              <span className="family-badge family-badge--verified" title="Чек оплаты проверен администратором">
                ✓ Оплата подтверждена
              </span>
            ) : null}
            {!isClosingOrClosed && family.status === "pending_review" ? (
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
        <AnchoredTooltip
          anchorRect={rulesAnchorRect}
          anchorContainerRef={rulesTriggerRef}
          id={rulesPanelId}
          testId="join-request-rules"
          maxWidth={268}
          onClose={() => setRulesAnchorRect(null)}
        >
          <strong className="sm-badge-tooltip-title">Правила сервиса</strong>
          <ul className="sm-badge-tooltip-list">
            {rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </AnchoredTooltip>
      ) : null}

      <div className="family-sub-divider" />

      {/* 2. Inset Grouped Facts List (Variant 4 — streamlined 3-row inset) */}
      <div className="family-sub-facts">
        {/* Free slots only when roster strip isn't shown directly below, or when locked */}
        {(showSlotsRow || isClosingOrClosed) && (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Свободные места</span>
            <div className="family-fact-value">
              {isClosingOrClosed ? (
                <span className="family-fact-locked-text">Набор закрыт</span>
              ) : (
                <>
                  <CapacityDots total={capacity} free={free} />
                  <span className="family-fact-capacity-text">{free} из {capacity}</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Single unified billing / expiry row (zero parentheses) */}
        {isClosingOrClosed && closesDateFormatted ? (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Доступ работает до</span>
            <span className="family-fact-value">{closesDateFormatted}</span>
          </div>
        ) : !isClosingOrClosed && family.period === "yearly" ? (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Оплачено до</span>
            <span className="family-fact-value">
              {formatDate(family.next_payment_date)}
            </span>
          </div>
        ) : !isClosingOrClosed ? (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">
              {family.next_payment_date
                ? `Списание ${family.payment_day}-го числа`
                : "Оплата тарифа"}
            </span>
            <span className="family-fact-value">
              {family.next_payment_date
                ? formatDate(family.next_payment_date)
                : `Каждого ${family.payment_day}-го числа`}
            </span>
          </div>
        ) : null}

        {/* Total price */}
        <div className="family-sub-fact-row">
          <span className="family-fact-label">Общая стоимость</span>
          <span className="family-fact-value">
            {family.total_price_kzt.toLocaleString("ru-KZ")} ₸ {unit}
          </span>
        </div>

        {/* Market visibility toggle (owner only) */}
        {isOwner && (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">В Маркете</span>
            <div className="family-fact-value">
              {isClosingOrClosed ? (
                <span className="family-fact-locked-text">
                  <SystemSymbol name="lock" size={13} />
                  <span>Скрыта</span>
                </span>
              ) : (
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
              )}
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

        {chat?.invite_url ? (
          <div className="family-sub-fact-row">
            <span className="family-fact-label">Чат семьи</span>
            <div className="family-fact-value">
              <FamilyChatButton chat={chat} />
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}
