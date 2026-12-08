import { SystemSymbol } from "../SystemSymbol";
import type { FamilyMember, FamilyPayment, FamilyRequest } from "../../types";

interface FamilyOnboardingTrackerProps {
  membership: FamilyMember | null;
  request: FamilyRequest | null;
  payments: FamilyPayment[];
  busy: string | null;
  ownerUsername: string | null;
  onConfirmAccess: (memberId: string) => void;
  onReportAccessIssue: (memberId: string) => void;
  onOpenOwnerChat: () => void;
}

export function FamilyOnboardingTracker({
  membership,
  request,
  payments,
  busy,
  ownerUsername,
  onConfirmAccess,
  onReportAccessIssue,
  onOpenOwnerChat
}: FamilyOnboardingTrackerProps) {
  // If member has confirmed access and paid, onboarding is completed
  const hasAccessConfirmed = Boolean(membership?.access_confirmed_at);
  const latestPayment = payments[0];
  const isPaid = latestPayment?.status === "paid";

  if (hasAccessConfirmed && isPaid) {
    return (
      <section className="onboarding-done-banner">
        <div className="onboarding-done-header">
          <div className="onboarding-done-title-wrap">
            <span className="step-status-dot" />
            <span className="onboarding-done-title">Вы в семье</span>
          </div>
          <span className="onboarding-done-status">Активна</span>
        </div>
        <p className="onboarding-done-desc">
          Доступ подтверждён. Реквизиты владельца для регулярных платежей указаны ниже.
        </p>
      </section>
    );
  }

  // Determine current active step (1 to 4)
  const hasRequest = Boolean(request || membership);
  const hasApproval = Boolean(membership);
  const hasAccessProvided = Boolean(membership?.access_provided_at);
  const isAwaitingConfirmation = membership?.status === "awaiting_confirmation";

  let currentStep = 1;
  if (hasAccessConfirmed) {
    currentStep = 4;
  } else if (hasAccessProvided || isAwaitingConfirmation) {
    currentStep = 3;
  } else if (hasApproval) {
    currentStep = 2;
  } else if (hasRequest) {
    currentStep = 1;
  }

  const stepsMeta = [
    { num: 1, label: "Заявка" },
    { num: 2, label: "Решение" },
    { num: 3, label: "Доступ" },
    { num: 4, label: "Оплата" }
  ];

  return (
    <section className="onboarding-tracker-section" aria-label="Этап вступления в семью">
      <div className="onboarding-tracker-header">
        <div className="onboarding-tracker-tag-wrap">
          <span className="onboarding-tracker-kicker">
            Этап вступления
          </span>
        </div>
        <span className="onboarding-step-counter">
          Шаг {currentStep} из 4
        </span>
      </div>

      {/* Connected 4-step Stepper */}
      <div className="stepper-nodes-row">
        {stepsMeta.map((s, idx) => {
          const isDone = s.num < currentStep;
          const isActive = s.num === currentStep;
          const circleClass = isDone
            ? "stepper-circle is-done"
            : isActive
            ? "stepper-circle is-active"
            : "stepper-circle is-pending";

          return (
            <div key={s.num} className="stepper-step-group">
              <div className="stepper-node">
                <div className={circleClass}>
                  {isDone ? <SystemSymbol name="checkmark" size={13} /> : s.num}
                </div>
                <span className={`stepper-label ${isActive ? "is-active" : ""}`}>
                  {s.label}
                </span>
              </div>
              {idx < stepsMeta.length - 1 && (
                <div className={`stepper-connector ${s.num < currentStep ? "is-done" : ""}`} />
              )}
            </div>
          );
        })}
      </div>

      {/* Contextual Step Box */}
      <div className="stepper-content-box">
        <div className="stepper-content-header">
          <span className="step-status-dot" />
          <div>
            <div className="step-title-text">
              {currentStep === 1 && "1. Заявка отправлена"}
              {currentStep === 2 && "2. Решение владельца"}
              {currentStep === 3 && "3. Проверка доступа к сервису"}
              {currentStep === 4 && "4. Оплата доли владельцу"}
            </div>
            <p className="step-desc-text">
              {currentStep === 1 && "Вы подали заявку. Владелец проверяет наличие свободных мест."}
              {currentStep === 2 && "Заявка одобрена владельцем. Ожидайте добавления в семейный тариф."}
              {currentStep === 3 && "Проверьте, что вас добавили в семью. Если всё работает — подтвердите доступ, чтобы перейти к оплате."}
              {currentStep === 4 && "Переведите оплату владельцу на Kaspi Gold по реквизитам ниже и отметьте перевод."}
            </p>
          </div>
        </div>

        {/* Action buttons on Step 3 */}
        {currentStep === 3 && membership && (
          <div className="step-actions-row">
            <button
              type="button"
              data-testid="detail-confirm-access-button"
              disabled={busy !== null}
              onClick={() => onConfirmAccess(membership.id)}
              className="step-confirm-btn"
            >
              <SystemSymbol name="checkmark" size={13} />
              <span>Всё работает</span>
            </button>
            <button
              type="button"
              data-testid="detail-access-issue-button"
              disabled={busy !== null}
              onClick={() => onReportAccessIssue(membership.id)}
              className="step-issue-btn"
            >
              <SystemSymbol name="exclamationmark.circle" size={14} />
              <span>Не работает</span>
            </button>
            {ownerUsername && (
              <button
                type="button"
                data-testid="owner-chat-button"
                onClick={onOpenOwnerChat}
                className="step-chat-btn"
                title="Написать владельцу в Telegram"
              >
                <SystemSymbol name="paperplane" size={13} />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
