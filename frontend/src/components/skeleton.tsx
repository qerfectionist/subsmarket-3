import { Spinner } from "./Spinner";

/**
 * 2-column square catalog card skeleton matching SquareCatalogCardBody 1:1
 * (196px min-height, 38px logo + price stack, bottom title/subtitle, 32px inset footer).
 */
export function SquareCardSkeleton({ testId }: { testId?: string }) {
  return (
    <div className="sm-sq-skeleton" aria-hidden="true" data-testid={testId}>
      <div className="sm-sq-skeleton-main">
        <div className="sm-sq-skeleton-top">
          <span className="sm-skeleton-block sm-sq-skeleton-logo" />
          <div className="sm-sq-skeleton-price">
            <span className="sm-skeleton-block" style={{ width: 56, height: 16 }} />
            <span className="sm-skeleton-block is-muted" style={{ width: 40, height: 10 }} />
          </div>
        </div>
        <div className="sm-sq-skeleton-copy">
          <span className="sm-skeleton-block" style={{ width: "80%", height: 15 }} />
          <span className="sm-skeleton-block is-muted" style={{ width: "58%", height: 11 }} />
        </div>
      </div>
      <div className="sm-sq-skeleton-foot">
        <div className="sm-sq-skeleton-owner">
          <span className="sm-skeleton-block sm-sq-skeleton-avatar" />
          <span className="sm-skeleton-block" style={{ width: 52, height: 10 }} />
        </div>
        <span className="sm-skeleton-block is-muted" style={{ width: 34, height: 10 }} />
      </div>
    </div>
  );
}

/**
 * Reusable 2-column square card grid skeleton used across Market, Catalogs, «Мои», and Profile.
 */
export function SquareCardSkeletonGrid({
  count = 4,
  label = "Загружаем предложения",
  testId
}: {
  count?: number;
  label?: string;
  testId?: string;
}) {
  return (
    <div
      className="sm-market-family-list sm-catalog-square-grid sm-screen-skeleton-grid"
      aria-label={label}
      role="status"
      data-testid={testId}
    >
      {Array.from({ length: count }, (_, idx) => (
        <SquareCardSkeleton key={idx} />
      ))}
    </div>
  );
}

export function FamilyCardSkeleton() {
  return <SquareCardSkeleton testId="family-card-skeleton" />;
}

export function FamilyListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <SquareCardSkeletonGrid
      count={count}
      label="Загружаем семьи"
      testId="family-list-skeleton"
    />
  );
}

export function CellListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="cell-list-skeleton" aria-hidden="true" data-testid="cell-list-skeleton">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="cell-list-skeleton-row">
          <div className="skeleton skeleton-avatar" />
          <div className="cell-list-skeleton-copy">
            <div className="skeleton skeleton-line skeleton-line-lg" />
            <div className="skeleton skeleton-line skeleton-line-sm" />
            <div className="skeleton skeleton-line" />
          </div>
          <div className="skeleton skeleton-chevron" />
        </div>
      ))}
    </div>
  );
}

export function PanelSkeleton({ lines = 4 }: { lines?: number }) {
  return (
    <div className="panel" aria-hidden="true" data-testid="panel-skeleton">
      <div className="panel-header">
        <div>
          <div className="skeleton skeleton-line skeleton-line-lg" />
          <div className="skeleton skeleton-line skeleton-line-sm" style={{ marginTop: 8 }} />
        </div>
      </div>
      <div className="card-grid">
        {Array.from({ length: lines }, (_, index) => (
          <div key={index} className="skeleton skeleton-block" />
        ))}
      </div>
    </div>
  );
}

/**
 * Full-width horizontal listing card skeleton (75px head + 42px inset footer)
 * matching .sm-listing rows in search results and flat listing views.
 */
