import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Button as AppButton,
  Typography
} from "../ui";
import { useSegmentSwitchSwipe } from "../../hooks/useSegmentSwitchSwipe";

import { statusText } from "../../format";
import type {
  Family,
  FamilyMember,
  FamilyMemberRemovalReason,
  FamilyPayment,
  FamilyRequest,
  OwnerFamilyDetails
} from "../../types";
import { ownerMemberHint, paymentKindText, statusTone } from "../../labels";
import { OwnerMemberRemovalControl } from "./OwnerMemberRemovalControl";
import { OwnerPrepaymentControl } from "./OwnerPrepaymentControl";
import { PaymentList } from "./PaymentList";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";

function OwnerPanel({
  title,
  empty,
  children
}: {
  title: string;
  empty?: string;
  children?: ReactNode;
}) {
  return (
    <section className="owner-panel" aria-label={title}>
      {empty ? (
        <Typography as="p" variant="body" level={3} className="muted">
          {empty}
        </Typography>
      ) : children}
    </section>
  );
}

function OwnerListRow({
  title,
  subtitle,
  badge,
  badgeTone = "neutral",
  description,
  avatar,
  extra,
  children
}: {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: string;
  description?: string;
  avatar?: ReactNode;
  extra?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="owner-list-row">
      <div className="owner-list-head">
        <div className="owner-list-identity">
          {avatar}
          <div className="owner-list-meta">
            <strong className="owner-list-title">{title}</strong>
            {subtitle ? <span className="owner-list-subtitle">{subtitle}</span> : null}
          </div>
        </div>
        {badge ? (
          <span className={`member-status-chip is-${badgeTone}`}>
            {badgeTone === "success" ? <span className="status-dot" /> : null}
            <span>{badge}</span>
          </span>
        ) : null}
      </div>
      {description ? <p className="owner-list-desc">{description}</p> : null}
      {extra}
      {children ? <div className="row-actions owner-row-actions">{children}</div> : null}
    </article>
  );
}

const CONTACT_LABELS: Record<string, string> = {
  gmail: "Gmail",
  apple_id: "Apple ID",
  email: "Почта",
  phone: "Номер"
};

/** What the owner sends the invite to, with a copy button. */
function JoinContactLine({ kind, value }: { kind?: string | null; value?: string | null }) {
  const [copied, setCopied] = useState(false);
  if (!kind || !value) return null;
  return (
    <p className="owner-join-contact" data-testid="owner-join-contact">
      <span>{CONTACT_LABELS[kind] ?? "Контакт"}:</span>
      <strong>{value}</strong>
      <button
        type="button"
        data-testid="owner-join-contact-copy"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => setCopied(true));
        }}
      >
        <SystemSymbol name={copied ? "checkmark.circle" : "copy"} size={14} />
        <span>{copied ? "Скопировано" : "Копировать"}</span>
      </button>
    </p>
  );
}

