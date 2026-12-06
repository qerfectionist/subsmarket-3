import { triggerTelegramSelection } from "../../telegram";

/**
 * «Показывать в Маркете» as a lightweight borderless toggle row:
 * title + concise visibility scope on the left, 44x24px switch on the right.
 */
export function CreateFamilyVisibility({
  visible,
  locked,
  onChange
}: {
  visible: boolean;
  locked: boolean;
  onChange: (visible: boolean) => void;
}) {
  return (
    <section className="create-payout-block" aria-label="Показывать в Маркете" data-testid="create-visibility">
      <div className="create-switch-row" data-locked={locked || undefined}>
        <span className="create-switch-text">
          <span id="create-visibility-label">Показывать в Маркете</span>
          <small>{visible ? "Видна всем" : "Только по коду"}</small>
        </span>
        <button
          type="button"
          role="switch"
          className="create-switch"
          data-testid="create-visibility-switch"
          aria-checked={visible}
          aria-labelledby="create-visibility-label"
          disabled={locked}
          onClick={() => {
            triggerTelegramSelection();
            onChange(!visible);
          }}
        >
          <span aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
