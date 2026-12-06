import { SystemSymbol } from "../SystemSymbol";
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
 * Compact 2-row summary card for payout requisites (variant 3):
 * Row 1: Bank (muted when phone is filled)
 * Row 2: Phone number and recipient name side-by-side without separator dot
 * Right: Monochrome edit pencil icon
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

  return (
    <button
      type="button"
      className="create-payout-summary-card"
      data-testid={testId}
      aria-label={`${bankLabels[bank]} — ${actionLabel}`}
      onClick={onExpand}
    >
      <span className="create-payout-summary-lead">
        <BankTile bank={bank} size="md" />
        <span className="create-payout-summary-copy">
          {hasPhone && cleanPhone ? (
            <>
              <span className="create-payout-summary-sub">{bankLabels[bank]}</span>
              <span className="create-payout-summary-inline">
                <span className="create-payout-summary-title tabular-nums">{cleanPhone}</span>
                {cleanName ? (
                  <span className="create-payout-summary-name">{cleanName}</span>
                ) : null}
              </span>
            </>
          ) : (
            <>
              <span className="create-payout-summary-title">{bankLabels[bank]}</span>
              <span className="create-payout-summary-sub">
                Сюда участники будут переводить оплату
              </span>
            </>
          )}
        </span>
      </span>
      <span className="create-payout-summary-edit-icon" aria-hidden="true">
        <SystemSymbol name="pencil" size={16} />
      </span>
    </button>
  );
}

// Aliases for clean compatibility across create wizard:
export const PayoutBankSummaryRow = PayoutUnifiedCard;
export const PayoutAllSummaryCard = PayoutUnifiedCard;
export const PayoutRecipientSummaryRow = PayoutUnifiedCard;
