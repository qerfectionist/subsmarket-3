import { useState } from "react";
import { SystemSymbol } from "./SystemSymbol";
import { TradeRequestStatusIcon } from "./actions/TradeRequestStatusIcon";
import { ServiceLogo } from "./branding";
import { familyTitle, formatDate, statusText } from "../format";
import { familyKindLabels } from "../labels";
import { openTelegramUser } from "../telegram";
import type { Family, FamilyRequest, OwnerFamilyRequest } from "../types";
import { TradeRequestSellerActions, TradeRequestCancelButton } from "./TradeRequestSellerActions";
import { UserAvatar } from "./UserAvatar";
import {
  ExpandableTradeRequestShell,
  TradeRequestFactRow,
  formatTradeDeadlineTime,
  formatTradeRequestDateTime
} from "./actions/ExpandableTradeRequestShell";

// Re-export extracted helpers and cards for 100% backward compatibility
export * from "./actions/useRequestTimeRemaining";
export { GigabytesTradeRequestCard } from "./actions/GigabytesTradeRequestCard";
export { AccountTradeRequestCard } from "./actions/AccountTradeRequestCard";

import {
  formatTradeKzt,
  useRequestTimeRemaining,
  PendingRequestTimerBadge
} from "./actions/useRequestTimeRemaining";

const JOIN_CONTACT_LABELS: Record<string, string> = {
  gmail: "Gmail",
  phone: "Телефон",
  apple_id: "Apple ID",
  email: "Почта"
};