export function SubscriptionCardSkeleton() {
  return (
    <div className="sm-sub-card-skeleton" aria-hidden="true">
      <div className="sm-sub-card-skeleton-head">
        <div className="sm-skel-avatar" style={{ width: 40, height: 40 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="sm-skel-bar" style={{ width: "68%", height: 16 }} />
          <div className="sm-skel-bar" style={{ width: "44%", height: 12, opacity: 0.65 }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
          <div className="sm-skel-bar" style={{ width: 54, height: 16 }} />
          <div className="sm-skel-bar" style={{ width: 40, height: 10, opacity: 0.65 }} />
        </div>
      </div>
      <div className="sm-sub-card-skeleton-footer">
        <div className="sm-sq-skeleton-owner">
          <div className="sm-skel-avatar-round" style={{ width: 22, height: 22 }} />
          <div className="sm-skel-bar" style={{ width: 72, height: 12 }} />
        </div>
        <div className="sm-skel-bar" style={{ width: 58, height: 12, opacity: 0.7 }} />
      </div>
    </div>
  );
}

/**
 * Actions trade/candidate request card skeleton (matches my-trade-request cards).
 */
export function ActionRequestCardSkeleton() {
  return (
    <div className="sm-sub-card-skeleton" aria-hidden="true">
      <div className="sm-sub-card-skeleton-head">
        <div className="sm-skel-avatar" style={{ width: 40, height: 40 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="sm-skel-bar" style={{ width: "72%", height: 16 }} />
          <div className="sm-skel-bar" style={{ width: "48%", height: 12, opacity: 0.65 }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5 }}>
          <div className="sm-skel-bar" style={{ width: 56, height: 16 }} />
          <div className="sm-skel-bar" style={{ width: 44, height: 12, borderRadius: 999, opacity: 0.7 }} />
        </div>
      </div>
      <div className="sm-sub-card-skeleton-footer">
        <div className="sm-sq-skeleton-owner">
          <div className="sm-skel-avatar-round" style={{ width: 22, height: 22 }} />
          <div className="sm-skel-bar" style={{ width: 84, height: 12 }} />
        </div>
        <div className="sm-skel-bar" style={{ width: 64, height: 12, opacity: 0.7 }} />
      </div>
    </div>
  );
}

export function ActionRequestListSkeleton({
  count = 3,
  label = "Загружаем заявки"
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div className="sm-market-family-list sm-screen-skeleton" aria-label={label} role="status">
      {Array.from({ length: count }, (_, idx) => (
        <ActionRequestCardSkeleton key={idx} />
      ))}
    </div>
  );
}

/**
 * MyFamiliesScreen full layout skeleton (centered header + 3-segment pill switch + 2-column square grid).
 */
export function MyFamiliesSkeleton({ cardCount = 4 }: { cardCount?: number }) {
  return (
    <div className="sm-screen-skeleton sm-my-families-skeleton" aria-label="Загрузка списка семей" role="status">
      <div className="sm-skel-centered-header">
        <span />
        <div className="sm-skel-bar" style={{ width: 72, height: 28, borderRadius: 999 }} />
        <div className="sm-skel-avatar-round" style={{ width: 36, height: 36 }} />
      </div>

      <div className="sm-skel-scope-switch">
        <div className="sm-skel-scope-switch-item" />
        <div className="sm-skel-scope-switch-item" style={{ opacity: 0.35 }} />
        <div className="sm-skel-scope-switch-item" style={{ opacity: 0.35 }} />
      </div>

      <div className="sm-skel-heading-row is-spread">
        <div className="sm-skel-heading-title" />
        <div style={{ display: "flex", gap: 6 }}>
          <div className="sm-skel-heading-chip" />
          <div className="sm-skel-heading-chip" style={{ width: 78 }} />
        </div>
      </div>

      <SquareCardSkeletonGrid count={cardCount} />
    </div>
  );
}

/**
 * FamilyDetailsScreen layout skeleton matching FamilySubscriptionCard + Members section 1:1.
 */
export function FamilyDetailsSkeleton() {
  return (
    <div className="sm-screen-skeleton sm-details-skeleton" aria-label="Загрузка информации о семье" role="status">
      {/* Top nav row: circular back button + centered title */}
      <div className="sm-skel-centered-header">
        <div className="sm-skel-avatar-round" style={{ width: 40, height: 40 }} />
        <div className="sm-skel-bar" style={{ width: 120, height: 22 }} />
        <span />
      </div>

      {/* Main FamilySubscriptionCard */}
      <div className="sm-details-hero-skeleton">
        <div className="sm-details-hero-top">
          <div className="sm-skel-avatar" style={{ width: 44, height: 44, borderRadius: 12 }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="sm-skel-bar" style={{ width: "76%", height: 18 }} />
            <div className="sm-skel-bar" style={{ width: "52%", height: 13, opacity: 0.65 }} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
            <div className="sm-skel-bar" style={{ width: 64, height: 18 }} />
            <div className="sm-skel-bar" style={{ width: 44, height: 11, opacity: 0.65 }} />
          </div>
        </div>

        <div className="sm-details-divider-skeleton" />

        {/* 4 Key-Value Fact Rows */}
        <div className="sm-details-facts-skeleton">
          {[108, 96, 124, 114].map((labelWidth, idx) => (
            <div key={idx} className="sm-details-fact-row-skeleton">
              <div className="sm-skel-bar" style={{ width: labelWidth, height: 13, opacity: 0.6 }} />
              {idx === 0 ? (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div className="sm-sub-card-skeleton-dots">
                    {[0, 1, 2, 3].map((dot) => (
                      <div key={dot} className="sm-skel-circle" />
                    ))}
                  </div>
                  <div className="sm-skel-bar" style={{ width: 42, height: 13 }} />
                </div>
              ) : (
                <div className="sm-skel-bar" style={{ width: 88, height: 13 }} />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Members Section */}
      <div className="sm-details-section-skeleton">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div className="sm-skel-bar" style={{ width: 118, height: 18 }} />
          <div className="sm-skel-bar" style={{ width: 32, height: 14, opacity: 0.65 }} />
        </div>
        {[0, 1, 2].map((member) => (
          <div key={member} className="sm-details-member-row">
            <div className="sm-skel-avatar-round" style={{ width: 36, height: 36 }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <div className="sm-skel-bar" style={{ width: 112, height: 14 }} />
              <div className="sm-skel-bar" style={{ width: 72, height: 11, opacity: 0.6 }} />
            </div>
            <div className="sm-skel-bar" style={{ width: 58, height: 22, borderRadius: 999, justifySelf: "end" }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * ActionsScreen full layout skeleton (centered header + 2-segment switch + filter chips + request cards).
 */
export function ActionsScreenSkeleton({ cardCount = 3 }: { cardCount?: number }) {
  return (
    <div className="sm-screen-skeleton sm-my-families-skeleton" aria-label="Загрузка заявок" role="status">
      <div className="sm-skel-centered-header">
        <span />
        <div className="sm-skel-bar" style={{ width: 86, height: 28, borderRadius: 999 }} />
        <div style={{ display: "flex", gap: 6 }}>
          <div className="sm-skel-avatar-round" style={{ width: 36, height: 36 }} />
          <div className="sm-skel-avatar-round" style={{ width: 36, height: 36 }} />
        </div>
      </div>

      <div className="sm-skel-scope-switch" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <div className="sm-skel-scope-switch-item" />
        <div className="sm-skel-scope-switch-item" style={{ opacity: 0.35 }} />
      </div>

      <div className="sm-skel-heading-row">
        <div className="sm-skel-heading-chip" style={{ width: 54 }} />
        <div className="sm-skel-heading-chip" style={{ width: 82 }} />
        <div className="sm-skel-heading-chip" style={{ width: 72 }} />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {Array.from({ length: cardCount }, (_, idx) => (
          <ActionRequestCardSkeleton key={idx} />
        ))}
      </div>
    </div>
  );
}

/**
 * ProfileScreen body skeleton matching Trust Bento + Bio card + 2-column square offers grid.
 */
export function ProfileBodySkeleton() {
  return (
    <div className="sm-screen-skeleton sm-profile-body-skeleton" aria-label="Загружаем профиль" role="status">
      <div className="sm-profile-skel-bento">
        {[0, 1, 2].map((cell) => (
          <div key={cell} className="sm-profile-skel-bento-cell">
            <div className="sm-skel-bar" style={{ width: 42, height: 20 }} />
            <div className="sm-skel-bar" style={{ width: "74%", height: 11, opacity: 0.65 }} />
          </div>
        ))}
      </div>
      <div className="sm-profile-skel-bio">
        <div className="sm-skel-bar" style={{ width: "86%", height: 13 }} />
        <div className="sm-skel-bar" style={{ width: "54%", height: 13, opacity: 0.65 }} />
      </div>
      <div className="sm-skel-heading-row is-spread">
        <div className="sm-skel-heading-title" style={{ width: 136 }} />
        <div className="sm-skel-heading-chip" style={{ width: 56 }} />
      </div>
      <SquareCardSkeletonGrid count={2} />
    </div>
  );
}

/**
 * Full App Shell Skeleton (1:1 with live SubsMarket Market Home):
 * Header + 40px avatar, pill search, banner, 2×2 category pods, section heading,
 * 2-column square cards grid, and 4-tab Spotify dock.
 */
export function AppSkeleton({ label = "Загружаем SubsMarket..." }: { label?: string }) {
  return (
    <div className="sm-app-skeleton" role="status" aria-label={label}>
      <header className="sm-app-skel-top">
        <div className="sm-app-skel-brand" />
        <div className="sm-app-skel-avatar" />
      </header>

      <div className="sm-app-skel-search">
        <div className="sm-skel-avatar-round" style={{ width: 18, height: 18 }} />
        <div className="sm-skel-bar" style={{ width: 128, height: 14 }} />
      </div>

      <div className="sm-app-skel-banner">
        <div className="sm-skel-avatar" style={{ width: 44, height: 44, borderRadius: 12 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="sm-skel-bar" style={{ width: 68, height: 11, opacity: 0.7 }} />
          <div className="sm-skel-bar" style={{ width: "82%", height: 16 }} />
          <div className="sm-skel-bar" style={{ width: "64%", height: 12, opacity: 0.7 }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, alignSelf: "flex-start" }}>
          <div className="sm-skel-bar" style={{ width: 34, height: 10, opacity: 0.6 }} />
          <div className="sm-skel-bar" style={{ width: 52, height: 14 }} />
        </div>
      </div>

      <div className="sm-app-skel-grid">
        {[0, 1, 2, 3].map((pod) => (
          <div key={pod} className="sm-app-skel-tile">
            <div className="sm-app-skel-tile-top">
              <div className="sm-skel-avatar" style={{ width: 24, height: 24, borderRadius: 7 }} />
              <div className="sm-app-skel-mini-stack">
                <span />
                <span />
                <span />
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <div className="sm-skel-bar" style={{ width: 76, height: 15 }} />
              <div className="sm-skel-bar" style={{ width: 60, height: 11, opacity: 0.65 }} />
            </div>
          </div>
        ))}
      </div>

      <div className="sm-app-skel-section-head">
        <div className="sm-app-skel-section-title" />
        <div className="sm-app-skel-section-chip" />
      </div>

      <SquareCardSkeletonGrid count={4} />

      <nav className="sm-app-skel-dock" aria-label="Загрузка навигации">
        <div className="sm-app-skel-dock-nav">
          {[0, 1, 2, 3].map((tab) => (
            <div key={tab} className="sm-app-skel-dock-tab">
              <div className="sm-app-skel-dock-icon" />
              <div className="sm-app-skel-dock-label" />
            </div>
          ))}
        </div>
      </nav>
    </div>
  );
}

export { Spinner };
