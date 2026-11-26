import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button as AppButton, useToast } from "../ui";
import { CreateShell } from "../CreateCategoryPicker";
import { AmountField, MiniStepper, TermsRow } from "./createTermsParts";
import { BANKS, bankLogo, formatPhoneInput, PayoutField, PHONE_MASK, Segmented } from "./createPayoutParts";
import {
  formatRecipientName,
  MAX_FAMILY_PRICE_KZT,
  nextPaymentDateFor,
  periodPhrase
} from "./createFamilyForm";
import {
  getPaymentRequisite,
  updateFamilyDescription,
  updateFamilyPaymentDay,
  updateFamilyPaymentRequisite,
  updateFamilyPrice
} from "../../api/families";
import { formatError } from "../../format";
import { bankLabels } from "../../labels";
import { queryKeys } from "../../hooks/api/queryKeys";
import { useTelegramBackButton, useTelegramMainButton } from "../../hooks/useTelegramAppEffects";
import { canUseTelegramMainButton, triggerTelegramNotification } from "../../telegram";
import type { Family, PaymentBank, PaymentRequisite } from "../../types";

type BankOption = PaymentBank;

function formatMaskedRuPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const ten = (digits.startsWith("7") || digits.startsWith("8") ? digits.slice(1) : digits).slice(0, 10);
  if (ten.length !== 10) return raw;
  return `+7 ${ten.slice(0, 3)} ${ten.slice(3, 6)} ${ten.slice(6, 8)} ${ten.slice(8, 10)}`;
}

/** Matches backend KAZAKHSTAN_TIMEZONE monthly price-update lock in families/creation.py. */
function isPriceUpdatedThisKzMonth(isoDateTime?: string | null): boolean {
  if (!isoDateTime) return false;
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) return false;
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" });
  return fmt.format(parsed).slice(0, 7) === fmt.format(new Date()).slice(0, 7);
}

function nextKzMonthFirstLabel(): string {
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" }).format(new Date());
  const [year, month] = todayIso.split("-").map(Number);
  const nextDate = new Date(Date.UTC(month === 12 ? year + 1 : year, month === 12 ? 0 : month, 1));
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" }).format(nextDate);
}

/**
 * Full-screen editor for Subscriptions & Tariffs, matching the «Редактировать»
 * screen in Accounts & Gigabytes (preview card, hero price, grouped terms, payout, sticky CTA).
 */