export function FamilyTradeRequestCard({
  request,
  busy = false,
  isArchiving = false,
  expanded,
  isDimmed = false,
  onToggle,
  onCancelRequest
}: {
  request: FamilyRequest;
  busy?: boolean;
  isArchiving?: boolean;
  expanded?: boolean;
  isDimmed?: boolean;
  onToggle?: () => void;
  onCancelRequest?: (id: string) => void;
}) {
  const timeRemaining = useRequestTimeRemaining(request.created_at, request.expires_at);
  const [isCancellingCountdown, setIsCancellingCountdown] = useState(false);
  const hasActions = Boolean(request.owner_username || request.status === "pending");
  const isExpired = timeRemaining.isExpired && request.status === "pending";
  const isPendingTimer = request.status === "pending" && Boolean(timeRemaining.text) && !timeRemaining.isExpired;
  const effectiveStatus = isExpired ? "expired" : request.status;
  const title = familyTitle(request);
  const createdLabel = formatTradeRequestDateTime(request.created_at);
  const deadlineTime = isPendingTimer ? formatTradeDeadlineTime(request.expires_at) : null;
  const decidedLabel = formatTradeRequestDateTime(request.decided_at);
  const contactLabel = request.join_contact_kind
    ? (JOIN_CONTACT_LABELS[request.join_contact_kind] ?? "Контакт")
    : "Контакт";

  const statusNode = isPendingTimer ? (
    <PendingRequestTimerBadge timeRemaining={timeRemaining} role="buyer" />
  ) : (
    <span className={`my-trade-request-status is-${effectiveStatus}`}>
      <TradeRequestStatusIcon status={effectiveStatus} />
      <span>
        {isExpired
          ? "Продавец не ответил"
          : request.status === "rejected"
            ? "Продавец отклонил"
            : statusText(request.status)}
      </span>
    </span>
  );

  const actionsNode = hasActions ? (
    <div className="gb-request-actions my-trade-request-actions">
      {request.status === "pending" ? (
        <TradeRequestCancelButton
          busy={busy}
          onCancel={() => onCancelRequest?.(request.id)}
          onCountdownChange={setIsCancellingCountdown}
          testId="trade-request-cancel-btn"
        />
      ) : null}
      {request.owner_username ? (
        <button
          type="button"
          className="gb-chat-button"
          disabled={busy || isCancellingCountdown}
          data-testid="request-owner-chat-button"
          onClick={() =>
            openTelegramUser(
              request.owner_username!,
              request.status === "accepted"
                ? `Здравствуйте, моя заявка в вашу семью ${title} принята в SubsMarket.`
                : `Здравствуйте, я оставил заявку в вашу семью ${title} в SubsMarket.`
            )
          }
        >
          <SystemSymbol name="paperplane" size={16} />
          <span>Написать</span>
        </button>
      ) : null}
    </div>
  ) : null;

  return (
    <ExpandableTradeRequestShell
      testId="request-card"
      requestId={request.id}
      expanded={expanded}
      isDimmed={isDimmed}
      isArchiving={isArchiving}
      hasActions={hasActions}
      onToggle={onToggle}
      header={
        <>
          <ServiceLogo
            serviceName={request.service_name}
            familyType={request.family_type}
            size={40}
          />
          <span className="sm-listing-copy">
            <strong title={title}>{title}</strong>
            <span>{familyKindLabels[request.family_type]}</span>
          </span>
          <span className="sm-listing-price">
            {request.member_share_kzt != null || request.price_kzt != null ? (
              <>
                <strong>{formatTradeKzt((request.member_share_kzt ?? request.price_kzt)!)}</strong>
                <span>в месяц</span>
              </>
            ) : (
              <span style={{ fontSize: "var(--app-size-label)", color: "var(--app-muted)", whiteSpace: "nowrap" }}>
                {formatDate(request.created_at)}
              </span>
            )}
          </span>
        </>
      }
      footerLeft={
        <span className="sm-market-family-owner">
          <UserAvatar
            name={request.owner_username ? `@${request.owner_username.replace(/^@/, "")}` : "О"}
            size={24}
          />
          <span className="sm-market-family-avatar-name">
            <span className="sm-market-family-avatar-label">
              {request.owner_username
                ? `@${request.owner_username.replace(/^@/, "")}`
                : "Владелец"}
            </span>
          </span>
        </span>
      }
      footerStatus={statusNode}
      details={
        <>
          <div className="my-expandable-facts">
            <TradeRequestFactRow label="Семья" value={title} />
            <TradeRequestFactRow label="Тип" value={familyKindLabels[request.family_type]} />
            {request.join_contact ? (
              <TradeRequestFactRow label={contactLabel} value={request.join_contact} />
            ) : null}
            {createdLabel ? (
              <TradeRequestFactRow label="Отправлена" value={createdLabel} />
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
            {request.cancel_reason ? (
              <TradeRequestFactRow label="Причина" value={request.cancel_reason} />
            ) : null}
          </div>
          {isPendingTimer ? (
            <p className="my-expandable-comment">
              <SystemSymbol name="info.circle" size={15} />
              <span>Организатор проверит заявку и откроет доступ к семье. До подтверждения её можно отменить.</span>
            </p>
          ) : isExpired ? (
            <p className="my-expandable-comment is-danger">
              <SystemSymbol name="clock" size={15} />
              <span>Время ответа истекло. Вы можете выбрать другую семью в Маркете.</span>
            </p>
          ) : null}
        </>
      }
      actions={actionsNode}
    />
  );
}

export function FamilyCandidateRequestCard({
  family,
  request,
  busy = false,
  isArchiving = false,
  expanded,
  isDimmed = false,
  onToggle,
  onAccept,
  onReject
}: {
  family: Family;
  request: OwnerFamilyRequest;
  busy?: boolean;
  isArchiving?: boolean;
  expanded?: boolean;
  isDimmed?: boolean;
  onToggle?: () => void;
  timerPrototype?: 1 | 2 | 3 | 4;
  onAccept?: (familyId: string, request: OwnerFamilyRequest) => void;
  onReject?: (familyId: string, request: OwnerFamilyRequest) => void;
}) {
  const timeRemaining = useRequestTimeRemaining(request.created_at, request.expires_at, request.id);
  const candidate = request.candidate;
  const candidateUsername = candidate?.username?.replace(/^@/, "");
  const candidateName = candidate?.first_name || (candidateUsername ? `@${candidateUsername}` : "Кандидат");
  const title = familyTitle(family);
  const priceValue = request.member_share_kzt ?? family.member_share_kzt;
  const isExpired = timeRemaining.isExpired && request.status === "pending";
  const isPendingTimer = request.status === "pending" && Boolean(timeRemaining.text) && !timeRemaining.isExpired;
  const effectiveStatus = isExpired ? "expired" : request.status;
  const hasActions = request.status === "pending" && !timeRemaining.isExpired;
  const createdLabel = formatTradeRequestDateTime(request.created_at);
  const deadlineTime = isPendingTimer ? formatTradeDeadlineTime(request.expires_at) : null;
  const contactLabel = request.join_contact_kind
    ? (JOIN_CONTACT_LABELS[request.join_contact_kind] ?? "Контакт")
    : "Контакт";

  const statusNode = isPendingTimer ? (
    <PendingRequestTimerBadge timeRemaining={timeRemaining} role="seller" />
  ) : (
    <span className={`my-trade-request-status is-${effectiveStatus}`}>
      <TradeRequestStatusIcon status={effectiveStatus} />
      <span>
        {isExpired
          ? "Вы не ответили"
          : request.status === "rejected"
            ? "Вы отклонили"
            : statusText(request.status)}
      </span>
    </span>
  );

  const actionsNode = hasActions ? (
    <div className="gb-request-actions my-trade-request-actions">
      <TradeRequestSellerActions
        busy={busy}
        onAccept={() => onAccept?.(family.id, request)}
        onReject={() => onReject?.(family.id, request)}
      />
    </div>
  ) : null;

  return (
    <ExpandableTradeRequestShell
      testId="family-candidate-request-card"
      requestId={request.id}
      expanded={expanded}
      isDimmed={isDimmed}
      isArchiving={isArchiving}
      hasActions={hasActions}
      onToggle={onToggle}
      header={
        <>
          <ServiceLogo
            serviceName={family.service_name}
            serviceSlug={family.service_slug}
            familyType={family.family_type}
            size={40}
          />
          <span className="sm-listing-copy">
            <strong title={title}>{title}</strong>
            <span>{familyKindLabels[family.family_type] ?? "Семейная подписка"}</span>
          </span>
          <span className="sm-listing-price">
            {priceValue != null ? (
              <>
                <strong>{formatTradeKzt(priceValue)}</strong>
                <span>в месяц</span>
              </>
            ) : (
              <span style={{ fontSize: "var(--app-size-label)", color: "var(--app-muted)", whiteSpace: "nowrap" }}>
                {formatDate(request.created_at)}
              </span>
            )}
          </span>
        </>
      }
      footerLeft={
        <span className="sm-market-family-owner">
          <UserAvatar
            name={candidateUsername ? `@${candidateUsername}` : candidateName}
            size={24}
          />
          <span className="sm-market-family-avatar-name">
            <span className="sm-market-family-avatar-label">
              {candidateUsername ? `@${candidateUsername}` : candidateName}
            </span>
          </span>
        </span>
      }
      footerStatus={statusNode}
      details={
        <>
          <div className="my-expandable-facts">
            <TradeRequestFactRow label="Семья" value={title} />
            {priceValue != null ? (
              <TradeRequestFactRow label="Доля" value={`${formatTradeKzt(priceValue)} в месяц`} />
            ) : null}
            {request.join_contact ? (
              <TradeRequestFactRow label={contactLabel} value={request.join_contact} />
            ) : null}
            {createdLabel ? (
              <TradeRequestFactRow label="Поступила" value={createdLabel} />
            ) : null}
            {deadlineTime ? (
              <TradeRequestFactRow label="Ответить до" value={deadlineTime} />
            ) : null}
          </div>
          {isPendingTimer ? (
            <p className="my-expandable-comment">
              <SystemSymbol name="info.circle" size={15} />
              <span>После одобрения кандидат присоединится к семье, и вы сможете передать доступ.</span>
            </p>
          ) : isExpired ? (
            <p className="my-expandable-comment is-danger">
              <SystemSymbol name="clock" size={15} />
              <span>Время ответа истекло — заявка закрылась автоматически.</span>
            </p>
          ) : null}
        </>
      }
      actions={actionsNode}
    />
  );
}
