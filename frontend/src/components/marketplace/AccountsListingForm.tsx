import { useRef, useState } from "react";
import { Button as AppButton } from "../ui";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { AccountListingCard } from "../ListingCard";
import { TermsRow } from "../families/createTermsParts";
import { formatKzt } from "../families/createFamilyForm";
import { useTelegramMainButton } from "../../hooks/useTelegramAppEffects";
import { canUseTelegramMainButton, triggerTelegramSelection } from "../../telegram";
import { spotlightElement } from "../../utils/spotlightElement";
import type { AccountListing, AccountListingCreate, AccountService } from "../../types";
import { CreateAccountServiceStep } from "./CreateAccountServiceStep";
import { SlidingSegment } from "./SlidingSegment";
import {
  DELIVERY_OPTIONS,
  accountListingTitle,
  findPlan,
  periodTitle,
  selectionForPlan,
  selectionForService,
  shortPeriodTitle,
  visiblePlansForService
} from "./accountPlans";

type PreviewOwner = { avatar_name: string; photo_url?: string | null };

export type AccountCreateStep = "service" | "terms";

export const ACCOUNT_CREATE_STEPS = [
  { id: "service", title: "Сервис" },
  { id: "terms", title: "Цена и условия" }
] as const;

/**
 * Sell an account: 2-step wizard — Step 1 picks service,
 * Step 2 shows Market preview, hero price, delivery slider & grouped tariff/period steppers.
 */
