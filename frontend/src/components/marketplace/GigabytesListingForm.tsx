import { useEffect, useRef, useState } from "react";
import { Button as AppButton } from "../ui";
import { GigabytesListingCard } from "../ListingCard";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { MiniStepper, TermsRow } from "../families/createTermsParts";
import { Segmented } from "../families/createPayoutParts";
import { SlidingSegment } from "./SlidingSegment";
import { triggerTelegramSelection } from "../../telegram";
import { scrollElementAboveDock } from "../../utils/scrollIntoViewAboveDock";
import { spotlightElement } from "../../utils/spotlightElement";
import type {
  MarketplaceListing,
  MarketplaceListingCreate,
  MarketplaceOperator,
  MarketplacePriceInsight
} from "../../types";

const DEFAULT_MAX_GB = 10;
const MAX_LISTING_GB = 1000;

const SALE_MODE_OPTIONS = [
  { value: "per_gb" as const, label: "По частям", testId: "gb-mode-per-gb" },
  { value: "bundle" as const, label: "Пакетом", testId: "gb-mode-bundle" }
];

type PreviewOwner = { avatar_name: string; photo_url?: string | null };

function formatKzt(value: number) {
  return `${value.toLocaleString("ru-KZ")} ₸`;
}

function formatDayMonth(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(
    new Date(year, month - 1, day)
  );
}

function pluralDays(value: number) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return "день";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "дня";
  return "дней";
}

/** Smallest order the operator allows, in whole GB. */
export function operatorMinimumGb(operator: MarketplaceOperator | null) {
  return Math.max(1, Math.ceil(Number(operator?.min_lot_gb ?? 1)));
}

/** Largest single transfer the operator allows, in whole GB. */
export function operatorMaxGb(operator: MarketplaceOperator | null) {
  const raw = operator?.max_lot_gb;
  if (raw === null || raw === undefined) return MAX_LISTING_GB;
  const parsed = Math.floor(Number(raw));
  return parsed >= 1 ? parsed : MAX_LISTING_GB;
}

export function defaultMaxGb(operator: MarketplaceOperator | null) {
  return Math.max(DEFAULT_MAX_GB, operatorMinimumGb(operator));
}

/**
 * Operator rules as an expandable row inside the settings group: concise summary
 * stays scannable, full conditions & deadline unfold cleanly without bloating the form.
 */
