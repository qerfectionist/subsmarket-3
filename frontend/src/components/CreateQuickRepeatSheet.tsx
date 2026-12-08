import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ServiceLogo } from "./branding";
import { SystemSymbol } from "./SystemSymbol";
import { useToast } from "./ui";
import { formatKzt } from "./families/createFamilyForm";
import { formatError } from "../format";
import { useCreateAccountListing, useCreateMarketplaceListing } from "../hooks/useApi";
import { triggerTelegramImpact, triggerTelegramSelection } from "../telegram";
import type {
  AccountListing,
  AccountService,
  MarketplaceListing,
  MarketplaceOperator
} from "../types";

export type QuickRepeatTarget =
  | { kind: "gigabytes"; listing: MarketplaceListing }
  | { kind: "accounts"; listing: AccountListing };

const SHEET_EXIT_MS = 240;

function cleanAccountTitle(title: string) {
  return title.replace(/,\s*(?:на аккаунт покупателя|готовый аккаунт)$/i, "").trim();
}

/**
 * Compact bottom sheet for 3-second instant republishing from the «Повторить» rail.
 * Lets sellers tweak GB/price with steppers and publish directly, or open the full form.
 */
export function CreateQuickRepeatSheet({
  target,
  operators,
  accountServices,
  onOpenFullForm,
  onClose
}: {
  target: QuickRepeatTarget;
  operators: MarketplaceOperator[];
  accountServices: AccountService[];
  onOpenFullForm: (adjusted: QuickRepeatTarget) => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const createGb = useCreateMarketplaceListing();
  const createAccount = useCreateAccountListing();

  const isGb = target.kind === "gigabytes";
  const isBundle = isGb && target.listing.sale_mode === "bundle";
  const matchedOperator = isGb
    ? operators.find((op) => op.slug === target.listing.operator.slug) ?? target.listing.operator
    : null;
  const minGb = Math.max(1, Math.ceil(Number(matchedOperator?.min_lot_gb ?? 1)));

  const [gb, setGb] = useState<number>(() =>
    isGb ? Math.max(minGb, target.listing.max_gb ?? 10) : 10
  );
  const [price, setPrice] = useState<number>(() => {
    if (!isGb) return target.listing.price_kzt;
    if (isBundle) {
      return (
        target.listing.bundle_price_kzt ??
        target.listing.price_per_gb_kzt * (target.listing.max_gb ?? 10)
      );
    }
    return target.listing.price_per_gb_kzt;
  });

  const [busy, setBusy] = useState(false);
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

  const matchedAccountService = !isGb
    ? accountServices.find((service) => service.slug === target.listing.service.slug) ?? null
    : null;
  const resolvedPlanCode = !isGb
    ? target.listing.plan_code ?? matchedAccountService?.plans?.[0]?.code ?? null
    : null;
  const canPublishDirect = isGb || Boolean(resolvedPlanCode);

  const priceStep = !isGb ? 100 : isBundle ? 50 : 10;
  const minPrice = !isGb ? 100 : isBundle ? 100 : 20;

  async function handlePublish() {
    if (busy || !canPublishDirect) return;
    triggerTelegramImpact("medium");
    setBusy(true);
    try {
      if (isGb) {
        await createGb.mutateAsync({
          operator_slug: target.listing.operator.slug,
          sale_mode: isBundle ? "bundle" : "per_gb",
          price_per_gb_kzt: isBundle ? null : price,
          bundle_price_kzt: isBundle ? price : null,
          max_gb: gb,
          description: target.listing.description ?? null
        });
      } else {
        const fallbackPeriod = matchedAccountService?.plans?.[0]?.periods?.[0] ?? 1;
        const fallbackDelivery = matchedAccountService?.deliveries?.[0] ?? "own_account";
        await createAccount.mutateAsync({
          service_slug: target.listing.service.slug,
          plan_code: resolvedPlanCode!,
          period_months: target.listing.period_months ?? fallbackPeriod,
          delivery: target.listing.delivery ?? fallbackDelivery,
          price_kzt: price
        });
      }
      toast.success({ title: "Объявление опубликовано" });
      setClosing(true);
      window.setTimeout(onClose, SHEET_EXIT_MS);
    } catch (err) {
      toast.error({ title: formatError(err) });
      setBusy(false);
    }
  }

  function handleFullForm() {
    triggerTelegramSelection();
    if (isGb) {
      onOpenFullForm({
        kind: "gigabytes",
        listing: {
          ...target.listing,
          max_gb: gb,
          price_per_gb_kzt: isBundle ? target.listing.price_per_gb_kzt : price,
          bundle_price_kzt: isBundle ? price : target.listing.bundle_price_kzt
        }
      });
    } else {
      onOpenFullForm({
        kind: "accounts",
        listing: {
          ...target.listing,
          price_kzt: price
        }
      });
    }
  }

  const title = isGb ? target.listing.operator.name : cleanAccountTitle(target.listing.title);
  const subtitle = isGb
    ? isBundle
      ? "Гигабайты пакетом · на 7 дней"
      : "Гигабайты по частям · на 7 дней"
    : "Аккаунт · на 30 дней";
  const logoSlug = isGb
    ? `${target.listing.operator.slug}-family-tariff`
    : target.listing.service.slug;

  return createPortal(
    <div
      className="account-sheet-backdrop create-quick-backdrop"
      data-closing={closing || undefined}
      onClick={close}
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        className="account-sheet create-quick-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-quick-title"
        data-testid="create-quick-repeat-sheet"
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

        <div className="create-quick-head">
          <ServiceLogo
            serviceSlug={logoSlug}
            serviceName={title}
            familyType={isGb ? "tariff" : "subscription"}
            size={42}
          />
          <div className="create-quick-head-copy">
            <h2 id="create-quick-title">{title}</h2>
            <span>{subtitle}</span>
          </div>
        </div>

        <div className="create-quick-steppers">
          {isGb ? (
            <div className="create-quick-stepper-row">
              <span>{isBundle ? "Объём пакета" : "Максимум ГБ"}</span>
              <div className="create-quick-stepper-ctrl">
                <button
                  type="button"
                  className="create-quick-step-btn"
                  aria-label="Уменьшить ГБ"
                  disabled={busy || gb <= minGb}
                  onClick={() => {
                    triggerTelegramSelection();
                    setGb((value) => Math.max(minGb, value - 1));
                  }}
                >
                  −
                </button>
                <strong>{isBundle ? `${gb} ГБ` : `до ${gb} ГБ`}</strong>
                <button
                  type="button"
                  className="create-quick-step-btn"
                  aria-label="Увеличить ГБ"
                  disabled={busy || gb >= 1000}
                  onClick={() => {
                    triggerTelegramSelection();
                    setGb((value) => Math.min(1000, value + 1));
                  }}
                >
                  +
                </button>
              </div>
            </div>
          ) : null}

          <div className="create-quick-stepper-row">
            <span>{!isGb ? "Цена" : isBundle ? "Цена за пакет" : "Цена за 1 ГБ"}</span>
            <div className="create-quick-stepper-ctrl">
              <button
                type="button"
                className="create-quick-step-btn"
                aria-label="Уменьшить цену"
                disabled={busy || price <= minPrice}
                onClick={() => {
                  triggerTelegramSelection();
                  setPrice((value) => Math.max(minPrice, value - priceStep));
                }}
              >
                −
              </button>
              <strong>{formatKzt(price)}</strong>
              <button
                type="button"
                className="create-quick-step-btn"
                aria-label="Увеличить цену"
                disabled={busy}
                onClick={() => {
                  triggerTelegramSelection();
                  setPrice((value) => value + priceStep);
                }}
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="create-quick-actions">
          {canPublishDirect ? (
            <button
              type="button"
              className="create-quick-btn-primary"
              data-testid="create-quick-repeat-publish"
              disabled={busy}
              onClick={() => void handlePublish()}
            >
              <SystemSymbol name="bolt" size={16} />
              <span>{busy ? "Публикуем..." : "Опубликовать сразу"}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="my-expandable-pill-btn create-quick-btn-secondary"
            data-testid="create-quick-repeat-form"
            disabled={busy}
            onClick={handleFullForm}
          >
            <SystemSymbol name="pencil" size={14} />
            <span>Вся форма</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
