import { openExternalLink, triggerTelegramImpact } from "../../telegram";
import { SystemSymbol } from "../SystemSymbol";
import { useToast } from "../ui";
import { PayoutField } from "./createPayoutParts";

/**
 * Inline WhatsApp helper card + invite-link input on Step 3 «Выплата».
 * Tapping «Открыть» copies the ready group name and opens WhatsApp; once a valid
 * invite link is pasted, the helper card folds away cleanly.
 */
export function CreatePayoutWhatsappConnect({
  groupName,
  value,
  error,
  valid,
  onChange,
  onBlur
}: {
  groupName: string;
  value: string;
  error?: string;
  valid: boolean;
  onChange: (next: string) => void;
  onBlur: () => void;
}) {
  const { toast } = useToast();

  async function handleOpenWhatsapp() {
    triggerTelegramImpact("light");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(groupName);
        toast.success({ title: `Скопировано: ${groupName}` });
      }
    } catch {
      // Clipboard may be blocked on some webviews; still open WhatsApp.
    }
    openExternalLink("https://wa.me/");
  }

  return (
    <div className="create-payout-tg-wrap">
      {!valid ? (
        <button
          type="button"
          className="create-payout-summary-card create-payout-wa-card"
          data-testid="create-payout-open-whatsapp"
          onClick={() => void handleOpenWhatsapp()}
        >
          <span className="create-payout-summary-lead">
            <span className="create-payout-wa-tile" aria-hidden="true">
              <SystemSymbol name="message" size={17} />
            </span>
            <span className="create-payout-summary-copy">
              <span className="create-payout-summary-title">Открыть WhatsApp</span>
              <span className="create-payout-summary-sub">
                Создайте группу → ссылка
              </span>
            </span>
          </span>
          <span className="create-payout-summary-action">Открыть</span>
        </button>
      ) : null}

      <div className="create-payout-fields">
        <PayoutField
          label="Ссылка на группу WhatsApp"
          htmlFor="create-whatsapp-url"
          invalid={Boolean(error)}
          ready={valid}
          clearLabel="Очистить ссылку"
          clearTestId="create-clear-whatsapp-url"
          onClear={value.trim() ? () => onChange("") : undefined}
        >
          <input
            id="create-whatsapp-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://chat.whatsapp.com/…"
            data-testid="create-whatsapp-url-input"
            aria-invalid={Boolean(error) || undefined}
            value={value}
            onBlur={onBlur}
            onChange={(event) => onChange(event.target.value)}
          />
        </PayoutField>
      </div>
    </div>
  );
}
