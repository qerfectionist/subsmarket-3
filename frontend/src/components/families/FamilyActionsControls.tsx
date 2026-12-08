import { useEffect, useRef, useState, type ReactNode } from "react";
import { gsap } from "gsap";
import { getTodayKz } from "./createFamilyForm";
import { Button as AppButton, Input, TextArea, Typography, useToast } from "../ui";
import { SystemSymbol } from "../SystemSymbol";
import { formatError } from "../../format";
import { useReportAccessIssue } from "../../hooks/api";
import { triggerTelegramNotification } from "../../telegram";
import { scrollElementAboveDock } from "../../utils/scrollIntoViewAboveDock";
import type {
  Family,
  FamilyMember,
  FamilyMemberRemovalReason,
  FamilyPayment,
  MyFamily
} from "../../types";

export function hasPendingPaymentAction(item: MyFamily) {
  return item.payments.some((payment) =>
    ["due", "overdue", "payment_reported"].includes(payment.status)
  );
}

export function hasPendingAccessAction(item: MyFamily) {
  if (item.pending_requests_count > 0) return true;
  return ["awaiting_access", "awaiting_confirmation"].includes(item.membership.status);
}

export function hasPendingFamilyAction(item: MyFamily) {
  return hasPendingAccessAction(item) || hasPendingPaymentAction(item);
}

export function getMemberStep(member: FamilyMember, payment?: FamilyPayment) {
  if (member.status === "awaiting_access") {
    return {
      tone: "info",
      title: "Ждите доступ от владельца",
      text: "Деньги переводить пока не нужно. Сначала владелец добавляет вас в подписку."
    };
  }
  if (member.status === "awaiting_confirmation") {
    return {
      tone: "warning",
      title: "Проверьте доступ",
      text: "Если подписка работает, нажмите «Всё работает» — откроются реквизиты. Если нет — «Не работает», владелец получит уведомление."
    };
  }
  if (member.status === "removal_pending") {
    return {
      tone: "danger",
      title: "Удаление обрабатывается",
      text: "Это старое отложенное удаление. Новых действий от вас не требуется."
    };
  }
  if (payment?.status === "due" || payment?.status === "overdue") {
    return {
      tone: payment.status === "overdue" ? "danger" : "warning",
      title: "Оплатите владельцу",
      text: "Перевод идет напрямую владельцу. После перевода нажмите «Оплатил»."
    };
  }
  if (payment?.status === "payment_reported") {
    return {
      tone: "info",
      title: "Ждите подтверждение владельца",
      text: "Вы отметили оплату. Владелец должен вручную подтвердить получение."
    };
  }
  return {
    tone: "success",
    title: "Все в порядке",
    text: "Активных действий сейчас нет. Следующее напоминание придет перед датой оплаты."
  };
}

export function MemberNextStep({
  member,
  payments
}: {
  member: FamilyMember;
  payments: FamilyPayment[];
}) {
  const openPayment = payments.find((payment) =>
    ["due", "overdue", "payment_reported"].includes(payment.status)
  );
  const step = getMemberStep(member, openPayment);

  return (
    <div className={`member-next-step member-next-step-${step.tone}`}>
      <span>Мой следующий шаг</span>
      <strong>{step.title}</strong>
      <p>{step.text}</p>
    </div>
  );
}

export function OwnerWorkSummary({
  pendingRequestsCount,
  activeMembersCount,
  maxMembers,
  freeSlots
}: {
  pendingRequestsCount: number;
  activeMembersCount: number;
  maxMembers: number;
  freeSlots: number;
}) {
  return (
    <div className="owner-work-summary">
      <div>
        <span>Новые заявки</span>
        <strong>{pendingRequestsCount}</strong>
      </div>
      <div>
        <span>Участники</span>
        <strong>
          {activeMembersCount}/{maxMembers}
        </strong>
      </div>
      <div>
        <span>Свободно</span>
        <strong>{freeSlots}</strong>
      </div>
    </div>
  );
}

