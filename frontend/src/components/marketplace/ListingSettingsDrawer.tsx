import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SystemSymbol } from "../SystemSymbol";
import { showTelegramConfirm } from "../../telegram";

const SHEET_EXIT_MS = 240;

export interface ListingSettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  busy: string | null;
  canRenew?: boolean;
  onEdit: () => void;
  onRenew?: () => void;
  onArchive: () => void;
}

/**
 * Bottom-sheet settings drawer for marketplace listings (accounts & gigabytes),
 * opened from the top-right gear icon in "Моё объявление".
 */
export function ListingSettingsDrawer({
  isOpen,
  onClose,
  title = "Настройки объявления",
  subtitle,
  busy,
  canRenew = false,
  onEdit,
  onRenew,
  onArchive
}: ListingSettingsDrawerProps) {
  const [rendered, setRendered] = useState(isOpen);
  const [active, setActive] = useState(false);
  const [closing, setClosing] = useState(false);
  const [pull, setPull] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pullRef = useRef(0);
  const pullStartRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const handleClose = useCallback(() => {
    if (busy !== null) return;
    onClose();
  }, [busy, onClose]);

  useEffect(() => {
    if (isOpen) {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      setRendered(true);
      setClosing(false);
      const raf = window.requestAnimationFrame(() => {
        setActive(true);
      });
      return () => window.cancelAnimationFrame(raf);
    } else if (rendered) {
      setActive(false);
      setClosing(true);
      const delay =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
          ? 0
          : SHEET_EXIT_MS;

      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setRendered(false);
        setClosing(false);
        setPull(0);
      }, delay);
    }
  }, [isOpen, rendered]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!rendered) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && busy === null) {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [busy, handleClose, rendered]);

  if (!rendered) {
    return null;
  }

  const startDrag = (clientY: number) => {
    pullStartRef.current = clientY;
    pullRef.current = 0;

    const handlePointerMove = (moveEv: PointerEvent) => {
      if (pullStartRef.current === null) return;
      const delta = moveEv.clientY - pullStartRef.current;
      const pullDelta = Math.max(0, delta);
      pullRef.current = pullDelta;
      setPull(pullDelta);
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      document.body.style.cursor = "";
      setIsDragging(false);

      const finalPull = pullRef.current;
      pullStartRef.current = null;
      pullRef.current = 0;

      if (finalPull > 40) {
        handleClose();
      } else {
        setPull(0);
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    document.body.style.cursor = "grabbing";
    setIsDragging(true);
  };

  const onTopPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".family-settings-close-btn")) return;
    if (e.button !== 0) return;
    e.preventDefault();
    startDrag(e.clientY);
  };

  const portalTarget =
    typeof document !== "undefined"
      ? (document.querySelector(".app-shell, .market-shell") ?? document.body)
      : null;

  const sheet = (
    <div
      className={`family-settings-overlay${active && !closing ? " is-active" : ""}${closing ? " is-closing" : ""}`}
      style={
        isDragging && pull > 0
          ? { opacity: Math.max(0.15, 1 - pull / 350) }
          : undefined
      }
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="listing-settings-drawer"
    >
      <div
        className="family-settings-sheet listing-settings-sheet"
        style={
          isDragging && pull > 0
            ? { transform: `translate3d(0, ${pull}px, 0)`, transition: "none" }
            : undefined
        }
      >
        <div className="family-settings-top-zone" onPointerDown={onTopPointerDown}>
          <div className="family-settings-handle" aria-hidden="true" />
          <div className="family-settings-header">
            <div className="family-settings-title-wrap">
              <h2 className="family-settings-title">{title}</h2>
              {subtitle ? <p className="family-settings-subtitle">{subtitle}</p> : null}
            </div>

            <button
              type="button"
              className="family-settings-close-btn"
              onClick={(e) => {
                e.stopPropagation();
                handleClose();
              }}
              disabled={busy !== null}
              aria-label="Закрыть настройки"
            >
              <SystemSymbol name="xmark" size={16} />
            </button>
          </div>
        </div>

        <div className="family-settings-body" ref={bodyRef}>
          {/* Unified Inset Group for all listing settings (matching FamilySettingsDrawer) */}
          <div className="family-settings-group">
            {/* 1. Edit Listing Parameters */}
            <div className="family-settings-row">
              <div className="family-settings-row-copy">
                <span className="family-settings-row-label">Параметры объявления</span>
              </div>
              <button
                type="button"
                className="family-settings-mini-btn"
                disabled={busy !== null}
                onClick={() => {
                  handleClose();
                  onEdit();
                }}
                aria-label="Изменить параметры объявления"
              >
                <SystemSymbol name="pencil" size={13} />
                <span>Изменить</span>
              </button>
            </div>

            {/* 3. Renew Listing (optional) */}
            {canRenew && onRenew ? (
              <div className="family-settings-row">
                <div className="family-settings-row-copy">
                  <span className="family-settings-row-label">Срок размещения</span>
                </div>
                <button
                  type="button"
                  className="family-settings-mini-btn"
                  disabled={busy !== null}
                  onClick={onRenew}
                  aria-label="Продлить срок объявления"
                >
                  <SystemSymbol name="repeat" size={13} />
                  <span>Продлить</span>
                </button>
              </div>
            ) : null}
          </div>

          {/* 4. Danger zone / Archive */}
          <div className="family-settings-danger-zone">
            <button
              type="button"
              className="family-owner-btn-destructive"
              disabled={busy !== null}
              onClick={async () => {
                if (
                  await showTelegramConfirm(
                    "Убрать объявление? Неотвеченные запросы закроются."
                  )
                ) {
                  handleClose();
                  onArchive();
                }
              }}
            >
              <SystemSymbol name="xmark" size={15} />
              <span>Убрать объявление</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return portalTarget ? createPortal(sheet, portalTarget) : sheet;
}
