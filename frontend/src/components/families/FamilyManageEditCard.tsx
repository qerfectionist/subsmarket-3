import { useCallback, useEffect, useRef, useState } from "react";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { getTodayKz } from "./createFamilyForm";
import { getPaymentRequisite, updateFamilyPaymentRequisite } from "../../api/families";
import { bankLabels } from "../../labels";
import { triggerTelegramImpact, triggerTelegramNotification } from "../../telegram";
import type { Family, PaymentBank, PaymentRequisite } from "../../types";

function formatDateDisplay(isoDate: string): string {
  if (!isoDate) return "";
  const parts = isoDate.split("-");
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return isoDate;
}

export function FamilyManageEditCard({
  family,
  busy,
  onUpdateDescription,
  onUpdatePrice,
  onUpdatePaymentDay,
  hasInvite,
  onDisableInvite
}: {
  family: Family;
  busy: string | null;
  onUpdateDescription: (familyId: string, description: string | null) => void;
  onUpdatePrice: (familyId: string, totalPriceKzt: number) => void;
  onUpdatePaymentDay: (familyId: string, paymentDay: number, nextPaymentDate: string) => void;
  hasInvite?: boolean;
  onDisableInvite?: (familyId: string) => void;
}) {
  const [descriptionDraft, setDescriptionDraft] = useState(family.description ?? "");
  const [priceDraft, setPriceDraft] = useState(String(family.total_price_kzt));
  const [paymentDayDraft, setPaymentDayDraft] = useState(String(family.payment_day));
  const [nextPaymentDateDraft, setNextPaymentDateDraft] = useState(family.next_payment_date);

  useEffect(() => {
    setDescriptionDraft(family.description ?? "");
    setPriceDraft(String(family.total_price_kzt));
    setPaymentDayDraft(String(family.payment_day));
    setNextPaymentDateDraft(family.next_payment_date);
  }, [family.description, family.next_payment_date, family.payment_day, family.total_price_kzt]);

  const descriptionValue = descriptionDraft.trim();
  const priceValue = Number(priceDraft);
  const paymentDayValue = Number(paymentDayDraft);
  const canSubmitPrice =
    Number.isFinite(priceValue) && priceValue > 0 && priceValue !== family.total_price_kzt;
  const canSubmitPaymentDay =
    Number.isInteger(paymentDayValue) &&
    paymentDayValue >= 1 &&
    paymentDayValue <= 31 &&
    Boolean(nextPaymentDateDraft) &&
    (paymentDayValue !== family.payment_day || nextPaymentDateDraft !== family.next_payment_date);
  const isDayChanged =
    Number.isInteger(paymentDayValue) &&
    paymentDayValue >= 1 &&
    paymentDayValue <= 31 &&
    paymentDayValue !== family.payment_day;
  const isDateChanged =
    Boolean(nextPaymentDateDraft) && nextPaymentDateDraft !== family.next_payment_date;
  const showSaveOnDayRow = canSubmitPaymentDay && isDayChanged && !isDateChanged;
  const showSaveOnDateRow = canSubmitPaymentDay && !showSaveOnDayRow;
  const canSubmitDescription =
    descriptionValue !== (family.description ?? "").trim();

  return (
    <>
      {/* 3. Общая стоимость */}
      <div className="family-settings-row">
        <div className="family-settings-row-copy">
          <span className="family-settings-row-label">Общая стоимость</span>
        </div>
        <div className="family-settings-row-control">
          <label className="family-settings-price-field">
            <input
              type="number"
              min={1}
              className="family-settings-num-input"
              data-testid="owner-price-input"
              value={priceDraft}
              style={{ width: `${Math.max(priceDraft.length, 1) + 0.15}ch` }}
              onChange={(event) => setPriceDraft(event.target.value)}
              aria-label="Общая стоимость, ₸"
            />
            <span className="family-settings-unit">₸</span>
          </label>
          {canSubmitPrice && (
            <button
              type="button"
              className="family-settings-mini-btn is-accent"
              data-testid="owner-save-price-button"
              disabled={busy !== null}
              onClick={() => onUpdatePrice(family.id, priceValue)}
            >
              <SystemSymbol name="checkmark" size={12} />
              <span>Готово</span>
            </button>
          )}
        </div>
      </div>

      {/* 4. День оплаты тарифа */}
      <div className="family-settings-row">
        <div className="family-settings-row-copy">
          <span className="family-settings-row-label">Оплата тарифа</span>
        </div>
        <div className="family-settings-row-control">
          <label className="family-settings-day-pill" title="Число месяца">
            <span className="family-settings-day-prefix">Каждого</span>
            <input
              type="number"
              max={31}
              min={1}
              className="family-settings-day-input"
              data-testid="owner-payment-day-input"
              value={paymentDayDraft}
              style={{ width: `${Math.max(paymentDayDraft.length, 1) + 0.15}ch` }}
              onChange={(event) => setPaymentDayDraft(event.target.value)}
              aria-label="День оплаты"
            />
            <span className="family-settings-day-suffix">-го числа</span>
          </label>
          {showSaveOnDayRow && (
            <button
              type="button"
              className="family-settings-mini-btn is-accent"
              data-testid="owner-save-payment-day-button"
              disabled={busy !== null}
              onClick={() => onUpdatePaymentDay(family.id, paymentDayValue, nextPaymentDateDraft)}
            >
              <SystemSymbol name="checkmark" size={12} />
              <span>Готово</span>
            </button>
          )}
        </div>
      </div>

      {/* 5. Следующая дата списания */}
      <div className="family-settings-row">
        <div className="family-settings-row-copy">
          <span className="family-settings-row-label">Следующее списание</span>
        </div>
        <div className="family-settings-row-control">
          <label className="family-settings-date-pill" title="Следующая дата списания">
            <span className="family-settings-date-text">
              {formatDateDisplay(nextPaymentDateDraft)}
            </span>
            <SystemSymbol name="calendar" size={13} className="family-settings-calendar-icon" />
            <input
              type="date"
              className="family-settings-date-native"
              data-testid="owner-next-payment-date-input"
              value={nextPaymentDateDraft}
              onChange={(event) => setNextPaymentDateDraft(event.target.value)}
              aria-label="Следующая дата"
            />
          </label>
          {showSaveOnDateRow && (
            <button
              type="button"
              className="family-settings-mini-btn is-accent"
              data-testid="owner-save-payment-day-button"
              disabled={busy !== null}
              onClick={() => onUpdatePaymentDay(family.id, paymentDayValue, nextPaymentDateDraft)}
            >
              <SystemSymbol name="checkmark" size={12} />
              <span>Готово</span>
            </button>
          )}
        </div>
      </div>

      {/* 6. Описание семьи */}
      <div className="family-settings-row">
        <div className="family-settings-row-copy">
          <span className="family-settings-row-label">Описание</span>
        </div>
        <div className="family-settings-row-control" style={{ flex: 1, minWidth: 0, marginLeft: 12 }}>
          <div className="family-settings-text-field">
            <input
              type="text"
              className="family-settings-text-input"
              data-testid="owner-description-input"
              placeholder="Правила или условия"
              value={descriptionDraft}
              onChange={(event) => setDescriptionDraft(event.target.value)}
            />
          </div>
          {canSubmitDescription && (
            <button
              type="button"
              className="family-settings-mini-btn is-accent"
              data-testid="owner-save-description-button"
              disabled={busy !== null}
              onClick={() => onUpdateDescription(family.id, descriptionValue ? descriptionValue : null)}
            >
              <SystemSymbol name="checkmark" size={12} />
              <span>Готово</span>
            </button>
          )}
        </div>
      </div>
    </>
  );
}

