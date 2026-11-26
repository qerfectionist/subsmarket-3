import { bankLabels } from "../../labels";
import type { FamilyCreate } from "../../types";

const bankLogo = (bank: string) => `${import.meta.env.BASE_URL}brand-assets/banks/${bank}.svg`;

function BankTile({
  bank,
  size = "md"
}: {
  bank: FamilyCreate["payment_bank"];
  size?: "sm" | "md";
}) {
  const iconSize = size === "sm" ? 18 : 22;
  return (
    <span className={`create-payout-bank-tile is-${size}`} aria-hidden="true">
      <img
        src={bankLogo(bank)}
        alt=""
        width={iconSize}
        height={iconSize}
        draggable={false}
      />
    </span>
  );
}

/**
 * Unified 2-row 56px summary card for payout requisites.
 * Row 1: Kaspi · +7 778 177 33 70 (or Kaspi if phone not entered yet)
 * Row 2: Елдос (or contextual note)
 */
export function PayoutUnifiedCard({
  bank,
  phone,
  recipientName,
  testId = "create-payout-summary",
  actionLabel = "Изменить",
  onExpand
}: {
  bank: FamilyCreate["payment_bank"];
  phone?: string;
  recipientName?: string | null;
  testId?: string;
  actionLabel?: string;
  onExpand: () => void;
}) {
  const cleanPhone = phone?.trim();
  const hasPhone = Boolean(cleanPhone && cleanPhone.replace(/\D/g, "").length === 11);
  const cleanName = recipientName?.trim();

  let primary = bankLabels[bank];
  let secondary = "Сюда участники будут переводить оплату";

  if (hasPhone && cleanPhone) {
    primary = `${bankLabels[bank]} · ${cleanPhone}`;
    secondary = cleanName || "Номер для перевода";
  }

  return (
    <button
      type="button"
      className="create-payout-summary-card"
      data-testid={testId}
      onClick={onExpand}
    >
      <span className="create-payout-summary-lead">
        <BankTile bank={bank} size="md" />
        <span className="create-payout-summary-copy">
          <span className="create-payout-summary-title tabular-nums">{primary}</span>
          <span className="create-payout-summary-sub">{secondary}</span>
        </span>
      </span>
      <span className="create-payout-summary-action">{actionLabel}</span>
    </button>
  );
}

// Aliases for clean compatibility across create wizard:
export const PayoutBankSummaryRow = PayoutUnifiedCard;
export const PayoutAllSummaryCard = PayoutUnifiedCard;
export const PayoutRecipientSummaryRow = PayoutUnifiedCard;
