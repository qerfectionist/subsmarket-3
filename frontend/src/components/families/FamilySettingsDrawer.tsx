import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramImpact } from "../../telegram";
import {
  FamilyCloseConfirmCard,
  FamilyManageEditCard,
  FamilyRequisiteSettingsCard,
  prefetchOwnerRequisite
} from "./FamilyManageEditCard";
import type { Family, FamilyInvite, PaymentRequisite } from "../../types";

const SHEET_EXIT_MS = 240;

export interface FamilySettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  family: Family;
  invite: FamilyInvite | null;
  requisite?: PaymentRequisite | null;
  ownerMemberId?: string | null;
  busy: string | null;
  onConfirmAvailability: (familyId: string) => void;
  onUpdateVisibility?: (familyId: string, isVisible: boolean) => void;
  onRotateInvite?: (familyId: string) => void;
  onCreateInvite?: (familyId: string) => void;
  onDisableInvite: (familyId: string) => void;
  onCopyInvite?: (code: string) => void;
  onUpdateDescription?: (familyId: string, description: string | null) => void;
  onUpdatePrice?: (familyId: string, totalPriceKzt: number) => void;
  onUpdatePaymentDay?: (familyId: string, paymentDay: number, nextPaymentDate: string) => void;
  onCloseFamily?: (familyId: string, closesOn: string) => void;
  onEdit?: () => void;
}

