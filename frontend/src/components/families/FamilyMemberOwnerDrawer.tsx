import { useEffect, useRef, useState } from "react";
import { SystemSymbol } from "../SystemSymbol";
import { formatDate } from "../../format";
import { memberRemovalReasonLabels, ownerMemberHint, paymentKindText } from "../../labels";
import type {
  FamilyMember,
  FamilyMemberRemovalReason,
  FamilyPayment,
  FamilyPeriod
} from "../../types";

const COUNTDOWN_SECONDS = 5;

const CONTACT_LABELS: Record<string, string> = {
  gmail: "Gmail",
  apple_id: "Apple ID",
  email: "Почта",
  phone: "Номер"
};

function formatPaymentKind(kind: string): string {
  const raw = paymentKindText(kind);
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
}

type PendingAction = {
  id: number;
  label: string;
  tone: "primary" | "danger" | "neutral";
  run: () => Promise<unknown>;
};

export interface FamilyMemberOwnerDrawerProps {
  member: FamilyMember;
  payments: FamilyPayment[];
  familyPeriod: FamilyPeriod;
  busy?: boolean;
  embedded?: boolean;
  onOpenChat?: (username: string) => void;
  onAccessProvided?: (member: FamilyMember) => Promise<unknown>;
  onRemindAccess?: (member: FamilyMember) => Promise<unknown>;
  onCancelBeforeAccess?: (member: FamilyMember) => Promise<unknown>;
  onRemoveMember?: (member: FamilyMember, reason: FamilyMemberRemovalReason) => Promise<unknown>;
  onConfirmPayment?: (payment: FamilyPayment) => Promise<unknown>;
  onNotReceived?: (payment: FamilyPayment) => Promise<unknown>;
  onRecordPrepayment?: (member: FamilyMember, periods: number) => Promise<unknown>;
}

