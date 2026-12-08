import { useState } from "react";
import { SystemSymbol } from "../SystemSymbol";
import { formatDate } from "../../format";
import { memberRemovalReasonLabels, ownerMemberHint, paymentKindText } from "../../labels";
import type {
  FamilyMember,
  FamilyMemberRemovalReason,
  FamilyPayment,
  FamilyPeriod
} from "../../types";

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
  familyPeriod,
  busy = false,
  embedded = false,
  onOpenChat,
  onAccessProvided,
  onRemindAccess,
  onCancelBeforeAccess,
  onRemoveMember,
  onConfirmPayment,
  onNotReceived,
  onRecordPrepayment
}: FamilyMemberOwnerDrawerProps) {
  const [contactCopied, setContactCopied] = useState(false);
  const [prepayOpen, setPrepayOpen] = useState(false);
  const [prepayPeriods, setPrepayPeriods] = useState(1);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeReason, setRemoveReason] = useState<FamilyMemberRemovalReason>("no_payment");

  const canRemove =
    Boolean(onRemoveMember) &&
    ["awaiting_confirmation", "payment_due", "active"].includes(member.status);
  const prepayOptions = familyPeriod === "yearly" ? [1] : [1, 2, 3, 6, 12];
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
      {showHint ? <span className="member-drawer-hint">{hintText}</span> : null}

      {(member.status === "awaiting_access" && member.join_contact_kind && member.join_contact) ||
      openPayment ? (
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
            Доступ выдан
          </button>
          {onCancelBeforeAccess ? (
            <button
              type="button"
              className="member-drawer-btn is-secondary"
              data-testid="cancel-before-access-button"
              disabled={busy}
              onClick={() => void onCancelBeforeAccess(member)}
            >
              Отменить
            </button>
          ) : null}
          {memberUsername && onOpenChat ? (
            <button
              type="button"
              className="member-drawer-icon-btn"
              aria-label="Написать в Telegram"
              title="Написать в Telegram"
              onClick={() => onOpenChat(memberUsername)}
            >
              <SystemSymbol name="paperplane" size={15} />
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
            Напомнить о доступе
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
            onClick={() => void onConfirmPayment(reportedPayment)}
          >
            Подтвердить оплату
          </button>
          {onNotReceived ? (
            <button
              type="button"
              className="member-drawer-btn is-secondary"
              data-testid="payment-not-received-button"
              disabled={busy}
              onClick={() => void onNotReceived(reportedPayment)}
            >
              Не получил
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Prepayment inline disclosure (active members only) */}
      {member.status === "active" && onRecordPrepayment && prepayOpen ? (
        <div className="member-drawer-subblock">
          <span className="member-drawer-sublabel">Оплачено периодов вперёд</span>
          <div className="member-drawer-chips">
            {prepayOptions.map((count) => (
              <button
                key={count}
                type="button"
                className={`member-drawer-chip${prepayPeriods === count ? " is-selected" : ""}`}
                onClick={() => setPrepayPeriods(count)}
              >
                {count} {familyPeriod === "yearly" ? "год" : "мес."}
              </button>
            ))}
          </div>
          <div className="member-drawer-actions">
            <button
              type="button"
              className="member-drawer-btn is-secondary"
              onClick={() => setPrepayOpen(false)}
            >
              Отмена
            </button>
            <button
              type="button"
              className="member-drawer-btn is-primary"
              data-testid="owner-record-prepayment-button"
              disabled={busy}
              onClick={() => {
                void onRecordPrepayment(member, prepayPeriods);
                setPrepayOpen(false);
              }}
            >
              Отметить
            </button>
          </div>
        </div>
      ) : null}

      {/* Removal reason chips disclosure */}
      {canRemove && removeOpen ? (
        <div className="member-drawer-subblock">
          <span className="member-drawer-sublabel">Причина исключения</span>
          <div className="member-drawer-chips">
            {(Object.entries(memberRemovalReasonLabels) as Array<[FamilyMemberRemovalReason, string]>).map(
              ([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`member-drawer-chip${removeReason === value ? " is-selected" : ""}`}
                  onClick={() => setRemoveReason(value)}
                >
                  {label}
                </button>
              )
            )}
          </div>
          <div className="member-drawer-actions">
            <button
              type="button"
              className="member-drawer-btn is-secondary"
              onClick={() => setRemoveOpen(false)}
            >
              Отмена
            </button>
            <button
              type="button"
              className="member-drawer-btn is-danger"
              data-testid="remove-member-button"
              disabled={busy}
              onClick={() => void onRemoveMember?.(member, removeReason)}
            >
              Убрать из семьи
            </button>
          </div>
        </div>
      ) : null}

      {/* Clean balanced bottom utility row */}
      {member.status !== "awaiting_access" &&
      !removeOpen &&
      !prepayOpen &&
      (canRemove || (memberUsername && onOpenChat) || (member.status === "active" && onRecordPrepayment)) ? (
        <div className="member-drawer-actions">
          {member.status === "active" && onRecordPrepayment ? (
            <button
              type="button"
              className="member-drawer-btn is-secondary"
              onClick={() => setPrepayOpen(true)}
            >
              Предоплата
            </button>
          ) : memberUsername && onOpenChat ? (
            <button
              type="button"
              className="member-drawer-btn is-secondary"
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
              Убрать из семьи
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
