import { SystemSymbol } from "../SystemSymbol";
import { formatDateTime } from "../../format";
import type { OwnerFamilyRequest } from "../../types";
import { openTelegramUser } from "../../telegram";

interface FamilyActionInboxProps {
  requests: OwnerFamilyRequest[];
  busy: string | null;
  onApprove: (requestId: string) => void;
  onReject: (requestId: string) => void;
  onNavigateToActions?: () => void;
}

export function FamilyActionInbox({
  requests,
  busy,
  onApprove,
  onReject,
  onNavigateToActions
}: FamilyActionInboxProps) {
  const pendingRequests = requests.filter((r) => r.status === "pending");

  if (pendingRequests.length === 0) {
    return null;
  }

  const primaryRequest = pendingRequests[0];
  const totalCount = pendingRequests.length;
  const candidateName =
    primaryRequest.candidate?.username
      ? `@${primaryRequest.candidate.username}`
      : primaryRequest.candidate?.first_name || "Кандидат";

  const initials = primaryRequest.candidate?.username
    ? primaryRequest.candidate.username.slice(0, 2).toUpperCase()
    : "К";

  return (
    <section className="action-inbox-section" aria-label="Входящие действия владельца">
      <div className="action-inbox-header">
        <div className="action-inbox-title-wrap">
          <span className="action-inbox-dot" />
          <span className="action-inbox-title">Входящие действия</span>
        </div>
        <span className="action-inbox-badge">
          {totalCount === 1 ? "1 заявка" : `${totalCount} заявок`}
        </span>
      </div>

      <div className="action-applicant-card">
        <div className="applicant-profile-row">
          <div className="applicant-profile-left">
            <div className="applicant-avatar">{initials}</div>
            <div className="applicant-meta">
              <div className="applicant-name-row">
                <span className="applicant-name">{candidateName}</span>
                <span className="applicant-time">
                  {formatDateTime(primaryRequest.created_at)}
                </span>
              </div>
              <span className="applicant-subtitle">
                Заявка на вступление в семью
              </span>
            </div>
          </div>

          {primaryRequest.candidate?.username && (
            <button
              type="button"
              onClick={() =>
                openTelegramUser(
                  primaryRequest.candidate.username!,
                  "Здравствуйте! Я рассмотрел вашу заявку в семью в SubsMarket."
                )
              }
              className="applicant-chat-btn"
              title="Написать кандидату в Telegram"
            >
              <SystemSymbol name="paperplane" size={16} />
            </button>
          )}
        </div>

        <div className="applicant-actions-row">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => onApprove(primaryRequest.id)}
            className="applicant-approve-btn"
          >
            <SystemSymbol name="checkmark" size={15} />
            <span>Одобрить заявку</span>
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => onReject(primaryRequest.id)}
            className="applicant-reject-btn"
          >
            <SystemSymbol name="xmark" size={15} />
            <span>Отклонить</span>
          </button>
        </div>
      </div>

      {totalCount > 1 && onNavigateToActions && (
        <button
          type="button"
          onClick={onNavigateToActions}
          className="more-requests-link-btn"
        >
          <div className="more-requests-left">
            <span className="more-requests-dot" />
            <span className="more-requests-text">
              Ещё {totalCount - 1} {totalCount - 1 === 1 ? "заявка" : totalCount - 1 < 5 ? "заявки" : "заявок"} в эту семью
            </span>
          </div>
          <div className="more-requests-right">
            <span>Открыть «Заявки»</span>
            <SystemSymbol name="chevron.forward" size={14} />
          </div>
        </button>
      )}
    </section>
  );
}
