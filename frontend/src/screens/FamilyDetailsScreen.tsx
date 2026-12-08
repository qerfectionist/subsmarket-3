import { useEffect, useRef, useState } from "react";
import { formatDate } from "../format";
import { Button as AppButton, Typography } from "../components/ui";
import { SystemSymbol } from "../components/SystemSymbol";
import { EmptyState, Panel } from "../components/layout";
import { FamilyDetailsSkeleton } from "../components/skeleton";
import { RequisiteBox } from "../components/RequisiteBox";
import { JoinRequestForm } from "../components/families/JoinRequestForm";
import {
  FamilySubscriptionCard,
  FamilyActionInbox,
  FamilyOnboardingTracker,
  FamilyMembersList,
  FamilyHistoryDrawer,
  FamilyEditScreen,
  FamilyManageSection
} from "../components/families";
import { FamilyPaymentSection } from "../components/families/FamilyPaymentSection";
import type {
  FamilyAuditLog,
  FamilyInvite,
  FamilyMember,
  FamilyMemberRemovalReason,
  FamilyPayment,
  FamilyRequest,
  FamilyRequestCreate,
  FamilyView,
  OwnerFamilyDetails,
  PaymentRequisite
} from "../types";
import {
  canUseTelegramMainButton,
  hideTelegramMainButton,
  openTelegramUser,
  setTelegramMainButton,
  triggerTelegramImpact
} from "../telegram";
import { useEventIndicator } from "../hooks/useEventIndicator";

