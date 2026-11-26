import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { SystemSymbol } from "../SystemSymbol";
import { uploadPaymentProof } from "../../api/families";
import { useSegmentSwitchSwipe } from "../../hooks/useSegmentSwitchSwipe";
import { triggerTelegramSelection } from "../../telegram";
import { formatKzt } from "./createFamilyForm";

/** Up to 9 999 999 ₸: more digits than any family subscription costs. */
const MAX_DIGITS = 7;

/** − value + in one capsule, as a row's control; keeps the test ids of the old stepper. */
export function MiniStepper({
  id,
  label,
  value,
  min,
  max,
  testId,
  onChange
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  testId: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="create-mini-stepper">
      <button
        type="button"
        aria-label={`${label}: меньше`}
        data-testid={`${testId}-decrease`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        <SystemSymbol name="minus" size={16} />
      </button>
      <input
        id={id}
        aria-label={label}
        min={min}
        max={max}
        data-testid={`${testId}-input`}
        inputMode="numeric"
        type="number"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <button
        type="button"
        aria-label={`${label}: больше`}
        data-testid={`${testId}-increase`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <SystemSymbol name="plus" size={16} />
      </button>
    </div>
  );
}

/**
 * One row of the settings group: the label with one line of what the number
 * means under it (or the error, if any) on the left, the control on the right.
 */
export function TermsRow({
  label,
  hint,
  error,
  children
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="create-terms-row">
      <div className="create-terms-row-copy">
        <strong>{label}</strong>
        {error ? (
          <span className="create-terms-row-error">{error}</span>
        ) : hint ? (
          <span className="create-terms-row-hint">{hint}</span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/**
 * The full price as the one large number on the screen: grouped digits with ₸
 * after them. A tap opens the phone's number keyboard.
 */
export function AmountField({
  value,
  label,
  hint,
  error,
  disabled = false,
  testId = "create-total-price-input",
  onChange
}: {
  value: number;
  label: string;
  hint: string;
  error?: string;
  disabled?: boolean;
  testId?: string;
  onChange: (value: number) => void;
}) {
  const shown = value > 0 ? formatKzt(value).replace(/\s*₸$/, "") : "";
  return (
    <label
      className="create-amount"
      data-invalid={Boolean(error) || undefined}
      data-disabled={disabled || undefined}
    >
      <span className="create-amount-label">{label}</span>
      <span className="create-amount-value">
        <input
          data-testid={testId}
          disabled={disabled}
          inputMode="numeric"
          enterKeyHint="done"
          type="text"
          placeholder="0"
          aria-invalid={Boolean(error) || undefined}
          value={shown}
          // As wide as the number, so ₸ stays right after it and the pair stays centred.
          style={{ width: `${Math.max(shown.length, 1) + 0.15}ch` }}
          onChange={(event) => onChange(Number(event.target.value.replace(/\D/g, "").slice(0, MAX_DIGITS)) || 0)}
        />
        <span className="create-amount-currency" aria-hidden="true">
          ₸
        </span>
      </span>
      {error ? (
        <small className="field-error create-amount-note" role="alert" aria-live="polite">
          {error}
        </small>
      ) : (
        <small className="create-amount-note">{hint}</small>
      )}
    </label>
  );
}

export function PeriodSegmentedControl({
  period,
  supportedPeriods,
  isTrustedOrganizer,
  onChange
}: {
  period: "monthly" | "yearly";
  supportedPeriods: string[];
  isTrustedOrganizer: boolean;
  onChange: (period: "monthly" | "yearly") => void;
}) {
  const switchNodeRef = useRef<HTMLDivElement | null>(null);
  const swipe = useSegmentSwitchSwipe<"monthly" | "yearly">({
    // Locked "На год" must stay unreachable by swipe until organizer is trusted.
    items: isTrustedOrganizer ? (["monthly", "yearly"] as const) : (["monthly"] as const),
    value: period,
    onChange: (nextPeriod) => {
      if (nextPeriod === "yearly" && !isTrustedOrganizer) return;
      onChange(nextPeriod);
    },
    onPositionChange: (pos, dragging) => {
      const node = switchNodeRef.current;
      if (!node) return;
      node.style.setProperty("--period-pos", String(pos));
      if (dragging) node.dataset.scrubbing = "true";
      else delete node.dataset.scrubbing;
    }
  });

  if (!supportedPeriods.includes("yearly")) return null;

  const activeIndex = period === "yearly" ? 1 : 0;

  return (
    <div
      ref={(node) => {
        switchNodeRef.current = node;
        swipe.switchRef.current = node;
      }}
      className="create-segment create-period-picker"
      role="radiogroup"
      aria-label="Период оплаты"
      style={{ "--segment-count": 2, "--period-pos": activeIndex } as CSSProperties}
      {...swipe.handlers}
    >
      <span className="create-segment-glider create-period-glider" aria-hidden="true" />
      <button
        type="button"
        role="radio"
        aria-checked={period === "monthly"}
        className={`create-segment-option create-period-chip${period === "monthly" ? " active" : ""}`}
        onClick={() => {
          if (period === "monthly") return;
          triggerTelegramSelection();
          onChange("monthly");
        }}
      >
        Ежемесячно
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={period === "yearly"}
        disabled={!isTrustedOrganizer}
        className={`create-segment-option create-period-chip${period === "yearly" ? " active" : ""}${!isTrustedOrganizer ? " disabled" : ""}`}
        title={!isTrustedOrganizer ? "Доступно только проверенным организаторам" : undefined}
        onClick={() => {
          if (!isTrustedOrganizer || period === "yearly") return;
          triggerTelegramSelection();
          onChange("yearly");
        }}
      >
        <span>На год</span>
        {!isTrustedOrganizer ? <span className="create-period-lock-badge">Проверенным</span> : null}
      </button>
    </div>
  );
}

export function PaymentProofUploader({
  proofId,
  error,
  onUploaded,
  onClear
}: {
  proofId?: string | null;
  error?: string;
  onUploaded: (proofId: string) => void;
  onClear: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Файл больше 5 МБ");
      return;
    }
    const mime = file.type as "image/png" | "image/jpeg" | "image/webp";
    if (!["image/png", "image/jpeg", "image/webp"].includes(mime)) {
      setUploadError("Поддерживаются только PNG, JPEG или WEBP");
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
      });
      reader.readAsDataURL(file);
      const dataUrl = await base64Promise;
      const proof = await uploadPaymentProof({
        content_base64: dataUrl,
        content_type: mime
      });
      onUploaded(proof.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Не удалось загрузить чек");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="create-proof-uploader">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: "none" }}
        onChange={(e) => void handleFileSelect(e)}
      />
      {proofId ? (
        <div className="create-proof-attached">
          <SystemSymbol name="checkmark.circle" size={18} className="create-proof-check" />
          <span>Чек прикреплён</span>
          <button type="button" className="create-proof-remove" onClick={onClear}>
            Удалить
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="create-proof-btn"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <SystemSymbol name="cloud" size={18} />
          <span>{uploading ? "Загрузка..." : "Прикрепить чек оплаты"}</span>
        </button>
      )}
      {uploadError || error ? (
        <span className="create-terms-row-error">{uploadError || error}</span>
      ) : null}
    </div>
  );
}
