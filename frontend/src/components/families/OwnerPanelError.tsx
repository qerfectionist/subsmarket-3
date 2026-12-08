import { Button as AppButton, Typography } from "../ui";
import { SystemSymbol } from "../SystemSymbol";

export function OwnerPanelError({
  errors,
  onRetry
}: {
  errors: (Error | null)[];
  onRetry: () => void;
}) {
  const message = errors.find(Boolean)?.message ?? "Не удалось загрузить данные владельца";
  return (
    <div className="inline-error owner-panel-error" role="alert">
      <Typography as="p" variant="body" level={3}>
        {message}
      </Typography>
      <AppButton type="button" variant="secondary" onClick={onRetry}>
        <SystemSymbol name="repeat" size={16} />
        <span>Повторить</span>
      </AppButton>
    </div>
  );
}