export function FamilyDetailsScreen({
  view,
  requisite,
  busy,
  isLoading,
  loadError,
  ownerDetails,
  auditLogs,
  invite,
  onBack,
  onRefresh,
  onCreateRequest,
  onConfirmAccess,
  onReportAccessIssue,
  onGetRequisite,
  onReportPayment,
  onCancelPaymentReport,
  onCreateInvite,
  onRotateInvite,
  onDisableInvite,
  onUpdateVisibility,
  onConfirmAvailability,
  onApproveRequest,
  onRejectRequest,
  onNavigateToActions,
  onLoadOwnerDetails,
  onUpdateDescription,
  onUpdatePrice,
  onUpdatePaymentDay,
  onCloseFamily,
  onAccessProvided,
  onRemindAccess,
  onCancelBeforeAccess,
  onRemoveMember,
  onConfirmPayment,
  onNotReceived,
  onRecordPrepayment,
  onAcknowledgeClosing,
  onLeaveFamily,
  onCreatePrepayment,
  onClosingChange,
  onOpenProfile
}: {
  view: FamilyView | null;
  requisite: PaymentRequisite | null;
  auditLogs: FamilyAuditLog[];
  invite: FamilyInvite | null;
  busy: string | null;
  isLoading?: boolean;
  loadError?: boolean;
  ownerDetails?: OwnerFamilyDetails | null;
  onBack: () => void;
  onRefresh: () => void;
  onCreateRequest: (familyId: string, body: FamilyRequestCreate) => void;
  onConfirmAccess: (memberId: string) => void;
  onReportAccessIssue: (memberId: string) => void;
  onGetRequisite: (memberId: string) => void;
  onReportPayment: (payment: FamilyPayment) => Promise<unknown>;
  onCancelPaymentReport: (payment: FamilyPayment) => Promise<unknown>;
  onCreateInvite: (familyId: string) => void;
  onRotateInvite: (familyId: string) => void;
  onDisableInvite: (familyId: string) => void;
  onUpdateVisibility: (familyId: string, isSearchVisible: boolean) => void;
  onConfirmAvailability: (familyId: string) => void;
  onApproveRequest?: (requestId: string) => void;
  onRejectRequest?: (requestId: string) => void;
  onNavigateToActions?: () => void;
  onLoadOwnerDetails?: (familyId: string) => void;
  onUpdateDescription?: (familyId: string, description: string | null) => void;
  onUpdatePrice?: (familyId: string, totalPriceKzt: number) => void;
  onUpdatePaymentDay?: (familyId: string, paymentDay: number, nextPaymentDate: string) => void;
  onCloseFamily?: (familyId: string, closesOn: string) => void;
  onAccessProvided?: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onRemindAccess?: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onCancelBeforeAccess?: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onRemoveMember?: (familyId: string, member: FamilyMember, reason: FamilyMemberRemovalReason) => Promise<unknown>;
  onConfirmPayment?: (familyId: string, payment: FamilyPayment) => Promise<unknown>;
  onNotReceived?: (familyId: string, payment: FamilyPayment) => Promise<unknown>;
  onRecordPrepayment?: (familyId: string, member: FamilyMember, periods: number) => Promise<unknown>;
  onAcknowledgeClosing?: (familyId: string) => void;
  onLeaveFamily?: (memberId: string) => void;
  onCreatePrepayment?: (memberId: string) => void;
  onClosingChange?: (closing: boolean) => void;
  onOpenProfile?: (publicName: string) => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const familyId = view?.family?.id;
  const latestHistorySig =
    auditLogs.length > 0 ? (auditLogs[0].id || auditLogs[0].created_at) : null;
  const { hasUnread: hasUnreadHistory, markSeen: markHistorySeen } =
    useEventIndicator(
      `subsmarket_history_seen_${familyId ?? ""}`,
      latestHistorySig
    );

  const handleBack = () => {
    if (isClosing) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    setIsClosing(true);
    onClosingChange?.(true);
    if (reducedMotion) {
      onBack();
      return;
    }
    setTimeout(() => {
      onBack();
    }, 175);
  };

  const initialMembership = view?.my_membership;
  const isOwner = initialMembership?.role === "owner";
  const isMember = Boolean(initialMembership && !isOwner);
  const isFamilyLocked = view?.family?.status === "closing" || view?.family?.status === "closed";
  const serviceName = view?.family?.service_name;
  const ownerUsername = view?.owner_username;
  const inviteCode = invite?.code;
  const membershipId = initialMembership?.id;
  const membershipStatus = initialMembership?.status;
  const loadedOwnerIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOwner || !familyId || !onLoadOwnerDetails) return;
    if (ownerDetails || loadedOwnerIdRef.current === familyId) return;
    loadedOwnerIdRef.current = familyId;
    onLoadOwnerDetails(familyId);
  }, [isOwner, familyId, ownerDetails, onLoadOwnerDetails]);

  // Setup Telegram MainButton (all hooks must precede early returns)
  useEffect(() => {
    if (!canUseTelegramMainButton()) return;
    if (editing) return;

    if (isOwner && !isFamilyLocked && inviteCode) {
      return setTelegramMainButton(`Поделиться инвайт-кодом ${inviteCode}`, () => {
        void copyInviteCode(inviteCode);
      });
    }

    if (membershipStatus === "awaiting_confirmation" && membershipId) {
      return setTelegramMainButton("Всё работает (Подтвердить доступ)", () => {
        onConfirmAccess(membershipId);
      });
    }

    if (isMember && ownerUsername && serviceName) {
      return setTelegramMainButton("Написать владельцу в Telegram", () => {
        openTelegramUser(
          ownerUsername,
          `Здравствуйте! Я участник вашей семьи ${serviceName} в SubsMarket.`
        );
      });
    }

    hideTelegramMainButton();
    return () => hideTelegramMainButton();
  }, [editing, isOwner, isMember, isFamilyLocked, membershipStatus, membershipId, inviteCode, ownerUsername, serviceName, onConfirmAccess]);

  if (loadError) {
    return (
      <Panel title="Семья">
        <div className="ui-feedback ui-feedback-error" role="alert">
          <strong>Не удалось открыть семью</strong>
          <p>Проверьте соединение и повторите загрузку.</p>
          <AppButton variant="secondary" onClick={onRefresh}>
            <SystemSymbol name="repeat" size={16} />
            <span>Повторить</span>
          </AppButton>
          <AppButton variant="tertiary" onClick={onBack}>
            <SystemSymbol name="chevron.backward" size={16} />
            <span>Назад</span>
          </AppButton>
        </div>
      </Panel>
    );
  }

  if (isLoading && !view) {
    return (
      <div className="family-details-page family-details-container">
        <header className="family-detail-topbar-modern">
          <div className="family-topbar-left">
            <button
              type="button"
              className="gb-back"
              aria-label="Назад"
              onClick={handleBack}
            >
              <SystemSymbol name="chevron.backward" size={20} />
            </button>
          </div>
          <Typography as="h1" variant="heading" level={4} className="family-topbar-title">
            Семья
          </Typography>
          <div className="family-topbar-right" />
        </header>
        <FamilyDetailsSkeleton />
      </div>
    );
  }

  if (!view) {
    return (
      <Panel
        title="Семья"
        description="Откройте семью из поиска или из раздела Мои семьи."
        action={
          <AppButton type="button" size="sm" variant="secondary" onClick={onBack}>
            <SystemSymbol name="chevron.backward" size={15} />
            <span>Назад</span>
          </AppButton>
        }
      >
        <EmptyState title="Семья не выбрана">
          Выберите семью, чтобы посмотреть детали.
        </EmptyState>
      </Panel>
    );
  }

  const { family, my_membership: membership, my_request: request } = view;
  const isGuest = !membership && !request && view.can_request;
  const closingDateIso = (family.closes_at ?? family.next_payment_date ?? "").slice(0, 10);
  const closingDateFormatted = closingDateIso ? formatDate(closingDateIso) : "";

  // Requests and Members for the family
  const pendingRequests = ownerDetails?.requests ?? [];
  const familyMembers = ownerDetails?.members ?? (membership ? [membership] : []);
  const ownerName = view.owner_username || family.owner?.avatar_name || family.owner?.first_name || "owner";

  if (isOwner && editing) {
    return (
      <FamilyEditScreen
        family={family}
        requisite={requisite}
        ownerMemberId={membership?.id}
        owner={{ avatar_name: ownerName, photo_url: family.owner?.photo_url ?? null }}
        onCloseFamily={onCloseFamily}
        onCancel={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          onRefresh();
        }}
      />
    );
  }

  // Requisites visibility rule:
  // Owner always sees requisites.
  // Member sees requisites ONLY after access confirmed (Step 4 / active)
  const showRequisites =
    Boolean(requisite) &&
    (isOwner || (isMember && Boolean(membership?.access_confirmed_at)));

  return (
    <div className="family-details-page family-details-container">
      {/* Modern Top Navigation Bar */}
      <header className="family-detail-topbar-modern">
        <div className="family-topbar-left">
          <button
            type="button"
            className="gb-back"
            aria-label="Назад"
            onClick={handleBack}
          >
            <SystemSymbol name="chevron.backward" size={20} />
          </button>
        </div>

        <Typography as="h1" variant="heading" level={4} className="family-topbar-title">
          Семья
        </Typography>

        <div className="family-topbar-right">
          {(isOwner || isMember) && (
            <button
              type="button"
              className="history-icon-btn"
              onClick={() => {
                markHistorySeen();
                setHistoryOpen(true);
              }}
              aria-label="История семьи"
              title="История семьи"
            >
              <SystemSymbol name="clock" size={20} />
              {hasUnreadHistory && <span className="history-dot" />}
            </button>
          )}

          {isOwner && !isFamilyLocked && (
            <button
              type="button"
              className="settings-icon-btn"
              data-testid="owner-settings-toggle"
              aria-label="Редактировать семью"
              title="Редактировать семью"
              onClick={() => {
                triggerTelegramImpact("light");
                setEditing(true);
              }}
            >
              <SystemSymbol name="pencil" size={19} />
            </button>
          )}
        </div>
      </header>

      <div className="family-details-body">
        {isFamilyLocked ? (
          <div className="family-details-closing-banner" data-testid="family-closing-notice" role="status">
            <span className="family-sub-closing-icon" aria-hidden="true">
              <SystemSymbol name="lock" size={16} />
            </span>
            <div className="family-sub-closing-copy">
              <strong>
                {family.status === "closed"
                  ? "Семья закрыта"
                  : closingDateFormatted
                    ? `Семья закрыта до ${closingDateFormatted}`
                    : "Семья закрыта"}
              </strong>
              <span>До конца срока ничего менять и добавлять участников нельзя</span>
            </div>
          </div>
        ) : null}

        {/* 1. Subscription Overview Card */}
        <FamilySubscriptionCard
        family={family}
        invite={invite}
        isOwner={isOwner}
        showSlotsRow={!isOwner && !isMember}
        ownerUsername={view.owner_username}
        rules={view.join?.rules ?? []}
        busy={busy}
        onRotateInvite={onRotateInvite}
        onUpdateVisibility={onUpdateVisibility}
        onCopyInvite={copyInviteCode}
        onOpenProfile={onOpenProfile}
        onOpenOwnerChat={() => {
          if (view.owner_username) {
            openTelegramUser(
              view.owner_username,
              `Здравствуйте, я участник вашей семьи ${family.service_name} в SubsMarket.`
            );
          }
        }}
      />

      {/* 2A. Owner Action Inbox (shown only to Owner when requests exist) */}
      {isOwner && !isFamilyLocked && onApproveRequest && onRejectRequest && (
        <FamilyActionInbox
          requests={pendingRequests}
          busy={busy}
          onApprove={onApproveRequest}
          onReject={onRejectRequest}
          onNavigateToActions={onNavigateToActions}
        />
      )}

      {/* 2B. Member Onboarding Tracker (never shown to Owner!) */}
      {!isOwner && (membership || request) && (
        <FamilyOnboardingTracker
          membership={membership}
          request={request}
          payments={view.my_payments}
          busy={busy}
          ownerUsername={view.owner_username}
          onConfirmAccess={onConfirmAccess}
          onReportAccessIssue={onReportAccessIssue}
          onOpenOwnerChat={() => {
            if (view.owner_username) {
              openTelegramUser(
                view.owner_username,
                `Здравствуйте, я участник вашей семьи ${family.service_name} в SubsMarket.`
              );
            }
          }}
        />
      )}

      {/* 2C. Public Guest Join Request Form */}
      {isGuest && (
        <section className="family-detail-join" aria-label="Заявка в семью">
          <JoinRequestForm
            busy={busy !== null}
            onSubmit={(body) => onCreateRequest(family.id, body)}
          />
        </section>
      )}

      {/* 3. Family Members List (unified owner management + member roster) */}
      {(isOwner || isMember) && (
        <FamilyMembersList
          members={familyMembers}
          ownerName={ownerName}
          ownerPublicName={family.owner?.avatar_name}
          ownerPhotoUrl={family.owner?.photo_url}
          isOwner={isOwner}
          isLocked={isFamilyLocked}
          freeSlots={isFamilyLocked ? 0 : family.free_slots}
          maxMembers={family.max_members}
          inviteCode={isFamilyLocked ? null : invite?.code}
          serviceName={family.service_name}
          familyPeriod={family.period}
          paymentsByMemberId={ownerDetails?.paymentsByMemberId}
          busy={busy !== null}
          onCopyInvite={isFamilyLocked ? undefined : copyInviteCode}
          onCreateInvite={isFamilyLocked ? undefined : () => onCreateInvite(family.id)}
          onRotateInvite={isFamilyLocked ? undefined : () => onRotateInvite(family.id)}
          onOpenProfile={onOpenProfile}
          onOpenChat={(username) => {
            openTelegramUser(
              username,
              `Здравствуйте, я участник вашей семьи ${family.service_name} в SubsMarket.`
            );
          }}
          onAccessProvided={
            isOwner && onAccessProvided ? (m) => onAccessProvided(family.id, m) : undefined
          }
          onRemindAccess={
            isOwner && onRemindAccess ? (m) => onRemindAccess(family.id, m) : undefined
          }
          onCancelBeforeAccess={
            isOwner && onCancelBeforeAccess ? (m) => onCancelBeforeAccess(family.id, m) : undefined
          }
          onRemoveMember={
            isOwner && onRemoveMember ? (m, reason) => onRemoveMember(family.id, m, reason) : undefined
          }
          onConfirmPayment={
            isOwner && onConfirmPayment ? (p) => onConfirmPayment(family.id, p) : undefined
          }
          onNotReceived={
            isOwner && onNotReceived ? (p) => onNotReceived(family.id, p) : undefined
          }
          onRecordPrepayment={
            isOwner && onRecordPrepayment
              ? (m, periods) => onRecordPrepayment(family.id, m, periods)
              : undefined
          }
        />
      )}

      {/* 4. Kaspi Gold Requisites (Hidden during steps 1-3 for members) */}
      {showRequisites && requisite && <RequisiteBox requisite={requisite} />}

      {/* 5. Payments list */}
      {membership && (
        <FamilyPaymentSection
          payments={view.my_payments}
          onReportPayment={onReportPayment}
          onCancelPaymentReport={onCancelPaymentReport}
        />
      )}

      {/* 6. Member Actions (owner management now lives seamlessly inside Состав семьи) */}
      {!isOwner && (
        <FamilyManageSection
          family={family}
          membership={membership}
          invite={invite}
          ownerDetails={ownerDetails ?? null}
          hasRequisite={Boolean(requisite)}
          busy={busy}
          onLoadOwnerDetails={onLoadOwnerDetails}
          onCreateInvite={onCreateInvite}
          onRotateInvite={onRotateInvite}
          onDisableInvite={onDisableInvite}
          onUpdateDescription={onUpdateDescription}
          onUpdatePrice={onUpdatePrice}
          onUpdatePaymentDay={onUpdatePaymentDay}
          onCloseFamily={onCloseFamily}
          onConfirmAvailability={onConfirmAvailability}
          onApproveRequest={
            onApproveRequest
              ? (_familyId, req: FamilyRequest) => Promise.resolve(onApproveRequest(req.id))
              : undefined
          }
          onRejectRequest={
            onRejectRequest
              ? (_familyId, req: FamilyRequest) => Promise.resolve(onRejectRequest(req.id))
              : undefined
          }
          onAccessProvided={onAccessProvided}
          onRemindAccess={onRemindAccess}
          onCancelBeforeAccess={onCancelBeforeAccess}
          onRemoveMember={onRemoveMember}
          onConfirmPayment={onConfirmPayment}
          onNotReceived={onNotReceived}
          onRecordPrepayment={onRecordPrepayment}
          onGetRequisite={onGetRequisite}
          onAcknowledgeClosing={onAcknowledgeClosing}
          onLeaveFamily={onLeaveFamily}
          onCreatePrepayment={onCreatePrepayment}
        />
      )}
      </div>

      {/* 5. History Drawer (Lightyear Style Timeline) */}
      <FamilyHistoryDrawer
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        logs={auditLogs}
        serviceSlug={family.service_slug}
        serviceName={family.service_name}
        familyType={family.family_type}
      />
    </div>
  );
}

async function copyInviteCode(code: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(code);
    return;
  }
  const input = document.createElement("textarea");
  input.value = code;
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  document.execCommand("copy");
  input.remove();
}
