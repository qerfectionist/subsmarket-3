import { useState, type MouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { deleteFamilyDevApi } from "../../api/dev";
import { SquareFamilyCard } from "../market/SquareCatalogCard";
import { DealRatingPrompt } from "../marketplace/DealRatingPrompt";
import { SystemSymbol } from "../SystemSymbol";
import { useToast } from "../ui";
import { formatDate, memberCardStatus } from "../../format";
import { triggerTelegramImpact } from "../../telegram";
import { useDevProMode } from "../../utils/devProMode";
import type { MyFamily, PendingRatingPrompt } from "../../types";
import "../../styles/dev-pro-mode.css";

export function MyFamilyWorkspaceCard({
  item,
  pendingRating,
  onOpenFamily
}: {
  item: MyFamily;
  pendingRating?: PendingRatingPrompt;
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

  const family = item.family;
  const closeDateIso = (family.closes_at ?? family.next_payment_date ?? "").slice(0, 10);
  const billingSubtitle =
    family.status === "closing"
      ? closeDateIso
        ? `Закрывается ${formatDate(closeDateIso).slice(0, 5)}`
        : "Закрывается"
      : family.status === "closed"
        ? "Закрыта"
        : family.period === "yearly" && family.next_payment_date
          ? `До ${formatDate(family.next_payment_date)}`
          : family.payment_day != null
            ? `Списание ${family.payment_day} числа`
            : undefined;

  return (
    <div
      className={`my-family-preview${devProMode ? " is-dev-pro" : ""}`}
      data-family-id={family.id}
      data-testid="family-workspace"
      key={item.membership.id}
    >
      <SquareFamilyCard
        family={family}
        isOwner={item.membership.role === "owner"}
        status={item.membership.role === "owner" ? null : memberCardStatus(item)}
        subtitleOverride={billingSubtitle}
        onClick={() => {
          triggerTelegramImpact("light");
          onOpenFamily(family.id);
        }}
      />
      {item.membership.role !== "owner" && pendingRating ? (
        <DealRatingPrompt deal={pendingRating} variant="inline" />
      ) : null}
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
