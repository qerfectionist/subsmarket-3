import { useState } from "react";
import {
  Button as AppButton,
  Select
} from "../ui";
import { SystemSymbol } from "../SystemSymbol";

import type { FamilyMember, FamilyMemberRemovalReason } from "../../types";
import { memberRemovalReasonLabels } from "../../labels";

export function OwnerMemberRemovalControl({
  member,
  onRemove
}: {
  member: FamilyMember;
  onRemove: (
    member: FamilyMember,
    reason: FamilyMemberRemovalReason
  ) => Promise<unknown>;
}) {
  const [reason, setReason] = useState<FamilyMemberRemovalReason>("other");

  return (
    <div className="owner-removal-control">
      <div className="owner-removal-select" data-testid="remove-member-reason" data-value={reason}>
        <Select
          aria-label="Причина удаления"
          value={reason}
          onChange={(value) => setReason(value as FamilyMemberRemovalReason)}
          options={Object.entries(memberRemovalReasonLabels).map(([value, label]) => ({
            value,
            label
          }))}
        />
      </div>
      <AppButton
        type="button"
        variant="danger-subtle"
        size="sm"
        className="owner-removal-btn"
        data-testid="remove-member-button"
        onClick={() => void onRemove(member, reason)}
      >
        <SystemSymbol name="xmark.circle" size={16} />
        <span>Удалить</span>
      </AppButton>
    </div>
  );
}
