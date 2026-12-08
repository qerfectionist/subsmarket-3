import { Button as AppButton, Typography } from "../ui";
import { SystemSymbol } from "../SystemSymbol";
import { formatDateTime, statusText } from "../../format";
import { periodLabels } from "../../labels";
import type { FamilyPayment } from "../../types";

interface FamilyPaymentSectionProps {
  payments: FamilyPayment[];
  onReportPayment: (payment: FamilyPayment) => Promise<unknown>;
  onCancelPaymentReport: (payment: FamilyPayment) => Promise<unknown>;
}

export function FamilyPaymentSection({
  payments,
  onReportPayment,
  onCancelPaymentReport
}: FamilyPaymentSectionProps) {
  if (payments.length === 0) {
    return null;
  }

  return (
    <section className="family-payments-section" aria-label="Платежи">
      <div className="family-payments-header">
        <Typography as="h3" variant="subtitle" level={2} className="family-payments-title">
          Платежи
        </Typography>
      </div>
      <div className="family-payments-list">
        {payments.map((payment) => (
          <div className="family-payment-card" key={payment.id}>
            <div className="family-payment-info">
              <strong className="family-payment-amount">
                {payment.amount_kzt.toLocaleString("ru-KZ")} ₸ · {statusText(payment.status)}
              </strong>
              <p className="family-payment-meta">
                {paymentKindText(payment.kind)} · {periodLabels[payment.period]} · до{" "}
                {formatDateTime(payment.due_at)}
              </p>
              <PaymentTimeline payment={payment} />
            </div>
            {(payment.status === "due" || payment.status === "overdue") && (
              <AppButton
                type="button"
                fullWidth
                data-testid="detail-report-payment-button"
                onClick={() => void onReportPayment(payment)}
              >
                <SystemSymbol name="checkmark.circle" size={16} />
                <span>Оплатил</span>
              </AppButton>
            )}
            {payment.status === "payment_reported" && (
              <AppButton
                type="button"
                variant="secondary"
                fullWidth
                data-testid="detail-cancel-payment-report-button"
                onClick={() => void onCancelPaymentReport(payment)}
              >
                <SystemSymbol name="xmark.circle" size={16} />
                <span>Отменить отметку</span>
              </AppButton>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function PaymentTimeline({ payment }: { payment: FamilyPayment }) {
  const steps = [
    {
      label: "Реквизиты",
      date: payment.requisites_opened_at,
      done: Boolean(payment.requisites_opened_at)
    },
    {
      label: "Участник отметил оплату",
      date: payment.reported_paid_at,
      done: Boolean(payment.reported_paid_at)
    },
    {
      label: "Владелец подтвердил",
      date: payment.confirmed_paid_at,
      done: Boolean(payment.confirmed_paid_at)
    }
  ];

  return (
    <div className="mini-timeline">
      {steps.map((step) => (
        <span
          className={step.done ? "mini-timeline-step done" : "mini-timeline-step"}
          key={step.label}
        >
          <b />
          {step.label}
          {step.date ? ` · ${formatDateTime(step.date)}` : ""}
        </span>
      ))}
      {payment.overdue_at && (
        <span className="mini-timeline-step overdue">
          <b />
          Просрочено · {formatDateTime(payment.overdue_at)}
        </span>
      )}
    </div>
  );
}

function paymentKindText(kind: string): string {
  const labels: Record<string, string> = {
    first: "первый платеж",
    regular: "регулярный платеж",
    prepaid: "предоплата"
  };
  return labels[kind] ?? kind;
}
