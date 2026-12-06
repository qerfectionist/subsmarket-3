import { useState } from "react";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { useToast } from "../ui";
import { formatError } from "../../format";
import { useRateProfile } from "../../hooks/useApi";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import type { PendingRatingPrompt } from "../../types";
import "../../styles/deal-rating-prompt.css";

function StarButton({
  value,
  filled,
  disabled,
  onSelect
}: {
  value: number;
  filled: boolean;
  disabled: boolean;
  onSelect: (score: number) => void;
}) {
  return (
    <button
      type="button"
      className={`sm-deal-rate-star${filled ? " is-filled" : ""}`}
      aria-label={`Поставить ${value} из 5`}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(value);
      }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M11.05 2.93c.39-.79 1.51-.79 1.9 0l2.22 4.5c.15.31.45.53.79.58l4.97.72c.87.13 1.22 1.2.59 1.81l-3.6 3.5c-.25.24-.36.59-.3.93l.85 4.95c.15.87-.76 1.53-1.54 1.12l-4.44-2.34a1.06 1.06 0 0 0-.99 0l-4.44 2.34c-.78.41-1.69-.25-1.54-1.12l.85-4.95a1.06 1.06 0 0 0-.3-.93l-3.6-3.5c-.63-.61-.28-1.68.59-1.81l4.97-.72c.34-.05.64-.27.79-.58l2.23-4.5Z" />
      </svg>
    </button>
  );
}

/**
 * Persistent, collapsible post-deal rating bar.
 * Cannot be dismissed until the buyer submits a 1-5 star rating,
 * but can be collapsed into a compact 1-line bar to stay out of the way.
 */
export function DealRatingPrompt({
  deal,
  variant = "card"
}: {
  deal: PendingRatingPrompt;
  variant?: "card" | "inline";
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [selectedScore, setSelectedScore] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const rateMutation = useRateProfile();
  const { toast } = useToast();

  const roleWord = deal.deal_kind === "family_member" ? "организатора" : "продавца";

  async function handleSelect(score: number) {
    if (submitting) return;
    setSelectedScore(score);
    setSubmitting(true);
    triggerTelegramSelection();
    try {
      await rateMutation.mutateAsync({
        publicName: deal.ratee_public_name,
        body: {
          deal_kind: deal.deal_kind,
          deal_id: deal.deal_id,
          score
        }
      });
      triggerTelegramImpact("light");
      toast.success({ title: "Спасибо за оценку!" });
    } catch (err) {
      setSelectedScore(0);
      toast.error({ title: formatError(err) });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`sm-deal-rate-prompt is-${variant}${collapsed ? " is-collapsed" : ""}`}
      data-testid="deal-rating-prompt"
      data-deal-id={deal.deal_id}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="sm-deal-rate-head"
        aria-expanded={!collapsed}
        onClick={() => {
          triggerTelegramImpact("light");
          setCollapsed((prev) => !prev);
        }}
      >
        <span className="sm-deal-rate-head-left">
          {variant === "card" ? (
            <ServiceLogo
              serviceSlug={deal.service_slug}
              serviceName={deal.title}
              familyType={deal.family_type === "tariff" ? "tariff" : "subscription"}
              size={24}
            />
          ) : (
            <span className="sm-deal-rate-dot" aria-hidden="true" />
          )}
          <span className="sm-deal-rate-head-copy">
            <strong>Оцените {roleWord}</strong>
            {variant === "card" ? <span>{deal.title}</span> : null}
          </span>
        </span>
        <span className="sm-deal-rate-head-right">
          <span className="sm-deal-rate-toggle-label">
            {collapsed ? "Оценить" : "Свернуть"}
          </span>
          <SystemSymbol
            name="chevron.down"
            size={13}
            className="sm-deal-rate-chevron"
          />
        </span>
      </button>

      <div
        className={`sm-deal-rate-fold${collapsed ? "" : " is-open"}`}
        aria-hidden={collapsed}
        inert={collapsed}
      >
        <div className="sm-deal-rate-clip">
          <div className="sm-deal-rate-body">
            <p className="sm-deal-rate-hint">
              Как прошла сделка с <strong>{deal.ratee_public_name}</strong>?
            </p>
            <div
              className="sm-deal-rate-stars"
              role="group"
              aria-label={`Оценить ${deal.title}`}
            >
              {[1, 2, 3, 4, 5].map((value) => (
                <StarButton
                  key={value}
                  value={value}
                  filled={selectedScore >= value}
                  disabled={submitting}
                  onSelect={(score) => void handleSelect(score)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
