import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnchoredTooltip } from "../AnchoredTooltip";
import { ListingAuthor } from "../ListingAuthor";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { ServiceLogo } from "../branding";
import {
  SquareCatalogCardBody,
  isSquareProOwner
} from "../market/SquareCatalogCard";
import {
  ExpandableBadgesBar,
  FamilyReliableBadge,
  FastReplyBadge,
  RecommendedBadge,
  SquareBadgeStack,
  getDevPreviewSalesCount
} from "../marketplace/SellerTierBadge";
import { CapacityDots, useToast } from "../ui";
import { familyTitle, formatDate, formatError } from "../../format";
import {
  useCancelFamilyRequest,
  useCreateFamilyRequest,
  useFamilyView,
  useUpdateFamilyVisibility
} from "../../hooks/api";
import { CatalogOwnFamilyActions, CatalogOwnFamilyStatusRow } from "./CatalogOwnFamilyControls";
import { queryKeys } from "../../hooks/api/queryKeys";
import { showTelegramConfirm, triggerTelegramImpact } from "../../telegram";
import { smoothCollapseCardScroll } from "../../utils/feedSnapHelpers";
import { scrollElementAboveDock } from "../../utils/scrollIntoViewAboveDock";
import { useOutsideCardDismiss } from "../../hooks/useOutsideCardDismiss";
import { useSquareCardFlip } from "../../hooks/useSquareCardFlip";
import type { Family, ProfileFamilyOffer, PublicOwner } from "../../types";

type OwnerPreview = Pick<PublicOwner, "avatar_name"> & {
  photo_url?: string | null;
  is_trusted_organizer?: boolean;
  rating_avg?: number | null;
  ratings_count?: number;
};

interface NormalizedFamilyCard {
  id: string;
  familyType: "subscription" | "tariff";
  serviceSlug: string;
  serviceName: string;
  title: string;
  subtitle: string;
  unit: string;
  memberShareKzt: number;
  maxMembers: number;
  freeSlots: number;
  owner: OwnerPreview;
  totalPriceKzt?: number;
  paymentDay?: number;
  nextPaymentDate?: string;
  description?: string | null;
}

function normalizeFromFamily(family: Family): NormalizedFamilyCard {
  const title =
    family.family_type === "tariff"
      ? family.plan_name || family.service_variant || family.service_name
      : familyTitle(family);
  return {
    id: family.id,
    familyType: family.family_type,
    serviceSlug: family.service_slug,
    serviceName: family.service_name,
    title,
    subtitle: family.family_type === "tariff" ? "Семейный тариф" : "Семейная подписка",
    unit: family.period === "yearly" ? "в год" : "в месяц",
    memberShareKzt: family.member_share_kzt,
    maxMembers: family.max_members,
    freeSlots: family.free_slots,
    owner: family.owner,
    totalPriceKzt: family.total_price_kzt,
    paymentDay: family.payment_day,
    nextPaymentDate: family.next_payment_date,
    description: family.description
  };
}

function normalizeFromProfileOffer(
  offer: ProfileFamilyOffer,
  owner: OwnerPreview
): NormalizedFamilyCard {
  const title =
    offer.family_type === "tariff"
      ? offer.plan_name || offer.service_variant || offer.service_name
      : familyTitle(offer);
  return {
    id: offer.id,
    familyType: offer.family_type,
    serviceSlug: offer.service_slug,
    serviceName: offer.service_name,
    title,
    subtitle: offer.family_type === "tariff" ? "Семейный тариф" : "Семейная подписка",
    unit: offer.period === "yearly" ? "в год" : "в месяц",
    memberShareKzt: offer.member_share_kzt,
    maxMembers: offer.max_members,
    freeSlots: offer.free_slots,
    owner
  };
}

