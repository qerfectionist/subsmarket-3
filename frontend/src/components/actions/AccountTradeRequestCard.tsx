import { useState } from "react";
import { SystemSymbol } from "../SystemSymbol";
import { TradeRequestStatusIcon } from "./TradeRequestStatusIcon";
import { ServiceLogo } from "../branding";
import { formatAccountTitle } from "../../format";
import { formatAccountCardHeader } from "../marketplace/accountPlans";
import { openTelegramUser } from "../../telegram";
import type { AccountRequest } from "../../types";
import { TradeRequestSellerActions, TradeRequestCancelButton } from "../TradeRequestSellerActions";
import { UserAvatar } from "../UserAvatar";
import {
  ExpandableTradeRequestShell,
  TradeRequestFactRow,
  formatTradeDeadlineTime,
  formatTradeRequestDateTime
} from "./ExpandableTradeRequestShell";
import {
  ACCOUNT_REQUEST_TTL_MS,
  formatTradeKzt,
  resolveRequestExpiresAt,
  useRequestTimeRemaining,
  useRequestContacted,
  CircularCountdownTimer,
  PendingRequestTimerBadge,
  accountRequestStatus
} from "./useRequestTimeRemaining";

function resolveAccountNote(
  request: AccountRequest,
  isExpired: boolean,
  counterpartyLabel: string
): { text: string; danger?: boolean } | null {
  if (isExpired) {
    return {
      text:
        request.role === "seller"
          ? "Время ответа истекло — заявка закрылась. Покупатель может подать новую."
          : "Продавец не ответил вовремя. Выберите другое предложение в Маркете.",
      danger: true
    };
  }
  if (request.status === "pending") {
    return {
      text:
        request.role === "seller"
          ? `После принятия откроется чат с ${counterpartyLabel} для оплаты и передачи доступа.`
          : "Ждём ответа продавца. После подтверждения можно обсудить передачу доступа в Telegram."
    };
  }
  if (request.status === "accepted") {
    return {
      text:
        request.role === "seller"
          ? "Договоритесь об оплате и передаче доступа в Telegram, затем отметьте результат сделки."
          : "Договоритесь с продавцом в Telegram об оплате и получении доступа к аккаунту."
    };
  }
  return null;
}

