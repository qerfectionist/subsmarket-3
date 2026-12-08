import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { SystemSymbol } from "../components/SystemSymbol";
import { Button as AppButton, useToast } from "../components/ui";
import { CreatedLoadingStage, useCreatedReveal } from "../components/CreatedLoadingStage";
import { ServiceLogo } from "../components/branding";
import { FamilyListingCard } from "../components/ListingCard";
import { FamilyEditScreen } from "../components/families/FamilyEditScreen";
import { formatKzt } from "../components/families/createFamilyForm";
import { familyTitle } from "../format";
import { useTelegramBackButton, useTelegramMainButton } from "../hooks/useTelegramAppEffects";
import { useFamilyInvite } from "../hooks/api/families-queries";
import { queryKeys } from "../hooks/api/queryKeys";
import { canUseTelegramMainButton, openTelegramLink, triggerTelegramImpact } from "../telegram";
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
  const queryClient = useQueryClient();

  const familyId = item?.family.id ?? null;
  const inviteQuery = useFamilyInvite(familyId);
  const invite = inviteQuery.data ?? null;
  const revealed = useCreatedReveal(Boolean(item));

  // Immediately refresh family chat status when returning from Telegram group setup.
  useEffect(() => {
    if (!chat || connected) return;
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      void queryClient.invalidateQueries({ queryKey: queryKeys.myFamilies });
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [chat, connected, queryClient]);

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
  const visibilityBadge = family.is_search_visible ? "В Маркете" : "По приглашению";
  const subtitle = family.is_search_visible
    ? isTariff
      ? "Виден в\u00A0Маркете — заявки придут в\u00A0«Заявки»"
      : "Видна в\u00A0Маркете — заявки придут в\u00A0«Заявки»"
    : "Отправьте код близким — вход через поиск";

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
          <section
            className="created-receipt-card created-receipt-card--compact"
            aria-label="Подтверждение создания семьи"
          >
        <header className="created-compact-hero">
          <div className="created-compact-hero-row">
            <div className="created-compact-hero-title">
              <span className="created-compact-check" aria-hidden="true">
                <svg
                  className="created-check-svg"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path className="created-check-path" d="M5.5 12.5L10 17L18.5 7.5" />
                </svg>
              </span>
              <h1>Семья создана</h1>
            </div>
            <div className="created-compact-hero-right">
              <span className="created-compact-badge">{visibilityBadge}</span>
              {canEdit ? (
                <button
                  type="button"
                  className="created-compact-edit-icon"
                  data-testid="family-created-edit"
                  aria-label="Изменить семью"
                  onClick={openEdit}
                >
                  <SystemSymbol name="pencil" size={14} />
                </button>
              ) : null}
            </div>
          </div>
          <p className="created-compact-subtitle">{subtitle}</p>
        </header>

        <div className="created-receipt-box created-receipt-box--compact">
          <div className="created-compact-service-row">
            <span className="created-compact-service-name">
              <ServiceLogo
                serviceSlug={family.service_slug}
                serviceName={family.service_name}
                familyType={isTariff ? "tariff" : "subscription"}
                size={22}
                loading="eager"
              />
              <span>{title}</span>
            </span>
            <span className="created-compact-price">
              {formatKzt(family.member_share_kzt)} {priceUnit}
            </span>
          </div>

          <div className="created-compact-divider" aria-hidden="true" />

          <dl className="created-compact-facts">
            <div className="created-compact-fact-row">
              <dt>Участников</dt>
              <dd>{family.max_members} (включая{"\u00A0"}вас)</dd>
            </div>
            <div className="created-compact-fact-row">
              <dt>День оплаты</dt>
              <dd>{family.payment_day}-го числа</dd>
            </div>
            {chat ? (
              <div
                className="created-compact-fact-row"
                data-testid="family-chat-panel"
                data-chat-status={chat.status}
                data-chat-kind={chat.kind}
              >
                <dt>Чат</dt>
                <dd className="created-compact-chat-status">
                  <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
                    <circle
                      cx="4"
                      cy="4"
                      r="4"
                      fill={
                        connected
                          ? "var(--app-success, #30d158)"
                          : "var(--app-warning, #ffd60a)"
                      }
                    />
                  </svg>
                  <span>
                    {chat.kind === "telegram" ? "Telegram " : "WhatsApp "}
                    {connected ? "подключён" : "не подключён"}
                  </span>
                </dd>
              </div>
            ) : null}
          </dl>

          {invite?.code && formattedCode ? (
            <>
              <div className="created-compact-divider" aria-hidden="true" />
              <div className="created-compact-code-row" data-testid="family-created-invite">
                <span>Код приглашения</span>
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
              </div>
            </>
          ) : null}
        </div>

        <div className="created-receipt-actions">
          {!connected && chat?.kind === "telegram" && chat.connect_url ? (
            <AppButton
              type="button"
              fullWidth
              variant="primary"
              className="created-primary-cta"
              data-testid="family-chat-create-telegram"
              onClick={() => openTelegramLink(chat.connect_url!)}
            >
              <span className="created-edit-label">
                <SystemSymbol name="paperplane" size={14} />
                Подключить чат
              </span>
            </AppButton>
          ) : null}

          {nativeMainButton ? null : (
            <AppButton
              type="button"
              fullWidth
              variant={!connected && chat?.kind === "telegram" ? "secondary" : "primary"}
              className={
                !connected && chat?.kind === "telegram"
                  ? "created-secondary-cta"
                  : "created-primary-cta"
              }
              data-testid="family-created-done"
              onClick={onDone}
            >
              <SystemSymbol name={connected || !chat ? "checkmark.circle" : "clock"} size={16} />
              <span>{connected || !chat ? "Готово" : "Подключить позже"}</span>
            </AppButton>
          )}
        </div>

        {!connected && chat ? (
          <p className="created-footnote">
            Без чата нельзя принять — подключите в{"\u00A0"}«Мои».
          </p>
        ) : null}
          </section>
        )}

      </div>
    </>
  );
}
