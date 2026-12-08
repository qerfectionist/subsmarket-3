import { SystemSymbol } from "../SystemSymbol";
import { OwnerDetails } from "./OwnerDetails";
import type {
  Family,
  FamilyInvite,
  FamilyMember,
  FamilyMemberRemovalReason,
  FamilyPayment,
  FamilyRequest,
  OwnerFamilyDetails
} from "../../types";

export interface FamilyManageSectionProps {
  family: Family;
  membership: FamilyMember | null;
  invite: FamilyInvite | null;
  ownerDetails: OwnerFamilyDetails | null;
  hasRequisite: boolean;
  busy: string | null;
  onLoadOwnerDetails?: (familyId: string) => void;
  onCreateInvite: (familyId: string) => void;
  onRotateInvite: (familyId: string) => void;
  onDisableInvite: (familyId: string) => void;
  onUpdateDescription?: (familyId: string, description: string | null) => void;
  onUpdatePrice?: (familyId: string, totalPriceKzt: number) => void;
  onUpdatePaymentDay?: (familyId: string, paymentDay: number, nextPaymentDate: string) => void;
  onCloseFamily?: (familyId: string, closesOn: string) => void;
  onConfirmAvailability: (familyId: string) => void;
  onApproveRequest?: (familyId: string, request: FamilyRequest) => Promise<unknown>;
  onRejectRequest?: (familyId: string, request: FamilyRequest) => Promise<unknown>;
  onAccessProvided?: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onRemindAccess?: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onCancelBeforeAccess?: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onRemoveMember?: (familyId: string, member: FamilyMember, reason: FamilyMemberRemovalReason) => Promise<unknown>;
  onConfirmPayment?: (familyId: string, payment: FamilyPayment) => Promise<unknown>;
  onNotReceived?: (familyId: string, payment: FamilyPayment) => Promise<unknown>;
  onRecordPrepayment?: (familyId: string, member: FamilyMember, periods: number) => Promise<unknown>;
  onGetRequisite: (memberId: string) => void;
  onAcknowledgeClosing?: (familyId: string) => void;
  onLeaveFamily?: (memberId: string) => void;
  onCreatePrepayment?: (memberId: string) => void;
}

/** Owner and member actions styled identically to listing detail toolbars. */
export function FamilyManageSection({
  family,
  membership,
  ownerDetails,
  hasRequisite,
  busy,
  onApproveRequest,
  onRejectRequest,
  onAccessProvided,
  onRemindAccess,
  onCancelBeforeAccess,
  onRemoveMember,
  onConfirmPayment,
  onNotReceived,
  onRecordPrepayment,
  onGetRequisite,
  onAcknowledgeClosing,
  onLeaveFamily,
  onCreatePrepayment
}: FamilyManageSectionProps) {
  if (!membership) return null;

  if (membership.role === "owner") {
    const nonOwnerCount = ownerDetails?.members.filter((m) => m.role !== "owner").length ?? 0;
    const reportedPaymentsCount =
      ownerDetails?.members.reduce(
        (acc, m) =>
          acc + (ownerDetails.paymentsByMemberId[m.id] ?? []).filter((p) => p.status === "payment_reported").length,
        0
      ) ?? 0;
    const hasManageableItems =
      Boolean(ownerDetails) &&
      ((ownerDetails?.requests.length ?? 0) > 0 || nonOwnerCount > 0 || reportedPaymentsCount > 0);

    if (
      !hasManageableItems ||
      !ownerDetails ||
      !onApproveRequest ||
      !onRejectRequest ||
      !onAccessProvided ||
      !onRemindAccess ||
      !onCancelBeforeAccess ||
      !onRemoveMember ||
      !onConfirmPayment ||
      !onNotReceived ||
      !onRecordPrepayment
    ) {
      return null;
    }

    return (
      <section className="family-manage-section" aria-label="Управление семьёй">
        <OwnerDetails
          family={family}
          details={ownerDetails}
          onApprove={(req) => onApproveRequest(family.id, req)}
          onReject={(req) => onRejectRequest(family.id, req)}
          onAccessProvided={(m) => onAccessProvided(family.id, m)}
          onRemindAccess={(m) => onRemindAccess(family.id, m)}
          onCancelBeforeAccess={(m) => onCancelBeforeAccess(family.id, m)}
          onRemove={(m, reason) => onRemoveMember(family.id, m, reason)}
          onConfirmPayment={(p) => onConfirmPayment(family.id, p)}
          onNotReceived={(p) => onNotReceived(family.id, p)}
          onRecordPrepayment={(m, periods) => onRecordPrepayment(family.id, m, periods)}
        />
      </section>
    );
  }

  // Member actions
  const canGetRequisite = Boolean(membership.access_confirmed_at) && !hasRequisite;
  const canPrepay =
    membership.status === "active" &&
    ["active", "full"].includes(family.status) &&
    Boolean(onCreatePrepayment);
  const canAckClose = family.status === "closing" && Boolean(onAcknowledgeClosing);
  const hasSecondaryActions = canGetRequisite || canPrepay || canAckClose;

  if (!hasSecondaryActions && !onLeaveFamily) return null;

  return (
    <section className="family-manage-section" aria-label="Действия участника">
      <div className="family-owner-card">
        {hasSecondaryActions && (
          <div className="family-owner-btn-group">
            {canGetRequisite && (
              <button
                type="button"
                className="family-owner-btn"
                data-testid="show-requisite-button"
                disabled={busy !== null}
                onClick={() => onGetRequisite(membership.id)}
              >
                <SystemSymbol name="key" size={16} />
                <span>Реквизиты</span>
              </button>
            )}
            {canAckClose && onAcknowledgeClosing && (
              <button
                type="button"
                className="family-owner-btn"
                data-testid="acknowledge-closing-button"
                disabled={busy !== null}
                onClick={() => onAcknowledgeClosing(family.id)}
              >
                <SystemSymbol name="checkmark" size={16} />
                <span>Понятно, закрывается</span>
              </button>
            )}
            {canPrepay && onCreatePrepayment && (
              <button
                type="button"
                className="family-owner-btn"
                data-testid="create-prepayment-button"
                disabled={busy !== null}
                onClick={() => onCreatePrepayment(membership.id)}
              >
                <SystemSymbol name="calendar" size={16} />
                <span>Оплатить заранее</span>
              </button>
            )}
          </div>
        )}

        {onLeaveFamily && (
          <button
            type="button"
            className="family-owner-btn-destructive"
            data-testid="leave-family-button"
            disabled={busy !== null}
            onClick={() => onLeaveFamily(membership.id)}
          >
            <SystemSymbol name="xmark.circle" size={15} />
            <span>Выйти из семьи</span>
          </button>
        )}
      </div>
    </section>
  );
}