export function FamilyEditScreen({
  family,
  requisite,
  ownerMemberId,
  onCancel,
  onSaved
}: {
  family: Family;
  requisite?: PaymentRequisite | null;
  ownerMemberId?: string | null;
  owner?: { avatar_name: string; photo_url?: string | null };
  onCancel: () => void;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [nativeMainButton] = useState(canUseTelegramMainButton);

  const [totalPrice, setTotalPrice] = useState(family.total_price_kzt);
  const [paymentDay, setPaymentDay] = useState(family.payment_day);
  const [nextPaymentDate, setNextPaymentDate] = useState(family.next_payment_date);
  const [description, setDescription] = useState(family.description ?? "");

  const [loadedReq, setLoadedReq] = useState<PaymentRequisite | null>(requisite ?? null);
  const [bank, setBank] = useState<BankOption>((requisite?.bank as BankOption) || "kaspi");
  const [phone, setPhone] = useState(() => (requisite?.phone ? formatMaskedRuPhone(requisite.phone) : ""));
  const [recipientName, setRecipientName] = useState(requisite?.recipient_name ?? "");
  const reqTouchedRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.querySelector(".app-shell")?.scrollTo({ top: 0, behavior: "auto" });
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    if (requisite) {
      setLoadedReq(requisite);
      if (!reqTouchedRef.current) {
        setBank((requisite.bank as BankOption) || "kaspi");
        setPhone(formatMaskedRuPhone(requisite.phone));
        setRecipientName(requisite.recipient_name ?? "");
      }
      return;
    }
    if (!ownerMemberId) return;
    let active = true;
    void getPaymentRequisite(ownerMemberId)
      .then((res) => {
        if (!active) return;
        setLoadedReq(res);
        if (!reqTouchedRef.current) {
          setBank((res.bank as BankOption) || "kaspi");
          setPhone(formatMaskedRuPhone(res.phone));
          setRecipientName(res.recipient_name ?? "");
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [requisite, ownerMemberId]);

  const canEditPaymentDay =
    family.period !== "yearly" &&
    (family.status === "active" || family.status === "full") &&
    family.active_members_count <= 1;
  const priceLockedThisMonth = isPriceUpdatedThisKzMonth(family.price_updated_at);
  const hasMembers = family.active_members_count > 1;
  const phoneDigitsCount = phone.replace(/\D/g, "").length;
  const hasRequisiteLoaded = Boolean(loadedReq);
  const priceInvalid =
    !priceLockedThisMonth &&
    (!Number.isInteger(totalPrice) || totalPrice <= 0 || totalPrice > MAX_FAMILY_PRICE_KZT);
  const dayInvalid = canEditPaymentDay && (!Number.isInteger(paymentDay) || paymentDay < 1 || paymentDay > 31);
  const phoneInvalid = hasRequisiteLoaded && phoneDigitsCount !== 11;

  const trimmedDesc = description.trim();
  const originalDesc = (family.description ?? "").trim();
  const priceChanged = !priceLockedThisMonth && totalPrice !== family.total_price_kzt;
  const scheduleChanged = canEditPaymentDay && paymentDay !== family.payment_day;
  const descChanged = trimmedDesc !== originalDesc;
  const normalizedPhoneDigits = phone.replace(/\D/g, "");
  const loadedPhoneDigits = (loadedReq?.phone ?? "").replace(/\D/g, "");
  const cleanRecipient = recipientName.trim();
  const loadedRecipient = (loadedReq?.recipient_name ?? "").trim();
  const requisiteChanged =
    hasRequisiteLoaded &&
    (bank !== loadedReq?.bank || normalizedPhoneDigits !== loadedPhoneDigits || cleanRecipient !== loadedRecipient);

  const hasChanges = priceChanged || scheduleChanged || descChanged || requisiteChanged;
  const canSave = !saving && !priceInvalid && !dayInvalid && !phoneInvalid;

  const priceError = priceLockedThisMonth
    ? undefined
    : totalPrice <= 0
      ? "Цена должна быть больше нуля"
      : totalPrice > MAX_FAMILY_PRICE_KZT
        ? "Не больше 1 000 000 ₸"
        : undefined;
  const priceHint = priceLockedThisMonth
    ? `Цену уже меняли в этом месяце · снова можно с ${nextKzMonthFirstLabel()}`
    : hasMembers
      ? "Новая цена — со следующего платежа, участники получат уведомление"
      : "Цена делится поровну на всех, включая вас";
  const dateLabel = nextPaymentDate
    ? new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(
        new Date(`${nextPaymentDate}T00:00:00`)
      )
    : "";
  const dayHint =
    paymentDay >= 29 && dateLabel
      ? `Ближайшая ${dateLabel} · если нет ${paymentDay}-го, в конце месяца`
      : dateLabel
        ? `Ближайшая ${dateLabel}`
        : undefined;

  const bankChoices: BankOption[] = bank === "jusan" ? [...BANKS, "jusan"] : [...BANKS];
  const phoneShown = phone.replace(/^\+7\s?/, "");

  async function handleSave(event?: React.FormEvent) {
    event?.preventDefault();
    if (!canSave) return;
    if (!hasChanges) {
      onCancel();
      return;
    }
    setSaving(true);
    setError(null);
    let anySettled = false;
    try {
      const tasks: Promise<unknown>[] = [];
      if (priceChanged) tasks.push(updateFamilyPrice(family.id, totalPrice));
      if (scheduleChanged) tasks.push(updateFamilyPaymentDay(family.id, paymentDay, nextPaymentDate));
      if (descChanged) tasks.push(updateFamilyDescription(family.id, trimmedDesc || null));
      if (requisiteChanged) {
        tasks.push(
          updateFamilyPaymentRequisite(family.id, {
            bank,
            phone: phone.trim(),
            recipient_name: cleanRecipient
          }).then((updated) => {
            if (ownerMemberId) {
              queryClient.setQueryData(["paymentRequisite", ownerMemberId], updated);
            }
          })
        );
      }
      const results = await Promise.allSettled(tasks);
      anySettled = results.some((r) => r.status === "fulfilled");
      const firstRejected = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (firstRejected) throw firstRejected.reason;

      triggerTelegramNotification("success");
      toast.success({ title: "Изменения сохранены" });
      onSaved();
    } catch (err) {
      triggerTelegramNotification("error");
      setError(formatError(err));
    } finally {
      if (anySettled) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.myFamilies }),
          queryClient.invalidateQueries({ queryKey: queryKeys.familyView(family.id) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.families() }),
          queryClient.invalidateQueries({ queryKey: queryKeys.familyAuditLog(family.id) })
        ]);
      }
      setSaving(false);
    }
  }

  useTelegramBackButton(!saving, onCancel);
  useTelegramMainButton({
    visible: nativeMainButton,
    label: saving ? "Сохраняем..." : "Сохранить",
    onClick: () => formRef.current?.requestSubmit(),
    isPending: saving,
    disabled: !canSave
  });

  return (
    <CreateShell title="Редактировать" onBack={onCancel} testId="family-edit-screen">
      <div className="screen-body-inset">
        {error ? <div className="inline-error" role="alert">{error}</div> : null}

        <form ref={formRef} className="create-step-form" onSubmit={(e) => void handleSave(e)}>
          <div className="create-step-body create-terms" data-create-step="terms">
            <AmountField
              label={`Сколько стоит ${family.family_type === "tariff" ? "тариф" : "подписка"} ${periodPhrase(family.period)}`}
              hint={priceHint}
              value={totalPrice}
              error={priceError}
              disabled={priceLockedThisMonth}
              testId="owner-price-input"
              onChange={setTotalPrice}
            />

            <section className="create-terms-group" aria-label="Расписание и описание">
              {canEditPaymentDay ? (
                <TermsRow label="День оплаты" hint={dayHint} error={dayInvalid ? "Число от 1 до 31" : undefined}>
                  <MiniStepper
                    id="edit-payment-day"
                    label="День оплаты"
                    value={paymentDay}
                    min={1}
                    max={31}
                    testId="owner-payment-day"
                    onChange={(nextDay) => {
                      setPaymentDay(nextDay);
                      if (nextDay >= 1 && nextDay <= 31) {
                        setNextPaymentDate(nextPaymentDateFor(nextDay));
                      }
                    }}
                  />
                </TermsRow>
              ) : null}
              <div className="create-terms-row create-terms-row-stacked">
                <div className="create-terms-row-copy">
                  <label htmlFor="edit-family-description">
                    <strong>Описание</strong>
                  </label>
                </div>
                <input
                  id="edit-family-description"
                  type="text"
                  className="family-edit-description-input"
                  data-testid="owner-description-input"
                  placeholder="Правила или условия"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            </section>

            {hasRequisiteLoaded ? (
              <section className="create-payout-block" aria-label="Выплата">
                <span className="create-terms-caption">Реквизиты для перевода</span>
                <Segmented
                  label="Банк"
                  value={bank}
                  testId={(option) => `edit-bank-${option}`}
                  options={bankChoices.map((item) => ({
                    value: item,
                    label: bankLabels[item as keyof typeof bankLabels] ?? item,
                    icon: bankLogo(item)
                  }))}
                  onChange={(nextBank) => {
                    reqTouchedRef.current = true;
                    setBank(nextBank);
                  }}
                />
                <div className="create-payout-fields">
                  <PayoutField
                    htmlFor="edit-payment-phone"
                    label="Телефон"
                    invalid={phoneInvalid}
                    ready={phoneDigitsCount === 11}
                    clearLabel="Очистить телефон"
                    clearTestId="edit-clear-phone"
                    onClear={
                      phoneShown
                        ? () => {
                            reqTouchedRef.current = true;
                            setPhone("");
                          }
                        : undefined
                    }
                  >
                    <div className="create-payout-phone">
                      <span aria-hidden="true">+7</span>
                      <span className="create-payout-phone-box">
                        <input
                          id="edit-payment-phone"
                          data-testid="settings-requisite-phone-input"
                          placeholder="700 123 45 67"
                          inputMode="tel"
                          autoComplete="tel-national"
                          enterKeyHint="next"
                          aria-invalid={phoneInvalid || undefined}
                          value={phoneShown}
                          onChange={(event) => {
                            reqTouchedRef.current = true;
                            setPhone(formatPhoneInput(event.target.value, phoneShown));
                          }}
                        />
                        {phoneShown ? (
                          <span className="create-payout-phone-mask" aria-hidden="true">
                            <span>{phoneShown}</span>
                            {PHONE_MASK.slice(phoneShown.length)}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </PayoutField>
                  <PayoutField
                    htmlFor="edit-recipient-name"
                    label="Получатель"
                    ready={cleanRecipient.length >= 2}
                    clearLabel="Очистить имя"
                    clearTestId="edit-clear-name"
                    onClear={
                      recipientName
                        ? () => {
                            reqTouchedRef.current = true;
                            setRecipientName("");
                          }
                        : undefined
                    }
                  >
                    <input
                      id="edit-recipient-name"
                      type="text"
                      lang="ru"
                      autoComplete="name"
                      data-testid="settings-requisite-recipient-input"
                      placeholder="Имя и буква фамилии"
                      value={recipientName}
                      onChange={(event) => {
                        reqTouchedRef.current = true;
                        setRecipientName(event.target.value);
                      }}
                      onBlur={(event) => {
                        const formatted = formatRecipientName(event.target.value);
                        if (formatted !== recipientName) {
                          reqTouchedRef.current = true;
                          setRecipientName(formatted);
                        }
                      }}
                    />
                  </PayoutField>
                </div>
              </section>
            ) : null}
          </div>

          {nativeMainButton ? null : (
            <div className="create-wizard-footer">
              <div className="wizard-nav" data-single>
                <AppButton
                  type="submit"
                  data-testid="family-edit-save"
                  disabled={!canSave}
                >
                  {saving ? "Сохраняем..." : "Сохранить"}
                </AppButton>
              </div>
            </div>
          )}
        </form>
      </div>
    </CreateShell>
  );
}
