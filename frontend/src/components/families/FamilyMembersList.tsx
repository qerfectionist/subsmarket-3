import { useMemo, useState } from "react";
import { sileo } from "sileo";
import { SystemSymbol, type SystemSymbolName } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { FamilyMemberOwnerDrawer } from "./FamilyMemberOwnerDrawer";
import type {
  FamilyMember,
  FamilyMemberRemovalReason,
  FamilyPayment,
  FamilyPeriod
} from "../../types";

interface FamilyMembersListProps {
  members: FamilyMember[];
  ownerName: string;
  ownerPublicName?: string | null;
  ownerPhotoUrl?: string | null;
  isOwner: boolean;
  isLocked?: boolean;
  freeSlots: number;
  maxMembers?: number;
  inviteCode?: string | null;
  serviceName?: string;
  familyPeriod?: FamilyPeriod;
  paymentsByMemberId?: Record<string, FamilyPayment[]>;
  busy?: boolean;
  onCopyInvite?: (code: string) => void;
  onCreateInvite?: () => void;
  onRotateInvite?: () => void;
  onOpenChat?: (username: string) => void;
  onOpenProfile?: (publicName: string) => void;
  onAccessProvided?: (member: FamilyMember) => Promise<unknown>;
  onRemindAccess?: (member: FamilyMember) => Promise<unknown>;
  onCancelBeforeAccess?: (member: FamilyMember) => Promise<unknown>;
  onRemoveMember?: (member: FamilyMember, reason: FamilyMemberRemovalReason) => Promise<unknown>;
  onConfirmPayment?: (payment: FamilyPayment) => Promise<unknown>;
  onNotReceived?: (payment: FamilyPayment) => Promise<unknown>;
  onRecordPrepayment?: (member: FamilyMember, periods: number) => Promise<unknown>;
}

type SlotSelection = "owner" | "invite" | string;

function formatMemberCount(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} участников`;
  if (mod10 === 1) return `${count} участник`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} участника`;
  return `${count} участников`;
}

