import { useState } from "react";
import {
  Button as AppButton,
  Select
} from "../ui";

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
        variant="secondary"
        className="owner-removal-btn"
        data-testid="remove-member-button"
        onClick={() => void onRemove(member, reason)}
      >
        Удалить
      </AppButton>
    </div>
  );
}
