import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { triggerTelegramImpact } from "../../telegram";
import { AnchoredTooltip } from "../AnchoredTooltip";
import { SystemSymbol } from "../SystemSymbol";

export type SellerTier = "metal" | "silver" | "gold" | "platinum" | "diamond";

const DEV_PREVIEW_SALES_TIERS = [12, 24, 38, 64, 140] as const;

export function getSellerTierBySales(
  salesCount: number | null | undefined
): { tier: SellerTier; label: string; shortLabel: string } | null {
  if (typeof salesCount !== "number" || salesCount < 10) return null;
  if (salesCount >= 100) return { tier: "diamond", label: "100+ продаж", shortLabel: "100+" };
  if (salesCount >= 50) return { tier: "platinum", label: "50+ продаж", shortLabel: "50+" };
  if (salesCount >= 30) return { tier: "gold", label: "30+ продаж", shortLabel: "30+" };
  if (salesCount >= 20) return { tier: "silver", label: "20+ продаж", shortLabel: "20+" };
  return { tier: "metal", label: "10+ продаж", shortLabel: "10+" };
}

/**
 * Interactive local dev preview helper (disabled in production and WebDriver E2E)
 * so all 5 seller tier badges can be visually compared on live catalog cards.
 */
export function getDevPreviewSalesCount(index: number): number | undefined {
  if (
    !import.meta.env.DEV ||
    typeof window === "undefined" ||
    window.navigator?.webdriver
  ) {
    return undefined;
  }
  return DEV_PREVIEW_SALES_TIERS[index % DEV_PREVIEW_SALES_TIERS.length];
}

type BadgeInteractionProps = {
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
};

function BadgePillFrame({
  className,
  title,
  ariaLabel,
  onClick,
  active = false,
  children
}: {
  className: string;
  title?: string;
  ariaLabel?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  children: ReactNode;
}) {
  if (onClick) {
    return (
      <button
        type="button"
        className={`${className} is-interactive${active ? " is-active" : ""}`}
        title={title}
        aria-label={ariaLabel}
        aria-pressed={active}
        onClick={(e) => {
          e.stopPropagation();
          triggerTelegramImpact("light");
          onClick(e);
        }}
      >
        {children}
      </button>
    );
  }

  return (
    <span className={className} title={title} aria-label={ariaLabel}>
      {children}
    </span>
  );
}

export function SellerTierBadge({
  salesCount,
  iconOnly = false,
  compact = false,
  onClick,
  active = false
}: {
  salesCount?: number | null;
  iconOnly?: boolean;
  compact?: boolean;
} & BadgeInteractionProps) {
  const info = getSellerTierBySales(salesCount);
  if (!info) return null;

  if (compact) {
    return (
      <BadgePillFrame
        className={`sm-tier-pill is-${info.tier} is-compact-num`}
        title={info.label}
        ariaLabel={info.label}
        onClick={onClick}
        active={active}
      >
        <span className="sm-tier-pill-label">{info.shortLabel}</span>
      </BadgePillFrame>
    );
  }

  const iconName =
    info.tier === "diamond"
      ? "diamond"
      : info.tier === "platinum"
        ? "crown"
        : info.tier === "gold"
          ? "gold.bars"
          : info.tier === "silver"
            ? "medal.star"
            : "metal.nut";

  return (
    <BadgePillFrame
      className={`sm-tier-pill is-${info.tier}${iconOnly ? " is-icon-only" : ""}`}
      title={iconOnly ? info.label : undefined}
      ariaLabel={iconOnly ? info.label : undefined}
      onClick={onClick}
      active={active}
    >
      <SystemSymbol name={iconName} size={11} className="sm-tier-pill-icon" />
      {iconOnly ? null : <span className="sm-tier-pill-label">{info.label}</span>}
    </BadgePillFrame>
  );
}

export function FamilyReliableBadge({
  label = "Проверенный организатор",
  iconOnly = false,
  onClick,
  active = false
}: { label?: string; iconOnly?: boolean } & BadgeInteractionProps) {
  return (
    <BadgePillFrame
      className={`sm-tier-pill is-reliable${iconOnly ? " is-icon-only" : ""}`}
      title={iconOnly ? label : undefined}
      ariaLabel={iconOnly ? label : undefined}
      onClick={onClick}
      active={active}
    >
      <SystemSymbol name="shield.user" size={11} className="sm-tier-pill-icon" />
      {iconOnly ? null : <span className="sm-tier-pill-label">{label}</span>}
    </BadgePillFrame>
  );
}

export function FastReplyBadge({
  label = "Быстрый ответ",
  iconOnly = false,
  onClick,
  active = false
}: {
  label?: string;
  iconOnly?: boolean;
} & BadgeInteractionProps) {
  return (
    <BadgePillFrame
      className={`sm-tier-pill is-fast${iconOnly ? " is-icon-only" : ""}`}
      title={iconOnly ? label : undefined}
      ariaLabel={iconOnly ? label : undefined}
      onClick={onClick}
      active={active}
    >
      <SystemSymbol name="bolt" size={11} className="sm-tier-pill-icon" />
      {iconOnly ? null : <span className="sm-tier-pill-label">{label}</span>}
    </BadgePillFrame>
  );
}