export function OwnerDetails({
  family,
  details,
  onApprove,
  onReject,
  onAccessProvided,
  onRemindAccess,
  onCancelBeforeAccess,
  onRemove,
  onConfirmPayment,
  onNotReceived,
  onRecordPrepayment
}: {
  family: Family;
  details: OwnerFamilyDetails;
  onApprove: (request: FamilyRequest) => Promise<unknown>;
  onReject: (request: FamilyRequest) => Promise<unknown>;
  onAccessProvided: (member: FamilyMember) => Promise<unknown>;
  onRemindAccess: (member: FamilyMember) => Promise<unknown>;
  onCancelBeforeAccess: (member: FamilyMember) => Promise<unknown>;
  onRemove: (
    member: FamilyMember,
    reason: FamilyMemberRemovalReason
  ) => Promise<unknown>;
  onConfirmPayment: (payment: FamilyPayment) => Promise<unknown>;
  onNotReceived: (payment: FamilyPayment) => Promise<unknown>;
  onRecordPrepayment: (
    member: FamilyMember,
    periods: number
  ) => Promise<unknown>;
}) {
  const pendingPayments = details.members.flatMap((member) =>
    (details.paymentsByMemberId[member.id] ?? [])
      .filter((payment) => payment.status === "payment_reported")
      .map((payment) => ({ member, payment }))
  );
  const nonOwnerMembers = details.members.filter((member) => member.role !== "owner");
  const [ownerTab, setOwnerTab] = useState<"requests" | "members" | "payments">(
    details.requests.length > 0 ? "requests" : "members"
  );

  const ownerTabItems = ["requests", "members", "payments"] as const;
  const tabsNodeRef = useRef<HTMLDivElement | null>(null);
  const switchSwipe = useSegmentSwitchSwipe<"requests" | "members" | "payments">({
    items: ownerTabItems,
    value: ownerTab,
    onChange: setOwnerTab,
    onPositionChange: (pos, dragging) => {
      const node = tabsNodeRef.current;
      if (!node) return;
      node.style.setProperty("--owner-tab-pos", String(pos));
      if (dragging) node.dataset.scrubbing = "true";
      else delete node.dataset.scrubbing;
    }
  });
  const ownerTabIndex = Math.max(0, ownerTabItems.indexOf(ownerTab));

  useEffect(() => {
    if (details.requests.length === 0 && ownerTab === "requests") {
      setOwnerTab("members");
    }
  }, [details.requests.length, ownerTab]);

  return (
    <div className="owner-details">
      <div
        ref={(node) => {
          tabsNodeRef.current = node;
          switchSwipe.switchRef.current = node;
        }}
        className="owner-tabs segmented-control segmented-control-3"
        role="tablist"
        aria-label="Управление семьёй"
        style={{ "--owner-tab-pos": ownerTabIndex } as CSSProperties}
        {...switchSwipe.handlers}
      >
        <span className="owner-tabs-glider" aria-hidden="true" />
        <AppButton
          type="button"
          role="tab"
          aria-selected={ownerTab === "requests"}
          variant={ownerTab === "requests" ? "primary" : "tertiary"}
          size="sm"
          className={
            ownerTab === "requests"
              ? "segmented-option segmented-option-active"
              : "segmented-option"
          }
          onClick={() => setOwnerTab("requests")}
        >
          Заявки{details.requests.length > 0 ? ` ${details.requests.length}` : ""}
        </AppButton>
        <AppButton
          type="button"
          role="tab"
          aria-selected={ownerTab === "members"}
          variant={ownerTab === "members" ? "primary" : "tertiary"}
          size="sm"
          className={
            ownerTab === "members"
              ? "segmented-option segmented-option-active"
              : "segmented-option"
          }
          onClick={() => setOwnerTab("members")}
        >
          Участники{nonOwnerMembers.length > 0 ? ` ${nonOwnerMembers.length}` : ""}
        </AppButton>
        <AppButton
          type="button"
          role="tab"
          aria-selected={ownerTab === "payments"}
          variant={ownerTab === "payments" ? "primary" : "tertiary"}
          size="sm"
          className={
            ownerTab === "payments"
              ? "segmented-option segmented-option-active"
              : "segmented-option"
          }
          onClick={() => setOwnerTab("payments")}
        >
          Оплаты{pendingPayments.length > 0 ? ` ${pendingPayments.length}` : ""}
        </AppButton>
      </div>

      {ownerTab === "requests" && (
        <OwnerPanel
          title={`Заявки (${details.requests.length})`}
          empty={
            details.requests.length === 0
              ? "Новых заявок нет."
              : undefined
          }
        >
          {details.requests.map((request) => (
            <OwnerListRow
              key={request.id}
              avatar={<UserAvatar name={request.candidate.public_name || "Кандидат"} size={36} />}
              title={request.candidate.public_name || "Кандидат"}
              subtitle={undefined}
              description="Кандидат ждет решения владельца."
              extra={<JoinContactLine kind={request.join_contact_kind} value={request.join_contact} />}
            >
              <AppButton
                type="button"
                size="sm"
                data-testid="approve-request-button"
                onClick={() => void onApprove(request)}
              >
                <SystemSymbol name="checkmark.circle" size={16} />
                <span>Принять</span>
              </AppButton>
              <AppButton
                type="button"
                variant="secondary"
                size="sm"
                data-testid="reject-request-button"
                onClick={() => void onReject(request)}
              >
                <SystemSymbol name="xmark.circle" size={16} />
                <span>Отклонить</span>
              </AppButton>
            </OwnerListRow>
          ))}
        </OwnerPanel>
      )}

      {ownerTab === "members" && (
        <OwnerPanel
          title={`Участники (${nonOwnerMembers.length})`}
          empty={
            nonOwnerMembers.length === 0
              ? "У вас пока нет участников. Создайте приглашение или ожидайте заявки."
              : undefined
          }
        >
          {nonOwnerMembers.map((member) => (
            <div className="member-block" key={member.id}>
              <OwnerListRow
                avatar={<UserAvatar name={member.user.public_name || "Участник"} size={36} />}
                title={member.user.public_name || "Участник"}
                badge={statusText(member.status)}
                badgeTone={statusTone(member.status)}
                description={
                  member.status === "awaiting_access" && member.access_issue_reported_at
                    ? "Пишет, что доступ не работает. Проверьте приглашение и снова нажмите «Доступ выдан»."
                    : ownerMemberHint(member.status)
                }
                extra={
                  member.status === "awaiting_access" ? (
                    <JoinContactLine kind={member.join_contact_kind} value={member.join_contact} />
                  ) : null
                }
              >
                {member.status === "awaiting_access" && (
                  <>
                    <AppButton
                      type="button"
                      size="sm"
                      data-testid="access-provided-button"
                      onClick={() => void onAccessProvided(member)}
                    >
                      <SystemSymbol name="key" size={15} />
                      <span>Доступ выдан</span>
                    </AppButton>
                    <AppButton
                      type="button"
                      variant="danger-subtle"
                      size="sm"
                      data-testid="cancel-before-access-button"
                      onClick={() => void onCancelBeforeAccess(member)}
                    >
                      <SystemSymbol name="xmark.circle" size={16} />
                      <span>Отменить до доступа</span>
                    </AppButton>
                  </>
                )}
                {member.status === "awaiting_confirmation" && (
                  <AppButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="remind-access-button"
                    onClick={() => void onRemindAccess(member)}
                  >
                    <SystemSymbol name="bell" size={15} />
                    <span>Напомнить</span>
                  </AppButton>
                )}
              </OwnerListRow>
              <PaymentList
                payments={details.paymentsByMemberId[member.id] ?? []}
                ownerMode
                onConfirm={(payment) => onConfirmPayment(payment)}
                onNotReceived={(payment) => onNotReceived(payment)}
              />
              {member.status === "active" && (
                <OwnerPrepaymentControl
                  family={family}
                  member={member}
                  onRecord={onRecordPrepayment}
                />
              )}
              {["awaiting_confirmation", "payment_due", "active"].includes(
                member.status
              ) && <OwnerMemberRemovalControl member={member} onRemove={onRemove} />}
            </div>
          ))}
        </OwnerPanel>
      )}

      {ownerTab === "payments" && (
        <OwnerPanel
          title={`Оплаты на подтверждение (${pendingPayments.length})`}
          empty={
            pendingPayments.length === 0
              ? "Нет оплат, которые ждут подтверждения."
              : undefined
          }
        >
          {pendingPayments.map(({ member, payment }) => (
            <OwnerListRow
              key={payment.id}
              avatar={<UserAvatar name={member.user.public_name || "Участник"} size={36} />}
              title={member.user.public_name || "Участник"}
              subtitle={`${payment.amount_kzt.toLocaleString("ru-KZ")} ₸ — ${paymentKindText(payment.kind)}`}
              badge={statusText(payment.status)}
              badgeTone={statusTone(payment.status)}
              description="Проверьте перевод вне SubsMarket и подтвердите вручную."
            >
              <AppButton
                type="button"
                size="sm"
                data-testid="confirm-payment-button"
                onClick={() => void onConfirmPayment(payment)}
              >
                <SystemSymbol name="checkmark.circle" size={16} />
                <span>Подтвердить</span>
              </AppButton>
              <AppButton
                type="button"
                variant="danger-subtle"
                size="sm"
                data-testid="payment-not-received-button"
                onClick={() => void onNotReceived(payment)}
              >
                <SystemSymbol name="xmark.circle" size={16} />
                <span>Не получил</span>
              </AppButton>
            </OwnerListRow>
          ))}
        </OwnerPanel>
      )}
    </div>
  );
}
