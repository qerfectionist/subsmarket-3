import { useState, type MouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { deleteFamilyDevApi } from "../../api/dev";
import { FamilyListingCard } from "../ListingCard";
import { SystemSymbol } from "../SystemSymbol";
import { useToast } from "../ui";
import { memberCardStatus } from "../../format";
import { triggerTelegramImpact } from "../../telegram";
import { useDevProMode } from "../../utils/devProMode";
import type { MyFamily } from "../../types";
import "../../styles/dev-pro-mode.css";

export function MyFamilyWorkspaceCard({
  item,
  onOpenFamily
}: {
  item: MyFamily;
  onOpenFamily: (familyId: string) => void;
  [key: string]: unknown;
}) {
  const { enabled: devProMode } = useDevProMode();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [deleting, setDeleting] = useState(false);

  const handleDevDelete = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (deleting) return;
    triggerTelegramImpact("medium");
    setDeleting(true);
    try {
      await deleteFamilyDevApi(item.family.id);
      await queryClient.invalidateQueries();
      toast.info({ title: "Семья удалена" });
    } catch {
      toast.error({ title: "Не удалось удалить семью" });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className={`my-family-preview${devProMode ? " is-dev-pro" : ""}`}
      data-family-id={item.family.id}
      data-testid="family-workspace"
      key={item.membership.id}
    >
      <FamilyListingCard
        family={item.family}
        isOwner={item.membership.role === "owner"}
        status={item.membership.role === "owner" ? null : memberCardStatus(item)}
        onClick={() => {
          triggerTelegramImpact("light");
          onOpenFamily(item.family.id);
        }}
      />
      {devProMode ? (
        <button
          type="button"
          className="dev-family-delete-btn"
          data-testid="dev-delete-family-btn"
          aria-label="Удалить семью за 1 клик (Dev)"
          title="Удалить семью за 1 клик (Dev Pro Mode)"
          disabled={deleting}
          onClick={(event) => void handleDevDelete(event)}
        >
          <SystemSymbol name="trash" size={16} />
        </button>
      ) : null}
    </div>
  );
}