export function FamilyMemberOwnerDrawer({
  member,
  payments,
  busy = false,
  embedded = false,
  onOpenChat,
  onAccessProvided,
  onRemindAccess,
  onCancelBeforeAccess,
  onRemoveMember,
  onConfirmPayment,
  onNotReceived
}: FamilyMemberOwnerDrawerProps) {
  const [contactCopied, setContactCopied] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeReason, setRemoveReason] = useState<FamilyMemberRemovalReason>("no_payment");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const pendingRef = useRef<PendingAction | null>(null);

  useEffect(() => {
    pendingRef.current = pendingAction;
    if (!pendingAction) return;

    setSecondsLeft(COUNTDOWN_SECONDS);
    const intervalId = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);
    const timeoutId = window.setTimeout(() => {
      const current = pendingRef.current;
      if (current && current.id === pendingAction.id) {
        setPendingAction(null);
        setRemoveOpen(false);
        void current.run();
      }
    }, COUNTDOWN_SECONDS * 1000);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
    };
  }, [pendingAction]);

  const scheduleAction = (
    label: string,
    tone: PendingAction["tone"],
    run: () => Promise<unknown>
  ) => {
    if (busy) return;
    setPendingAction({ id: Date.now(), label, tone, run });
  };

  const cancelPendingAction = () => {
    setPendingAction(null);
  };

  const canRemove =
    Boolean(onRemoveMember) &&
    ["awaiting_confirmation", "payment_due", "active"].includes(member.status);
  const reportedPayment = payments.find((p) => p.status === "payment_reported");
  const openPayment =
    reportedPayment ??
    payments.find((p) => p.status === "due" || p.status === "overdue") ??
    payments[0] ??
    null;

  const memberUsername = member.user?.username ?? null;
  const showHint =
    !embedded &&
    (member.status === "awaiting_access" ||
      member.status === "awaiting_confirmation" ||
      Boolean(reportedPayment));
  const hintText =
    member.status === "awaiting_access" && member.access_issue_reported_at
      ? "Участник сообщил о проблеме с доступом. Проверьте приглашение и отправьте заново."
      : ownerMemberHint(reportedPayment ? "payment_reported" : member.status);

  return (
    <div className={embedded ? "member-drawer-embedded" : "member-drawer-panel"}>
      {showHint && !removeOpen ? <span className="member-drawer-hint">{hintText}</span> : null}

      {!removeOpen &&
      ((member.status === "awaiting_access" && member.join_contact_kind && member.join_contact) ||
        openPayment) ? (
        <div className="member-drawer-facts">
          {member.status === "awaiting_access" && member.join_contact_kind && member.join_contact ? (
            <div className="member-drawer-fact">
              <span className="member-drawer-label">
                {CONTACT_LABELS[member.join_contact_kind] ?? "Контакт"}
              </span>
              <button
                type="button"
                className="member-drawer-copy-btn"
                data-testid="owner-join-contact-copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(member.join_contact!).then(() => {
                    setContactCopied(true);
                    setTimeout(() => setContactCopied(false), 1800);
                  });
                }}
              >
                <span>{member.join_contact}</span>
                <SystemSymbol name={contactCopied ? "checkmark" : "doc.on.doc"} size={13} />
              </button>
            </div>
          ) : null}

          {openPayment ? (
            <>
              <div className="member-drawer-fact">
                <span className="member-drawer-label">{formatPaymentKind(openPayment.kind)}</span>
                <span className="member-drawer-value member-drawer-value--amount">
                  {openPayment.amount_kzt.toLocaleString("ru-KZ")} ₸
                </span>
              </div>
              <div className="member-drawer-fact">
                <span className="member-drawer-label">
                  {openPayment.status === "paid" ? "Статус оплаты" : "Оплатить до"}
                </span>
                <span
                  className={`member-drawer-value member-drawer-value--num${
                    openPayment.status === "paid"
                      ? " is-success"
                      : openPayment.status === "overdue"
                        ? " is-danger"
                        : ""
                  }`}
                >
                  {openPayment.status === "paid" ? "Оплачено" : formatDate(openPayment.due_at)}
                </span>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {/* 5-second undo countdown bar for destructive / irreversible actions */}
      {pendingAction ? (
        <button
          key={pendingAction.id}
          type="button"
          className={`member-drawer-countdown is-${pendingAction.tone}`}
          onClick={cancelPendingAction}
          aria-live="polite"
        >
          <span className="member-drawer-countdown-fill" aria-hidden="true" />
          <span className="member-drawer-countdown-left">
            <SystemSymbol name="clock" size={14} />
            <span>
              {pendingAction.label} через {secondsLeft} с
            </span>
          </span>
          <span className="member-drawer-countdown-undo">Отмена</span>
        </button>
      ) : canRemove && removeOpen ? (
        /* Focused Apple HIG Inset Radio List for removal reason */
        <div className="member-drawer-subblock">
          <span className="member-drawer-sublabel">Почему убираете участника?</span>
          <div className="member-reason-list" role="radiogroup" aria-label="Причина исключения">
            {(
              Object.entries(memberRemovalReasonLabels) as Array<[FamilyMemberRemovalReason, string]>
            ).map(([value, label]) => {
              const selected = removeReason === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`member-reason-row${selected ? " is-selected" : ""}`}
                  onClick={() => setRemoveReason(value)}
                >
                  <span className="member-reason-label">{label}</span>
                  <span className="member-reason-check" aria-hidden="true">
                    {selected ? <SystemSymbol name="checkmark.circle" size={18} /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="member-drawer-actions">
            <button
              type="button"
              className="member-drawer-btn is-secondary"
              onClick={() => setRemoveOpen(false)}
            >
              <SystemSymbol name="xmark.circle" size={16} />
              <span>Отмена</span>
            </button>
            <button
              type="button"
              className="member-drawer-btn is-danger"
              data-testid="remove-member-button"
              disabled={busy}
              onClick={() =>
                scheduleAction("Удаление", "danger", () =>
                  onRemoveMember ? onRemoveMember(member, removeReason) : Promise.resolve()
                )
              }
            >
              <SystemSymbol name="trash" size={14} />
              <span>Убрать из семьи</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Step-specific primary actions */}
          {member.status === "awaiting_access" && onAccessProvided ? (
            <div className="member-drawer-actions-bar">
              <button
                type="button"
                className="member-drawer-btn is-primary"
                data-testid="access-provided-button"
                disabled={busy}
                onClick={() => void onAccessProvided(member)}
              >
                <SystemSymbol name="key" size={14} />
                <span>Выдан</span>
              </button>
              {onCancelBeforeAccess ? (
                <button
                  type="button"
                  className="member-drawer-btn is-secondary"
                  data-testid="cancel-before-access-button"
                  disabled={busy}
                  onClick={() =>
                    scheduleAction("Отмена доступа", "danger", () => onCancelBeforeAccess(member))
                  }
                >
                  <SystemSymbol name="xmark.circle" size={14} />
                  <span>Отмена</span>
                </button>
              ) : null}
              {memberUsername && onOpenChat ? (
                <button
                  type="button"
                  className="member-drawer-btn is-telegram"
                  aria-label="Написать в Telegram"
                  onClick={() => onOpenChat(memberUsername)}
                >
                  <SystemSymbol name="paperplane" size={14} />
                  <span>Чат</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {member.status === "awaiting_confirmation" && onRemindAccess ? (
            <div className="member-drawer-actions">
              <button
                type="button"
                className="member-drawer-btn is-secondary"
                data-testid="remind-access-button"
                disabled={busy}
                onClick={() => void onRemindAccess(member)}
              >
                <SystemSymbol name="bell" size={14} />
                <span>Напомнить о доступе</span>
              </button>
            </div>
          ) : null}

          {reportedPayment && onConfirmPayment ? (
            <div className="member-drawer-actions">
              <button
                type="button"
                className="member-drawer-btn is-primary"
                data-testid="confirm-payment-button"
                disabled={busy}
                onClick={() =>
                  scheduleAction("Подтверждение", "primary", () =>
                    onConfirmPayment(reportedPayment)
                  )
                }
              >
                <SystemSymbol name="checkmark.circle" size={14} />
                <span>Подтвердить</span>
              </button>
              {onNotReceived ? (
                <button
                  type="button"
                  className="member-drawer-btn is-secondary"
                  data-testid="payment-not-received-button"
                  disabled={busy}
                  onClick={() =>
                    scheduleAction("Отклонение", "danger", () => onNotReceived(reportedPayment))
                  }
                >
                  <SystemSymbol name="xmark.circle" size={14} />
                  <span>Не получил</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Clean balanced bottom utility row */}
          {member.status !== "awaiting_access" &&
          (canRemove || (memberUsername && onOpenChat)) ? (
            <div className="member-drawer-actions">
              {memberUsername && onOpenChat ? (
                <button
                  type="button"
                  className="member-drawer-btn is-telegram"
                  onClick={() => onOpenChat(memberUsername)}
                >
                  <SystemSymbol name="paperplane" size={14} />
                  <span>Написать</span>
                </button>
              ) : null}
              {canRemove ? (
                <button
                  type="button"
                  className="member-drawer-btn is-danger-subtle"
                  onClick={() => setRemoveOpen(true)}
                >
                  <SystemSymbol name="trash" size={14} />
                  <span>Убрать</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
