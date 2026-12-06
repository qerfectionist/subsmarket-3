import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramImpact } from "../../telegram";

/**
 * Search-visibility status row shown inside an owner's own expanded family card in catalogs.
 */
export function CatalogOwnFamilyStatusRow({
  isSearchVisible
}: {
  isSearchVisible: boolean;
}) {
  const color = isSearchVisible
    ? "var(--app-success, #30d158)"
    : "var(--app-muted, #8e8e93)";
  const label = isSearchVisible ? "В поиске" : "Скрыта";

  return (
    <div className="my-expandable-fact-row">
      <span className="my-expandable-fact-label">Статус</span>
      <span className="my-expandable-fact-value" data-testid="family-owner-status">
        <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
          <circle cx="4" cy="4" r="4" fill={color} />
        </svg>
        <span>{label}</span>
      </span>
    </div>
  );
}

/**
 * Inline manage and search-visibility controls shown for the owner's own family card in catalogs.
 */
export function CatalogOwnFamilyActions({
  isSearchVisible,
  busy,
  onOpenFamily,
  onToggleVisibility
}: {
  isSearchVisible: boolean;
  busy: boolean;
  onOpenFamily: () => void;
  onToggleVisibility: () => void;
}) {
  return (
    <div className="my-expandable-actions-row">
      <button
        type="button"
        className="my-expandable-pill-btn"
        data-testid="catalog-own-open-family"
        disabled={busy}
        onClick={() => {
          triggerTelegramImpact("light");
          onOpenFamily();
        }}
      >
        <SystemSymbol name="gear" size={15} />
        <span>Управлять</span>
      </button>

      <button
        type="button"
        className="my-expandable-pill-btn"
        data-testid="catalog-own-toggle-visibility"
        disabled={busy}
        onClick={() => {
          triggerTelegramImpact("light");
          onToggleVisibility();
        }}
      >
        <SystemSymbol name={isSearchVisible ? "pause.circle" : "play.rectangle"} size={15} />
        <span>{isSearchVisible ? "Скрыть" : "Показать"}</span>
      </button>
    </div>
  );
}
