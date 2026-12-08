import type { ReactNode } from "react";
import { Button } from "./ui";
import { Spinner } from "./Spinner";
import { SystemSymbol } from "./SystemSymbol";

type QueryState = {
  isLoading: boolean;
  isError: boolean;
  refetch: () => unknown;
};

export function AsyncContent({
  query, children, label = "Загружаем...", fallback
}: { query: QueryState; children: ReactNode; label?: string; fallback?: ReactNode }) {
  if (query.isLoading) {
    if (fallback) return <>{fallback}</>;
    return (
      <div className="ui-feedback" role="status">
        <Spinner size="sm" />
        <span>{label}</span>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="ui-feedback ui-feedback-error" role="alert">
        <strong>Не удалось загрузить данные</strong>
        <p>Проверьте соединение и попробуйте ещё раз.</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          <SystemSymbol name="repeat" size={16} />
          <span>Повторить</span>
        </Button>
      </div>
    );
  }
  return <>{children}</>;
}