/** Bottom-sheet settings drawer opened from the top-right gear icon on FamilyDetailsScreen. */
export function FamilySettingsDrawer({
  isOpen,
  onClose,
  family,
  invite,
  requisite,
  ownerMemberId,
  busy,
  onUpdateVisibility,
  onCreateInvite,
  onCopyInvite,
  onUpdateDescription,
  onUpdatePrice,
  onUpdatePaymentDay,
  onCloseFamily,
  onEdit
}: FamilySettingsDrawerProps) {
  const [rendered, setRendered] = useState(isOpen);
  const [active, setActive] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [optimisticVisible, setOptimisticVisible] = useState<boolean | null>(null);
  const [pull, setPull] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pullRef = useRef(0);
  const pullStartRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOptimisticVisible(null);
  }, [family.is_search_visible]);

  useEffect(() => {
    if (ownerMemberId && !requisite) {
      prefetchOwnerRequisite(ownerMemberId);
    }
  }, [ownerMemberId, requisite]);

  const currentVisible =
    optimisticVisible !== null ? optimisticVisible : family.is_search_visible;

  const handleToggleVisibility = () => {
    if (!onUpdateVisibility) return;
    const next = !currentVisible;
    triggerTelegramImpact("light");
    setOptimisticVisible(next);
    onUpdateVisibility(family.id, next);
  };

  const handleCopyInvite = () => {
    if (!invite?.code) return;
    triggerTelegramImpact("light");
    if (onCopyInvite) {
      onCopyInvite(invite.code);
    } else if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(invite.code);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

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
        setCloseOpen(false);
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
    if (!rendered) {
      setCloseOpen(false);
      return;
    }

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

  const isClosingOrClosed = ["closing", "closed"].includes(family.status);

  const startDrag = (clientY: number, isDirectPull: boolean) => {
    pullStartRef.current = clientY;
    pullRef.current = 0;
    const initialScroll = bodyRef.current?.scrollTop ?? 0;

    const handlePointerMove = (moveEv: PointerEvent) => {
      if (pullStartRef.current === null) return;
      const delta = moveEv.clientY - pullStartRef.current;

      if (isDirectPull) {
        const pullDelta = Math.max(0, delta);
        pullRef.current = pullDelta;
        setPull(pullDelta);
      } else {
        if (delta > 0 && initialScroll <= 0) {
          pullRef.current = delta;
          setPull(delta);
        } else if (bodyRef.current) {
          pullRef.current = 0;
          setPull(0);
          bodyRef.current.scrollTop = initialScroll - delta;
        }
      }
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
    startDrag(e.clientY, true);
  };

  const onBodyPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, input, textarea, a, .family-visibility-segmented")) return;
    e.preventDefault();
    startDrag(e.clientY, false);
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
      data-state={closing ? "closing" : active ? "open" : "initial"}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Настройки семьи"
      data-testid="family-settings-drawer"
    >
      <div
        className={`family-settings-sheet${onEdit ? " listing-settings-sheet" : ""}`}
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
              <h2 className="family-settings-title">Настройки семьи</h2>
              <p className="family-settings-subtitle">{family.service_name}</p>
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

        <div
          className="family-settings-body"
          ref={bodyRef}
          onPointerDown={onBodyPointerDown}
        >
          {/* Unified Inset Group for all family settings */}
          <div className="family-settings-group">
            {/* 1. Visibility in Market */}
            {onUpdateVisibility && (
              <div className="family-settings-row">
                <div className="family-settings-row-copy">
                  <span className="family-settings-row-label">Видимость в Маркете</span>
                </div>
                <div
                  className={`family-visibility-segmented ${currentVisible ? "is-visible" : "is-hidden"}`}
                  role="button"
                  tabIndex={0}
                  data-testid="toggle-family-visibility-button"
                  aria-pressed={currentVisible}
                  title={currentVisible ? "Скрыть из поиска" : "Показать в поиске"}
                  onClick={handleToggleVisibility}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleToggleVisibility();
                    }
                  }}
                >
                  <span className="family-seg-glider" aria-hidden="true" />
                  <span className={`family-seg-item ${!currentVisible ? "is-active" : ""}`}>
                    <svg className="family-seg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                      <line x1="2" y1="2" x2="22" y2="22" />
                    </svg>
                    <span>Скрыта</span>
                  </span>
                  <span className={`family-seg-item ${currentVisible ? "is-active" : ""}`}>
                    <span className="family-seg-live-dot" aria-hidden="true" />
                    <span>В поиске</span>
                  </span>
                </div>
              </div>
            )}

            {/* 2. Invite Code Controls */}
            <div className="family-settings-row">
              <div className="family-settings-row-copy">
                <span className="family-settings-row-label">Инвайт-код</span>
              </div>

              {invite?.code ? (
                <button
                  type="button"
                  className={`family-settings-code-pill${copied ? " is-copied" : ""}`}
                  onClick={handleCopyInvite}
                  title="Нажмите, чтобы скопировать"
                  aria-label="Скопировать инвайт-код"
                >
                  <span className="family-settings-code-text">
                    {invite.code.length === 6
                      ? `${invite.code.slice(0, 3)} ${invite.code.slice(3)}`
                      : invite.code}
                  </span>
                  <SystemSymbol name={copied ? "checkmark" : "copy"} size={13} />
                </button>
              ) : onCreateInvite ? (
                <button
                  type="button"
                  className="family-settings-mini-btn"
                  onClick={() => onCreateInvite(family.id)}
                  disabled={busy !== null}
                >
                  <SystemSymbol name="plus" size={13} />
                  <span>Создать код</span>
                </button>
              ) : null}
            </div>

            {/* 3. Parameters Edit: dedicated «Редактировать» screen like Accounts & Gigabytes */}
            {onEdit ? (
              <div className="family-settings-row">
                <div className="family-settings-row-copy">
                  <span className="family-settings-row-label">
                    {family.family_type === "tariff" ? "Параметры тарифа" : "Параметры подписки"}
                  </span>
                </div>
                <button
                  type="button"
                  className="family-settings-mini-btn"
                  data-testid="family-settings-edit-button"
                  disabled={busy !== null}
                  onClick={() => {
                    triggerTelegramImpact("light");
                    onClose();
                    onEdit();
                  }}
                  aria-label="Изменить параметры"
                >
                  <SystemSymbol name="pencil" size={13} />
                  <span>Изменить</span>
                </button>
              </div>
            ) : onUpdateDescription && onUpdatePrice && onUpdatePaymentDay ? (
              <FamilyManageEditCard
                family={family}
                busy={busy}
                onUpdateDescription={onUpdateDescription}
                onUpdatePrice={onUpdatePrice}
                onUpdatePaymentDay={onUpdatePaymentDay}
              />
            ) : null}
          </div>

          {/* 4. Owner Payment Requisites Card (inline fallback only when onEdit is not used) */}
          {!onEdit && (
            <FamilyRequisiteSettingsCard
              familyId={family.id}
              requisite={requisite}
              ownerMemberId={ownerMemberId}
            />
          )}

          {/* 5. Danger Zone */}
          {onCloseFamily && (
            <div className="family-settings-danger-zone">
              {closeOpen ? (
                <FamilyCloseConfirmCard
                  family={family}
                  busy={busy}
                  onConfirmClose={onCloseFamily}
                  onCancel={() => setCloseOpen(false)}
                />
              ) : (
                <button
                  type="button"
                  className="family-owner-btn-destructive"
                  disabled={busy !== null || isClosingOrClosed}
                  onClick={() => setCloseOpen(true)}
                >
                  <SystemSymbol name="xmark" size={15} />
                  <span>{isClosingOrClosed ? "Семья закрывается" : "Закрыть семью"}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return portalTarget ? createPortal(sheet, portalTarget) : sheet;
}