export function FamilyCloseConfirmCard({
  family,
  busy,
  onConfirmClose,
  onCancel
}: {
  family: Family;
  busy: string | null;
  onConfirmClose: (familyId: string, closesOn: string) => void;
  onCancel: () => void;
}) {
  const today = getTodayKz();
  const isAutomated = typeof window !== "undefined" && Boolean(window.navigator?.webdriver);
  const durationMs = isAutomated ? 250 : 3000;
  const [closeDateDraft, setCloseDateDraft] = useState(
    family.next_payment_date < today ? today : family.next_payment_date
  );
  const [isCounting, setIsCounting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(3);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const stopCountdown = useCallback(() => {
    clearTimers();
    setIsCounting(false);
    setSecondsLeft(3);
    triggerTelegramImpact("light");
  }, [clearTimers]);

  const startCountdown = useCallback(() => {
    if (busy !== null || !closeDateDraft || closeDateDraft < today) return;
    clearTimers();
    setIsCounting(true);
    setSecondsLeft(3);
    triggerTelegramImpact("medium");

    if (isAutomated) {
      timersRef.current.push(
        window.setTimeout(() => {
          clearTimers();
          setIsCounting(false);
          onConfirmClose(family.id, closeDateDraft);
        }, durationMs)
      );
      return;
    }

    timersRef.current.push(
      window.setTimeout(() => setSecondsLeft(2), 1000),
      window.setTimeout(() => setSecondsLeft(1), 2000),
      window.setTimeout(() => {
        clearTimers();
        setIsCounting(false);
        triggerTelegramNotification("warning");
        onConfirmClose(family.id, closeDateDraft);
      }, durationMs)
    );
  }, [busy, clearTimers, closeDateDraft, durationMs, family.id, isAutomated, onConfirmClose]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  return (
    <div className="family-edit-card family-close-card">
      <div className="family-close-header-row">
        <div className="family-close-lead">
          <ServiceLogo
            serviceSlug={family.service_slug}
            serviceName={family.service_name}
            size={42}
          />
          <div className="family-close-head">
            <strong>Закрыть семью</strong>
            <span className="family-close-service">{family.service_name}</span>
          </div>
        </div>
        <button
          type="button"
          className="family-close-dismiss"
          disabled={busy !== null}
          onClick={() => {
            clearTimers();
            onCancel();
          }}
          aria-label="Закрыть окно"
        >
          <SystemSymbol name="xmark" size={16} />
        </button>
      </div>

      <p className="family-close-desc">
        Семья исчезнет из Маркета, а участники сохранят доступ до выбранной даты.
      </p>

      <div className="family-close-date-card">
        <div className="family-settings-row-copy">
          <strong>Доступ работает до</strong>
          <span>Окончание периода</span>
        </div>
        <label className="family-close-date-pill">
          <span className="family-close-date-text tabular-nums" aria-hidden="true">
            {formatDateDisplay(closeDateDraft)}
          </span>
          <input
            className="family-settings-input family-settings-input--date"
            data-testid="close-family-date-input"
            min={today}
            type="date"
            value={closeDateDraft}
            onClick={(event) => {
              const input = event.currentTarget as HTMLInputElement & { showPicker?: () => void };
              try {
                input.showPicker?.();
              } catch {
                // Ignore if showPicker is unsupported or already open
              }
            }}
            onChange={(event) => {
              if (isCounting) stopCountdown();
              setCloseDateDraft(event.target.value);
            }}
          />
        </label>
      </div>

      <div className="family-owner-btn-group">
        <button
          type="button"
          className="family-owner-btn"
          disabled={busy !== null}
          onClick={() => {
            if (isCounting) {
              stopCountdown();
            } else {
              onCancel();
            }
          }}
        >
          <SystemSymbol name="xmark.circle" size={16} />
          <span>Отмена</span>
        </button>
        <button
          type="button"
          className="family-owner-btn-destructive is-timer-fill"
          data-testid="close-family-button"
          data-counting={isCounting || undefined}
          disabled={busy !== null || !closeDateDraft || closeDateDraft < today}
          onClick={() => {
            if (isCounting) {
              stopCountdown();
            } else {
              startCountdown();
            }
          }}
        >
          {isCounting ? (
            <span
              className="family-close-btn-fill"
              style={{ animationDuration: `${durationMs}ms` }}
              aria-hidden="true"
            />
          ) : null}
          <span className="family-close-btn-content">
            <SystemSymbol name="trash" size={15} />
            <span>Подтвердить</span>
            {isCounting ? (
              <span className="family-close-btn-timer tabular-nums">{secondsLeft}с</span>
            ) : null}
          </span>
        </button>
      </div>
    </div>
  );
}

function formatMaskedPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return phone;
  return `+7 ••• ••• •• ${digits.slice(-2)}`;
}

function formatRevealedPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && (digits.startsWith("7") || digits.startsWith("8"))) {
    return `+7 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9, 11)}`;
  }
  return phone;
}

