import { useState } from "react";
import { sileo } from "sileo";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import type { FamilyMember } from "../../types";

interface FamilyMembersListProps {
  members: FamilyMember[];
  ownerName: string;
  ownerPublicName?: string | null;
  ownerPhotoUrl?: string | null;
  isOwner: boolean;
  isLocked?: boolean;
  freeSlots: number;
  maxMembers?: number;
  inviteCode?: string | null;
  serviceName?: string;
  busy?: boolean;
  onCopyInvite?: (code: string) => void;
  onCreateInvite?: () => void;
  onRotateInvite?: () => void;
  onOpenChat?: (username: string) => void;
  onOpenProfile?: (publicName: string) => void;
}

function formatMemberCount(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} участников`;
  if (mod10 === 1) return `${count} участник`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} участника`;
  return `${count} участников`;
}

export function FamilyMembersList({
  members,
  ownerName,
  ownerPublicName,
  ownerPhotoUrl,
  isOwner,
  isLocked = false,
  freeSlots,
  maxMembers,
  inviteCode,
  busy = false,
  onCopyInvite,
  onCreateInvite,
  onOpenChat,
  onOpenProfile
}: FamilyMembersListProps) {
  const [copied, setCopied] = useState(false);
  const totalCount = members.length > 0 ? members.length : 1;
  const totalCapacity = maxMembers ?? totalCount + freeSlots;

  const formattedCode = inviteCode
    ? inviteCode.length === 6
      ? `${inviteCode.slice(0, 3)} ${inviteCode.slice(3)}`
      : `${inviteCode.slice(0, 4)} ${inviteCode.slice(4)}`
    : null;

  const handleCopyInvite = (code: string) => {
    if (onCopyInvite) {
      onCopyInvite(code);
      setCopied(true);
      try {
        sileo.success({
          title: "Инвайт скопирован",
          description: formattedCode ?? code
        });
      } catch {}
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <section className="members-list-section" aria-label="Состав семьи">
      <div className="members-list-header">
        <span className="members-list-title">
          Состав семьи
        </span>
        <span className="members-list-counter">
          {isLocked
            ? formatMemberCount(totalCount)
            : `${totalCount} из ${totalCapacity} ${totalCapacity === 1 ? "места" : "мест"}`}
        </span>
      </div>

      <div className="members-list-rows">
        {/* Owner Row */}
        <div className="member-item-row">
          {!isOwner && onOpenProfile && ownerPublicName ? (
            <button
              type="button"
              className="member-item-left sm-profile-author-trigger"
              onClick={() => onOpenProfile(ownerPublicName)}
            >
              <UserAvatar name={`@${ownerName.replace(/^@/, "")}`} photoUrl={ownerPhotoUrl} size={36} />
              <div className="member-item-meta" style={{ textAlign: "left" }}>
                <span className="member-item-username">@{ownerName.replace(/^@/, "")}</span>
                <span className="member-item-role-desc">Организатор · Профиль ›</span>
              </div>
            </button>
          ) : (
            <div className="member-item-left">
              <UserAvatar name={`@${ownerName.replace(/^@/, "")}`} photoUrl={ownerPhotoUrl} size={36} />
              <div className="member-item-meta">
                <span className="member-item-username">@{ownerName.replace(/^@/, "")}</span>
                <span className="member-item-role-desc">Организатор подписки</span>
              </div>
            </div>
          )}
          {!isOwner && onOpenChat && (
            <button
              type="button"
              onClick={() => onOpenChat(ownerName)}
              className="member-chat-btn"
            >
              <SystemSymbol name="paperplane" size={13} />
              <span>Написать</span>
            </button>
          )}
        </div>

        {/* Existing Member Rows (excluding owner) */}
        {members
          .filter((m) => m.role !== "owner")
          .map((member) => {
            const hasAccess = Boolean(member.access_confirmed_at);
            const isWaiting = member.status === "awaiting_confirmation";
            const displayName = member.user?.username
              ? `@${member.user.username}`
              : member.user?.first_name || "Участник";

            return (
              <div className="member-item-row" key={member.id}>
                <div className="member-item-left">
                  <UserAvatar name={displayName} size={36} />
                  <div className="member-item-meta">
                    <div className="member-item-name-row">
                      <span className="member-item-username">
                        {displayName}
                      </span>
                      {isWaiting && (
                        <span className="member-role-badge">
                          Проверка
                        </span>
                      )}
                    </div>
                    <span className="member-item-role-desc">
                      {hasAccess ? "Доступ активен" : isWaiting ? "Ожидает подтверждения" : "Участник"}
                    </span>
                  </div>
                </div>

                <div className="member-item-status">
                  {hasAccess ? (
                    <span className="member-status-chip is-success">
                      <span className="status-dot" />
                      <span>Активен</span>
                    </span>
                  ) : (
                    <span className="member-status-chip is-warning">
                      Ожидание
                    </span>
                  )}
                </div>
              </div>
            );
          })}

        {/* Dynamic Empty Slot / Invite Action Slot */}
        {freeSlots > 0 && (
          <>
            {isOwner && onCopyInvite && inviteCode ? (
              <div
                onClick={() => handleCopyInvite(inviteCode)}
                className="member-item-row is-invite-action"
                role="button"
                tabIndex={0}
              >
                <div className="member-item-left">
                  <div className="member-avatar is-invite-avatar">
                    <SystemSymbol name="plus" size={16} />
                  </div>
                  <div className="member-item-meta">
                    <span className="member-item-username">Пригласить в семью</span>
                    <span className="member-item-role-desc">
                      Инвайт-код: <strong className="invite-code-strong" data-testid="owner-invite-code">{formattedCode ?? inviteCode}</strong>
                    </span>
                  </div>
                </div>
                <div className="member-invite-actions">
                  <button
                    type="button"
                    className={`member-action-btn${copied ? " is-copied" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyInvite(inviteCode);
                    }}
                    title="Скопировать инвайт-код"
                    aria-label="Скопировать инвайт-код"
                  >
                    <SystemSymbol name={copied ? "checkmark" : "doc.on.doc"} size={15} />
                  </button>
                </div>
              </div>
            ) : isOwner && onCreateInvite ? (
              <button
                type="button"
                className="member-item-row is-invite-action member-create-invite-row"
                data-testid="create-invite-button"
                disabled={busy}
                onClick={onCreateInvite}
              >
                <div className="member-item-left">
                  <div className="member-avatar is-invite-avatar">
                    <SystemSymbol name="key" size={16} />
                  </div>
                  <div className="member-item-meta">
                    <span className="member-item-username">Создать инвайт-код</span>
                    <span className="member-item-role-desc">
                      Для приглашения близких по 6-значному коду
                    </span>
                  </div>
                </div>
                <span className="member-action-btn" aria-hidden="true">
                  <SystemSymbol name="plus" size={15} />
                </span>
              </button>
            ) : (
              <div className="member-item-row is-empty-slot">
                <div className="member-item-left">
                  <div className="member-avatar is-empty-avatar">
                    <SystemSymbol name="person.crop.circle" size={16} />
                  </div>
                  <div className="member-item-meta">
                    <span className="member-item-username is-muted">Свободное место</span>
                    <span className="member-item-role-desc">
                      Ожидается участник из Маркета
                    </span>
                  </div>
                </div>
                <span className="member-slots-count">
                  {freeSlots} {freeSlots === 1 ? "место" : "места"}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
