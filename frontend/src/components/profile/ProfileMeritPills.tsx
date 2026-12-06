import { SystemSymbol } from "../SystemSymbol";
import type { ProfileMeritBadge } from "../../types";
import { triggerTelegramImpact } from "../../telegram";

const BADGE_MEDIA: Record<ProfileMeritBadge["key"], string> = {
  early_adopter: "/emoji/badges/early_adopter.webp",
  fast_reply: "/emoji/badges/fast_reply.webp",
  top_rating: "/emoji/badges/top_rating.webp",
  deal_pro: "/emoji/badges/deal_pro.webp",
  steady_family: "/emoji/badges/steady_family.webp",
  multi_family: "/emoji/badges/multi_family.webp"
};

const RING_RADIUS = 8;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function meritBadgeIconSrc(
  badge: Pick<ProfileMeritBadge, "key" | "level">
): string {
  if (badge.key === "steady_family" && (badge.level ?? 1) >= 2) {
    return "/emoji/badges/proven_time.webp";
  }
  return BADGE_MEDIA[badge.key];
}

function badgeProgressPct(
  badge: Pick<ProfileMeritBadge, "progress_current" | "progress_target">
): number {
  if (!badge.progress_target || badge.progress_target <= 0) return 0;
  return Math.max(
    0,
    Math.min(100, Math.round((badge.progress_current / badge.progress_target) * 100))
  );
}

function MeritIcon({ badge }: { badge: ProfileMeritBadge }) {
  const src = meritBadgeIconSrc(badge);
  if (badge.earned) {
    return (
      <img
        className="sm-profile-merit-webp"
        src={src}
        alt=""
        width={18}
        height={18}
        loading="lazy"
      />
    );
  }

  const pct = badgeProgressPct(badge);
  const offset = RING_CIRCUMFERENCE - (pct / 100) * RING_CIRCUMFERENCE;
  return (
    <span className="sm-profile-merit-ring" aria-hidden="true">
      <svg viewBox="0 0 20 20">
        <circle
          className="sm-profile-merit-ring-track"
          cx="10"
          cy="10"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="1.8"
        />
        {pct > 0 ? (
          <circle
            className="sm-profile-merit-ring-fill"
            cx="10"
            cy="10"
            r={RING_RADIUS}
            fill="none"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE.toFixed(1)}
            strokeDashoffset={offset.toFixed(1)}
          />
        ) : null}
      </svg>
      <img
        className="sm-profile-merit-webp"
        src={src}
        alt=""
        width={13}
        height={13}
        loading="lazy"
      />
    </span>
  );
}

/**
 * Quiet animated merit pills placed directly under the profile name and tenure.
 * Public view renders only earned badges; owner view wraps locked icons in an activity ring.
 */
