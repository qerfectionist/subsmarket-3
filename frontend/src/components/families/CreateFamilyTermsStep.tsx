import { type Dispatch, type SetStateAction } from "react";
import { CreateFamilyPreview, type PreviewOwner } from "./CreateFamilyPreview";
import type { FamilyCreate, FamilyService } from "../../types";
import {
  getTodayKz,
  nextPaymentDateFor,
  periodPhrase,
  type FieldErrors
} from "./createFamilyForm";
import { getTariffMaxMembers, resolveTariffChangeForMembers } from "./operatorTariffs";
import {
  AmountField,
  MiniStepper,
  PaymentProofUploader,
  PeriodSegmentedControl,
  TermsRow
} from "./createTermsParts";

/**
 * Step 2: the family as it will show on the Market (the same card, updated
 * as the numbers change), the full price as the one large number, then the
 * places and the payment day as one group of rows.
 */
export function CreateFamilyTermsStep({
  form,
  errors,
  service,
  owner,
  showAllErrors: _showAllErrors,
  isTrustedOrganizer = false,
  onChangeForm
}: {
  form: FamilyCreate;
  errors: FieldErrors;
  service: FamilyService;
  owner: PreviewOwner;
  showAllErrors: boolean;
  isTrustedOrganizer?: boolean;
  onChangeForm: Dispatch<SetStateAction<FamilyCreate>>;
}) {
  // One line under each number saying what it means right now.
  const others = Math.max(0, form.max_members - 1);
  const maxMembersAllowed = getTariffMaxMembers(service, form.plan_name);
  const tariffLimited = maxMembersAllowed < service.max_members;
  const placesHint =
    form.max_members >= maxMembersAllowed
      ? `Вы и ещё ${others} · ${tariffLimited ? "это максимум тарифа" : "это максимум"}`
      : `Вы и ещё ${others} · ${tariffLimited ? `по тарифу до ${maxMembersAllowed}` : `максимум ${maxMembersAllowed}`}`;
  const nextDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(
    new Date(`${form.next_payment_date}T00:00:00`)
  );
  // 29–31: some months have no such day, and the payment moves to the month's last one.
  const dayHint =
    form.payment_day >= 29
      ? `Ближайшая ${nextDate} · если нет ${form.payment_day}-го, в конце месяца`
      : `Ближайшая ${nextDate}`;

  function handlePeriodChange(newPeriod: "monthly" | "yearly") {
    onChangeForm((current) => {
      if (newPeriod === "yearly") {
        const d = new Date();
        d.setFullYear(d.getFullYear() + 1);
        const yearlyDate = d.toISOString().slice(0, 10);
        return {
          ...current,
          period: "yearly",
          next_payment_date: yearlyDate,
          payment_day: d.getDate()
        };
      }
      return {
        ...current,
        period: "monthly",
        next_payment_date: nextPaymentDateFor(current.payment_day)
      };
    });
  }

  function setDay(day: number) {
    onChangeForm((current) => ({
      ...current,
      payment_day: day,
      // The first payment follows the day, so the two never disagree.
      next_payment_date: day >= 1 && day <= 31 ? nextPaymentDateFor(day) : current.next_payment_date
    }));
  }

  function handleMembersChange(nextMembers: number) {
    onChangeForm((current) => {
      if (service.family_type !== "tariff") {
        return { ...current, max_members: nextMembers };
      }
      const nextTier = resolveTariffChangeForMembers(service.slug, current.plan_name, nextMembers);
      if (!nextTier || nextTier.name === current.plan_name) {
        return { ...current, max_members: nextMembers };
      }
      return {
        ...current,
        max_members: nextMembers,
        plan_name: nextTier.name,
        total_price_kzt: nextTier.priceKzt
      };
    });
  }

  return (
    <div className="create-step-body create-terms" data-create-step="terms">
      <section className="create-terms-preview" aria-label="Так увидят в Маркете" data-testid="create-share-preview">
        <span className="create-terms-caption">Так увидят в Маркете</span>
        <CreateFamilyPreview form={form} service={service} owner={owner} />
      </section>

      <PeriodSegmentedControl
        period={form.period}
        supportedPeriods={service.supported_periods}
        isTrustedOrganizer={isTrustedOrganizer}
        onChange={handlePeriodChange}
      />

      <AmountField
        label={`Сколько стоит ${service.family_type === "tariff" ? "тариф" : "подписка"} ${periodPhrase(form.period)}`}
        hint="Цена делится поровну на всех, включая вас"
        value={form.total_price_kzt}
        error={errors.total_price_kzt}
        onChange={(value) => onChangeForm((current) => ({ ...current, total_price_kzt: value }))}
      />

      <section className="create-terms-group" aria-label="Места и оплата">
        <TermsRow label="Мест, считая вас" hint={placesHint} error={errors.max_members}>
          <MiniStepper
            id="create-max-members"
            label="Мест, считая вас"
            value={form.max_members}
            min={2}
            max={maxMembersAllowed}
            testId="create-max-members"
            onChange={handleMembersChange}
          />
        </TermsRow>
        {form.period === "yearly" ? (
          <>
            <TermsRow
              label="Оплачено до"
              hint="Дата окончания вашей годовой подписки"
              error={errors.next_payment_date}
            >
              <input
                id="create-yearly-next-date"
                data-testid="create-yearly-next-date"
                type="date"
                className="create-terms-date-input"
                value={form.next_payment_date}
                min={getTodayKz()}
                onChange={(e) => {
                  const val = e.target.value;
                  onChangeForm((current) => ({
                    ...current,
                    next_payment_date: val,
                    payment_day: val ? new Date(val).getDate() : current.payment_day
                  }));
                }}
              />
            </TermsRow>
            <TermsRow
              label="Чек об оплате"
              hint="Скриншот или квитанция банка на 1 год"
              error={errors.payment_proof_id}
            >
              <PaymentProofUploader
                proofId={form.payment_proof_id}
                error={errors.payment_proof_id}
                onUploaded={(proofId) =>
                  onChangeForm((current) => ({ ...current, payment_proof_id: proofId }))
                }
                onClear={() =>
                  onChangeForm((current) => ({ ...current, payment_proof_id: null }))
                }
              />
            </TermsRow>
          </>
        ) : (
          <TermsRow label="День оплаты" hint={dayHint} error={errors.payment_day ?? errors.next_payment_date}>
            <MiniStepper
              id="create-payment-day"
              label="День оплаты"
              value={form.payment_day}
              min={1}
              max={31}
              testId="create-payment-day"
              onChange={setDay}
            />
          </TermsRow>
        )}
      </section>
    </div>
  );
}
