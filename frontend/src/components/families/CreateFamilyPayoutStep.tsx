import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { CreateFamilyVisibility } from "./CreateFamilyPayoutSummary";
import { PayoutAllSummaryCard } from "./CreateFamilyPayoutFolded";
import { CreatePayoutTelegramConnect } from "./CreatePayoutTelegramConnect";
import { CreatePayoutWhatsappConnect } from "./CreatePayoutWhatsappConnect";
import { CreateFamilyPreview, type PreviewOwner } from "./CreateFamilyPreview";
import { bankLabels } from "../../labels";
import type { FamilyCreate, FamilyService } from "../../types";
import { formatRecipientName, WHATSAPP_CHAT_LINK_RE, type FieldErrors } from "./createFamilyForm";
import {
  BANKS,
  bankLogo,
  CaptionInfo,
  CHAT_OPTIONS,
  type ChatChoice,
  formatPhoneInput,
  PayoutField,
  PHONE_MASK,
  Segmented,
  type PayoutProgress
} from "./createPayoutParts";

type Touched = Partial<
  Record<"payment_phone" | "payment_recipient_name" | "whatsapp_chat_url", boolean>
>;

/**
 * Step 3: where members send money, one question at a time. The family it is
 * for stays on top; the bank, phone, name and chat are all in view, but each
 * stays greyed out until the one before it is done, so nobody types a number
 * before knowing where it goes.
 */
