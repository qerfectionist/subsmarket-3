import {
  Button as AppButton,
  Typography
} from "../ui";
import { SystemSymbol } from "../SystemSymbol";

import { formatDate, statusText } from "../../format";
import { paymentCancelReasonLabels, paymentKindText, statusTone } from "../../labels";
import type { FamilyPayment } from "../../types";

export function PaymentList({
  payments,
  ownerMode,
  onReport,
  onCancel,
  onConfirm,
  onNotReceived
}: {
  payments: FamilyPayment[];
  ownerMode?: boolean;
  onReport?: (payment: FamilyPayment) => Promise<unknown>;
  onCancel?: (payment: FamilyPayment) => Promise<unknown>;
  onConfirm?: (payment: FamilyPayment) => Promise<unknown>;
  onNotReceived?: (payment: FamilyPayment) => Promise<unknown>;
}) {
  if (payments.length === 0) {
    return (
      <div className="payment-list payment-list-empty">
        <Typography as="p" variant="body" level={3} className="muted">
          Платежей пока нет
        </Typography>
        <Typography as="small" variant="body" level={4}>
          Они появятся после подтверждения доступа или перед следующей датой оплаты.
        </Typography>
      </div>
    );
  }

  return (
    <div className="payment-list">
      {payments.map((payment) => {
        const tone = statusTone(payment.status);
        return (
          <article className="payment-row" key={payment.id}>
            <div className="payment-row-main">
              <div className="payment-row-top">
                <strong className="payment-row-amount">
                  {payment.amount_kzt.toLocaleString("ru-KZ")} ₸
                </strong>
                <span className={`member-status-chip is-${tone}`}>
                  {tone === "success" ? <span className="status-dot" /> : null}
                  <span>{statusText(payment.status)}</span>
                </span>
              </div>
              <p className="payment-row-meta">
                <span className="payment-row-kind">{paymentKindText(payment.kind)}</span>
                {" — до "}
                {formatDate(payment.due_at)}
              </p>
              {payment.cancel_reason ? (
                <small className="payment-row-note">
                  {paymentCancelReasonLabels[payment.cancel_reason] ?? payment.cancel_reason}
                </small>
              ) : null}
            </div>
          {!ownerMode ? (
            <div className="row-actions">
              {(payment.status === "due" || payment.status === "overdue") && onReport ? (
                <AppButton
                  type="button"
                  size="sm"
                  data-payment-id={payment.id}
                  data-testid="report-payment-button"
                  disabled={false}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void onReport(payment);
                  }}
                >
                  <SystemSymbol name="checkmark.circle" size={16} />
                  <span>Оплатил</span>
                </AppButton>
              ) : null}
              {payment.status === "payment_reported" && onCancel ? (
                <AppButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="cancel-payment-report-button"
                  onClick={() => void onCancel(payment)}
                >
                  <SystemSymbol name="xmark.circle" size={16} />
                  <span>Отменить</span>
                </AppButton>
              ) : null}
            </div>
          ) : payment.status === "payment_reported" ? (
            <div className="row-actions">
              {onConfirm ? (
                <AppButton
                  type="button"
                  size="sm"
                  data-testid="confirm-payment-button"
                  onClick={() => void onConfirm(payment)}
                >
                  <SystemSymbol name="checkmark.circle" size={16} />
                  <span>Подтвердить</span>
                </AppButton>
              ) : null}
              {onNotReceived ? (
                <AppButton
                  type="button"
                  size="sm"
                  variant="danger-subtle"
                  data-testid="payment-not-received-button"
                  onClick={() => void onNotReceived(payment)}
                >
                  <SystemSymbol name="exclamationmark.circle" size={16} />
                  <span>Не получил</span>
                </AppButton>
              ) : null}
            </div>
          ) : null}
          </article>
        );
      })}
    </div>
  );
}