export function AccountsListingForm({
  step,
  form,
  services,
  activeService,
  owner = { avatar_name: "Вы", photo_url: null },
  editing,
  busy,
  inactive = false,
  onStepChange,
  onChange,
  onSubmit
}: {
  step: AccountCreateStep;
  form: AccountListingCreate;
  services: AccountService[];
  activeService?: AccountService;
  owner?: PreviewOwner;
  editing: boolean;
  busy: boolean;
  inactive?: boolean;
  onStepChange: (step: AccountCreateStep) => void;
  onChange: (value: AccountListingCreate) => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [nativeMainButton] = useState(canUseTelegramMainButton);

  const visiblePlans = visiblePlansForService(activeService, form.plan_code);
  const plan = findPlan(activeService, form.plan_code);
  const activePlanIndex = visiblePlans.length > 0
    ? Math.max(0, visiblePlans.findIndex((item) => item.code === form.plan_code))
    : -1;
  const activePlanItem = activePlanIndex >= 0 ? visiblePlans[activePlanIndex] : undefined;
  const activePeriodIndex = plan && plan.periods.length > 0
    ? Math.max(0, plan.periods.indexOf(form.period_months))
    : -1;
  const deliveries = activeService?.deliveries ?? [];
  const deliveryOptions = DELIVERY_OPTIONS.filter((option) => deliveries.includes(option.value));
  const priceInvalid = !Number.isInteger(form.price_kzt) || form.price_kzt < 1;
  const shownPrice = form.price_kzt > 0 ? formatKzt(form.price_kzt).replace(/\s*₸$/, "") : "";
  const ready = Boolean(activeService && plan && plan.periods.includes(form.period_months));
  const title = activeService && plan ? accountListingTitle(activeService, plan, form.period_months, form.delivery) : "";
  const deliveryHelper = deliveryOptions.find((option) => option.value === form.delivery)?.helper;

  const isServiceStep = step === "service" && !editing;
  const stepIndex = isServiceStep ? 0 : 1;
  const submitLabel = busy ? "Сохраняем..." : editing ? "Сохранить" : "Опубликовать на 30 дней";
  const mainLabel = isServiceStep ? "Далее" : submitLabel;
  const mainDisabled = isServiceStep ? !activeService : busy || !ready || priceInvalid;
  const blockedInteractive = mainDisabled && !busy;

  function focusBlockedTarget() {
    const formEl = formRef.current;
    if (!formEl) return;
    if (isServiceStep) {
      const grid = formEl.querySelector<HTMLElement>(".create-service-grid");
      spotlightElement(grid, { tone: "warning" });
      return;
    }
    if (priceInvalid) {
      const amount = formEl.querySelector<HTMLElement>(".create-amount");
      const input = amount?.querySelector<HTMLElement>('[data-testid="account-price-input"]') ?? null;
      spotlightElement(amount, { tone: "warning", focusTarget: input });
      return;
    }
    const group = formEl.querySelector<HTMLElement>(".create-terms-group");
    spotlightElement(group, { tone: "warning" });
  }

  useTelegramMainButton({
    visible: nativeMainButton && !inactive,
    label: mainLabel,
    onClick: () => {
      if (isServiceStep) {
        if (activeService) onStepChange("terms");
      } else if (!mainDisabled) {
        formRef.current?.requestSubmit();
      }
    },
    isPending: !isServiceStep && busy,
    disabled: mainDisabled
  });

  function handleFormSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isServiceStep) {
      if (activeService) onStepChange("terms");
      return;
    }
    if (!busy && ready && !priceInvalid) {
      onSubmit(event);
    }
  }

  const previewListing = activeService && plan
    ? ({
        id: "preview",
        title,
        price_kzt: form.price_kzt || 0,
        service: activeService,
        plan_code: form.plan_code,
        period_months: form.period_months,
        delivery: form.delivery,
        description: null,
        status: "active",
        can_renew: false,
        views_count: 0,
        created_at: "",
        expires_at: "",
        owner
      } as unknown as AccountListing)
    : null;

  return (
    <form
      ref={formRef}
      className="create-step-form account-form"
      data-testid="account-listing-form"
      data-step={isServiceStep ? "service" : "terms"}
      onSubmit={handleFormSubmit}
    >
      {isServiceStep ? (
        <CreateAccountServiceStep
          services={services}
          selectedSlug={form.service_slug}
          onPick={(item) => onChange(selectionForService(form, item))}
          onClear={() => onChange({ ...form, service_slug: "", plan_code: "" })}
        />
      ) : (
        <div className="create-step-body create-terms" data-create-step="terms">
          {previewListing ? (
            <section className="create-terms-preview" aria-label="Так увидят в Маркете">
              <span className="create-terms-caption">Так увидят в Маркете</span>
              <div className="create-terms-preview-card" data-testid="account-preview" aria-hidden="true">
                <AccountListingCard
                  listing={previewListing}
                  isOwner
                  onClick={() => undefined}
                  testId="account-preview-card"
                  titleTestId="account-preview-title"
                />
              </div>
            </section>
          ) : null}

          <label className="create-amount" data-invalid={priceInvalid || undefined}>
            <span className="create-amount-label">Сколько стоит аккаунт</span>
            <span className="create-amount-value">
              <input
                type="text"
                inputMode="numeric"
                enterKeyHint="done"
                placeholder="0"
                data-testid="account-price-input"
                aria-label="Цена, ₸"
                aria-invalid={priceInvalid || undefined}
                value={shownPrice}
                style={{ width: `${Math.max(shownPrice.length, 1) + 0.15}ch` }}
                onChange={(event) =>
                  onChange({
                    ...form,
                    price_kzt: Number(event.target.value.replace(/\D/g, "").slice(0, 7)) || 0
                  })
                }
              />
              <span className="create-amount-currency" aria-hidden="true">
                ₸
              </span>
            </span>
            {priceInvalid ? (
              <small className="field-error create-amount-note" role="alert" aria-live="polite">
                Цена должна быть больше нуля
              </small>
            ) : (
              <small className="create-amount-note">Разовая оплата за весь срок</small>
            )}
          </label>

          {deliveryOptions.length > 1 ? (
            <section className="create-payout-block" aria-label="Что получит покупатель">
              <span className="create-terms-caption">Что получит покупатель</span>
              <SlidingSegment
                ariaLabel="Что получит покупатель"
                value={form.delivery}
                locked={editing}
                options={deliveryOptions.map((option) => ({
                  value: option.value,
                  label: option.label,
                  testId: `account-delivery-${option.value}`
                }))}
                onSelect={(delivery) => onChange({ ...form, delivery })}
              />
              {editing ? (
                <small className="create-payout-note">Формат зафиксирован после публикации</small>
              ) : deliveryHelper ? (
                <small className="create-payout-note">{deliveryHelper}</small>
              ) : null}
            </section>
          ) : null}

          {plan ? (
            <section className="create-terms-group" aria-label="Тариф и срок">
              <TermsRow
                label="Тариф"
                hint={
                  editing
                    ? "Зафиксирован после публикации"
                    : plan.periods.length === 1
                      ? `${plan.full_name} — ${periodTitle(form.period_months)}`
                      : plan.full_name
                }
              >
                {!editing && visiblePlans.length > 1 && activePlanItem ? (
                  <div className="create-mini-stepper account-cycle-stepper">
                    <button
                      type="button"
                      aria-label="Предыдущий тариф"
                      data-testid="account-plan-prev"
                      disabled={activePlanIndex <= 0}
                      onClick={() => {
                        const prev = visiblePlans[activePlanIndex - 1]?.plan;
                        if (!prev) return;
                        triggerTelegramSelection();
                        onChange(selectionForPlan(form, prev));
                      }}
                    >
                      <SystemSymbol name="chevron.backward" size={14} />
                    </button>
                    <span
                      className="account-stepper-value"
                      data-testid={`account-plan-${activePlanItem.code}`}
                    >
                      {activePlanItem.label}
                    </span>
                    <button
                      type="button"
                      aria-label="Следующий тариф"
                      data-testid="account-plan-next"
                      disabled={activePlanIndex >= visiblePlans.length - 1}
                      onClick={() => {
                        const next = visiblePlans[activePlanIndex + 1]?.plan;
                        if (!next) return;
                        triggerTelegramSelection();
                        onChange(selectionForPlan(form, next));
                      }}
                    >
                      <SystemSymbol name="chevron.forward" size={14} />
                    </button>
                  </div>
                ) : (
                  <span className="account-plan-static" data-testid={`account-plan-${plan.code}`}>
                    {activePlanItem?.label ?? plan.name}
                  </span>
                )}
              </TermsRow>

              {plan.periods.length > 1 ? (
                <TermsRow
                  label="Срок"
                  hint={editing ? "Зафиксирован после публикации" : `На ${periodTitle(form.period_months)}`}
                >
                  {editing ? (
                    <span
                      className="account-plan-static tabular-nums"
                      data-testid={`account-period-${form.period_months}`}
                    >
                      {shortPeriodTitle(form.period_months)}
                    </span>
                  ) : (
                    <div className="create-mini-stepper account-cycle-stepper">
                      <button
                        type="button"
                        aria-label="Срок: меньше"
                        data-testid="account-period-decrease"
                        disabled={activePeriodIndex <= 0}
                        onClick={() => {
                          const prevMonths = plan.periods[activePeriodIndex - 1];
                          if (!prevMonths) return;
                          triggerTelegramSelection();
                          onChange({ ...form, period_months: prevMonths });
                        }}
                      >
                        <SystemSymbol name="minus" size={15} />
                      </button>
                      <span
                        className="account-stepper-value"
                        data-testid={`account-period-${form.period_months}`}
                      >
                        {shortPeriodTitle(form.period_months)}
                      </span>
                      <button
                        type="button"
                        aria-label="Срок: больше"
                        data-testid="account-period-increase"
                        disabled={activePeriodIndex >= plan.periods.length - 1}
                        onClick={() => {
                          const nextMonths = plan.periods[activePeriodIndex + 1];
                          if (!nextMonths) return;
                          triggerTelegramSelection();
                          onChange({ ...form, period_months: nextMonths });
                        }}
                      >
                        <SystemSymbol name="plus" size={15} />
                      </button>
                    </div>
                  )}
                </TermsRow>
              ) : null}
            </section>
          ) : null}

          <p className="account-pay-note">
            Доступ передаётся покупателю в чате после заявки — мы его не храним
          </p>
        </div>
      )}

      <div className="create-wizard-footer">
        {editing ? null : (
          <div className="create-progress-wrap">
            <p className="visually-hidden">
              Шаг {stepIndex + 1} из {ACCOUNT_CREATE_STEPS.length} · {ACCOUNT_CREATE_STEPS[stepIndex].title}
            </p>
            <ol className="create-progress" data-steps="2" aria-label="Шаги">
              {ACCOUNT_CREATE_STEPS.map((item, index) => {
                const state = index < stepIndex ? "done" : index === stepIndex ? "current" : "todo";
                return (
                  <li
                    key={item.id}
                    data-state={state}
                    aria-current={state === "current" ? "step" : undefined}
                    data-testid={`account-progress-${item.id}`}
                  >
                    <span className="create-progress-bar" />
                    <span className="visually-hidden">{index + 1}. </span>
                    <span className="create-progress-label">{item.title}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
        {nativeMainButton ? null : (
          <div
            className={`wizard-nav${blockedInteractive ? " is-blocked-action" : ""}`}
            data-single
            onClick={blockedInteractive ? focusBlockedTarget : undefined}
          >
            <AppButton
              key={isServiceStep ? "next" : "submit"}
              type="submit"
              data-testid={isServiceStep ? "account-wizard-next" : "account-wizard-submit"}
              disabled={mainDisabled}
            >
              <SystemSymbol name={isServiceStep ? "chevron.forward" : "checkmark.circle"} size={16} />
              <span>{mainLabel}</span>
            </AppButton>
          </div>
        )}
      </div>
    </form>
  );
}