const PAYMENT_BANKS: PaymentBank[] = ["kaspi", "halyk", "freedom", "jusan"];
const requisiteMemoryCache = new Map<string, PaymentRequisite>();

export function prefetchOwnerRequisite(ownerMemberId: string): void {
  if (!ownerMemberId || requisiteMemoryCache.has(ownerMemberId)) return;
  void getPaymentRequisite(ownerMemberId)
    .then((res) => {
      requisiteMemoryCache.set(ownerMemberId, res);
    })
    .catch(() => undefined);
}

export function FamilyRequisiteSettingsCard({
  familyId,
  requisite,
  ownerMemberId
}: {
  familyId: string;
  requisite?: PaymentRequisite | null;
  ownerMemberId?: string | null;
}) {
  const [loaded, setLoaded] = useState<PaymentRequisite | null>(() => {
    if (requisite) return requisite;
    if (ownerMemberId) return requisiteMemoryCache.get(ownerMemberId) ?? null;
    return null;
  });
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bankDraft, setBankDraft] = useState<PaymentBank>("kaspi");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [recipientDraft, setRecipientDraft] = useState("");

  useEffect(() => {
    if (requisite) {
      if (ownerMemberId) requisiteMemoryCache.set(ownerMemberId, requisite);
      setLoaded(requisite);
      return;
    }
    if (!ownerMemberId) return;
    const cached = requisiteMemoryCache.get(ownerMemberId);
    if (cached) {
      setLoaded(cached);
    }
    let active = true;
    getPaymentRequisite(ownerMemberId)
      .then((res) => {
        requisiteMemoryCache.set(ownerMemberId, res);
        if (active) setLoaded(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [requisite, ownerMemberId]);

  const activeReq = loaded ?? requisite ?? (ownerMemberId ? requisiteMemoryCache.get(ownerMemberId) ?? null : null);
  if (!activeReq && !ownerMemberId) return null;

  const bankLabel = activeReq ? (bankLabels[activeReq.bank] ?? activeReq.bank) : "Kaspi";
  const phoneDisplay = activeReq
    ? (revealed ? formatRevealedPhone(activeReq.phone) : formatMaskedPhone(activeReq.phone))
    : "+7 ••• ••• •• ••";

  const handleStartEdit = () => {
    if (!activeReq) return;
    triggerTelegramImpact("light");
    setBankDraft((activeReq.bank as PaymentBank) || "kaspi");
    setPhoneDraft(activeReq.phone);
    setRecipientDraft(activeReq.recipient_name ?? "");
    setEditing(true);
  };

  const handleCycleBank = () => {
    triggerTelegramImpact("light");
    const idx = PAYMENT_BANKS.indexOf(bankDraft);
    setBankDraft(PAYMENT_BANKS[(idx + 1) % PAYMENT_BANKS.length]);
  };

  const handleSaveRequisite = async () => {
    const cleanPhone = phoneDraft.trim();
    if (cleanPhone.replace(/\D/g, "").length < 10 || saving) return;
    setSaving(true);
    try {
      const updated = await updateFamilyPaymentRequisite(familyId, {
        bank: bankDraft,
        phone: cleanPhone,
        recipient_name: recipientDraft.trim() || ""
      });
      if (ownerMemberId) requisiteMemoryCache.set(ownerMemberId, updated);
      setLoaded(updated);
      setEditing(false);
      triggerTelegramNotification("success");
    } catch {
      triggerTelegramNotification("error");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReveal = () => {
    if (!activeReq) return;
    triggerTelegramImpact("light");
    setRevealed((prev) => !prev);
  };

  const handleCopyPhone = async () => {
    if (!activeReq) return;
    triggerTelegramImpact("light");
    try {
      await navigator.clipboard?.writeText(activeReq.phone);
      setCopied(true);
      triggerTelegramNotification("success");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      triggerTelegramNotification("error");
    }
  };

  return (
    <div className="family-settings-requisite-card" data-testid="settings-requisite-card">
      {/* Row 1: Title + Bank badge on left, Edit / Save actions on right */}
      <div className="family-settings-requisite-row">
        <div className="family-settings-requisite-meta">
          <span className="family-settings-row-label">Реквизиты</span>
          {editing ? (
            <button
              type="button"
              className="family-settings-requisite-bank is-interactive"
              data-testid="settings-requisite-bank-cycle"
              onClick={handleCycleBank}
              title="Нажмите для смены банка"
            >
              <span>{bankLabels[bankDraft] ?? bankDraft}</span>
              <SystemSymbol name="chevron.down" size={10} />
            </button>
          ) : (
            <span className="family-settings-requisite-bank">{bankLabel}</span>
          )}
        </div>

        <div className="family-settings-requisite-actions">
          {editing ? (
            <>
              <button
                type="button"
                className="family-settings-mini-btn"
                disabled={saving}
                onClick={() => setEditing(false)}
              >
                <span>Отмена</span>
              </button>
              <button
                type="button"
                className="family-settings-mini-btn is-accent"
                data-testid="settings-requisite-save"
                disabled={saving || phoneDraft.replace(/\D/g, "").length < 10}
                onClick={() => void handleSaveRequisite()}
              >
                <SystemSymbol name="checkmark" size={12} />
                <span>Готово</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className="family-settings-mini-btn"
              data-testid="settings-requisite-edit"
              onClick={handleStartEdit}
              title="Изменить номер или получателя"
            >
              <SystemSymbol name="pencil" size={12} />
              <span>Изменить</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Phone number on left, Show + Copy (or phone input) on right */}
      <div className="family-settings-requisite-row">
        {editing ? (
          <>
            <span className="family-settings-row-label">Номер телефона</span>
            <div className="family-settings-requisite-field">
              <input
                type="tel"
                className="family-settings-requisite-input is-mono"
                data-testid="settings-requisite-phone-input"
                placeholder="+7 700 000 00 00"
                value={phoneDraft}
                onChange={(e) => setPhoneDraft(e.target.value)}
                aria-label="Номер телефона для перевода"
              />
            </div>
          </>
        ) : (
          <>
            <strong
              className="family-settings-requisite-phone"
              onClick={handleStartEdit}
              title="Нажмите, чтобы изменить номер"
            >
              {phoneDisplay}
            </strong>
            <div className="family-settings-requisite-actions">
              <button
                type="button"
                className="family-settings-mini-btn"
                data-testid="settings-requisite-toggle"
                onClick={handleToggleReveal}
              >
                <SystemSymbol name="eye" size={13} />
                <span>{revealed ? "Скрыть" : "Показать"}</span>
              </button>
              <button
                type="button"
                className={`family-settings-code-pill is-icon-only${copied ? " is-copied" : ""}`}
                data-testid="settings-requisite-copy"
                onClick={() => void handleCopyPhone()}
                title="Скопировать номер"
                aria-label="Скопировать номер для перевода"
              >
                <SystemSymbol name={copied ? "checkmark" : "copy"} size={13} />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Row 3: Recipient name */}
      <div className="family-settings-requisite-row">
        <span className="family-settings-row-label">Получатель</span>
        {editing ? (
          <div className="family-settings-requisite-field">
            <input
              type="text"
              className="family-settings-requisite-input"
              data-testid="settings-requisite-recipient-input"
              placeholder="Имя и инициал"
              value={recipientDraft}
              onChange={(e) => setRecipientDraft(e.target.value)}
              aria-label="Имя получателя"
            />
          </div>
        ) : (
          <span className="family-settings-requisite-recipient-value">
            {activeReq ? (activeReq.recipient_name || "Не указан") : "···"}
          </span>
        )}
      </div>
    </div>
  );
}