export function OwnerSettingsFormAnimated({ children }: { children: ReactNode }) {
  const formRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = formRef.current;
    if (!el) return;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    gsap.fromTo(
      el,
      { opacity: 0, y: -10, scale: 0.98 },
      { opacity: 1, y: 0, scale: 1, duration: 0.26, ease: "power2.out", overwrite: "auto" }
    );
  }, []);

  return <div ref={formRef} className="owner-settings-form">{children}</div>;
}

export function OwnerActions({
  family,
  busy,
  onLoadOwnerDetails,
  onUpdateDescription,
  onUpdatePrice,
  onUpdatePaymentDay,
  onCloseFamily,
  onConfirmAvailability
}: {
  family: Family;
  busy: string | null;
  onLoadOwnerDetails: (familyId: string) => void;
  onUpdateDescription: (familyId: string, description: string | null) => void;
  onUpdatePrice: (familyId: string, totalPriceKzt: number) => void;
  onUpdatePaymentDay: (
    familyId: string,
    paymentDay: number,
    nextPaymentDate: string
  ) => void;
  onCloseFamily: (familyId: string, closesOn: string) => void;
  onConfirmAvailability: (familyId: string) => void;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState(family.description ?? "");
  const [priceDraft, setPriceDraft] = useState(String(family.total_price_kzt));
  const [paymentDayDraft, setPaymentDayDraft] = useState(String(family.payment_day));
  const [nextPaymentDateDraft, setNextPaymentDateDraft] = useState(
    family.next_payment_date
  );
  const today = getTodayKz();
  const defaultCloseDate =
    family.next_payment_date < today ? today : family.next_payment_date;
  const [closeDateDraft, setCloseDateDraft] = useState(defaultCloseDate);

  useEffect(() => {
    setDescriptionDraft(family.description ?? "");
    setPriceDraft(String(family.total_price_kzt));
    setPaymentDayDraft(String(family.payment_day));
    setNextPaymentDateDraft(family.next_payment_date);
    setCloseDateDraft(
      family.next_payment_date < today ? today : family.next_payment_date
    );
  }, [
    family.description,
    family.next_payment_date,
    family.payment_day,
    family.total_price_kzt,
    today
  ]);

  const descriptionValue = descriptionDraft.trim();
  const priceValue = Number(priceDraft);
  const paymentDayValue = Number(paymentDayDraft);
  const canSubmitPrice = Number.isFinite(priceValue) && priceValue > 0;
  const canSubmitPaymentDay =
    Number.isInteger(paymentDayValue) &&
    paymentDayValue >= 1 &&
    paymentDayValue <= 31 &&
    Boolean(nextPaymentDateDraft);

  const lastConfirmedText = family.availability_confirmed_at
    ? new Intl.DateTimeFormat("ru-KZ", {
        dateStyle: "short",
        timeStyle: "short"
      }).format(new Date(family.availability_confirmed_at))
    : "нет данных";

  return (
    <div className="owner-settings-card">
      <button
        type="button"
        className="family-manage-action-row"
        data-testid="owner-details-button"
        disabled={busy !== null}
        onClick={() => onLoadOwnerDetails(family.id)}
      >
        <span className="family-manage-row-left">
          <SystemSymbol name="person.2" size={18} />
          <span className="family-manage-row-copy">
            <strong>Заявки и участники</strong>
            <span>Обновить список и статусы</span>
          </span>
        </span>
        <SystemSymbol name="chevron.forward" size={15} className="family-manage-row-chevron" />
      </button>

      <div className="family-manage-row">
        <div className="family-manage-row-left">
          <SystemSymbol name="verified.check" size={18} />
          <div className="family-manage-row-copy">
            <strong>Актуальность семьи</strong>
            <span>Подтверждено: {lastConfirmedText}</span>
          </div>
        </div>
        <button
          type="button"
          className="family-manage-chip-btn"
          data-testid="confirm-availability-button"
          disabled={busy !== null || !["active", "full"].includes(family.status)}
          onClick={() => onConfirmAvailability(family.id)}
        >
          <SystemSymbol name="checkmark.circle" size={15} />
          <span>Подтвердить</span>
        </button>
      </div>

      <button
        type="button"
        className="family-manage-action-row"
        data-testid="owner-settings-toggle"
        aria-expanded={settingsOpen}
        onClick={() => setSettingsOpen((current) => !current)}
      >
        <span className="family-manage-row-left">
          <SystemSymbol name="pencil" size={18} />
          <span className="family-manage-row-copy">
            <strong>Параметры семьи</strong>
            <span>Описание, цена, даты и закрытие</span>
          </span>
        </span>
        <SystemSymbol
          name="chevron.forward"
          size={15}
          className={`family-manage-chevron${settingsOpen ? " is-open" : ""}`}
        />
      </button>

      {settingsOpen ? (
        <div
          className="owner-settings-form-wrap"
          ref={(node) => {
            if (node) {
              requestAnimationFrame(() => scrollElementAboveDock(node));
            }
          }}
        >
          <OwnerSettingsFormAnimated>
          <div className="owner-settings-grid">
            <Input
              label="Доступ работает до"
              data-testid="close-family-date-input"
              min={today}
              type="date"
              value={closeDateDraft}
              onChange={(event) => setCloseDateDraft(event.target.value)}
            />
            <AppButton
              type="button"
              variant="danger-subtle"
              data-testid="close-family-button"
              disabled={
                busy !== null ||
                !closeDateDraft ||
                closeDateDraft < today ||
                ["closing", "closed"].includes(family.status)
              }
              onClick={() => onCloseFamily(family.id, closeDateDraft)}
            >
              <SystemSymbol name="trash" size={16} />
              <span>Закрыть семью</span>
            </AppButton>
          </div>
          <Typography as="small" variant="body" level={4} className="muted">
            Семья сразу исчезнет из поиска, а участники увидят точную дату окончания
            доступа.
          </Typography>

          <TextArea
            label="Описание семьи"
            data-testid="owner-description-input"
            rows={3}
            value={descriptionDraft}
            onChange={(event) => setDescriptionDraft(event.target.value)}
          />
          <AppButton
            type="button"
            variant="secondary"
            data-testid="owner-save-description-button"
            disabled={busy !== null}
            onClick={() =>
              onUpdateDescription(family.id, descriptionValue ? descriptionValue : null)
            }
          >
            <SystemSymbol name="checkmark.circle" size={16} />
            <span>Сохранить описание</span>
          </AppButton>

          <div className="owner-settings-grid">
            <Input
              label="Общая цена"
              data-testid="owner-price-input"
              min={1}
              type="number"
              value={priceDraft}
              onChange={(event) => setPriceDraft(event.target.value)}
            />
            <AppButton
              type="button"
              variant="secondary"
              data-testid="owner-save-price-button"
              disabled={busy !== null || !canSubmitPrice}
              onClick={() => onUpdatePrice(family.id, priceValue)}
            >
              <SystemSymbol name="pencil" size={15} />
              <span>Изменить цену</span>
            </AppButton>
          </div>
          <Typography as="small" variant="body" level={4} className="muted">
            Цену можно менять один раз в месяц. Участники получат уведомление.
          </Typography>

          <div className="owner-settings-grid">
            <Input
              label="День оплаты"
              data-testid="owner-payment-day-input"
              max={31}
              min={1}
              type="number"
              value={paymentDayDraft}
              onChange={(event) => setPaymentDayDraft(event.target.value)}
            />
            <Input
              label="Следующая дата"
              data-testid="owner-next-payment-date-input"
              type="date"
              value={nextPaymentDateDraft}
              onChange={(event) => setNextPaymentDateDraft(event.target.value)}
            />
            <AppButton
              type="button"
              variant="secondary"
              data-testid="owner-save-payment-day-button"
              disabled={busy !== null || !canSubmitPaymentDay}
              onClick={() =>
                onUpdatePaymentDay(family.id, paymentDayValue, nextPaymentDateDraft)
              }
            >
              <SystemSymbol name="calendar" size={15} />
              <span>Изменить дату оплаты</span>
            </AppButton>
          </div>
          <Typography as="small" variant="body" level={4} className="muted">
            Дату оплаты можно менять только пока семья ещё не была полностью собрана.
          </Typography>
          </OwnerSettingsFormAnimated>
        </div>
      ) : null}
    </div>
  );
}

export function MemberActions({
  familyId,
  member,
  familyStatus,
  busy,
  onConfirmAccess,
  onGetRequisite,
  onAcknowledgeClosing,
  onLeaveFamily,
  onCreatePrepayment
}: {
  familyId: string;
  member: FamilyMember;
  familyStatus: string;
  busy: string | null;
  onConfirmAccess: (memberId: string) => void;
  onGetRequisite: (memberId: string) => void;
  onAcknowledgeClosing: (familyId: string) => void;
  onLeaveFamily: (memberId: string) => void;
  onCreatePrepayment: (memberId: string) => void;
}) {
  const reportIssue = useReportAccessIssue();
  const { toast } = useToast();
  async function onReportAccessIssue(memberId: string) {
    try {
      await reportIssue.mutateAsync(memberId);
      triggerTelegramNotification("success");
      toast.info({ title: "Владелец получил уведомление" });
    } catch (error) {
      triggerTelegramNotification("error");
      toast.error({ title: formatError(error) });
    }
  }
  return (
    <>
      {member.status === "awaiting_confirmation" && (
        <AppButton
          type="button"
          data-testid="confirm-access-button"
          disabled={busy !== null}
          onClick={() => onConfirmAccess(member.id)}
        >
          <SystemSymbol name="checkmark.circle" size={16} />
          <span>Всё работает</span>
        </AppButton>
      )}
      {member.status === "awaiting_confirmation" && (
        <AppButton
          type="button"
          variant="secondary"
          data-testid="access-issue-button"
          disabled={busy !== null || reportIssue.isPending}
          onClick={() => void onReportAccessIssue(member.id)}
        >
          <SystemSymbol name="exclamationmark.circle" size={16} />
          <span>Не работает</span>
        </AppButton>
      )}
      {member.access_confirmed_at && (
        <AppButton
          type="button"
          variant="secondary"
          data-testid="show-requisite-button"
          disabled={busy !== null}
          onClick={() => onGetRequisite(member.id)}
        >
          <SystemSymbol name="eye" size={16} />
          <span>Показать реквизиты</span>
        </AppButton>
      )}
      {member.status === "active" && ["active", "full"].includes(familyStatus) && (
        <AppButton
          type="button"
          variant="secondary"
          data-testid="create-prepayment-button"
          disabled={busy !== null}
          onClick={() => onCreatePrepayment(member.id)}
        >
          <SystemSymbol name="calendar" size={16} />
          <span>Оплатить следующий период заранее</span>
        </AppButton>
      )}
      {familyStatus === "closing" && (
        <AppButton
          type="button"
          data-testid="acknowledge-closing-button"
          disabled={busy !== null}
          onClick={() => onAcknowledgeClosing(familyId)}
        >
          <SystemSymbol name="checkmark.circle" size={16} />
          <span>Понятно, семья закрывается</span>
        </AppButton>
      )}
      <AppButton
        type="button"
        variant="danger-subtle"
        data-testid="leave-family-button"
        disabled={busy !== null}
        onClick={() => onLeaveFamily(member.id)}
      >
        <SystemSymbol name="xmark.circle" size={16} />
        <span>Выйти</span>
      </AppButton>
    </>
  );
}
