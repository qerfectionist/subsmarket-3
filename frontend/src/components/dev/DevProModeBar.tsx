import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { deleteAllFamiliesDevApi } from "../../api/dev";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import { useDevProMode } from "../../utils/devProMode";
import { SystemSymbol } from "../SystemSymbol";
import { useToast } from "../ui";
import "../../styles/dev-pro-mode.css";

export function DevProModeBar() {
  const { available, enabled, toggle } = useDevProMode();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  if (!available) return null;

  const handleToggle = () => {
    triggerTelegramSelection();
    toggle();
    toast.info({
      title: !enabled ? "Dev Pro Mode включён" : "Dev Pro Mode выключен"
    });
  };

  const handleDeleteAllFamilies = async () => {
    triggerTelegramImpact("medium");
    setBusy(true);
    try {
      const res = await deleteAllFamiliesDevApi();
      await queryClient.invalidateQueries();
      toast.info({ title: `Удалено семей: ${res.families}` });
    } catch {
      toast.error({ title: "Не удалось удалить семьи" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dev-pro-bar" data-active={enabled} data-testid="dev-pro-mode-bar">
      <div className="dev-pro-bar-head">
        <div className="dev-pro-bar-copy">
          <span className="dev-pro-bar-title">Pro Mode (Dev)</span>
          <span className="dev-pro-bar-sub">
            Безлимит семей, без rate-limit и удаление в 1 клик
          </span>
        </div>
        <button
          type="button"
          className="dev-pro-toggle-btn"
          data-active={enabled}
          data-testid="dev-pro-mode-toggle"
          onClick={handleToggle}
        >
          {enabled ? "ВКЛ" : "ВЫКЛ"}
        </button>
      </div>
      <button
        type="button"
        className="dev-pro-nuke-btn"
        data-testid="dev-delete-all-families-btn"
        disabled={busy}
        onClick={() => void handleDeleteAllFamilies()}
      >
        <SystemSymbol name="trash" size={14} />
        <span>{busy ? "Удаляем…" : "Удалить все семьи за 1 клик"}</span>
      </button>
    </div>
  );
}