export function RecommendedBadge({ onClick, active = false }: BadgeInteractionProps = {}) {
  return (
    <BadgePillFrame
      className="sm-tier-pill is-recommended"
      onClick={onClick}
      active={active}
    >
      <SystemSymbol name="flame" size={11} className="sm-tier-pill-icon" />
      <span className="sm-tier-pill-label">В топе</span>
    </BadgePillFrame>
  );
}

type ExpandableBadgeKey = "recommended" | "reliable" | "tier" | "fast";

const BADGE_EXPLANATIONS: Record<
  Exclude<ExpandableBadgeKey, "tier">,
  { title: string; description: string }
> = {
  recommended: {
    title: "В топе",
    description:
      "Платное продвижение: автор поднял объявление, чтобы оно показывалось выше в каталоге."
  },
  reliable: {
    title: "Проверенный организатор",
    description:
      "Ведёт 3 и более семей минимум 60 дней подряд без жалоб на доступ. Этот бейдж нельзя купить."
  },
  fast: {
    title: "Быстрый ответ",
    description:
      "Автор оперативно отвечает на заявки и быстро выдаёт доступ участникам. Этот бейдж нельзя купить."
  }
};

/**
 * Interactive badge bar for expanded cards: tapping any badge shows a compact
 * anchored tooltip bubble right below/above the badge (Walt P2P style) that
 * auto-dismisses after 3 seconds.
 */
export function ExpandableBadgesBar({
  expanded,
  isRecommended = false,
  showReliable = false,
  reliableRole = "organizer",
  salesCount,
  showFastReply = false
}: {
  expanded: boolean;
  isRecommended?: boolean;
  showReliable?: boolean;
  reliableRole?: "organizer" | "seller";
  salesCount?: number | null;
  showFastReply?: boolean;
}) {
  const [selected, setSelected] = useState<{
    key: ExpandableBadgeKey;
    rect: DOMRect;
  } | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const tierInfo = getSellerTierBySales(salesCount);
  const hasAny = Boolean(isRecommended || showReliable || tierInfo || showFastReply);
  const reliableLabel = "Проверен";

  useEffect(() => {
    if (!expanded) {
      setSelected(null);
    }
  }, [expanded]);

  if (!hasAny) return null;

  const toggleBadge = (key: ExpandableBadgeKey, event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setSelected((prev) => (prev?.key === key ? null : { key, rect }));
  };

  let activeDescription: string | null = null;
  if (selected?.key === "tier" && tierInfo) {
    activeDescription =
      "Подтверждённый опыт по завершённым сделкам в SubsMarket. Набирается только реальными продажами.";
  } else if (selected?.key === "reliable") {
    activeDescription =
      reliableRole === "seller"
        ? "Продавец с высоким рейтингом (от 4.8) или подтверждённым статусом доверия. Этот бейдж нельзя купить."
        : BADGE_EXPLANATIONS.reliable.description;
  } else if (selected?.key === "recommended") {
    activeDescription = BADGE_EXPLANATIONS.recommended.description;
  } else if (selected?.key === "fast") {
    activeDescription = BADGE_EXPLANATIONS.fast.description;
  }

  return (
    <div ref={barRef} className="my-expandable-badges-block">
      <div className="my-expandable-badges">
        {isRecommended ? (
          <RecommendedBadge
            active={selected?.key === "recommended"}
            onClick={(e) => toggleBadge("recommended", e)}
          />
        ) : null}
        {showReliable ? (
          <FamilyReliableBadge
            label={reliableLabel}
            active={selected?.key === "reliable"}
            onClick={(e) => toggleBadge("reliable", e)}
          />
        ) : null}
        {tierInfo ? (
          <SellerTierBadge
            salesCount={salesCount}
            active={selected?.key === "tier"}
            onClick={(e) => toggleBadge("tier", e)}
          />
        ) : null}
        {showFastReply ? (
          <FastReplyBadge
            active={selected?.key === "fast"}
            onClick={(e) => toggleBadge("fast", e)}
          />
        ) : null}
      </div>

      <AnchoredTooltip
        anchorRect={selected && activeDescription ? selected.rect : null}
        contentKey={selected?.key}
        anchorContainerRef={barRef}
        testId="card-badge-explain"
        onClose={() => setSelected(null)}
      >
        <p className="sm-badge-tooltip-text">{activeDescription}</p>
      </AnchoredTooltip>
    </div>
  );
}

/**
 * Renders square-card badges strictly left-aligned with at most one full badge per row
 * (plus at most one compact icon-only badge on the trailing row).
 */
export function SquareBadgeStack({
  badges,
  iconBadge
}: {
  badges: Array<ReactNode | null | undefined | false>;
  iconBadge?: ReactNode | null | false;
}) {
  const rows = badges.filter((item): item is Exclude<ReactNode, null | undefined | boolean> =>
    Boolean(item)
  );
  if (rows.length === 0 && !iconBadge) return null;

  return (
    <div className="sm-sq-badges">
      {rows.length > 0 ? (
        rows.map((badge, idx) => (
          <div key={idx} className="sm-sq-badge-row">
            {badge}
            {idx === rows.length - 1 && iconBadge ? iconBadge : null}
          </div>
        ))
      ) : (
        <div className="sm-sq-badge-row">{iconBadge}</div>
      )}
    </div>
  );
}