function scrollFamilyCardAboveDock(card: HTMLElement, body: HTMLElement | null) {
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
 * Inline-expanding public family card used in Market and Profile feeds
 * so viewing another user's family and sending a request happens in-place.
 */
export function ExpandablePublicFamilyCard({
  family,
  profileOffer,
  owner,
  status,
  footerLeft,
  footerRight,
  expanded,
  isOwner: isOwnerProp = false,
  onToggle,
  onOpenProfile,
  onOpenFullFamily,
  testId = "family-card",
  variant = "wide",
  previewSalesCount,
  isRecommended = false
}: {
  family?: Family;
  profileOffer?: ProfileFamilyOffer;
  owner?: OwnerPreview;
  status?: string | null;
  footerLeft?: ReactNode;
  footerRight?: ReactNode;
  expanded: boolean;
  isOwner?: boolean;
  onToggle: () => void;
  onOpenProfile?: (publicName: string) => void;
  onOpenFullFamily: (familyId: string) => void;
  testId?: string;
  variant?: "wide" | "square";
  previewSalesCount?: number;
  isRecommended?: boolean;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const createRequestMutation = useCreateFamilyRequest();
  const cancelRequestMutation = useCancelFamilyRequest();
  const updateVisibilityMutation = useUpdateFamilyVisibility();

  const cardRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const rulesTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wasExpandedRef = useRef(expanded);
  const rulesPanelId = useId();
  const [rulesAnchorRect, setRulesAnchorRect] = useState<DOMRect | null>(null);
  const showRules = rulesAnchorRect !== null;
  const { captureRect } = useSquareCardFlip(cardRef, expanded, variant === "square");

  useOutsideCardDismiss(cardRef, expanded, () => {
    captureRect();
    triggerTelegramImpact("light");
    onToggle();
  });

  const preview = family
    ? normalizeFromFamily(family)
    : normalizeFromProfileOffer(profileOffer!, owner ?? { avatar_name: "owner" });

  const viewQuery = useFamilyView(expanded ? preview.id : null);
  const view = viewQuery.data;
  const resolved = view ? normalizeFromFamily(view.family) : preview;
  const rules = view?.join?.rules ?? [];

  useLayoutEffect(() => {
    const wasExpanded = wasExpandedRef.current;
    wasExpandedRef.current = expanded;
    if (wasExpanded && !expanded) {
      smoothCollapseCardScroll(cardRef.current);
    }
  }, [expanded]);

  useEffect(() => {
    if (!expanded) setRulesAnchorRect(null);
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const card = cardRef.current;
    if (!card) return;
    const frame = requestAnimationFrame(() => {
      scrollFamilyCardAboveDock(card, bodyRef.current);
    });
    const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "grid-template-rows") {
        scrollFamilyCardAboveDock(card, bodyRef.current);
      }
    };
    panel?.addEventListener("transitionend", onTransitionEnd);
    return () => {
      cancelAnimationFrame(frame);
      panel?.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [expanded, view]);

  const capacity = Math.max(0, resolved.maxMembers);
  const free = Math.min(capacity, Math.max(0, resolved.freeSlots));
  const pending = view?.my_request?.status === "pending";
  const isOwner = isOwnerProp || view?.my_membership?.role === "owner";
  const isSearchVisible = view ? view.family.is_search_visible : family?.is_search_visible ?? true;
  const resolvedStatus =
    status ?? (pending ? "Заявка отправлена" : free <= 0 ? "Мест нет" : null);
  const busy =
    createRequestMutation.isPending ||
    cancelRequestMutation.isPending ||
    updateVisibilityMutation.isPending;

  async function handleToggleVisibility() {
    if (busy) return;
    const nextVisible = !isSearchVisible;
    try {
      await updateVisibilityMutation.mutateAsync({
        familyId: preview.id,
        isSearchVisible: nextVisible
      });
      toast.success({
        title: nextVisible ? "Семья снова в поиске" : "Семья скрыта из поиска"
      });
      if (!nextVisible && expanded) {
        onToggle();
      }
    } catch (err) {
      toast.error({ title: formatError(err) });
    }
  }

  async function handleSendRequest() {
    if (busy) return;
    try {
      triggerTelegramImpact("medium");
      await createRequestMutation.mutateAsync({
        familyId: preview.id,
        body: { join_contact: null, rules_confirmed: true }
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.familyView(preview.id) });
      toast.success({ title: "Заявка отправлена" });
    } catch (err) {
      toast.error({ title: formatError(err) });
    }
  }

  async function handleCancelRequest() {
    if (busy || !view?.my_request) return;
    const ok = await showTelegramConfirm("Отменить отправленную заявку?");
    if (!ok) return;
    try {
      triggerTelegramImpact("light");
      await cancelRequestMutation.mutateAsync(view.my_request.id);
      await queryClient.invalidateQueries({ queryKey: queryKeys.familyView(preview.id) });
      toast.success({ title: "Заявка отменена" });
    } catch (err) {
      toast.error({ title: formatError(err) });
    }
  }

  const slotsRight = footerRight ?? <CapacityDots total={capacity} free={free} />;
  const isSquarePro =
    variant === "square" &&
    (isSquareProOwner(preview.owner) || isSquareProOwner(resolved.owner));
  const isSquareCollapsed = variant === "square" && !expanded;
  const isDevPreview = getDevPreviewSalesCount(0) !== undefined;
  const showDevBadges =
    isDevPreview && (isSquarePro || (variant === "square" && isRecommended));

  return (
    <article
      ref={cardRef}
      className={`sm-listing my-expandable-card sm-family-expandable-card${variant === "square" ? " sm-sq-family" : ""}${isRecommended ? " is-recommended" : ""}${expanded ? " is-expanded" : ""}`}
      data-family-id={preview.id}
      data-family-type={preview.familyType}
      data-expanded={expanded ? "true" : "false"}
    >
      <div className="sm-family-expandable-header">
        <button
          type="button"
          className="sm-family-expandable-hitarea"
          data-testid={testId || undefined}
          aria-expanded={expanded}
          aria-label={`Открыть ${resolved.subtitle.toLowerCase()} ${resolved.title}, ${resolved.memberShareKzt} ₸ ${resolved.unit}, владелец ${resolved.owner.avatar_name}`}
          onClick={() => {
            captureRect();
            triggerTelegramImpact("light");
            onToggle();
          }}
        />
        {isSquareCollapsed ? (
          <SquareCatalogCardBody
            serviceSlug={resolved.serviceSlug}
            serviceName={resolved.serviceName}
            familyType={resolved.familyType}
            title={resolved.title}
            subtitle={resolved.subtitle}
            price={resolved.memberShareKzt}
            unit={resolved.unit}
            owner={resolved.owner}
            isOwner={isOwner}
            ownerLabel="Вы"
            isPro={isSquarePro}
            meritBadge={
              isRecommended || showDevBadges ? (
                <SquareBadgeStack
                  badges={[isRecommended ? <RecommendedBadge key="recommended" /> : null]}
                  iconBadge={
                    showDevBadges ? (
                      <>
                        <FamilyReliableBadge iconOnly />
                        <FastReplyBadge iconOnly />
                      </>
                    ) : null
                  }
                />
              ) : undefined
            }
            rightFoot={resolvedStatus ?? slotsRight}
          />
        ) : (
          <>
            <div className="sm-listing-main">
              <ServiceLogo
                serviceSlug={resolved.serviceSlug}
                serviceName={resolved.serviceName}
                familyType={resolved.familyType}
                size={40}
              />
              <div className="sm-listing-copy">
                <div className="sm-expandable-title-row">
                  <strong title={resolved.title}>{resolved.title}</strong>
                  {expanded && rules.length > 0 ? (
                    <button
                      ref={rulesTriggerRef}
                      type="button"
                      className={`family-card-rules-trigger${showRules ? " is-active" : ""}`}
                      data-testid="family-rules-toggle"
                      aria-label="Правила сервиса"
                      aria-expanded={showRules}
                      aria-controls={rulesPanelId}
                      title="Правила сервиса"
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerTelegramImpact("light");
                        const rect = e.currentTarget.getBoundingClientRect();
                        setRulesAnchorRect((prev) => (prev ? null : rect));
                      }}
                    >
                      <SystemSymbol name="exclamationmark.circle" size={16} />
                    </button>
                  ) : null}
                </div>
                <span>{resolved.subtitle}</span>
              </div>
              <span className="sm-listing-price">
                <strong>{resolved.memberShareKzt.toLocaleString("ru-KZ")} ₸</strong>
                <span>{resolved.unit}</span>
              </span>
            </div>

            <div className="sm-listing-footer">
              {footerLeft ??
                (!isOwner && onOpenProfile && resolved.owner.avatar_name ? (
                  <button
                    type="button"
                    className="sm-profile-author-trigger sm-profile-author-trigger--pill"
                    data-testid="family-owner-profile-btn"
                    aria-label={`Открыть профиль ${resolved.owner.avatar_name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerTelegramImpact("light");
                      onOpenProfile(resolved.owner.avatar_name);
                    }}
                  >
                    <UserAvatar name={resolved.owner.avatar_name} photoUrl={null} size={20} />
                    <span>{resolved.owner.avatar_name}</span>
                    <span className="sm-profile-author-chevron" aria-hidden="true">›</span>
                  </button>
                ) : (
                  <ListingAuthor owner={resolved.owner} />
                ))}
              <span className="sm-listing-detail sm-family-expandable-footer-right">
                <span>{resolvedStatus ?? slotsRight}</span>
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
          <div ref={bodyRef} className="my-expandable-card-body">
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

            <ExpandableBadgesBar
              expanded={expanded}
              isRecommended={isRecommended}
              showReliable={showDevBadges}
              showFastReply={showDevBadges}
            />

            <div className="my-expandable-facts">
              <div className="my-expandable-fact-row">
                <span className="my-expandable-fact-label">Свободные места</span>
                <span className="my-expandable-fact-value">
                  {free} из {capacity}
                </span>
              </div>

              {view?.family.period === "yearly" && resolved.nextPaymentDate ? (
                <div className="my-expandable-fact-row">
                  <span className="my-expandable-fact-label">Оплачено до</span>
                  <span className="my-expandable-fact-value">
                    {formatDate(resolved.nextPaymentDate)}
                  </span>
                </div>
              ) : (
                <>
                  {resolved.paymentDay != null ? (
                    <div className="my-expandable-fact-row">
                      <span className="my-expandable-fact-label">Оплата тарифа</span>
                      <span className="my-expandable-fact-value">
                        Каждого {resolved.paymentDay}-го числа
                      </span>
                    </div>
                  ) : null}
                  {resolved.nextPaymentDate ? (
                    <div className="my-expandable-fact-row">
                      <span className="my-expandable-fact-label">Следующее списание</span>
                      <span className="my-expandable-fact-value">
                        {formatDate(resolved.nextPaymentDate)}
                      </span>
                    </div>
                  ) : null}
                </>
              )}

              {resolved.totalPriceKzt != null ? (
                <div className="my-expandable-fact-row">
                  <span className="my-expandable-fact-label">Общая стоимость</span>
                  <span className="my-expandable-fact-value">
                    {resolved.totalPriceKzt.toLocaleString("ru-KZ")} ₸ {resolved.unit}
                  </span>
                </div>
              ) : null}

              {isOwner ? (
                <CatalogOwnFamilyStatusRow isSearchVisible={isSearchVisible} />
              ) : null}
            </div>

            {resolved.description ? (
              <p className="my-expandable-comment">{resolved.description}</p>
            ) : null}

            <div className="my-expandable-actions">
              {isOwner ? (
                <CatalogOwnFamilyActions
                  isSearchVisible={isSearchVisible}
                  busy={busy}
                  onOpenFamily={() => onOpenFullFamily(preview.id)}
                  onToggleVisibility={() => void handleToggleVisibility()}
                />
              ) : viewQuery.isLoading && !view ? (
                <div className="sm-expandable-helper sm-expandable-helper--loading">Загружаем условия семьи...</div>
              ) : viewQuery.isError && !view ? (
                <button
                  type="button"
                  className="my-expandable-pill-btn"
                  onClick={() => void viewQuery.refetch()}
                >
                  <SystemSymbol name="repeat" size={15} />
                  <span>Повторить загрузку</span>
                </button>
              ) : view?.can_request ? (
                <div className="my-expandable-actions-row" data-testid="join-request-form">
                  <button
                    type="button"
                    className="my-expandable-pill-btn"
                    data-testid="detail-send-request-button"
                    disabled={busy}
                    onClick={() => void handleSendRequest()}
                  >
                    <SystemSymbol name="paperplane" size={15} />
                    <span>Отправить заявку</span>
                  </button>
                </div>
              ) : view?.my_request?.status === "pending" ? (
                <>
                  <small className="sm-expandable-helper">
                    Заявка отправлена · Ожидает ответа владельца
                  </small>
                  <button
                    type="button"
                    className="my-expandable-pill-btn"
                    data-testid="cancel-request-button"
                    disabled={busy}
                    onClick={() => void handleCancelRequest()}
                  >
                    <SystemSymbol name="xmark.circle" size={15} />
                    <span>Отменить заявку</span>
                  </button>
                </>
              ) : view?.my_membership || view?.my_request?.status === "approved" ? (
                <button
                  type="button"
                  className="my-expandable-pill-btn"
                  onClick={() => onOpenFullFamily(preview.id)}
                >
                  <SystemSymbol name="person.2" size={15} />
                  <span>Открыть семью</span>
                </button>
              ) : view?.my_request?.status === "rejected" ? (
                <small className="sm-expandable-helper">
                  Заявка отклонена. Вы можете выбрать другую семью.
                </small>
              ) : free <= 0 ? (
                <small className="sm-expandable-helper">Сейчас свободных мест нет.</small>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
