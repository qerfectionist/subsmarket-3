import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SystemSymbol } from "../SystemSymbol";
import { useToast } from "../ui";
import { formatRecipientName } from "../families/createFamilyForm";
import {
  BANKS,
  bankLogo,
  formatPhoneInput,
  PHONE_MASK,
  Segmented
} from "../families/createPayoutParts";
import { BANK_NAMES, formatMaskedPhone } from "./profileHelpers";
import { formatError } from "../../format";
import { useRefreshTelegramProfile, useUpdateMyBio } from "../../hooks/useApi";
import { triggerTelegramImpact } from "../../telegram";
import {
  clearSavedPayout,
  writeSavedPayout,
  type SavedPayoutRequisites
} from "../../utils/savedPayout";
import type { FamilyCreate } from "../../types";

const SHEET_EXIT_MS = 240;
const MAX_BIO_LEN = 140;

function SheetFrame({
  title,
  testId,
  busy,
  onClose,
  children
}: {
  title: string;
  testId: string;
  busy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [closing, setClosing] = useState(false);
  const [pull, setPull] = useState(0);
  const pullStart = useRef<number | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => {
    if (busy) return;
    setClosing(true);
    window.setTimeout(onClose, SHEET_EXIT_MS);
  }, [busy, onClose]);

  useEffect(() => {
    sheetRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  return createPortal(
    <div
      className="account-sheet-backdrop create-quick-backdrop"
      data-closing={closing || undefined}
      onClick={close}
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        className="account-sheet sm-profile-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        style={pull > 0 ? { transform: `translateY(${pull}px)`, transition: "none" } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="create-drafts-grip"
          onPointerDown={(event) => {
            pullStart.current = event.clientY;
            (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (pullStart.current !== null) setPull(Math.max(0, event.clientY - pullStart.current));
          }}
          onPointerUp={() => {
            pullStart.current = null;
            if (pull > 90) close();
            setPull(0);
          }}
          onPointerCancel={() => {
            pullStart.current = null;
            setPull(0);
          }}
        >
          <div className="account-sheet-handle" aria-hidden />
        </div>
        <div className="sm-profile-sheet-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="sm-profile-sheet-close"
            aria-label="Закрыть"
            onClick={close}
          >
            <SystemSymbol name="xmark" size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function ProfileBioSheet({
  initialBio,
  onClose
}: {
  initialBio: string | null | undefined;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const updateBio = useUpdateMyBio();
  const [text, setText] = useState(initialBio ?? "");

  async function handleSave(nextValue: string | null) {
    try {
      await updateBio.mutateAsync({ bio: nextValue });
      triggerTelegramImpact("light");
      toast.success({ title: nextValue ? "Описание обновлено" : "Описание удалено" });
      onClose();
    } catch (err) {
      toast.error({ title: formatError(err) });
    }
  }

  return (
    <SheetFrame title="О себе" testId="profile-bio-sheet" busy={updateBio.isPending} onClose={onClose}>
      <div className="sm-profile-bio-form">
        <textarea
          rows={3}
          maxLength={MAX_BIO_LEN}
          placeholder="Какие подписки делите или как быстро выдаёте доступ (до 140 символов)"
          value={text}
          data-testid="profile-bio-input"
          onChange={(event) => setText(event.target.value)}
        />
        <div className="sm-profile-bio-meta">
          <span>{text.trim().length} / {MAX_BIO_LEN}</span>
          {initialBio ? (
            <button
              type="button"
              className="sm-profile-text-btn"
              disabled={updateBio.isPending}
              onClick={() => void handleSave(null)}
            >
              <SystemSymbol name="xmark.circle" size={15} />
              <span>Очистить</span>
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="create-quick-btn-primary sm-profile-sheet-save"
          data-testid="profile-bio-save"
          disabled={updateBio.isPending}
          onClick={() => void handleSave(text.trim() || null)}
        >
          <SystemSymbol name="checkmark.circle" size={16} />
          <span>{updateBio.isPending ? "Сохраняем..." : "Сохранить"}</span>
        </button>
      </div>
    </SheetFrame>
  );
}

const BANK_LABELS: Record<string, string> = {
  kaspi: "Kaspi",
  halyk: "Halyk",
  freedom: "Freedom"
};

export function ProfilePayoutSheet({
  userId,
  initialPayout,
  onSaved,
  onClose
}: {
  userId: string;
  initialPayout: SavedPayoutRequisites | null;
  onSaved: (next: SavedPayoutRequisites | null) => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [bank, setBank] = useState<FamilyCreate["payment_bank"]>(
    initialPayout?.payment_bank ?? "kaspi"
  );
  const [phone, setPhone] = useState(initialPayout?.payment_phone ?? "");
  const [recipientName, setRecipientName] = useState(initialPayout?.payment_recipient_name ?? "");
  const [error, setError] = useState<string | null>(null);

  const phoneRest = phone.replace(/^\+7\s?/, "");
  const phoneDigits = phone.replace(/\D/g, "");
  const isPhoneValid = phoneDigits.length === 11 && phoneDigits.startsWith("7");

  function handleSubmit() {
    if (!isPhoneValid) {
      setError("Укажите номер телефона в формате +7 700 123 45 67.");
      return;
    }
    const cleanName = recipientName.trim();
    if (cleanName && /\d/.test(cleanName)) {
      setError("Имя получателя не должно содержать цифры.");
      return;
    }
    const next: SavedPayoutRequisites = {
      payment_bank: bank,
      payment_phone: phone,
      payment_recipient_name: cleanName
    };
    writeSavedPayout(userId, next);
    onSaved(next);
    triggerTelegramImpact("light");
    toast.success({ title: "Реквизиты сохранены" });
    onClose();
  }

  function handleClear() {
    clearSavedPayout(userId);
    onSaved(null);
    triggerTelegramImpact("light");
    toast.success({ title: "Реквизиты очищены" });
    onClose();
  }

  return (
    <SheetFrame title="Реквизиты по умолчанию" testId="profile-payout-sheet" onClose={onClose}>
      <div className="sm-profile-payout-form">
        <Segmented
          label="Банк по умолчанию"
          options={BANKS.map((value) => ({
            value,
            label: BANK_LABELS[value] ?? value,
            icon: bankLogo(value)
          }))}
          value={bank}
          testId={(value) => `profile-bank-${value}`}
          onChange={(nextBank) => {
            setError(null);
            setBank(nextBank);
          }}
        />

        <label className="sm-profile-input-field">
          <span>Телефон получателя</span>
          <div className="sm-profile-phone-box">
            <span className="sm-profile-phone-prefix">+7</span>
            <input
              type="tel"
              inputMode="tel"
              placeholder={PHONE_MASK}
              value={phoneRest}
              data-testid="profile-payout-phone"
              onChange={(event) => {
                setError(null);
                setPhone(formatPhoneInput(event.target.value, phoneRest));
              }}
            />
          </div>
        </label>

        <label className="sm-profile-input-field">
          <span>Имя получателя (как в банке)</span>
          <input
            type="text"
            maxLength={60}
            placeholder="Например, Денис П."
            value={recipientName}
            data-testid="profile-payout-recipient"
            onChange={(event) => {
              setError(null);
              setRecipientName(formatRecipientName(event.target.value));
            }}
          />
        </label>

        {error ? <p className="sm-profile-field-error">{error}</p> : null}

        <div className="sm-profile-sheet-actions">
          <button
            type="button"
            className="create-quick-btn-primary sm-profile-sheet-save"
            data-testid="profile-payout-save"
            onClick={handleSubmit}
          >
            <SystemSymbol name="checkmark.circle" size={16} />
            <span>Сохранить</span>
          </button>
          {initialPayout ? (
            <button
              type="button"
              className="sm-profile-danger-text-btn"
              onClick={handleClear}
            >
              <SystemSymbol name="trash" size={15} />
              <span>Удалить</span>
            </button>
          ) : null}
        </div>
      </div>
    </SheetFrame>
  );
}

export function ProfileSettingsSheet({
  publicName,
  bio,
  savedPayout,
  onOpenBio,
  onOpenPayout,
  onOpenPreview,
  onClose
}: {
  publicName: string;
  bio: string | null | undefined;
  savedPayout: SavedPayoutRequisites | null;
  onOpenBio: () => void;
  onOpenPayout: () => void;
  onOpenPreview: () => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const refreshTg = useRefreshTelegramProfile();

  async function handleSyncTg() {
    if (refreshTg.isPending) return;
    triggerTelegramImpact("light");
    try {
      await refreshTg.mutateAsync();
      toast.success({ title: "Профиль Telegram обновлён" });
      onClose();
    } catch (err) {
      toast.error({ title: formatError(err) });
    }
  }

  return (
    <SheetFrame
      title="Управление профилем"
      testId="profile-settings-sheet"
      busy={refreshTg.isPending}
      onClose={onClose}
    >
      <div className="sm-profile-group-card is-sheet">
        <button
          type="button"
          className="sm-profile-list-row"
          data-testid="profile-settings-bio-btn"
          onClick={() => {
            onClose();
            onOpenBio();
          }}
        >
          <span className="sm-profile-row-icon">
            <SystemSymbol name="pencil" size={18} />
          </span>
          <span className="sm-profile-row-main">
            <strong>О себе</strong>
            <span className="sm-profile-row-meta">
              {bio ? bio : "Добавить короткое описание"}
            </span>
          </span>
          <span className="sm-profile-chev" aria-hidden="true">
            <SystemSymbol name="chevron.forward" size={16} />
          </span>
        </button>

        <button
          type="button"
          className="sm-profile-list-row"
          data-testid="profile-payout-btn"
          onClick={() => {
            onClose();
            onOpenPayout();
          }}
        >
          <span className="sm-profile-row-icon is-bank">
            <img src={bankLogo(savedPayout?.payment_bank ?? "kaspi")} alt="" aria-hidden="true" />
          </span>
          <span className="sm-profile-row-main">
            <strong>Реквизиты по умолчанию</strong>
            <span className="sm-profile-row-meta">
              {savedPayout
                ? `${BANK_NAMES[savedPayout.payment_bank]} · ${formatMaskedPhone(savedPayout.payment_phone)}`
                : "Для быстрого создания семей"}
            </span>
          </span>
          <span className="sm-profile-chev" aria-hidden="true">
            <SystemSymbol name="chevron.forward" size={16} />
          </span>
        </button>

        <button
          type="button"
          className="sm-profile-list-row"
          data-testid="profile-preview-public-btn"
          onClick={() => {
            onClose();
            onOpenPreview();
          }}
        >
          <span className="sm-profile-row-icon">
            <SystemSymbol name="eye" size={18} />
          </span>
          <span className="sm-profile-row-main">
            <strong>Как меня видят другие</strong>
            <span className="sm-profile-row-meta">
              {publicName} · @username скрыт до сделки
            </span>
          </span>
          <span className="sm-profile-chev" aria-hidden="true">
            <SystemSymbol name="chevron.forward" size={16} />
          </span>
        </button>

        <button
          type="button"
          className="sm-profile-list-row"
          data-testid="profile-refresh-tg-btn"
          disabled={refreshTg.isPending}
          onClick={() => void handleSyncTg()}
        >
          <span className="sm-profile-row-icon is-sync">
            <SystemSymbol name="repeat" size={18} />
          </span>
          <span className="sm-profile-row-main">
            <strong>
              {refreshTg.isPending ? "Обновляем из Telegram..." : "Обновить из Telegram"}
            </strong>
            <span className="sm-profile-row-meta">Подтянуть свежее фото и имя</span>
          </span>
          <span className="sm-profile-chev" aria-hidden="true">
            <SystemSymbol name="chevron.forward" size={16} />
          </span>
        </button>
      </div>
    </SheetFrame>
  );
}
