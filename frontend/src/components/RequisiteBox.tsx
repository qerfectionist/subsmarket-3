import { useState } from "react";
import { Button as AppButton, Typography } from "./ui";
import { SystemSymbol } from "./SystemSymbol";

import { bankLabels } from "../labels";
import { triggerTelegramImpact, triggerTelegramNotification } from "../telegram";
import type { PaymentRequisite } from "../types";

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return phone;
  const lastTwo = digits.slice(-2);
  return `+7 *** *** ** ${lastTwo}`;
}

export function RequisiteBox({ requisite }: { requisite: PaymentRequisite }) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const bankLabel = bankLabels[requisite.bank] ?? requisite.bank;
  const phoneDisplay = revealed ? requisite.phone : maskPhone(requisite.phone);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(requisite.phone);
      setCopied(true);
      triggerTelegramNotification("success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      triggerTelegramNotification("error");
    }
  };

  const handleReveal = () => {
    setRevealed(!revealed);
    triggerTelegramImpact("light");
  };

  return (
    <div className="requisite-box">
      <Typography as="p" variant="body" level={3}>
        <Typography as="strong" variant="subtitle" level={3}>
          {bankLabel}
        </Typography>
        <br />
        {phoneDisplay}
        {requisite.recipient_name ? (
          <>
            <br />
            <span data-testid="requisite-recipient-name">
              Получатель: {requisite.recipient_name}
            </span>
          </>
        ) : null}
      </Typography>
      <div className="row-actions">
        <AppButton
          type="button"
          size="sm"
          variant="secondary"
          fullWidth
          data-testid="requisite-toggle-button"
          onClick={handleReveal}
        >
          <SystemSymbol name="eye" size={16} />
          <span>{revealed ? "Скрыть" : "Показать"}</span>
        </AppButton>
        {revealed ? (
          <AppButton
            type="button"
            size="sm"
            variant="secondary"
            fullWidth
            data-testid="requisite-copy-button"
            onClick={handleCopy}
          >
            <SystemSymbol name={copied ? "checkmark.circle" : "copy"} size={16} />
            <span>{copied ? "Скопировано" : "Копировать"}</span>
          </AppButton>
        ) : null}
      </div>
    </div>
  );
}
