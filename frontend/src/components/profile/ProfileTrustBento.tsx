import { useId } from "react";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import type { PublicProfile } from "../../types";
import { formatDealsLabel, formatRatingsLabel } from "./profileHelpers";

const ROUNDED_STAR_PATH =
  "M11.05 2.93c.39-.79 1.51-.79 1.9 0l2.22 4.5c.15.31.45.53.79.58l4.97.72c.87.13 1.22 1.2.59 1.81l-3.6 3.5c-.25.24-.36.59-.3.93l.85 4.95c.15.87-.76 1.53-1.54 1.12l-4.44-2.34a1.06 1.06 0 0 0-.99 0l-4.44 2.34c-.78.41-1.69-.25-1.54-1.12l.85-4.95a1.06 1.06 0 0 0-.3-.93l-3.6-3.5c-.63-.61-.28-1.68.59-1.81l4.97-.72c.34-.05.64-.27.79-.58l2.23-4.5Z";

function FractionalStarIcon({ fill }: { fill: number }) {
  const clipId = useId();
  const clamped = Math.max(0, Math.min(1, fill));
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="sm-profile-star-svg"
    >
      <path d={ROUNDED_STAR_PATH} className="sm-profile-star-track" />
      {clamped > 0 ? (
        <>
          <defs>
            <clipPath id={clipId}>
              <rect x="0" y="0" width={24 * clamped} height="24" />
            </clipPath>
          </defs>
          <path
            d={ROUNDED_STAR_PATH}
            clipPath={`url(#${clipId})`}
            className="sm-profile-star-fill"
          />
        </>
      ) : null}
    </svg>
  );
}

/**
 * Unchanging 2-column Bento trust block (Rating with honest fractional stars + Completed Deals)
 * or calm "Новый участник" state when 0 completed deals.
 */
export function ProfileTrustBento({ profile }: { profile: PublicProfile }) {
  const isNewbie = profile.completed_deals_count === 0 && profile.ratings_count === 0;

  if (isNewbie) {
    return (
      <div className="sm-profile-newbie-banner" data-testid="profile-newbie-banner">
        <div className="sm-profile-newbie-ico" aria-hidden="true">
          <SystemSymbol name="sparkles" size={18} />
        </div>
        <div className="sm-profile-newbie-copy">
          <strong>Скоро первые отзывы</strong>
          <span>Оценки и счётчик появятся после первой сделки</span>
        </div>
      </div>
    );
  }

  const ratingValue = profile.rating_avg ?? 0;
  const brandSlugs = profile.recent_brand_slugs.slice(0, 3);
  const hasRatings = profile.ratings_count > 0 && profile.rating_avg != null;
  const medianMins = profile.response_median_minutes;

  return (
    <div className="sm-profile-bento" data-testid="profile-trust-bento">
      {hasRatings ? (
        <div className="sm-profile-bento-tile" data-testid="profile-rating-tile">
          <div className="sm-profile-bento-top">
            <span className="sm-profile-bento-val">{profile.rating_avg!.toFixed(1)}</span>
            <span className="sm-profile-stars" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => (
                <FractionalStarIcon key={index} fill={ratingValue - index} />
              ))}
            </span>
          </div>
          <span className="sm-profile-bento-sub">{formatRatingsLabel(profile.ratings_count)}</span>
        </div>
      ) : (
        <div className="sm-profile-bento-tile" data-testid="profile-rating-tile">
          <div className="sm-profile-bento-top">
            <span className="sm-profile-bento-val">
              {medianMins != null ? `~${medianMins} мин` : "Активен"}
            </span>
          </div>
          <span className="sm-profile-bento-sub">
            {medianMins != null ? "обычное время ответа" : "ждёт первых оценок"}
          </span>
        </div>
      )}

      <div className="sm-profile-bento-tile" data-testid="profile-deals-tile">
        <div className="sm-profile-bento-top">
          <span className="sm-profile-bento-val">{profile.completed_deals_count}</span>
          {brandSlugs.length > 0 ? (
            <span className="bento-logo-stack sm-profile-logo-stack" aria-hidden="true">
              {brandSlugs.map((slug) => {
                const baseSlug = slug.replace(/-family-tariff$/, "");
                const familyType = slug.endsWith("-family-tariff") ? "tariff" : "subscription";
                return (
                  <span key={slug} className="bento-logo-chip is-inset">
                    <ServiceLogo
                      serviceSlug={slug}
                      serviceName={baseSlug}
                      familyType={familyType}
                      size={15}
                    />
                  </span>
                );
              })}
            </span>
          ) : (
            <span className="sm-profile-deals-glyph" aria-hidden="true">
              <SystemSymbol name="checkmark.circle" size={16} />
            </span>
          )}
        </div>
        <span className="sm-profile-bento-sub">
          {formatDealsLabel(profile.completed_deals_count)}
        </span>
      </div>
    </div>
  );
}
