import { useState } from "react";
import { SystemSymbol } from "../SystemSymbol";
import { useToast } from "../ui";
import { canUseTelegramBackButton, triggerTelegramImpact } from "../../telegram";
import type { ProfileMeritBadge } from "../../types";
import { getHeroCoverGradient } from "./profileHelpers";
import { ProfileMeritPills } from "./ProfileMeritPills";

export function ProfileHero({
  displayName,
  publicName,
  subline,
  heroPhoto,
  isOwnerMode,
  isPreviewPublic,
  isTrustedOrganizer,
  meritBadges = [],
  selectedMeritKey = null,
  isCollapsed,
  onPhotoError,
  onBack,
  onPreviewPublic,
  onOpenSettings,
  onSelectMeritBadge
}: {
  displayName: string;
  publicName: string;
  subline: string;
  heroPhoto: string | null;
  isOwnerMode: boolean;
  isPreviewPublic: boolean;
  isTrustedOrganizer: boolean;
  meritBadges?: ProfileMeritBadge[];
  selectedMeritKey?: ProfileMeritBadge["key"] | null;
  isCollapsed: boolean;
  onPhotoError: (url: string) => void;
  onBack: () => void;
  onPreviewPublic: () => void;
  onOpenSettings: () => void;
  onSelectMeritBadge?: (key: ProfileMeritBadge["key"]) => void;
}) {
  const { toast } = useToast();
  const [nativeBack] = useState(canUseTelegramBackButton);

  function handleVerifiedTap() {
    triggerTelegramImpact("light");
    toast.info({
      title: "Проверенный организатор",
      description: "Профиль подтверждён, выдаёт доступ без нарушений"
    });
  }

  return (
    <>
      <div className={`sm-profile-topbar${isCollapsed ? " is-collapsed" : ""}`}>
        {nativeBack ? (
          <span className="sm-profile-topbar-spacer" aria-hidden="true" />
        ) : (
          <button
            type="button"
            className="sm-profile-glass-icon"
            aria-label={isPreviewPublic ? "Мой профиль" : "Назад"}
            data-testid="profile-back-btn"
            onClick={onBack}
          >
            <SystemSymbol name="chevron.backward" size={17} />
          </button>
        )}

        <div
          className={`sm-profile-topbar-identity${isCollapsed ? " is-visible" : ""}`}
          aria-hidden={!isCollapsed}
        >
          <span className="sm-profile-topbar-name">{displayName}</span>
          {isTrustedOrganizer ? (
            <span className="sm-profile-verified-seal is-compact" aria-hidden="true">
              <SystemSymbol name="verified.check" size={16} />
            </span>
          ) : null}
        </div>

        {isOwnerMode ? (
          <div className="sm-profile-hero-tools">
            <button
              type="button"
              className="sm-profile-glass-icon"
              aria-label="Как меня видят другие"
              title="Как меня видят другие"
              data-testid="profile-preview-toggle-btn"
              onClick={onPreviewPublic}
            >
              <SystemSymbol name="eye" size={17} />
            </button>
            <button
              type="button"
              className="sm-profile-glass-icon"
              aria-label="Управление профилем"
              title="Управление профилем"
              data-testid="profile-settings-btn"
              onClick={onOpenSettings}
            >
              <SystemSymbol name="gear" size={17} />
            </button>
          </div>
        ) : (
          <span className="sm-profile-topbar-spacer" aria-hidden="true" />
        )}
      </div>

      <div className={`sm-profile-hero-collapsible${isCollapsed ? " is-collapsed" : ""}`}>
        <div className="sm-profile-hero-collapsible-inner">
          <header className="sm-profile-hero">
            <div
              className="sm-profile-hero-art"
              style={{ background: getHeroCoverGradient(publicName) }}
            >
              {heroPhoto ? (
                <img
                  className="sm-profile-hero-photo"
                  src={heroPhoto}
                  alt=""
                  onError={() => onPhotoError(heroPhoto)}
                />
              ) : null}
            </div>
            <div className="sm-profile-hero-fade" />

            <div className="sm-profile-identity">
              <div className="sm-profile-name-row">
                <h1 data-testid="profile-display-name">{displayName}</h1>
                {isTrustedOrganizer ? (
                  <button
                    type="button"
                    className="sm-profile-verified-seal"
                    data-testid="profile-verified-badge"
                    aria-label="Проверенный организатор"
                    title="Проверенный организатор"
                    onClick={handleVerifiedTap}
                  >
                    <SystemSymbol name="verified.check" size={21} />
                  </button>
                ) : null}
              </div>
              <p className="sm-profile-tenure" data-testid="profile-tenure">
                {subline}
              </p>
              {onSelectMeritBadge ? (
                <ProfileMeritPills
                  badges={meritBadges}
                  isOwnerMode={isOwnerMode}
                  selectedKey={selectedMeritKey}
                  onSelect={onSelectMeritBadge}
                />
              ) : null}
            </div>
          </header>
        </div>
      </div>
    </>
  );
}