export function CreateFamilyPayoutStep({
  form,
  errors,
  service,
  owner,
  showAllErrors,
  progress,
  compactInfoHints = false,
  onTelegramChatConnectedChange,
  onProgress,
  onChangeForm
}: {
  form: FamilyCreate;
  errors: FieldErrors;
  service: FamilyService;
  owner: PreviewOwner;
  showAllErrors: boolean;
  progress: PayoutProgress;
  compactInfoHints?: boolean;
  onTelegramChatConnectedChange?: (connected: boolean) => void;
  onProgress: Dispatch<SetStateAction<PayoutProgress>>;
  onChangeForm: Dispatch<SetStateAction<FamilyCreate>>;
}) {
  const [touched, setTouched] = useState<Touched>({});
  const [allExpanded, setAllExpanded] = useState(false);
  const [phonePulse, setPhonePulse] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);
  const nameFoldTimerRef = useRef<number | null>(null);
  const shown = (key: keyof Touched) => (showAllErrors || touched[key] ? errors[key] : undefined);
  const phoneError = shown("payment_phone");
  // The stored number is «+7 700 123 45 67»; the field shows what follows the fixed +7.
  const phoneShown = form.payment_phone.replace(/^\+7\s?/, "");
  const phoneValid = form.payment_phone.replace(/\D/g, "").length === 11;
  const hasName = Boolean(form.payment_recipient_name?.trim());
  const nameError = shown("payment_recipient_name");
  const whatsappUrl = (form.whatsapp_chat_url ?? "").trim();
  const whatsappUrlValid = Boolean(whatsappUrl && WHATSAPP_CHAT_LINK_RE.test(whatsappUrl));
  const whatsappError = shown("whatsapp_chat_url");
  const recipientErrors = [phoneError, nameError].filter(Boolean) as string[];
  const chat: ChatChoice = form.chat_kind ?? "none";
  const stage = (progress.stage < 1 ? 1 : progress.stage) as PayoutProgress["stage"];
  const canFoldAll = stage >= 3 && phoneValid && hasName && !errors.payment_phone && !errors.payment_recipient_name;
  const allFolded = canFoldAll && !allExpanded;
  const reveal = (to: PayoutProgress["stage"]) =>
    onProgress((current) => (current.stage < to ? { ...current, stage: to } : current));

  const cancelNameAutoFold = () => {
    if (nameFoldTimerRef.current !== null) {
      window.clearTimeout(nameFoldTimerRef.current);
      nameFoldTimerRef.current = null;
    }
  };

  const foldRequisitesNow = () => {
    cancelNameAutoFold();
    nameRef.current?.blur();
    reveal(3);
    setAllExpanded(false);
  };

  const scheduleNameAutoFold = () => {
    cancelNameAutoFold();
    nameFoldTimerRef.current = window.setTimeout(() => {
      nameFoldTimerRef.current = null;
      foldRequisitesNow();
    }, 1200);
  };

  const triggerPhonePulse = () => {
    setPhonePulse(true);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => setPhonePulse(false), 700);
  };

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (nameFoldTimerRef.current !== null) window.clearTimeout(nameFoldTimerRef.current);
    };
  }, []);

  const scrollToTop = () =>
    document.querySelector<HTMLElement>(".app-shell, .market-shell")?.scrollTo({ top: 0, behavior: "smooth" });

  useEffect(() => {
    if (allExpanded) scrollToTop();
  }, [allExpanded]);

  // Each new block is brought into view; the field that now needs typing gets the keyboard.
  const recipientSectionRef = useRef<HTMLElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const seen = useRef({ stage, chat: progress.chat });
  useEffect(() => {
    const before = seen.current;
    seen.current = { stage, chat: progress.chat };
    if (before.stage === stage && before.chat === progress.chat) return;
    if (stage === 1 && before.stage === 0) phoneRef.current?.focus({ preventScroll: true });
    if (stage === 2 && before.stage === 1) nameRef.current?.focus({ preventScroll: true });
    // Bank folds right above Phone on stage 1 so Phone rises into view naturally;
    // delay chat scroll until any 280ms fold transition has settled.
    if (stage < 3 && !progress.chat) return;
    if (allExpanded) return;
    const timer = window.setTimeout(() => {
      if (document.documentElement.hasAttribute("data-keyboard-open")) return;
      document.querySelector(`[data-scroll="${stage}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [stage, progress.chat, allExpanded]);

  return (
    <div className="create-step-body create-payout" data-create-step="payout">
      {/* The card stays pinned on top while the questions scroll under it. */}
      <section
        className="create-payout-block create-payout-pinned"
        aria-label="Так увидят в Маркете"
        data-testid="create-terms-summary"
      >
        {/* Hidden from the Market, the same card is what the invite link opens. */}
        <span className="create-terms-caption">
          {form.is_search_visible ? "Так увидят в Маркете" : "Так увидят по приглашению"}
        </span>
        <CreateFamilyPreview form={form} service={service} owner={owner} />
      </section>

      {allFolded ? (
        <section className="create-payout-block create-payout-snap" aria-label="Реквизиты">
          <span className="create-terms-caption">Реквизиты</span>
          <PayoutAllSummaryCard
            bank={form.payment_bank}
            phone={form.payment_phone}
            recipientName={form.payment_recipient_name}
            onExpand={() => {
              setAllExpanded(true);
              scrollToTop();
            }}
          />
        </section>
      ) : null}

      <div className="create-payout-fold" data-folded={allFolded || undefined}>
        <div className="create-payout-fold-clip">
          <section className="create-payout-block create-payout-snap" aria-label="Банк">
            <span className="create-terms-caption">Банк</span>
            <Segmented
              label="Банк"
              options={BANKS.map((bank) => ({ value: bank, label: bankLabels[bank], icon: bankLogo(bank) }))}
              value={form.payment_bank}
              testId={(bank) => `create-bank-${bank}`}
              onScrubChange={(bank) => {
                cancelNameAutoFold();
                onChangeForm((current) => ({ ...current, payment_bank: bank }));
              }}
              onChange={(bank) => {
                cancelNameAutoFold();
                onChangeForm((current) => ({ ...current, payment_bank: bank }));
                reveal(1);
              }}
            />
            <small className="create-payout-note">Сюда участники будут переводить оплату.</small>
          </section>

          <section
            ref={recipientSectionRef}
            className="create-payout-block create-payout-snap"
            aria-label="Получатель"
            data-scroll="1"
          >
            <CaptionInfo
              question="Зачем указывать имя"
              testId="create-name-info"
              iconOnly={compactInfoHints}
              answer="Имя необязательно, но рекомендуем. При переводе банк покажет имя получателя, и участник сверит его с этим: так он будет уверен, что платит именно вам."
            >
              <span className="create-terms-caption" data-locked={stage < 1 || undefined}>
                {stage === 1 ? `Введите номер ${bankLabels[form.payment_bank]}` : "Получатель"}
              </span>
            </CaptionInfo>
            <div className="create-payout-fields">
              <PayoutField
                label="Телефон"
                htmlFor="create-payment-phone"
                invalid={Boolean(phoneError)}
                locked={stage < 1}
                ready={phoneValid}
                pulse={phonePulse}
                clearLabel="Очистить телефон"
                clearTestId="create-clear-phone"
                onClear={phoneShown ? () => { cancelNameAutoFold(); onChangeForm((c) => ({ ...c, payment_phone: "" })); phoneRef.current?.focus(); } : undefined}
              >
                {/* The country code is fixed: +7 stays in front, only the ten digits are typed. */}
                <div className="create-payout-phone">
                  <span aria-hidden="true">+7</span>
                  {/* The digits still to type show as a faint mask right after the typed ones. */}
                  <span className="create-payout-phone-box">
                    <input
                      ref={phoneRef}
                      id="create-payment-phone"
                      required
                      disabled={stage < 1}
                      placeholder="700 123 45 67"
                      data-testid="create-payment-phone-input"
                      inputMode="tel"
                      autoComplete="tel-national"
                      enterKeyHint="next"
                      aria-invalid={Boolean(phoneError) || undefined}
                      value={phoneShown}
                      onFocus={() => cancelNameAutoFold()}
                      onBlur={(event) => {
                        const nextFocus = event.relatedTarget as Node | null;
                        setTouched((current) => ({ ...current, payment_phone: true }));
                        if (phoneValid && (!nextFocus || !recipientSectionRef.current?.contains(nextFocus))) {
                          reveal(3);
                          setAllExpanded(false);
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          if (phoneValid) nameRef.current?.focus();
                        }
                      }}
                      onChange={(event) => {
                        const prevLen = form.payment_phone.replace(/\D/g, "").length;
                        const next = formatPhoneInput(event.target.value, phoneShown);
                        const nextLen = next.replace(/\D/g, "").length;
                        onChangeForm((current) => ({ ...current, payment_phone: next }));
                        // Ten digits typed: flash green ready state & wake Name.
                        if (prevLen < 11 && nextLen === 11) {
                          triggerPhonePulse();
                          reveal(2);
                        }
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
                label="Имя"
                htmlFor="create-recipient-name"
                invalid={Boolean(nameError)}
                locked={stage < 2}
                ready={hasName && !errors.payment_recipient_name}
                clearLabel="Очистить имя"
                clearTestId="create-clear-name"
                onClear={(form.payment_recipient_name ?? "").length > 0 ? () => { cancelNameAutoFold(); onChangeForm((c) => ({ ...c, payment_recipient_name: "" })); nameRef.current?.focus(); } : undefined}
              >
                <input
                  ref={nameRef}
                  id="create-recipient-name"
                  disabled={stage < 2}
                  placeholder="Кайрат Н."
                  data-testid="create-recipient-name-input"
                  lang="ru"
                  autoComplete="name"
                  autoCapitalize="words"
                  enterKeyHint="done"
                  onKeyDown={(event) => {
                    // Enter folds requisites and moves on to the chat instead of sending the form.
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    foldRequisitesNow();
                  }}
                  maxLength={40}
                  aria-invalid={Boolean(nameError) || undefined}
                  value={form.payment_recipient_name ?? ""}
                  onBlur={(event) => {
                    const nextFocus = event.relatedTarget as Node | null;
                    if (nextFocus && recipientSectionRef.current?.contains(nextFocus)) return;
                    cancelNameAutoFold();
                    setTouched((current) => ({ ...current, payment_recipient_name: true }));
                    if (phoneValid) {
                      reveal(3);
                      setAllExpanded(false);
                    }
                  }}
                  onChange={(event) => {
                    const formatted = formatRecipientName(event.target.value);
                    onChangeForm((current) => ({ ...current, payment_recipient_name: formatted }));
                    const trimmed = formatted.trim();
                    if (phoneValid && !errors.payment_phone && trimmed.length >= 2) {
                      scheduleNameAutoFold();
                    } else {
                      cancelNameAutoFold();
                    }
                  }}
                />
              </PayoutField>
            </div>
            {recipientErrors.length > 0 ? (
              <small className="create-payout-note field-error" role="alert" aria-live="polite">
                {recipientErrors.map((error) => (
                  <span key={error}>{error}</span>
                ))}
              </small>
            ) : (
              <small className="create-payout-note">
                Номер и имя увидят только участники, которым вы подтвердили доступ.
              </small>
            )}
          </section>
        </div>
      </div>

      {/* The chat and the switch under it: tall enough that the chat can also stop right under the card. */}
      <div className="create-payout-tail">
        <section
          className="create-payout-block create-payout-snap"
          aria-label="Чат семьи"
          data-scroll="3"
          // The name can be skipped: a tap on the waiting chat wakes it and folds requisites.
          onPointerDown={() => {
            if (stage >= 2 || phoneValid) {
              reveal(3);
              setAllExpanded(false);
            }
          }}
        >
          <CaptionInfo
            question="Зачем нужен чат"
            testId="create-chat-info"
            iconOnly={compactInfoHints}
            answer="В чате удобно решать вопросы: участники и вы на связи в одном месте. Скоро в нём появится бот: он будет напоминать об оплате, отвечать на вопросы о семье и сможет сразу проверить чек."
          >
            <span className="create-terms-caption">Чат семьи</span>
          </CaptionInfo>
          <Segmented
            label="Чат семьи"
            options={CHAT_OPTIONS}
            value={chat}
            testId={(kind) => `create-chat-${kind}`}
            onScrubChange={(kind) => {
              onChangeForm((current) => ({ ...current, chat_kind: kind === "none" ? null : kind }));
              onProgress((current) => ({ ...current, chat: true }));
            }}
            onChange={(kind) => {
              onChangeForm((current) => ({ ...current, chat_kind: kind === "none" ? null : kind }));
              onProgress((current) => ({ ...current, chat: true }));
              setAllExpanded(false);
            }}
          />
          {chat === "telegram" ? (
            <CreatePayoutTelegramConnect
              token={form.telegram_chat_token}
              onConnectedChange={onTelegramChatConnectedChange}
              onTokenChange={(token) =>
                onChangeForm((current) => ({ ...current, telegram_chat_token: token }))
              }
            />
          ) : null}
          {chat === "whatsapp" ? (
            <CreatePayoutWhatsappConnect
              groupName={`SubsMarket · ${form.plan_name?.trim() || service.name}`}
              value={form.whatsapp_chat_url ?? ""}
              error={whatsappError}
              valid={whatsappUrlValid}
              onBlur={() =>
                setTouched((current) => ({ ...current, whatsapp_chat_url: true }))
              }
              onChange={(next) =>
                onChangeForm((current) => ({
                  ...current,
                  whatsapp_chat_url: next
                }))
              }
            />
          ) : null}
          {whatsappError && chat === "whatsapp" ? (
            <small className="create-payout-note field-error" role="alert" aria-live="polite">
              {whatsappError}
            </small>
          ) : chat === "none" ? (
            <small className="create-payout-note">
              Семья без общего чата — связь с участниками напрямую.
            </small>
          ) : null}
        </section>

        <CreateFamilyVisibility
          visible={form.is_search_visible}
          locked={false}
          onChange={(visible) => onChangeForm((current) => ({ ...current, is_search_visible: visible }))}
        />
      </div>
    </div>
  );
}
