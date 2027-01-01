import { useCallback, useEffect, useRef, useState, type TouchEvent, type WheelEvent } from "react";
import { SystemSymbol } from "../components/SystemSymbol";
import { EmptyState, Panel } from "../components/layout";
import { ProfileBodySkeleton } from "../components/skeleton";
import {
  formatMemberSince,
  ProfileBioSheet,
  ProfileHero,
  ProfileMeritExplainCard,
  ProfileOffersList,
  ProfilePayoutSheet,
  ProfilePersonalTracks,
  ProfileSettingsSheet,
  ProfileTrustBento
} from "../components/profile";
import { useMyProfile, usePublicProfile } from "../hooks/useApi";
import { useTelegramBackButton } from "../hooks/useTelegramAppEffects";
import { triggerTelegramImpact } from "../telegram";
import { readSavedPayout, type SavedPayoutRequisites } from "../utils/savedPayout";
import type { ProfileMeritBadge, User } from "../types";

export interface ProfileScreenProps {
  mode: "me" | "public";
  targetPublicName: string | null;
  currentUser: User | null;
  onBack: () => void;
  onOpenFamily: (familyId: string) => void;
  onOpenGigabytes: (listingId: string) => void;
  onOpenAccount: (listingId: string) => void;
}

export function ProfileScreen({
  mode,
  targetPublicName,
  currentUser,
  onBack,
  onOpenFamily,
  onOpenGigabytes,
  onOpenAccount
}: ProfileScreenProps) {
  const [isPreviewPublic, setIsPreviewPublic] = useState(false);
  const [isHeaderCollapsed, setIsHeaderCollapsed] = useState(false);
  const [selectedMeritKey, setSelectedMeritKey] = useState<ProfileMeritBadge["key"] | null>(null);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const [bioSheetOpen, setBioSheetOpen] = useState(false);
  const [payoutSheetOpen, setPayoutSheetOpen] = useState(false);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const [savedPayout, setSavedPayout] = useState<SavedPayoutRequisites | null>(() =>
    readSavedPayout(currentUser?.id ?? null)
  );
  const touchStartYRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    setIsPreviewPublic(false);
    setIsHeaderCollapsed(false);
    setSelectedMeritKey(null);
  }, [mode, targetPublicName]);

  useEffect(() => {
    setSavedPayout(readSavedPayout(currentUser?.id ?? null));
  }, [currentUser?.id]);

  const myProfileQuery = useMyProfile(mode === "me");
  const publicProfileQuery = usePublicProfile(mode === "public" ? targetPublicName : null);

  const activeQuery = mode === "me" ? myProfileQuery : publicProfileQuery;
  const profile = activeQuery.data ?? null;

  const isOwnerMode = mode === "me" && !isPreviewPublic;
  const rawPublicName =
    profile?.public_name ?? currentUser?.public_name ?? targetPublicName ?? "subsmarket";

  const collapseHeader = useCallback(() => setIsHeaderCollapsed(true), []);
  const expandHeader = useCallback(() => setIsHeaderCollapsed(false), []);

  function handleBackPress() {
    triggerTelegramImpact("light");
    if (isPreviewPublic) {
      setIsPreviewPublic(false);
      return;
    }
    onBack();
  }

  useTelegramBackButton(true, handleBackPress);

  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    touchStartYRef.current = event.touches[0].clientY;
    touchStartXRef.current = event.touches[0].clientX;
  }

  function handleTouchMove(event: TouchEvent<HTMLElement>) {
    if (touchStartYRef.current === null || touchStartXRef.current === null) return;
    const dy = event.touches[0].clientY - touchStartYRef.current;
    const dx = event.touches[0].clientX - touchStartXRef.current;
    if (Math.abs(dy) <= Math.abs(dx) * 1.15) return;
    if (dy < -14 && !isHeaderCollapsed) {
      setIsHeaderCollapsed(true);
    } else if (dy > 18 && isHeaderCollapsed) {
      setIsHeaderCollapsed(false);
    }
  }

  function handleTouchEnd() {
    touchStartYRef.current = null;
    touchStartXRef.current = null;
  }

  function handleWheel(event: WheelEvent<HTMLElement>) {
    if (event.deltaY > 10 && !isHeaderCollapsed) {
      setIsHeaderCollapsed(true);
    } else if (event.deltaY < -10 && isHeaderCollapsed) {
      setIsHeaderCollapsed(false);
    }
  }

  if (activeQuery.isError) {
    return (
      <div className="sm-profile-error-shell">
        <Panel title="Профиль">
          <div className="ui-feedback ui-feedback-error" role="alert">
            <strong>Не удалось загрузить профиль</strong>
            <p>Проверьте соединение и попробуйте снова.</p>
            <button
              type="button"
              className="create-quick-btn-primary"
              onClick={() => void activeQuery.refetch()}
            >
              <SystemSymbol name="repeat" size={16} />
              <span>Повторить</span>
            </button>
            <button type="button" className="my-expandable-pill-btn" onClick={onBack}>
              <SystemSymbol name="chevron.backward" size={16} />
              <span>Назад</span>
            </button>
          </div>
        </Panel>
      </div>
    );
  }

  if (activeQuery.isLoading || !profile) {
    return (
      <div className="sm-profile-screen" data-testid="profile-screen">
        <ProfileHero
          displayName={rawPublicName}
          publicName={rawPublicName}
          subline="Загружаем профиль"
          heroPhoto={null}
          isOwnerMode={false}
          isPreviewPublic={false}
          isTrustedOrganizer={false}
          isCollapsed={false}
          onPhotoError={setFailedPhotoUrl}
          onBack={handleBackPress}
          onPreviewPublic={() => undefined}
          onOpenSettings={() => undefined}
        />
        <div className="sm-profile-body">
          <ProfileBodySkeleton />
        </div>
      </div>
    );
  }

  const displayName = isOwnerMode
    ? (currentUser?.first_name || profile.public_name)
    : profile.public_name;
  const subline = isOwnerMode
    ? `${profile.public_name} · ${formatMemberSince(profile.member_since, true)}`
    : formatMemberSince(profile.member_since, false);
  const heroPhoto =
    isOwnerMode && currentUser?.photo_url && failedPhotoUrl !== currentUser.photo_url
      ? currentUser.photo_url
      : null;

  const meritBadges = profile.merit_badges ?? [];
  const selectedMeritBadge =
    meritBadges.find(
      (item) => item.key === selectedMeritKey && (isOwnerMode || item.earned)
    ) ?? null;

  return (
    <div
      className={`sm-profile-screen${isHeaderCollapsed ? " is-header-collapsed" : ""}`}
      data-testid="profile-screen"
      data-profile-mode={isOwnerMode ? "owner" : "public"}
    >
      <div
        className="sm-profile-top-gesture"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onWheel={handleWheel}
      >
        <ProfileHero
          displayName={displayName}
          publicName={profile.public_name}
          subline={subline}
          heroPhoto={heroPhoto}
          isOwnerMode={isOwnerMode}
          isPreviewPublic={isPreviewPublic}
          isTrustedOrganizer={profile.is_trusted_organizer}
          meritBadges={meritBadges}
          selectedMeritKey={selectedMeritBadge?.key ?? null}
          isCollapsed={isHeaderCollapsed}
          onPhotoError={setFailedPhotoUrl}
          onBack={handleBackPress}
          onPreviewPublic={() => {
            triggerTelegramImpact("light");
            setSelectedMeritKey(null);
            setIsPreviewPublic(true);
          }}
          onOpenSettings={() => {
            triggerTelegramImpact("light");
            setSettingsSheetOpen(true);
          }}
          onSelectMeritBadge={(key) => {
            setSelectedMeritKey((prev) => (prev === key ? null : key));
          }}
        />
      </div>

      <main className="sm-profile-body">
        <div
          className="sm-profile-cards-header"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onWheel={handleWheel}
        >
          <ProfileMeritExplainCard
            badge={selectedMeritBadge}
            isOwnerMode={isOwnerMode}
            onClose={() => setSelectedMeritKey(null)}
          />
          <ProfileTrustBento profile={profile} />
          {isOwnerMode && (profile.personal_tracks?.length ?? 0) > 0 ? (
            <ProfilePersonalTracks tracks={profile.personal_tracks ?? []} />
          ) : null}

          {profile.bio ? (
            isOwnerMode ? (
              <button
                type="button"
                className="sm-profile-bio-card is-editable"
                data-testid="profile-bio-card"
                onClick={() => {
                  triggerTelegramImpact("light");
                  setBioSheetOpen(true);
                }}
              >
                <span className="sm-profile-bio-text">{profile.bio}</span>
                <span className="sm-profile-bio-action" aria-label="Изменить">
                  <SystemSymbol name="pencil" size={14} />
                </span>
              </button>
            ) : (
              <div className="sm-profile-bio-card" data-testid="profile-bio-card">
                <span className="sm-profile-bio-text">{profile.bio}</span>
              </div>
            )
          ) : null}
        </div>

        {profile.public_name ? (
          <ProfileOffersList
            profile={profile}
            allowInlineFamilyExpand={!isOwnerMode}
            isHeaderCollapsed={isHeaderCollapsed}
            onCollapseHeader={collapseHeader}
            onExpandHeader={expandHeader}
            onOpenFamily={onOpenFamily}
            onOpenGigabytes={onOpenGigabytes}
            onOpenAccount={onOpenAccount}
          />
        ) : (
          <EmptyState title="Профиль недоступен">Попробуйте открыть позже.</EmptyState>
        )}
      </main>

      {settingsSheetOpen && isOwnerMode ? (
        <ProfileSettingsSheet
          publicName={profile.public_name}
          bio={profile.bio}
          savedPayout={savedPayout}
          onOpenBio={() => setBioSheetOpen(true)}
          onOpenPayout={() => setPayoutSheetOpen(true)}
          onOpenPreview={() => setIsPreviewPublic(true)}
          onClose={() => setSettingsSheetOpen(false)}
        />
      ) : null}

      {bioSheetOpen ? (
        <ProfileBioSheet
          initialBio={profile.bio}
          onClose={() => setBioSheetOpen(false)}
        />
      ) : null}

      {payoutSheetOpen && currentUser ? (
        <ProfilePayoutSheet
          userId={currentUser.id}
          initialPayout={savedPayout}
          onSaved={setSavedPayout}
          onClose={() => setPayoutSheetOpen(false)}
        />
      ) : null}
    </div>
  );
}