export function AccountTradeRequestCard({
  request,
  busy = false,
  isArchiving = false,
  expanded,
  isDimmed = false,
  onToggle,
  timerPrototype = 1,
  onAccept,
  onReject,
  onCancel,
  onClose,
  onRemind
}: {
  request: AccountRequest;
  busy?: boolean;
  isArchiving?: boolean;
  expanded?: boolean;
  isDimmed?: boolean;
  onToggle?: () => void;
  timerPrototype?: 1 | 2 | 3 | 4;
  onAccept?: (id: string) => void;
  onReject?: (id: string) => void;
  onCancel?: (id: string) => void;
  onClose?: (id: string, outcome: "sold" | "not_sold") => void;
  onRemind?: (id: string) => void;
}) {
  const timeRemaining = useRequestTimeRemaining(request.created_at, request.expires_at, ACCOUNT_REQUEST_TTL_MS);
  const { hasContacted, markContacted } = useRequestContacted(request.id);
  const [isCancellingCountdown, setIsCancellingCountdown] = useState(false);

  const isExpired =
    (timeRemaining.isExpired && request.status === "pending") || request.status === "expired";
  const isPendingTimer =
    request.status === "pending" && Boolean(timeRemaining.text) && !timeRemaining.isExpired;
  const effectiveStatus = isExpired ? "expired" : request.status;

  const hasActions =
    !isExpired &&
    ((request.role === "seller" && (request.status === "pending" || request.status === "accepted")) ||
      (request.role === "buyer" && (request.status === "pending" || request.status === "accepted")) ||
      (request.status === "accepted" && Boolean(request.counterparty_username)));

  const counterpartyLabel = request.counterparty_username
    ? `@${request.counterparty_username.replace(/^@/, "")}`
    : request.role === "seller"
      ? "Покупатель"
      : "Продавец";

  const compactTitle = formatAccountTitle(request.service_name, request.title);
  const rawTitle = request.title.trim();
  const { hiddenSuffix, subtitle: headerSubtitle } = formatAccountCardHeader({ title: rawTitle });
  const deliveryLabel = /на\s+(?:аккаунт\s+покупателя|действующий\s+аккаунт)/iu.test(rawTitle)
    ? "На действующий аккаунт"
    : /готовый\s+аккаунт/iu.test(rawTitle)
      ? "Готовый аккаунт"
      : null;
  const periodMatch = headerSubtitle.match(/^Подписка\s+(на\s+.+)$/iu);
  const pricePeriodLabel = periodMatch ? periodMatch[1] : null;
  const subtitle =
    deliveryLabel ?? (request.role === "seller" ? "Продажа аккаунта" : "Покупка аккаунта");
  const showFullTitle = Boolean(rawTitle && !hiddenSuffix && rawTitle !== compactTitle);

  const createdLabel = formatTradeRequestDateTime(request.created_at);
  const deadlineTime = isPendingTimer
    ? formatTradeDeadlineTime(resolveRequestExpiresAt(request.created_at, request.expires_at, ACCOUNT_REQUEST_TTL_MS))
    : null;
  const decidedLabel = formatTradeRequestDateTime(request.decided_at);
  const closedLabel = formatTradeRequestDateTime(request.closed_at ?? request.cancelled_at);
  const note = resolveAccountNote(request, isExpired, counterpartyLabel);

  const statusNode = isPendingTimer ? (
    timerPrototype === 2 ? (
      <span className="timer-context-badge">
        <span className="timer-context-label">
          {request.role === "buyer" ? "Ждём ответа" : "Осталось"}
        </span>
        <CircularCountdownTimer
          text={timeRemaining.text}
          progress={timeRemaining.progress}
          label={accountRequestStatus(request.status, request.role)}
        />
      </span>
    ) : (
      <PendingRequestTimerBadge timeRemaining={timeRemaining} role={request.role} />
    )
  ) : (
    <span className={`my-trade-request-status is-${effectiveStatus}`}>
      <TradeRequestStatusIcon status={effectiveStatus} />
      <span>
        {isExpired
          ? request.role === "buyer"
            ? "Продавец не ответил"
            : "Вы не ответили"
          : accountRequestStatus(request.status, request.role)}
      </span>
    </span>
  );

  const actionsNode = hasActions ? (
    <div
      className={`gb-request-actions my-trade-request-actions${request.role === "seller" && request.status === "accepted" ? " is-deal-resolution" : ""}`}
    >
      {request.role === "seller" && request.status === "pending" ? (
        <TradeRequestSellerActions
          busy={busy}
          onAccept={() => onAccept?.(request.id)}
          onReject={() => onReject?.(request.id)}
        />
      ) : null}
      {request.role === "buyer" && request.status === "pending" ? (
        <>
          <TradeRequestCancelButton
            busy={busy}
            onCancel={() => onCancel?.(request.id)}
            onCountdownChange={setIsCancellingCountdown}
            testId="trade-request-cancel-btn"
          />
          <button
            disabled={busy || !request.can_remind || isCancellingCountdown}
            onClick={() => onRemind?.(request.id)}
            type="button"
            data-testid="trade-request-remind-btn"
          >
            <SystemSymbol name="bell" size={17} />
            <span>Напомнить</span>
          </button>
        </>
      ) : null}
      {request.role === "buyer" && request.status === "accepted" ? (
        <>
          {request.counterparty_username ? (
            <button
              type="button"
              className="gb-chat-button"
              onClick={() => {
                markContacted();
                openTelegramUser(request.counterparty_username!, request.telegram_draft ?? undefined);
              }}
            >
              <SystemSymbol name="paperplane" size={16} />
              <span>Написать</span>
            </button>
          ) : null}
          <TradeRequestCancelButton
            busy={busy}
            onCancel={() => onCancel?.(request.id)}
            label="Отменить"
          />
        </>
      ) : null}
      {request.role === "seller" && request.status === "accepted" ? (
        !hasContacted ? (
          <button
            type="button"
            className="gb-chat-button is-stepwise-write"
            data-testid="trade-request-write-btn"
            onClick={() => {
              markContacted();
              openTelegramUser(request.counterparty_username!, request.telegram_draft ?? undefined);
            }}
          >
            <SystemSymbol name="paperplane" size={16} />
            <span>Написать покупателю</span>
          </button>
        ) : (
          <>
            <button
              disabled={busy}
              onClick={() => onClose?.(request.id, "sold")}
              type="button"
              className="trade-request-sold-btn"
              data-testid="account-close-sold-btn"
            >
              <SystemSymbol name="checkmark" size={17} />
              <span>Продано</span>
            </button>
            <button
              disabled={busy}
              onClick={() => onClose?.(request.id, "not_sold")}
              type="button"
              className="trade-request-not-sold-btn"
              data-testid="account-close-not-sold-btn"
            >
              <SystemSymbol name="xmark.circle" size={17} />
              <span>Не продано</span>
            </button>
          </>
        )
      ) : null}
    </div>
  ) : null;

  return (
    <ExpandableTradeRequestShell
      testId="account-request-card"
      requestId={request.id}
      expanded={expanded}
      isDimmed={isDimmed}
      isArchiving={isArchiving}
      hasActions={hasActions}
      onToggle={onToggle}
      header={
        <>
          <ServiceLogo
            serviceSlug={request.service_slug ?? request.service_name?.toLowerCase()}
            serviceName={request.service_name}
            size={40}
          />
          <span className="sm-listing-copy">
            <strong title={request.title}>{compactTitle}</strong>
            <span>{subtitle}</span>
          </span>
          <span className="sm-listing-price">
            <strong>{formatTradeKzt(request.price_kzt)}</strong>
            {pricePeriodLabel ? (
              <span>{pricePeriodLabel}</span>
            ) : timerPrototype === 3 ? (
              <span>разово</span>
            ) : null}
          </span>
        </>
      }
      footerLeft={
        <span className="sm-market-family-owner">
          <UserAvatar name={counterpartyLabel} size={24} />
          <span className="sm-market-family-avatar-name">
            <span className="sm-market-family-avatar-label">{counterpartyLabel}</span>
          </span>
        </span>
      }
      footerStatus={statusNode}
      details={
        <>
          {showFullTitle ? (
            <p className="my-trade-expand-full-title">{rawTitle}</p>
          ) : null}
          <div className="my-expandable-facts">
            <TradeRequestFactRow label="Сервис" value={request.service_name} />
            {deliveryLabel ? (
              <TradeRequestFactRow label="Формат" value={deliveryLabel} />
            ) : null}
            <TradeRequestFactRow label="Сумма" value={formatTradeKzt(request.price_kzt)} />
            {createdLabel ? (
              <TradeRequestFactRow
                label={request.role === "seller" ? "Поступила" : "Отправлена"}
                value={createdLabel}
              />
            ) : null}
            {deadlineTime ? (
              <TradeRequestFactRow label="Ответить до" value={deadlineTime} />
            ) : null}
            {decidedLabel && request.status !== "pending" ? (
              <TradeRequestFactRow
                label={request.status === "rejected" ? "Отклонена" : "Принята"}
                value={decidedLabel}
              />
            ) : null}
            {closedLabel && (request.status === "closed" || request.status === "cancelled") ? (
              <TradeRequestFactRow
                label={request.status === "cancelled" ? "Отменена" : "Закрыта"}
                value={closedLabel}
              />
            ) : null}
            {request.reason ? (
              <TradeRequestFactRow label="Причина" value={request.reason} />
            ) : null}
          </div>
          {note ? (
            <p className={`my-expandable-comment${note.danger ? " is-danger" : ""}`}>
              <SystemSymbol name={note.danger ? "clock" : "info.circle"} size={15} />
              <span>{note.text}</span>
            </p>
          ) : null}
        </>
      }
      actions={actionsNode}
    />
  );
}
