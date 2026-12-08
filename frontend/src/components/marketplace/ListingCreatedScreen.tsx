import { useState, type ReactNode } from "react";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { Button as AppButton } from "../ui";
import { CreatedLoadingStage, useCreatedReveal } from "../CreatedLoadingStage";
import { formatKzt } from "../families/createFamilyForm";
import { useTelegramBackButton, useTelegramMainButton } from "../../hooks/useTelegramAppEffects";
import { canUseTelegramMainButton, triggerTelegramImpact } from "../../telegram";
import type { AccountListing, MarketplaceListing } from "../../types";

type ListingCreatedProps =
  | {
      kind: "account";
      listing: AccountListing;
      onEdit: () => void;
      onDone: () => void;
    }
  | {
      kind: "gigabytes";
      listing: MarketplaceListing;
      onEdit: () => void;
      onDone: () => void;
    };

function formatExpiryDate(isoDate: string | null | undefined, fallbackDays: number) {
  if (!isoDate) return `${fallbackDays} дней`;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return `${fallbackDays} дней`;
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  })
    .format(parsed)
    .replace(/\s*г\.$/, "");
}

function splitAccountTitle(title: string) {
  const match = title.match(/^(.*?)(,\s*(?:на аккаунт покупателя|готовый аккаунт))$/);
  if (!match) return { visible: title, hidden: "" };
  return { visible: match[1], hidden: match[2] };
}

/**
 * Unified Receipt Confirmation screen shown after publishing an account or gigabytes offer,
 * with summary rows, a bold pill «Готово» CTA and a quiet «Изменить» action.
 */
export function ListingCreatedScreen(props: ListingCreatedProps) {
  const { kind, onEdit, onDone } = props;
  const [nativeMainButton] = useState(canUseTelegramMainButton);
  const revealed = useCreatedReveal(true);

  useTelegramBackButton(revealed, onDone);
  useTelegramMainButton({
    visible: nativeMainButton && revealed,
    label: "Готово",
    onClick: onDone,
    isPending: false,
    disabled: false
  });

  const isAccount = kind === "account";
  const expiry = formatExpiryDate(props.listing.expires_at, isAccount ? 30 : 7);

  const handleEdit = () => {
    triggerTelegramImpact("light");
    onEdit();
  };

  let rows: { label: string; value: ReactNode }[];
  if (props.kind === "account") {
    const { listing } = props;
    const titleParts = splitAccountTitle(listing.title);
    rows = [
      {
        label: "Тариф",
        value: (
          <span className="created-receipt-service">
            <ServiceLogo
              serviceSlug={listing.service.slug}
              serviceName={listing.service.name}
              size={18}
              loading="eager"
            />
            <span>
              {titleParts.visible}
              {titleParts.hidden ? (
                <span className="visually-hidden">{titleParts.hidden}</span>
              ) : null}
            </span>
          </span>
        )
      },
      { label: "Цена", value: formatKzt(listing.price_kzt) },
      {
        label: "Передача",
        value: listing.delivery === "ready_account" ? "Готовый аккаунт" : "На действующий аккаунт"
      },
      { label: "Активно до", value: expiry }
    ];
  } else {
    const { listing } = props;
    const isBundle = listing.sale_mode === "bundle" && Boolean(listing.bundle_price_kzt);
    rows = [
      {
        label: "Оператор",
        value: (
          <span className="created-receipt-service">
            <ServiceLogo
              serviceSlug={listing.operator.slug}
              serviceName={listing.operator.name}
              familyType="tariff"
              size={18}
              loading="eager"
            />
            <span>{listing.operator.name}</span>
          </span>
        )
      },
      ...(isBundle
        ? [
            { label: "Формат", value: `Пакетом · ${listing.max_gb} ГБ` },
            {
              label: "Цена пакета",
              value: `${formatKzt(listing.bundle_price_kzt!)} · ${formatKzt(listing.price_per_gb_kzt)}/ГБ`
            }
          ]
        : [
            { label: "Цена за 1 ГБ", value: formatKzt(listing.price_per_gb_kzt) },
            {
              label: "Лимит",
              value: listing.max_gb ? `до ${listing.max_gb} ГБ` : "По правилам оператора"
            }
          ]),
      { label: "Активно до", value: expiry },
      ...(listing.description?.trim()
        ? [{ label: "Комментарий", value: listing.description.trim() }]
        : [])
    ];
  }

  return (
    <div
      className="screen-body-inset created-screen-layout"
      data-testid="listing-created-screen"
      data-kind={kind}
    >
      <div className="created-backdrop-veil" aria-hidden="true" />

      {!revealed ? (
        <CreatedLoadingStage label="Публикуем…" />
      ) : (
        <section className="created-receipt-card" aria-label="Подтверждение публикации">
        <header className="created-hero">
          <span className="created-success-ring" aria-hidden="true">
            <span className="created-success-core">
              <svg
                className="created-check-svg"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path className="created-check-path" d="M5.5 12.5L10 17L18.5 7.5" />
              </svg>
            </span>
          </span>
          <h1>Объявление опубликовано</h1>
          <p className="created-hero-subtitle">
            {isAccount
              ? "Уже видно в\u00A0Маркете. Новые заявки появятся во\u00A0вкладке «Заявки»."
              : "Уже видно в\u00A0Маркете. Запросы на\u00A0ГБ появятся во\u00A0вкладке «Заявки»."}
          </p>
        </header>

        <dl
          className="created-receipt-box"
          data-testid={isAccount ? "created-account-card" : "created-gb-card"}
        >
          {rows.map((row) => (
            <div key={row.label} className="created-receipt-row">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>

        <div className={`created-receipt-actions${nativeMainButton ? " is-single" : ""}`}>
          {nativeMainButton ? null : (
            <AppButton
              type="button"
              fullWidth
              variant="primary"
              className="created-primary-cta"
              data-testid="listing-created-done"
              onClick={onDone}
            >
              <SystemSymbol name="checkmark.circle" size={16} />
              <span>Готово</span>
            </AppButton>
          )}

          <AppButton
            type="button"
            fullWidth
            variant="secondary"
            className="created-edit-cta"
            data-testid="listing-created-edit"
            onClick={handleEdit}
          >
            <span className="created-edit-label">
              <SystemSymbol name="pencil" size={14} />
              Подкорректировать
            </span>
          </AppButton>
        </div>
        </section>
      )}
    </div>
  );
}
