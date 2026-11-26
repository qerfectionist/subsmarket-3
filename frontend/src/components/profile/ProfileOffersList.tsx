import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { ProductScopeSwitch } from "../layout";
import { ExpandablePublicFamilyCard } from "../families/ExpandablePublicFamilyCard";
import { MyProductScopePager, type MyProductScope } from "../families/MyProductScopePager";
import { useToast } from "../ui";
import { familyTitle, formatAccountTitle, formatError } from "../../format";
import { useRateProfile } from "../../hooks/useApi";
import { useFeedSnap } from "../../hooks/useFeedSnap";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import type { PublicProfile } from "../../types";

function SlotDots({ total, free }: { total: number; free: number }) {
  const safeTotal = Math.max(0, total);
  const safeFree = Math.min(safeTotal, Math.max(0, free));
  const capacityLabel = `Свободно ${safeFree} из ${safeTotal} мест`;
  return (
    <span className="sm-capacity" role="img" aria-label={capacityLabel} title={capacityLabel}>
      {safeTotal > 8 ? (
        <small>{safeFree}/{safeTotal}</small>
      ) : (
        Array.from({ length: safeTotal }, (_, index) => {
          const isFree = index >= safeTotal - safeFree;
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
  );
}

function InteractiveStar({
  filled,
  onClick,
  disabled,
  label
}: {
  filled: boolean;
  onClick: () => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      className={`sm-profile-rate-star${filled ? " is-filled" : ""}`}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M11.05 2.93c.39-.79 1.51-.79 1.9 0l2.22 4.5c.15.31.45.53.79.58l4.97.72c.87.13 1.22 1.2.59 1.81l-3.6 3.5c-.25.24-.36.59-.3.93l.85 4.95c.15.87-.76 1.53-1.54 1.12l-4.44-2.34a1.06 1.06 0 0 0-.99 0l-4.44 2.34c-.78.41-1.69-.25-1.54-1.12l.85-4.95a1.06 1.06 0 0 0-.3-.93l-3.6-3.5c-.63-.61-.28-1.68.59-1.81l4.97-.72c.34-.05.64-.27.79-.58l2.23-4.5Z" />
      </svg>
    </button>
  );
}

function ProfileOfferCard({
  title,
  subtitle,
  price,
  unit,
  serviceSlug,
  serviceName,
  familyType,
  footerLeft,
  footerRight,
  onClick
}: {
  title: string;
  subtitle: string;
  price: number;
  unit: string;
  serviceSlug: string;
  serviceName: string;
  familyType?: "subscription" | "tariff";
  footerLeft: string;
  footerRight?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="sm-listing"
      data-testid="profile-offer-row"
      onClick={() => {
        triggerTelegramImpact("light");
        onClick();
      }}
    >
      <span className="sm-listing-main">
        <ServiceLogo
          serviceSlug={serviceSlug}
          serviceName={serviceName}
          familyType={familyType}
          size={40}
        />
        <span className="sm-listing-copy">
          <strong title={title}>{title}</strong>
          <span>{subtitle}</span>
        </span>
        <span className="sm-listing-price">
          <strong>{price.toLocaleString("ru-KZ")} ₸</strong>
          <span>{unit}</span>
        </span>
      </span>
      <span className="sm-listing-footer">
        <span className="sm-profile-listing-kind">{footerLeft}</span>
        {footerRight ? <span className="sm-listing-detail">{footerRight}</span> : null}
      </span>
    </button>
  );
}

function formatValidityDays(days: number): string {
  const mod10 = days % 10;
  const mod100 = days % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "день"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "дня"
        : "дней";
  return `Действует ${days} ${word}`;
}

function ProfileCategoryFeedPane({
  isActive,
  itemCount,
  expandedItemKey,
  emptyText,
  isHeaderCollapsed,
  onCollapseHeader,
  onExpandHeader,
  children
}: {
  isActive: boolean;
  itemCount: number;
  expandedItemKey?: string | null;
  emptyText: string;
  isHeaderCollapsed: boolean;
  onCollapseHeader: () => void;
  onExpandHeader: () => void;
  children: ReactNode;
}) {
  const touchYRef = useRef<number | null>(null);
  const touchXRef = useRef<number | null>(null);

  const feedSnap = useFeedSnap({
    enabled: isActive && itemCount > 0,
    itemCount,
    tailCardTarget: "second",
    cardSelector: ".sm-listing"
  });

  useEffect(() => {
    const node = feedSnap.containerRef.current;
    if (!node) return;
    if (!isHeaderCollapsed) {
      node.scrollTop = 0;
      return;
    }
    feedSnap.updatePadding();
    const timer = window.setTimeout(() => {
      feedSnap.updatePadding();
      if (node.scrollTop > 2) feedSnap.snapToNearestCard();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [feedSnap, isHeaderCollapsed, itemCount]);

  useEffect(() => {
    if (!expandedItemKey) return;
    const timer = window.setTimeout(() => {
      feedSnap.updatePadding();
    }, 420);
    return () => window.clearTimeout(timer);
  }, [expandedItemKey, feedSnap]);

  return (
    <div className="my-feed-wrap sm-profile-feed-wrap">
      <div
        ref={feedSnap.containerRef}
        className={`my-feed-scroll sm-profile-feed-scroll${!isHeaderCollapsed ? " is-locked" : ""}`}
        data-testid={isActive && itemCount > 0 ? "profile-offers-list" : undefined}
        {...feedSnap.scrollHandlers}
        onScroll={(event) => {
          feedSnap.scrollHandlers.onScroll?.();
          if (event.currentTarget.scrollTop > 6 && !isHeaderCollapsed) {
            onCollapseHeader();
          }
        }}
        onTouchStart={(event) => {
          touchYRef.current = event.touches[0].clientY;
          touchXRef.current = event.touches[0].clientX;
          feedSnap.scrollHandlers.onTouchStart?.();
        }}
        onTouchMove={(event) => {
          if (touchYRef.current === null || touchXRef.current === null) return;
          const dy = event.touches[0].clientY - touchYRef.current;
          const dx = event.touches[0].clientX - touchXRef.current;
          if (Math.abs(dy) <= Math.abs(dx) * 1.1) return;
          if (dy < -14 && !isHeaderCollapsed) {
            onCollapseHeader();
            return;
          }
          const top = event.currentTarget.scrollTop;
          if (dy > 18 && top <= 2 && isHeaderCollapsed) {
            onExpandHeader();
          }
        }}
        onTouchEnd={() => {
          touchYRef.current = null;
          touchXRef.current = null;
          feedSnap.scrollHandlers.onTouchEnd?.();
        }}
        onTouchCancel={() => {
          touchYRef.current = null;
          touchXRef.current = null;
          feedSnap.scrollHandlers.onTouchCancel?.();
        }}
        onWheel={(event) => {
          feedSnap.scrollHandlers.onWheel?.();
          if (event.deltaY > 10 && !isHeaderCollapsed) {
            onCollapseHeader();
          } else if (event.deltaY < -10 && event.currentTarget.scrollTop <= 2 && isHeaderCollapsed) {
            onExpandHeader();
          }
        }}
      >
        {itemCount === 0 ? (
          <div className="sm-profile-empty-offers">
            <SystemSymbol name="square.grid.2x2" size={18} />
            <span>{emptyText}</span>
          </div>
        ) : (
          <div className="sm-market-family-list">{children}</div>
        )}
      </div>
    </div>
  );
}

export function ProfileOffersList({
  profile,
  allowInlineFamilyExpand = false,
  isHeaderCollapsed,
  onCollapseHeader,
  onExpandHeader,
  onOpenFamily,
  onOpenGigabytes,
  onOpenAccount
}: {
  profile: PublicProfile;
  allowInlineFamilyExpand?: boolean;
  isHeaderCollapsed: boolean;
  onCollapseHeader: () => void;
  onExpandHeader: () => void;
  onOpenFamily: (id: string) => void;
  onOpenGigabytes: (id: string) => void;
  onOpenAccount: (id: string) => void;
}) {
  const { toast } = useToast();
  const rateMutation = useRateProfile();
  const [ratingDealKey, setRatingDealKey] = useState<string | null>(null);
  const [expandedFamilyId, setExpandedFamilyId] = useState<string | null>(null);

  const defaultScope = useMemo<MyProductScope>(() => {
    if (profile.family_offers.length > 0) return "families";
    if (profile.account_offers.length > 0) return "accounts";
    if (profile.gigabytes_offers.length > 0) return "gigabytes";
    return "families";
  }, [
    profile.family_offers.length,
    profile.account_offers.length,
    profile.gigabytes_offers.length
  ]);

  const [selectedScope, setSelectedScope] = useState<MyProductScope | null>(null);
  useEffect(() => {
    setSelectedScope(null);
    setExpandedFamilyId(null);
  }, [profile.public_name]);

  useEffect(() => {
    if (!allowInlineFamilyExpand) {
      setExpandedFamilyId(null);
    }
  }, [allowInlineFamilyExpand]);

  const activeScope = selectedScope ?? defaultScope;
  const scopeSwitchRef = useRef<HTMLDivElement | null>(null);

  const handleScopePositionChange = useCallback((position: number, isDragging: boolean) => {
    const node = scopeSwitchRef.current;
    if (!node) return;
    node.style.setProperty("--scope-position", String(position));
    if (isDragging) node.dataset.scopeDragging = "true";
    else delete node.dataset.scopeDragging;
  }, []);

  const totalOffers =
    profile.family_offers.length +
    profile.account_offers.length +
    profile.gigabytes_offers.length;

  async function handleRate(
    dealKind: PublicProfile["rateable_deals"][number]["deal_kind"],
    dealId: string,
    score: number
  ) {
    const key = `${dealKind}:${dealId}`;
    if (ratingDealKey) return;
    triggerTelegramSelection();
    setRatingDealKey(key);
    try {
      await rateMutation.mutateAsync({
        publicName: profile.public_name,
        body: { deal_kind: dealKind, deal_id: dealId, score }
      });
      triggerTelegramImpact("light");
      toast.success({ title: "Оценка сохранена" });
    } catch (err) {
      toast.error({ title: formatError(err) });
    } finally {
      setRatingDealKey(null);
    }
  }

  return (
    <section className="sm-profile-offers-deck" aria-label="Предложения автора">
      {!profile.is_self && profile.rateable_deals.length > 0 ? (
        <div className="sm-profile-rate-list">
          {profile.rateable_deals.map((deal) => {
            const key = `${deal.deal_kind}:${deal.deal_id}`;
            const busy = ratingDealKey === key;
            return (
              <div className="sm-profile-rate-card" key={key} data-testid="profile-rate-row">
                <div className="sm-listing-main">
                  <ServiceLogo
                    serviceSlug={deal.service_slug}
                    serviceName={deal.title}
                    familyType={deal.family_type === "tariff" ? "tariff" : "subscription"}
                    size={40}
                  />
                  <div className="sm-listing-copy">
                    <strong>{deal.title}</strong>
                    <span>
                      {deal.my_score
                        ? `Ваша оценка: ${deal.my_score} из 5`
                        : "Оцените завершённую сделку"}
                    </span>
                  </div>
                </div>
                <div className="sm-listing-footer">
                  <span className="sm-profile-listing-kind">Оценка сделки</span>
                  <div
                    className="sm-profile-rate-stars"
                    role="group"
                    aria-label={`Оценка ${deal.title}`}
                  >
                    {[1, 2, 3, 4, 5].map((value) => (
                      <InteractiveStar
                        key={value}
                        filled={(deal.my_score ?? 0) >= value}
                        disabled={busy}
                        label={`Поставить ${value}`}
                        onClick={() => void handleRate(deal.deal_kind, deal.deal_id, value)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {totalOffers === 0 ? (
        <div className="sm-profile-empty-offers">
          <SystemSymbol name="square.grid.2x2" size={18} />
          <span>Сейчас нет открытых предложений</span>
        </div>
      ) : (
        <>
          <div className="sm-profile-scope-bar">
            <ProductScopeSwitch
              ref={scopeSwitchRef}
              value={activeScope}
              familiesLabel="Подписки"
              imperativePosition
              badges={{
                families: profile.family_offers.length,
                accounts: profile.account_offers.length,
                gigabytes: profile.gigabytes_offers.length
              }}
              onChange={(scope) => setSelectedScope(scope)}
            />
          </div>

          <MyProductScopePager
            value={activeScope}
            onChange={(scope) => setSelectedScope(scope)}
            onDragPositionChange={handleScopePositionChange}
            ariaLabel="Категории предложений автора"
            renderPane={(scope) => {
              if (scope === "accounts") {
                return (
                  <ProfileCategoryFeedPane
                    isActive={activeScope === "accounts"}
                    itemCount={profile.account_offers.length}
                    emptyText="Нет открытых аккаунтов"
                    isHeaderCollapsed={isHeaderCollapsed}
                    onCollapseHeader={onCollapseHeader}
                    onExpandHeader={onExpandHeader}
                  >
                    {profile.account_offers.map((offer) => {
                      const title = formatAccountTitle(offer.service_name, offer.title);
                      const deliveryLabel =
                        offer.delivery === "own_account"
                          ? "На свой аккаунт"
                          : offer.delivery === "ready_account"
                            ? "Готовый аккаунт"
                            : "Доступ к аккаунту";
                      const unit =
                        offer.period_months === 12
                          ? "за год"
                          : offer.period_months
                            ? `за ${offer.period_months} мес.`
                            : "разово";
                      return (
                        <ProfileOfferCard
                          key={`acc-${offer.id}`}
                          title={title}
                          subtitle="Подписка"
                          price={offer.price_kzt}
                          unit={unit}
                          serviceSlug={offer.service_slug}
                          serviceName={offer.service_name}
                          footerLeft="Аккаунт"
                          footerRight={deliveryLabel}
                          onClick={() => onOpenAccount(offer.id)}
                        />
                      );
                    })}
                  </ProfileCategoryFeedPane>
                );
              }
              if (scope === "gigabytes") {
                return (
                  <ProfileCategoryFeedPane
                    isActive={activeScope === "gigabytes"}
                    itemCount={profile.gigabytes_offers.length}
                    emptyText="Нет предложений гигабайтов"
                    isHeaderCollapsed={isHeaderCollapsed}
                    onCollapseHeader={onCollapseHeader}
                    onExpandHeader={onExpandHeader}
                  >
                    {profile.gigabytes_offers.map((offer) => {
                      const isBundle = offer.sale_mode === "bundle" && Boolean(offer.bundle_price_kzt);
                      const price = isBundle ? offer.bundle_price_kzt! : offer.price_per_gb_kzt;
                      const subtitle = offer.max_gb
                        ? isBundle
                          ? `${offer.max_gb} ГБ`
                          : `до ${offer.max_gb} ГБ`
                        : "Гигабайты";
                      return (
                        <ProfileOfferCard
                          key={`gb-${offer.id}`}
                          title={offer.operator_name}
                          subtitle={subtitle}
                          price={price}
                          unit={isBundle ? "за пакет" : "за 1 ГБ"}
                          serviceSlug={`${offer.operator_slug}-family-tariff`}
                          serviceName={offer.operator_name}
                          familyType="tariff"
                          footerLeft={isBundle ? "Пакет ГБ" : "Передача ГБ"}
                          footerRight={
                            offer.validity_days ? formatValidityDays(offer.validity_days) : undefined
                          }
                          onClick={() => onOpenGigabytes(offer.id)}
                        />
                      );
                    })}
                  </ProfileCategoryFeedPane>
                );
              }
              return (
                <ProfileCategoryFeedPane
                  isActive={activeScope === "families"}
                  itemCount={profile.family_offers.length}
                  expandedItemKey={expandedFamilyId}
                  emptyText="Нет открытых семей и тарифов"
                  isHeaderCollapsed={isHeaderCollapsed}
                  onCollapseHeader={onCollapseHeader}
                  onExpandHeader={onExpandHeader}
                >
                  {profile.family_offers.map((offer) => {
                    const title =
                      offer.family_type === "tariff"
                        ? offer.plan_name || offer.service_variant || offer.service_name
                        : familyTitle(offer);
                    const subtitle =
                      offer.family_type === "tariff" ? "Семейный тариф" : "Семейная подписка";
                    const unit = offer.period === "yearly" ? "в год" : "в месяц";
                    const placesWord =
                      offer.free_slots === 1 ? "место" : offer.free_slots <= 4 ? "места" : "мест";
                    if (allowInlineFamilyExpand) {
                      const isExpanded = expandedFamilyId === offer.id;
                      return (
                        <ExpandablePublicFamilyCard
                          key={`family-${offer.id}`}
                          profileOffer={offer}
                          owner={{ avatar_name: profile.public_name }}
                          expanded={isExpanded}
                          footerLeft={
                            <span className="sm-profile-listing-kind">
                              Свободно {offer.free_slots} {placesWord}
                            </span>
                          }
                          footerRight={<SlotDots total={offer.max_members} free={offer.free_slots} />}
                          testId="profile-offer-row"
                          onToggle={() => {
                            const nextId = isExpanded ? null : offer.id;
                            if (nextId && !isHeaderCollapsed) {
                              onCollapseHeader();
                            }
                            setExpandedFamilyId(nextId);
                          }}
                          onOpenFullFamily={onOpenFamily}
                        />
                      );
                    }
                    return (
                      <ProfileOfferCard
                        key={`family-${offer.id}`}
                        title={title}
                        subtitle={subtitle}
                        price={offer.member_share_kzt}
                        unit={unit}
                        serviceSlug={offer.service_slug}
                        serviceName={offer.service_name}
                        familyType={offer.family_type === "tariff" ? "tariff" : "subscription"}
                        footerLeft={`Свободно ${offer.free_slots} ${placesWord}`}
                        footerRight={<SlotDots total={offer.max_members} free={offer.free_slots} />}
                        onClick={() => onOpenFamily(offer.id)}
                      />
                    );
                  })}
                </ProfileCategoryFeedPane>
              );
            }}
          />
        </>
      )}
    </section>
  );
}