function formatFreeSlots(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} свободных мест`;
  if (mod10 === 1) return "Свободное место";
  if (mod10 >= 2 && mod10 <= 4) return `${count} свободных места`;
  return `${count} свободных мест`;
}

function getMemberDotTone(
  member: FamilyMember,
  payments: FamilyPayment[]
): "success" | "info" | "warning" | "danger" | "neutral" {
  if (payments.some((p) => p.status === "payment_reported")) return "info";
  if (payments.some((p) => p.status === "overdue")) return "danger";
  if (member.status === "active") return "success";
  if (["payment_due", "awaiting_access", "awaiting_confirmation"].includes(member.status)) {
    return "warning";
  }
  return "neutral";
}

function getMemberStatusLabel(member: FamilyMember, payments: FamilyPayment[]): string {
  if (payments.some((p) => p.status === "payment_reported")) return "На проверке";
  if (payments.some((p) => p.status === "overdue")) return "Просрочено";
  if (member.status === "active") return "Активен";
  if (member.status === "payment_due") return "Не оплачено";
  if (member.status === "awaiting_access") return "Нужен доступ";
  if (member.status === "awaiting_confirmation") return "Проверяет доступ";
  return "Участник";
}

function getMemberStatusIcon(member: FamilyMember, payments: FamilyPayment[]): SystemSymbolName {
  if (payments.some((p) => p.status === "payment_reported")) return "clock";
  if (payments.some((p) => p.status === "overdue")) return "exclamationmark.circle";
  if (member.status === "active") return "checkmark.circle";
  if (member.status === "awaiting_access") return "key";
  return "clock";
}

function getMemberSubtitle(member: FamilyMember, payments: FamilyPayment[]): string {
  const reported = payments.find((p) => p.status === "payment_reported");
  if (reported) return "Отметил перевод — проверьте поступление";
  if (payments.some((p) => p.status === "overdue")) return "Оплата просрочена";
  if (member.status === "active") return "Доступ активен, оплата подтверждена";
  if (member.status === "payment_due") return "Доступ подтверждён — осталось получить перевод";
  if (member.status === "awaiting_confirmation") return "Проверяет приглашение в подписку";
  if (member.status === "awaiting_access") {
    return member.access_issue_reported_at
      ? "Сообщил о проблеме с доступом — проверьте приглашение"
      : "Добавьте участника в подписку и подтвердите";
  }
  return "Участник семьи";
}

export function FamilyMembersList({
  members,
  ownerName,
  ownerPublicName,
  ownerPhotoUrl,
  isOwner,
  isLocked = false,
  freeSlots,
  maxMembers,
  inviteCode,
  familyPeriod = "monthly",
  paymentsByMemberId,
  busy = false,
  onCopyInvite,
  onCreateInvite,
  onOpenChat,
  onOpenProfile,
  onAccessProvided,
  onRemindAccess,
  onCancelBeforeAccess,
  onRemoveMember,
  onConfirmPayment,
  onNotReceived,
  onRecordPrepayment
}: FamilyMembersListProps) {
  const [copied, setCopied] = useState(false);
  const nonOwnerMembers = useMemo(
    () => members.filter((m) => m.role !== "owner"),
    [members]
  );

  const canManageMembers = Boolean(
    isOwner && (onAccessProvided || onRemindAccess || onRemoveMember || onConfirmPayment)
  );
  const totalCount = members.length > 0 ? members.length : 1;
  const totalCapacity = maxMembers ?? totalCount + freeSlots;
  const ownerDisplayName = ownerPublicName || "Организатор";

  const formattedCode = inviteCode
    ? inviteCode.length === 6
      ? `${inviteCode.slice(0, 3)} ${inviteCode.slice(3)}`
      : `${inviteCode.slice(0, 4)} ${inviteCode.slice(4)}`
    : null;

  const defaultSelection: SlotSelection = useMemo(() => {
    if (canManageMembers) {
      const withReported = nonOwnerMembers.find((m) =>
        (paymentsByMemberId?.[m.id] ?? []).some((p) => p.status === "payment_reported")
      );
      if (withReported) return withReported.id;
      const awaitingAccess = nonOwnerMembers.find((m) => m.status === "awaiting_access");
      if (awaitingAccess) return awaitingAccess.id;
      const overdue = nonOwnerMembers.find((m) =>
        (paymentsByMemberId?.[m.id] ?? []).some((p) => p.status === "overdue")
      );
      if (overdue) return overdue.id;
      if (nonOwnerMembers[0]) return nonOwnerMembers[0].id;
      if (!isLocked && freeSlots > 0) return "invite";
    }
    return "owner";
  }, [canManageMembers, freeSlots, isLocked, nonOwnerMembers, paymentsByMemberId]);

  const [selectedSlot, setSelectedSlot] = useState<SlotSelection | null>(null);

  const activeSlot: SlotSelection = useMemo(() => {
    if (selectedSlot === "owner") return "owner";
    if (selectedSlot === "invite" && !isLocked && freeSlots > 0) return "invite";
    if (selectedSlot && nonOwnerMembers.some((m) => m.id === selectedSlot)) {
      return selectedSlot;
    }
    return defaultSelection;
  }, [defaultSelection, freeSlots, isLocked, nonOwnerMembers, selectedSlot]);

  const selectedMember = useMemo(
    () => nonOwnerMembers.find((m) => m.id === activeSlot) ?? null,
    [activeSlot, nonOwnerMembers]
  );

  const handleCopyInvite = (code: string) => {
    if (!onCopyInvite) return;
    onCopyInvite(code);
    setCopied(true);
    try {
      sileo.success({
        title: "Инвайт скопирован",
        description: formattedCode ?? code
      });
    } catch {}
    setTimeout(() => setCopied(false), 2000);
  };

  const visibleEmptySlots = !isLocked && freeSlots > 0 ? Math.min(freeSlots, Math.max(1, totalCapacity - (1 + nonOwnerMembers.length))) : 0;
  const totalStripSlots = 1 + nonOwnerMembers.length + visibleEmptySlots;
  const isScrollableStrip = totalStripSlots > 6;

  return (
    <section className="members-list-section" aria-label="Состав семьи">
      <div className="members-list-header">
        <span className="members-list-title">Состав семьи</span>
        <span className="members-list-counter">
          {isLocked
            ? formatMemberCount(totalCount)
            : `${totalCount} из ${totalCapacity} ${totalCapacity === 1 ? "места" : "мест"}`}
        </span>
      </div>

      <div className="members-list-rows members-roster-card">
        {/* Visual Seat Strip (Variant D — Apple Group / FaceTime HIG) */}
        <div
          className={`member-seat-strip${isScrollableStrip ? " is-scrollable" : ""}`}
          style={
            !isScrollableStrip
              ? { gridTemplateColumns: `repeat(${Math.max(totalStripSlots, 2)}, minmax(0, 1fr))` }
              : undefined
          }
          role="tablist"
          aria-label="Участники семьи"
        >
          {/* Owner seat */}
          <button
            type="button"
            role="tab"
            aria-selected={activeSlot === "owner"}
            aria-label={isOwner ? `Вы (${ownerDisplayName})` : ownerDisplayName}
            className={`member-seat-slot${activeSlot === "owner" ? " is-selected" : ""}`}
            onClick={() => setSelectedSlot("owner")}
          >
            <span className="member-seat-avatar-wrap member-seat-avatar-wrap--owner">
              <UserAvatar name={ownerDisplayName} photoUrl={ownerPhotoUrl} size={44} />
              <span className="member-seat-owner-badge" aria-hidden="true">
                <SystemSymbol name="crown.minimalistic" size={10} />
              </span>
            </span>
          </button>

          {/* Member seats */}
          {nonOwnerMembers.map((member) => {
            const memberPayments = paymentsByMemberId?.[member.id] ?? [];
            const displayName = member.user?.public_name || "Участник";
            const dotTone = getMemberDotTone(member, memberPayments);
            const isSelected = activeSlot === member.id;

            return (
              <button
                key={member.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`${displayName} — ${getMemberStatusLabel(member, memberPayments)}`}
                className={`member-seat-slot${isSelected ? " is-selected" : ""}`}
                onClick={() => setSelectedSlot(member.id)}
              >
                <span className="member-seat-avatar-wrap">
                  <UserAvatar name={displayName} size={44} />
                  <svg
                    className={`member-seat-dot is-${dotTone}`}
                    width="12"
                    height="12"
                    viewBox="0 0 12 12"
                    aria-hidden="true"
                  >
                    <circle cx="6" cy="6" r="6" className="member-seat-dot-cutout" />
                    <circle cx="6" cy="6" r="4" fill="currentColor" />
                  </svg>
                </span>
              </button>
            );
          })}

          {/* Free seat slots */}
          {Array.from({ length: visibleEmptySlots }).map((_, idx) => {
            const isSelected = activeSlot === "invite" && idx === 0;
            return (
              <button
                key={`empty-${idx}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label="Свободное место"
                className={`member-seat-slot${isSelected ? " is-selected" : ""}`}
                onClick={() => setSelectedSlot("invite")}
              >
                <span className="member-seat-avatar-wrap">
                  <span className="member-seat-plus">
                    <SystemSymbol name="plus" size={18} />
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Seat Detail Surface (Flush Inset) */}
        <div className="member-seat-detail" role="tabpanel">
          {activeSlot === "owner" ? (
            <div className="member-seat-detail-body">
              <div className="member-seat-detail-head">
                <div className="member-seat-detail-top">
                  <span className="member-seat-detail-name">{ownerDisplayName}</span>
                  <span className="member-seat-detail-status is-neutral">
                    <SystemSymbol name="crown.minimalistic" size={12} />
                    <span>{isOwner ? "Вы" : "Организатор"}</span>
                  </span>
                </div>
                <span className="member-seat-detail-sub">
                  {isOwner ? "Организатор семьи" : "Владелец подписки"}
                </span>
              </div>
              {!isOwner && (onOpenProfile || onOpenChat) ? (
                <div className="member-drawer-actions">
                  {onOpenProfile && ownerPublicName ? (
                    <button
                      type="button"
                      className="member-drawer-btn is-secondary"
                      onClick={() => onOpenProfile(ownerPublicName)}
                    >
                      <SystemSymbol name="person.crop.circle" size={14} />
                      <span>Профиль</span>
                    </button>
                  ) : null}
                  {onOpenChat ? (
                    <button
                      type="button"
                      className="member-drawer-btn is-telegram"
                      onClick={() => onOpenChat(ownerName)}
                    >
                      <SystemSymbol name="paperplane" size={14} />
                      <span>Написать</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : activeSlot === "invite" ? (
            <div className="member-seat-detail-body">
              <div className="member-seat-detail-head">
                <span className="member-seat-detail-name">{formatFreeSlots(freeSlots)}</span>
                <span className="member-seat-detail-sub">
                  {isOwner
                    ? "Поделитесь кодом — человек попадёт сразу в вашу семью"
                    : "В этой семье ещё есть свободные места"}
                </span>
              </div>
              {isOwner && inviteCode && onCopyInvite ? (
                <>
                  <div className="member-drawer-facts">
                    <div className="member-drawer-fact">
                      <span className="member-drawer-label">Инвайт-код</span>
                      <strong
                        className="invite-code-strong member-drawer-value"
                        data-testid="owner-invite-code"
                      >
                        {formattedCode ?? inviteCode}
                      </strong>
                    </div>
                  </div>
                  <div className="member-drawer-actions">
                    <button
                      type="button"
                      className="member-drawer-btn is-primary"
                      onClick={() => handleCopyInvite(inviteCode)}
                    >
                      <SystemSymbol name={copied ? "checkmark" : "doc.on.doc"} size={14} />
                      <span>{copied ? "Скопировано" : `Скопировать ${formattedCode ?? inviteCode}`}</span>
                    </button>
                  </div>
                </>
              ) : isOwner && onCreateInvite ? (
                <div className="member-drawer-actions">
                  <button
                    type="button"
                    className="member-drawer-btn is-primary"
                    disabled={busy}
                    onClick={onCreateInvite}
                  >
                    <SystemSymbol name="person.2.badge.plus" size={14} />
                    <span>Создать инвайт-код</span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : selectedMember ? (
            (() => {
              const selectedPayments = paymentsByMemberId?.[selectedMember.id] ?? [];
              const selectedTone = getMemberDotTone(selectedMember, selectedPayments);
              return (
                <div className="member-seat-detail-body">
                  <div className="member-seat-detail-head">
                    <div className="member-seat-detail-top">
                      <span className="member-seat-detail-name">
                        {selectedMember.user?.public_name || "Участник"}
                      </span>
                      <span className={`member-seat-detail-status is-${selectedTone}`}>
                        <SystemSymbol name={getMemberStatusIcon(selectedMember, selectedPayments)} size={12} />
                        <span>{getMemberStatusLabel(selectedMember, selectedPayments)}</span>
                      </span>
                    </div>
                    <span className="member-seat-detail-sub">
                      {getMemberSubtitle(selectedMember, selectedPayments)}
                    </span>
                  </div>

                  {canManageMembers ? (
                    <FamilyMemberOwnerDrawer
                      key={selectedMember.id}
                      member={selectedMember}
                      payments={selectedPayments}
                      familyPeriod={familyPeriod}
                      busy={busy}
                      embedded
                      onOpenChat={onOpenChat}
                      onAccessProvided={onAccessProvided}
                      onRemindAccess={onRemindAccess}
                      onCancelBeforeAccess={onCancelBeforeAccess}
                      onRemoveMember={onRemoveMember}
                      onConfirmPayment={onConfirmPayment}
                      onNotReceived={onNotReceived}
                      onRecordPrepayment={onRecordPrepayment}
                    />
                  ) : null}
                </div>
              );
            })()
          ) : null}
        </div>
      </div>
    </section>
  );
}
