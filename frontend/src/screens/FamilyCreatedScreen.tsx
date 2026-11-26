import { useState } from "react";
import { SystemSymbol } from "../components/SystemSymbol";
import { Button as AppButton, useToast } from "../components/ui";
import { CreatedLoadingStage, useCreatedReveal } from "../components/CreatedLoadingStage";
import { ServiceLogo } from "../components/branding";
import { FamilyListingCard } from "../components/ListingCard";
import { FamilyChatConnect } from "../components/families/FamilyChatPanel";
import { FamilyEditScreen } from "../components/families/FamilyEditScreen";
import { formatKzt } from "../components/families/createFamilyForm";
import { familyTitle } from "../format";
import { useTelegramBackButton, useTelegramMainButton } from "../hooks/useTelegramAppEffects";
import { useFamilyInvite } from "../hooks/api/families-queries";
import { canUseTelegramMainButton, triggerTelegramImpact } from "../telegram";
import type { MyFamily, PaymentRequisite } from "../types";

/** Step 4: the family exists; the owner can adjust settings or connect its chat. */
export function FamilyCreatedScreen({
  item,
  busy = null,
  requisite = null,
  onUpdateVisibility,
  onUpdateDescription,
  onUpdatePrice,
  onUpdatePaymentDay,
  onCreateInvite,
  onDisableInvite,
  onConfirmAvailability,
  onDone
}: {
  item: MyFamily | null;
  busy?: string | null;
  requisite?: PaymentRequisite | null;
  onUpdateVisibility?: (familyId: string, isVisible: boolean) => void;
  onUpdateDescription?: (familyId: string, description: string | null) => void;
  onUpdatePrice?: (familyId: string, totalPriceKzt: number) => void;
  onUpdatePaymentDay?: (familyId: string, paymentDay: number, nextPaymentDate: string) => void;
  onCreateInvite?: (familyId: string) => void;
  onDisableInvite?: (familyId: string) => void;
  onConfirmAvailability?: (familyId: string) => void;
  onDone: () => void;
}) {
  const chat = item?.chat ?? null;
  const connected = chat?.status === "connected";
  const [nativeMainButton] = useState(canUseTelegramMainButton);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const { toast } = useToast();

  const familyId = item?.family.id ?? null;
  const inviteQuery = useFamilyInvite(familyId);
  const invite = inviteQuery.data ?? null;
  const revealed = useCreatedReveal(Boolean(item));

  useTelegramBackButton(revealed && !editing, onDone);
  useTelegramMainButton({
    visible: nativeMainButton && revealed && !editing,
    label: connected || !chat ? "Готово" : "Подключить позже",
    onClick: onDone,
    isPending: false,
    disabled: false
  });

  const handleCopyCode = async (code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const input = document.createElement("textarea");
        input.value = code;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        input.remove();
      }
      setCopied(true);
      toast.success({ title: "Код скопирован" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error({ title: "Не удалось скопировать" });
    }
  };

  if (!item) {
    return (
      <div className="screen-body-inset">
        <header className="family-created-head">
          <h1>Семья создана</h1>
        </header>
        <p className="family-chat-lead">Загружаем семью…</p>
      </div>
    );
  }

  const { family } = item;
  const title = familyTitle(family);
  const formattedCode = invite?.code
    ? invite.code.length === 6
      ? `${invite.code.slice(0, 3)} ${invite.code.slice(3)}`
      : invite.code
    : null;

  const canEdit = Boolean(onUpdatePrice || onUpdateDescription || onUpdateVisibility);
  const isTariff = family.family_type === "tariff";
  const priceUnit = family.period === "yearly" ? "в год" : "в месяц";
  const subtitle = family.is_search_visible
    ? isTariff
      ? "Тариф уже виден в\u00A0Маркете. Заявки появятся во\u00A0вкладке «Заявки»."
      : "Семья уже видна в\u00A0Маркете. Заявки появятся во\u00A0вкладке «Заявки»."
    : "Скрыта из\u00A0общего Маркета. Отправьте код близким для\u00A0входа через поиск.";

  const openEdit = () => {
    if (!canEdit) return;
    triggerTelegramImpact("light");
    setEditing(true);
  };

  if (editing && canEdit) {
    return (
      <FamilyEditScreen
        family={family}
        requisite={requisite}
        ownerMemberId={item.membership.id}
        owner={family.owner ?? { avatar_name: "Вы", photo_url: null }}
        onCancel={() => setEditing(false)}
        onSaved={() => setEditing(false)}
      />
    );
  }

  return (
    <>
      <div
        className="created-family-underlay created-blurred-underlay"
        aria-hidden="true"
        inert
      >
        <FamilyListingCard
          family={family}
          isOwner
          onClick={() => undefined}
          testId="created-family-underlay-card"
        />
        <div className="created-family-underlay-price">
          <strong>{formatKzt(family.total_price_kzt)}</strong>
          <span>{priceUnit}</span>
        </div>
        <div className="created-family-underlay-rows">
          <div className="created-family-underlay-row">
            <span>Мест, считая вас</span>
            <strong>{family.max_members}</strong>
          </div>
          <div className="created-family-underlay-row">
            <span>День оплаты</span>
            <strong>{family.payment_day}-го</strong>
          </div>
        </div>
      </div>

      <div
        className="screen-body-inset family-created created-screen-layout"
        data-testid="family-created-screen"
      >
        <div className="created-backdrop-veil" aria-hidden="true" />

        {!revealed ? (
          <CreatedLoadingStage label="Создаём семью…" />
        ) : (
          <section className="created-receipt-card" aria-label="Подтверждение создания семьи">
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
          <h1>Семья создана</h1>
          <p className="created-hero-subtitle">{subtitle}</p>
        </header>

        <dl className="created-receipt-box">
          <div className="created-receipt-row">
            <dt>{isTariff ? "Тариф" : "Сервис"}</dt>
            <dd>
              <span className="created-receipt-service">
                <ServiceLogo
                  serviceSlug={family.service_slug}
                  serviceName={family.service_name}
                  familyType={isTariff ? "tariff" : "subscription"}
                  size={18}
                  loading="eager"
                />
                <span>{title}</span>
              </span>
            </dd>
          </div>
          <div className="created-receipt-row">
            <dt>Доля участника</dt>
            <dd>
              {formatKzt(family.member_share_kzt)} {priceUnit}
            </dd>
          </div>
          <div className="created-receipt-row">
            <dt>Количество участников</dt>
            <dd>{family.max_members} (включая{"\u00A0"}вас)</dd>
          </div>
          <div className="created-receipt-row">
            <dt>День оплаты</dt>
            <dd>{family.payment_day}-го числа</dd>
          </div>
          {invite?.code && formattedCode ? (
            <div className="created-receipt-row" data-testid="family-created-invite">
              <dt>Код приглашения</dt>
              <dd>
                <button
                  type="button"
                  className={`created-receipt-code-btn${copied ? " is-copied" : ""}`}
                  data-testid="copy-created-invite-code"
                  onClick={() => void handleCopyCode(invite.code)}
                  aria-label="Скопировать код приглашения"
                >
                  <span data-testid="family-created-invite-code">{formattedCode}</span>
                  <SystemSymbol name={copied ? "checkmark" : "doc.on.doc"} size={13} />
                </button>
              </dd>
            </div>
          ) : null}
        </dl>

        {chat ? (
          <FamilyChatConnect
            familyId={family.id}
            chat={chat}
            groupName={`SubsMarket · ${title}`}
          />
        ) : null}

        <div className={`created-receipt-actions${nativeMainButton || !canEdit ? " is-single" : ""}`}>
          {nativeMainButton ? null : (
            <AppButton
              type="button"
              fullWidth
              variant={connected || !chat ? "primary" : "secondary"}
              className="created-primary-cta"
              data-testid="family-created-done"
              onClick={onDone}
            >
              {connected || !chat ? "Готово" : "Подключить позже"}
            </AppButton>
          )}

          {canEdit ? (
            <AppButton
              type="button"
              fullWidth
              variant="secondary"
              className="created-edit-cta"
              data-testid="family-created-edit"
              onClick={openEdit}
            >
              <span className="created-edit-label">
                <SystemSymbol name="pencil" size={14} />
                Изменить
              </span>
            </AppButton>
          ) : null}
        </div>

        {!connected && chat ? (
          <p className="created-footnote">
            {family.is_search_visible
              ? "Без чата семья видна в Маркете, но принять участников нельзя. Подключить можно позже в «Мои»."
              : "Без чата принять участников нельзя. Подключить можно позже в «Мои»."}
          </p>
        ) : null}
          </section>
        )}

      </div>
    </>
  );
}