export function OperatorRules({
  operator,
  minimum
}: {
  operator: MarketplaceOperator;
  minimum?: number;
}) {
  const [open, setOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const minLot = minimum ?? operatorMinimumGb(operator);
  const summaryParts = [
    minLot > 1 ? `От ${minLot} ГБ` : null,
    operator.validity_days
      ? `живут ${operator.validity_days} ${pluralDays(operator.validity_days)}`
      : null,
    operator.available_until ? `до ${formatDayMonth(operator.available_until)}` : null
  ].filter(Boolean);

  useEffect(() => {
    if (!open) return;
    const row = rowRef.current;
    if (!row) return;
    const rules = row.querySelector<HTMLElement>(".gb-operator-rules");
    const panel = row.querySelector<HTMLElement>(".gb-rules-panel");
    const reveal = () => {
      const rowRect = row.getBoundingClientRect();
      const pendingGrowth = Math.max(
        0,
        (rules?.scrollHeight ?? 0) - (panel?.getBoundingClientRect().height ?? 0)
      );
      scrollElementAboveDock(row, {
        expectedBottom: rowRect.bottom + pendingGrowth,
        clearance: 16
      });
    };
    const frame = requestAnimationFrame(reveal);
    const timer = window.setTimeout(reveal, 180);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [open]);

  return (
    <div ref={rowRef} className="create-terms-row gb-rules-row">
      <button
        type="button"
        className="gb-rules-trigger"
        aria-expanded={open}
        aria-controls="gb-operator-rules-panel"
        onClick={() => {
          triggerTelegramSelection();
          setOpen((current) => !current);
        }}
      >
        <span className="create-terms-row-copy">
          <strong>Правила {operator.name}</strong>
          <span className="create-terms-row-hint">
            {summaryParts.join(" · ") || "Условия передачи"}
          </span>
        </span>
        <SystemSymbol name="chevron.forward" size={16} className="gb-rules-chevron" />
      </button>
      <div
        id="gb-operator-rules-panel"
        className="create-info-panel gb-rules-panel"
        data-open={open || undefined}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="create-info-clip">
          <div className="gb-operator-rules" data-testid="gb-operator-rules">
            {operator.fee_note ? <p>{operator.fee_note}</p> : null}
            {operator.validity_days ? (
              <p>
                У покупателя ГБ действуют {operator.validity_days}{" "}
                {pluralDays(operator.validity_days)}.
              </p>
            ) : null}
            {operator.conditions ? <p>{operator.conditions}</p> : null}
            {operator.available_until ? (
              <p>
                {operator.name} обещает услугу до {formatDayMonth(operator.available_until)}. Если её
                не продлят, объявления скроются сами.
              </p>
            ) : null}
            {operator.source_url ? (
              <a href={operator.source_url} target="_blank" rel="noreferrer">
                Правила на сайте оператора
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function GigabytesListingForm({
  form,
  operator,
  operators,
  owner = { avatar_name: "Вы", photo_url: null },
  editing,
  initialMaxGb = null,
  busy,
  priceInsight,
  onChange,
  onSubmit
}: {
  form: MarketplaceListingCreate;
  operator: MarketplaceOperator | null;
  operators: MarketplaceOperator[];
  owner?: PreviewOwner;
  editing: boolean;
  initialMaxGb?: number | null;
  busy: boolean;
  priceInsight: MarketplacePriceInsight | null;
  onChange: (value: MarketplaceListingCreate) => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const saleMode = form.sale_mode ?? "per_gb";
  const isBundle = saleMode === "bundle";
  const minimum = operatorMinimumGb(operator);
  const maxAllowed =
    editing && !isBundle && initialMaxGb !== null
      ? Math.max(minimum, initialMaxGb)
      : isBundle
        ? Math.max(minimum, operatorMaxGb(operator))
        : MAX_LISTING_GB;
  const maxGb = form.max_gb ?? defaultMaxGb(operator);
  const maxInvalid = !Number.isInteger(maxGb) || maxGb < minimum || maxGb > maxAllowed;
  const rawPrice = isBundle ? (form.bundle_price_kzt ?? 0) : (form.price_per_gb_kzt ?? 0);
  const priceInvalid = !Number.isInteger(rawPrice) || rawPrice < 1;
  const shownPrice = rawPrice > 0 ? formatKzt(rawPrice).replace(/\s*₸$/, "") : "";
  const effectiveUnitPrice = isBundle
    ? rawPrice > 0 && maxGb > 0
      ? Math.max(1, Math.round(rawPrice / maxGb))
      : 0
    : rawPrice;
  const setMax = (value: number) => onChange({ ...form, max_gb: value });

  const handleSaleModeChange = (nextMode: "per_gb" | "bundle") => {
    if (nextMode === saleMode) return;
    if (nextMode === "bundle") {
      const clampedMax = Math.min(Math.max(maxGb, minimum), operatorMaxGb(operator));
      const baseUnit = form.price_per_gb_kzt && form.price_per_gb_kzt > 0 ? form.price_per_gb_kzt : 100;
      onChange({
        ...form,
        sale_mode: "bundle",
        max_gb: clampedMax,
        bundle_price_kzt: Math.max(1, baseUnit * clampedMax),
        price_per_gb_kzt: null
      });
    } else {
      onChange({
        ...form,
        sale_mode: "per_gb",
        price_per_gb_kzt: effectiveUnitPrice > 0 ? effectiveUnitPrice : 150,
        bundle_price_kzt: null
      });
    }
  };

  const previewListing = operator
    ? ({
        id: "preview",
        operator,
        sale_mode: saleMode,
        price_per_gb_kzt: effectiveUnitPrice,
        bundle_price_kzt: isBundle ? rawPrice : null,
        max_gb: maxGb,
        description: form.description ?? null,
        status: "active",
        can_renew: false,
        views_count: 0,
        created_at: "",
        expires_at: "",
        owner
      } as unknown as MarketplaceListing)
    : null;

  const formRef = useRef<HTMLFormElement | null>(null);
  const submitBlocked = !busy && (maxInvalid || priceInvalid);

  function focusBlockedTarget() {
    const formEl = formRef.current;
    if (!formEl) return;
    if (priceInvalid) {
      const amount = formEl.querySelector<HTMLElement>(".gb-amount-block .create-amount");
      const input = amount?.querySelector<HTMLElement>('[data-testid="gb-price-input"]') ?? null;
      spotlightElement(amount, { tone: "warning", focusTarget: input });
      return;
    }
    if (maxInvalid) {
      const input = formEl.querySelector<HTMLElement>("#gb-max-input");
      const row = input?.closest<HTMLElement>(".create-terms-row") ?? input;
      spotlightElement(row, { tone: "warning", focusTarget: input });
    }
  }

  return (
    <form ref={formRef} className="gb-form" onSubmit={onSubmit}>
      {previewListing ? (
        <section className="create-terms-preview" aria-label="Так увидят в Маркете">
          <span className="create-terms-caption">Так увидят в Маркете</span>
          <div className="create-terms-preview-card" data-testid="gb-preview" aria-hidden="true">
            <GigabytesListingCard
              listing={previewListing}
              isOwner
              onClick={() => undefined}
              testId="gb-preview-card"
            />
          </div>
        </section>
      ) : null}

      <section className="create-payout-block" aria-label="Оператор">
        <span className="create-terms-caption">Оператор</span>
        <Segmented
          label="Оператор"
          className="gb-operator-segment"
          value={form.operator_slug}
          locked={editing}
          options={operators.map((item) => ({
            value: item.slug,
            label: item.name,
            iconNode: (
              <ServiceLogo
                serviceSlug={`${item.slug}-family-tariff`}
                serviceName={item.name}
                familyType="tariff"
                size={24}
              />
            )
          }))}
          testId={(slug) => `gb-operator-${slug}`}
          onChange={(slug) => {
            if (editing) return;
            const item = operators.find((entry) => entry.slug === slug);
            if (!item || item.slug === form.operator_slug) return;
            const nextMin = operatorMinimumGb(item);
            const nextCap = isBundle ? operatorMaxGb(item) : MAX_LISTING_GB;
            const nextMax = Math.min(
              Math.max(form.max_gb ?? defaultMaxGb(item), nextMin),
              nextCap
            );
            onChange({ ...form, operator_slug: item.slug, max_gb: nextMax });
          }}
        />
        {editing ? (
          <small className="create-payout-note">Оператор зафиксирован после публикации</small>
        ) : null}
      </section>

      <section className="create-payout-block" aria-label="Как продаёте">
        <span className="create-terms-caption">Как продаёте</span>
        <SlidingSegment
          ariaLabel="Как продаёте"
          value={saleMode}
          locked={editing}
          options={SALE_MODE_OPTIONS}
          onSelect={handleSaleModeChange}
        />
        <small className="create-payout-note">
          {editing
            ? "Формат продажи зафиксирован после публикации"
            : isBundle
              ? "Весь объём забирает один покупатель"
              : "Покупатель выбирает, сколько ГБ купить"}
        </small>
      </section>

      <div className="gb-amount-block">
        <label className="create-amount" data-invalid={priceInvalid || undefined}>
          <span className="create-amount-label">
            {isBundle ? `Цена за ${maxGb} ГБ, ₸` : "Цена за 1 ГБ, ₸"}
          </span>
          <span className="create-amount-value">
            <span className="gb-amount-sizer">
              <span className="gb-amount-mirror" aria-hidden="true">
                {shownPrice || "0"}
              </span>
              <input
                type="text"
                inputMode="numeric"
                enterKeyHint="done"
                placeholder="0"
                aria-label={isBundle ? `Цена за ${maxGb} ГБ, ₸` : "Цена за 1 ГБ, ₸"}
                data-testid="gb-price-input"
                aria-invalid={priceInvalid || undefined}
                value={shownPrice}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, "").slice(0, isBundle ? 8 : 7);
                  const nextValue = digits ? Number(digits) : 0;
                  onChange(
                    isBundle
                      ? { ...form, bundle_price_kzt: nextValue }
                      : { ...form, price_per_gb_kzt: nextValue }
                  );
                }}
                required
              />
            </span>
            <span className="create-amount-currency" aria-hidden="true">
              ₸
            </span>
          </span>
          {isBundle && effectiveUnitPrice > 0 ? (
            <small className="create-amount-note">≈ {formatKzt(effectiveUnitPrice)} за 1 ГБ</small>
          ) : null}
        </label>
        <PriceInsight insight={priceInsight} price={effectiveUnitPrice} />
      </div>

      <section className="create-terms-group" aria-label="Условия и правила">
        {editing && isBundle ? (
          <TermsRow
            label="Объём пакета"
            hint="Объём зафиксирован после публикации"
          >
            <span className="account-plan-static tabular-nums">{maxGb} ГБ</span>
          </TermsRow>
        ) : (
          <TermsRow
            label={<label htmlFor="gb-max-input">{isBundle ? "Объём пакета" : "Максимум ГБ"}</label>}
            hint={
              editing
                ? "Можно только уменьшить остаток"
                : isBundle
                  ? "Отправляется одним переводом"
                  : minimum > 1
                    ? `Покупатель берёт от ${minimum} ГБ`
                    : "Покупатель выбирает сколько"
            }
            error={maxInvalid ? `От ${minimum} до ${maxAllowed} ГБ` : undefined}
          >
            <MiniStepper
              id="gb-max-input"
              label={isBundle ? "Объём пакета" : "Максимум ГБ"}
              value={maxGb}
              min={minimum}
              max={maxAllowed}
              testId="gb-max"
              onChange={(value) => {
                triggerTelegramSelection();
                setMax(value);
              }}
            />
          </TermsRow>
        )}
        {operator ? <OperatorRules operator={operator} minimum={minimum} /> : null}
      </section>

      <p className="create-payout-note gb-pay-note">
        Покупатель платит первым — ГБ после оплаты
      </p>

      <div
        className={`listing-form-footer${submitBlocked ? " is-blocked-action" : ""}`}
        onClick={submitBlocked ? focusBlockedTarget : undefined}
      >
        <AppButton fullWidth type="submit" disabled={busy || maxInvalid || priceInvalid}>
          <SystemSymbol name="checkmark.circle" size={16} />
          <span>{busy ? "Сохраняем..." : editing ? "Сохранить" : "Опубликовать на 7 дней"}</span>
        </AppButton>
      </div>
    </form>
  );
}

export function PriceInsight({
  insight,
  price
}: {
  insight: MarketplacePriceInsight | null;
  price: number;
}) {
  if (!insight) return null;
  const minimum = insight.typical_min_price_per_gb_kzt;
  const maximum = insight.typical_max_price_per_gb_kzt;
  const median = insight.median_price_per_gb_kzt;
  if (insight.sample_size < 5 || minimum == null || maximum == null || median == null) {
    return (
      <p className="create-amount-note gb-price-insight neutral">
        Пока недостаточно объявлений для сравнения цены.
      </p>
    );
  }
  const tone = price > maximum ? "high" : price < minimum ? "neutral" : "ok";
  const verdict =
    price < minimum
      ? "Цена ниже обычной"
      : price > maximum
        ? "Цена выше обычной"
        : "Цена в обычном диапазоне";
  return (
    <p className={`create-amount-note gb-price-insight ${tone}`}>
      {verdict} · обычно {formatKzt(minimum)}–{formatKzt(maximum)} (медиана {formatKzt(median)})
    </p>
  );
}