export function ProfileMeritPills({
  badges,
  isOwnerMode,
  selectedKey,
  onSelect
}: {
  badges: ProfileMeritBadge[];
  isOwnerMode: boolean;
  selectedKey: ProfileMeritBadge["key"] | null;
  onSelect: (key: ProfileMeritBadge["key"]) => void;
}) {
  const visible = isOwnerMode ? badges : badges.filter((item) => item.earned);
  if (visible.length === 0) return null;

  return (
    <div
      className="sm-profile-merits"
      data-testid="profile-merit-pills"
      aria-label="Достижения профиля"
    >
      {visible.map((badge, index) => {
        const isActive = selectedKey === badge.key;
        const sheenDelay = `${(index * 1.15).toFixed(2)}s`;
        const maxLv = badge.max_level ?? 5;
        const tierClass =
          badge.earned && maxLv > 1 && (badge.level ?? 1) >= 2
            ? ` is-tier-${Math.min(5, badge.level ?? 1)}`
            : "";
        return (
          <button
            key={badge.key}
            type="button"
            className={`sm-profile-merit-pill${badge.earned ? " is-earned" : " is-locked"}${tierClass}${isActive ? " is-active" : ""}`}
            style={{ "--sm-sheen-delay": sheenDelay } as React.CSSProperties}
            data-testid={`profile-merit-pill-${badge.key}`}
            aria-label={!badge.earned ? `${badge.title} — ${badge.metric_label}` : undefined}
            aria-pressed={isActive}
            onClick={() => {
              triggerTelegramImpact("light");
              onSelect(badge.key);
            }}
          >
            <MeritIcon badge={badge} />
            <span className="sm-profile-merit-title">{badge.title}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Smooth collapsible explanation card rendered when a merit pill is tapped. */
export function ProfileMeritExplainCard({
  badge,
  isOwnerMode,
  onClose
}: {
  badge: ProfileMeritBadge | null;
  isOwnerMode: boolean;
  onClose: () => void;
}) {
  const open = Boolean(badge);
  const milestones = badge?.milestones ?? [];
  const maxLv = badge?.max_level ?? 5;
  const reachedLv = badge ? (badge.earned ? Math.min(maxLv, badge.level ?? 1) : 0) : 0;
  const prevTarget =
    badge && reachedLv > 0 && milestones[reachedLv - 1] !== undefined
      ? milestones[reachedLv - 1]
      : 0;
  const span = badge ? Math.max(1, badge.progress_target - prevTarget) : 1;
  const segPct = badge
    ? reachedLv >= maxLv
      ? 100
      : Math.max(0, Math.min(100, Math.round(((badge.progress_current - prevTarget) / span) * 100)))
    : 0;
  const showOwnerLadder = Boolean(
    isOwnerMode && badge && maxLv > 1 && milestones.length > 0
  );

  return (
    <div
      className={`sm-profile-merit-fold${open ? " is-open" : ""}`}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="sm-profile-merit-fold-clip">
        {badge ? (
          <div className="sm-profile-merit-explain" data-testid="profile-merit-explain">
            <div className="sm-profile-merit-explain-head">
              <span className="sm-profile-merit-explain-title">
                <img
                  className="sm-profile-merit-explain-webp"
                  src={meritBadgeIconSrc(badge)}
                  alt=""
                  width={24}
                  height={24}
                />
                <strong>{badge.title}</strong>
              </span>
              <span className="sm-profile-merit-explain-right">
                {badge.earned ? (
                  <span className="sm-profile-merit-explain-metric is-earned">
                    <SystemSymbol name="checkmark" size={14} />
                    <span>{badge.metric_label}</span>
                  </span>
                ) : null}
                <button
                  type="button"
                  className="sm-profile-merit-explain-close"
                  aria-label="Закрыть подсказку"
                  onClick={() => {
                    triggerTelegramImpact("light");
                    onClose();
                  }}
                >
                  <SystemSymbol name="xmark" size={12} />
                </button>
              </span>
            </div>
            <p className="sm-profile-merit-explain-desc">{badge.description}</p>
            {showOwnerLadder ? (
              <div className="sm-profile-merit-progress-wrap" data-testid="profile-merit-ladder">
                <div className="sm-profile-tier-grid" aria-hidden="true">
                  {milestones.map((val, idx) => {
                    const stepNum = idx + 1;
                    const isDone = stepNum <= reachedLv;
                    const isCurrent = stepNum === reachedLv + 1;
                    return (
                      <div
                        key={val}
                        className={`sm-profile-tier-cell${isDone ? " is-done" : ""}${isCurrent ? " is-current" : ""}`}
                        style={{ "--sm-tier-fill": `${segPct}%` } as React.CSSProperties}
                      >
                        <div className="sm-profile-tier-seg" />
                        <span className="sm-profile-tier-cap">{val}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="sm-profile-merit-progress-row">
                  <span>
                    Уровень <strong>{reachedLv} из {maxLv}</strong>
                  </span>
                  <span>
                    {reachedLv < maxLv
                      ? `${badge.progress_current} из ${badge.progress_target}${badge.unit_label ? ` ${badge.unit_label}` : ""}`
                      : "Максимальный уровень"}
                  </span>
                </div>
              </div>
            ) : !badge.earned && isOwnerMode ? (
              <div className="sm-profile-merit-progress-wrap">
                <div className="sm-profile-merit-progress-row">
                  <span>{badge.metric_label}</span>
                  <span>{badgeProgressPct(badge)}%</span>
                </div>
                <div className="sm-profile-merit-bar" aria-hidden="true">
                  <span style={{ width: `${badgeProgressPct(badge)}%` }} />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
