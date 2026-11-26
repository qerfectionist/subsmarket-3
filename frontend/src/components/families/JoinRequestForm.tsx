import { Button as AppButton } from "../ui";
import type { FamilyRequestCreate } from "../../types";

/** Join request action without pre-approval contact inputs or checkbox cells. */
export function JoinRequestForm({
  busy,
  onSubmit
}: {
  busy: boolean;
  onSubmit: (body: FamilyRequestCreate) => void;
}) {
  return (
    <div className="join-request-form" data-testid="join-request-form">
      <AppButton
        type="button"
        data-testid="detail-send-request-button"
        disabled={busy}
        onClick={() => onSubmit({ join_contact: null, rules_confirmed: true })}
      >
        Отправить заявку
      </AppButton>
      <small className="field-helper">Платить сейчас не нужно: сначала владелец добавит вас.</small>
    </div>
  );
}
