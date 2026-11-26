import { Spinner } from "./Spinner";

export function FamilyCardSkeleton() {
  return (
    <div className="skeleton-card" aria-hidden="true" data-testid="family-card-skeleton">
      <div className="skeleton skeleton-line skeleton-line-sm" />
      <div className="skeleton skeleton-line skeleton-line-lg" />
      <div className="skeleton skeleton-line" />
      <div className="skeleton skeleton-line-metrics" />
      <div className="skeleton skeleton-line skeleton-line-sm" />
    </div>
  );
}

export function FamilyListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="card-grid" aria-hidden="true" data-testid="family-list-skeleton">
      {Array.from({ length: count }, (_, index) => (
        <FamilyCardSkeleton key={index} />
      ))}
    </div>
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
 * Stageshow Sacred Geometry Card Skeleton (75px head + 42px footer)
 */
export function SubscriptionCardSkeleton() {
  return (
    <div className="sm-sub-card-skeleton" aria-hidden="true">
      <div className="sm-sub-card-skeleton-head">
        <div className="sm-skel-avatar" style={{ width: 40, height: 40 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="sm-skel-bar" style={{ width: "65%", height: 16 }} />
          <div className="sm-skel-bar" style={{ width: "40%", height: 12, opacity: 0.6 }} />
        </div>
        <div className="sm-skel-bar" style={{ width: 54, height: 18, justifySelf: "end" }} />
      </div>
      <div className="sm-sub-card-skeleton-footer">
        <div className="sm-sub-card-skeleton-dots">
          {[0, 1, 2, 3].map((dot) => (
            <div key={dot} className="sm-skel-circle" />
          ))}
        </div>
        <div className="sm-skel-bar" style={{ width: 68, height: 14 }} />
      </div>
    </div>
  );
}

/**
 * Stageshow MyFamiliesScreen Full Layout Skeleton
 */
export function MyFamiliesSkeleton({ cardCount = 3 }: { cardCount?: number }) {
  return (
    <div className="sm-screen-skeleton sm-my-families-skeleton" aria-label="Загрузка списка семей" role="status">
      <div className="sm-skel-scope-switch">
        <div className="sm-skel-scope-switch-item" />
        <div className="sm-skel-scope-switch-item" style={{ opacity: 0.4 }} />
        <div className="sm-skel-scope-switch-item" style={{ opacity: 0.4 }} />
      </div>

      <div className="sm-skel-heading-row">
        <div className="sm-skel-heading-title" />
        <div className="sm-skel-heading-chip" />
        <div className="sm-skel-heading-chip" />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {Array.from({ length: cardCount }, (_, idx) => (
          <SubscriptionCardSkeleton key={idx} />
        ))}
      </div>
    </div>
  );
}

/**
 * Stageshow FamilyDetailsScreen Layout Skeleton
 */
export function FamilyDetailsSkeleton() {
  return (
    <div className="sm-screen-skeleton sm-details-skeleton" aria-label="Загрузка информации о семье" role="status">
      {/* Hero card */}
      <div className="sm-details-hero-skeleton">
        <div className="sm-details-hero-top">
          <div className="sm-skel-avatar" style={{ width: 48, height: 48 }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="sm-skel-bar" style={{ width: "80%", height: 20 }} />
            <div className="sm-skel-bar" style={{ width: "50%", height: 14, opacity: 0.6 }} />
          </div>
          <div className="sm-skel-bar" style={{ width: 64, height: 22, justifySelf: "end" }} />
        </div>
        <div style={{ display: "flex", gap: 6, paddingTop: 4 }}>
          {[0, 1, 2, 3, 4, 5].map((dot) => (
            <div key={dot} className="sm-skel-circle" />
          ))}
        </div>
      </div>

      {/* Payout & Requisites Box */}
      <div className="sm-details-section-skeleton">
        <div className="sm-skel-bar" style={{ width: 120, height: 16 }} />
        <div className="sm-skel-bar" style={{ width: "100%", height: 48, borderRadius: 10 }} />
      </div>

      {/* Members Section */}
      <div className="sm-details-section-skeleton">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div className="sm-skel-bar" style={{ width: 140, height: 16 }} />
          <div className="sm-skel-bar" style={{ width: 36, height: 14 }} />
        </div>
        {[0, 1, 2].map((member) => (
          <div key={member} className="sm-details-member-row">
            <div className="sm-skel-avatar-round" style={{ width: 36, height: 36 }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div className="sm-skel-bar" style={{ width: 110, height: 14 }} />
              <div className="sm-skel-bar" style={{ width: 70, height: 11, opacity: 0.6 }} />
            </div>
            <div className="sm-skel-bar" style={{ width: 44, height: 18, justifySelf: "end" }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Stageshow ActionsScreen Layout Skeleton
 */
export function ActionsScreenSkeleton({ cardCount = 3 }: { cardCount?: number }) {
  return (
    <div className="sm-screen-skeleton sm-my-families-skeleton" aria-label="Загрузка заявок" role="status">
      <div className="sm-skel-scope-switch" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <div className="sm-skel-scope-switch-item" />
        <div className="sm-skel-scope-switch-item" style={{ opacity: 0.4 }} />
      </div>

      <div className="sm-skel-heading-row">
        <div className="sm-skel-heading-chip" style={{ width: 50 }} />
        <div className="sm-skel-heading-chip" style={{ width: 80 }} />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {Array.from({ length: cardCount }, (_, idx) => (
          <SubscriptionCardSkeleton key={idx} />
        ))}
      </div>
    </div>
  );
}

/**
 * Stageshow Full App Shell Skeleton (1:1 с реальным экраном SubsMarket):
 * Шапка бренда, строка поиска, баннер, сетка 2×2 категорий, карточки и 4-вкладочный док.
 */
export function AppSkeleton({ label = "Загружаем SubsMarket..." }: { label?: string }) {
  return (
    <div className="sm-app-skeleton" role="status" aria-label={label}>
      {/* 1. Top Bar: SubsMarket brand logo + user avatar */}
      <header className="sm-app-skel-top">
        <div className="sm-app-skel-brand" />
        <div className="sm-app-skel-avatar" />
      </header>

      {/* 2. Full-width search bar */}
      <div className="sm-app-skel-search" />

      {/* 3. Banner */}
      <div className="sm-app-skel-banner" />

      {/* 4. Category Grid (2x2) */}
      <div className="sm-app-skel-grid">
        <div className="sm-app-skel-tile" />
        <div className="sm-app-skel-tile" />
        <div className="sm-app-skel-tile" />
        <div className="sm-app-skel-tile" />
      </div>

      {/* 5. Section Heading: "Популярное сейчас" */}
      <div className="sm-app-skel-section-head">
        <div className="sm-app-skel-section-title" />
        <div className="sm-app-skel-section-chip" />
      </div>

      {/* 6. Cards Feed */}
      <div className="sm-app-skel-feed">
        {[0, 1].map((idx) => (
          <SubscriptionCardSkeleton key={idx} />
        ))}
      </div>

      {/* 7. Bottom Navigation Dock: 4-tab Spotify style */}
      <nav className="sm-app-skel-dock" aria-label="Загрузка навигации">
        <div className="sm-app-skel-dock-nav">
          <div className="sm-app-skel-dock-tab">
            <div className="sm-app-skel-dock-icon" />
            <div className="sm-app-skel-dock-label" />
          </div>
          <div className="sm-app-skel-dock-tab">
            <div className="sm-app-skel-dock-icon" />
            <div className="sm-app-skel-dock-label" />
          </div>
          <div className="sm-app-skel-dock-tab">
            <div className="sm-app-skel-dock-icon" />
            <div className="sm-app-skel-dock-label" />
          </div>
          <div className="sm-app-skel-dock-tab">
            <div className="sm-app-skel-dock-icon" />
            <div className="sm-app-skel-dock-label" />
          </div>
        </div>
      </nav>
    </div>
  );
}
