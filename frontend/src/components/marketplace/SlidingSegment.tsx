import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { triggerTelegramSelection } from "../../telegram";

export interface SlidingSegmentOption<T extends string | number> {
  value: T;
  label: string;
  testId: string;
}

/**
 * Single-line iOS sliding segmented control with measured pill thumb and
 * interactive horizontal pointer swipe/scrubbing matching Step 3 Bank control.
 */
export function SlidingSegment<T extends string | number>({
  ariaLabel,
  options,
  value,
  locked = false,
  onSelect
}: {
  ariaLabel: string;
  options: SlidingSegmentOption<T>[];
  value: T;
  locked?: boolean;
  onSelect: (value: T) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const wasScrubbedRef = useRef(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const count = options.length;
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );

  const labelsKey = options.map((option) => option.label).join("|");

  function syncThumb() {
    const track = trackRef.current;
    const btn = btnRefs.current[activeIndex];
    if (!track || !btn) return;
    track.style.setProperty("--thumb-left", `${btn.offsetLeft}px`);
    track.style.setProperty("--thumb-width", `${btn.offsetWidth}px`);
  }

  useLayoutEffect(() => {
    if (isScrubbing) return;
    syncThumb();
    const rafId = requestAnimationFrame(syncThumb);
    void document.fonts?.ready.then(syncThumb);
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(rafId);
    }
    const observer = new ResizeObserver(syncThumb);
    observer.observe(track);
    for (const btn of btnRefs.current) {
      if (btn) observer.observe(btn);
    }
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, count, isScrubbing, labelsKey]);

  useEffect(() => {
    const track = trackRef.current;
    const btn = btnRefs.current[activeIndex];
    if (!track || !btn || track.scrollWidth <= track.clientWidth + 2) return;
    const targetLeft = btn.offsetLeft - (track.clientWidth - btn.offsetWidth) / 2;
    track.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
  }, [activeIndex]);

  function onSliderPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (locked || e.button !== 0 || !trackRef.current || count <= 1 || count > 3) return;
    e.stopPropagation();
    const track = trackRef.current;
    const rect = track.getBoundingClientRect();
    const startX = e.clientX;
    let moved = false;
    let lastIdx = activeIndex;
    const maxIdx = count - 1;

    const updateFromClientX = (clientX: number) => {
      const rel = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const firstBtn = btnRefs.current[0];
      const lastBtn = btnRefs.current[maxIdx];
      if (firstBtn && lastBtn) {
        const minLeft = firstBtn.offsetLeft;
        const maxLeft = lastBtn.offsetLeft;
        const floatRatio = Math.max(0, Math.min(1, (rel * count - 0.5) / Math.max(1, maxIdx)));
        track.style.setProperty("--thumb-left", `${minLeft + floatRatio * (maxLeft - minLeft)}px`);
      }
      const snapIdx = Math.max(0, Math.min(maxIdx, Math.floor(rel * count)));
      if (snapIdx !== lastIdx) {
        lastIdx = snapIdx;
        const targetBtn = btnRefs.current[snapIdx];
        if (targetBtn) {
          track.style.setProperty("--thumb-width", `${targetBtn.offsetWidth}px`);
        }
        triggerTelegramSelection();
        onSelect(options[snapIdx].value);
      }
    };

    const handleMove = (moveEv: PointerEvent) => {
      if (!moved && Math.abs(moveEv.clientX - startX) < 5) return;
      moved = true;
      wasScrubbedRef.current = true;
      setIsScrubbing(true);
      updateFromClientX(moveEv.clientX);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      setIsScrubbing(false);
    };

    const handleUp = () => {
      cleanup();
      window.setTimeout(() => {
        wasScrubbedRef.current = false;
      }, 0);
    };

    const handleCancel = () => {
      cleanup();
      wasScrubbedRef.current = false;
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
  }

  return (
    <div
      ref={trackRef}
      className="account-slider"
      data-many={count > 3 || undefined}
      data-locked={locked || undefined}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={locked || undefined}
      style={
        {
          "--seg-count": count,
          "--seg-index": activeIndex
        } as CSSProperties
      }
      onPointerDown={onSliderPointerDown}
      onClickCapture={(e) => {
        if (!wasScrubbedRef.current) return;
        wasScrubbedRef.current = false;
        e.stopPropagation();
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      <span className={`account-slider-thumb${isScrubbing ? " is-scrubbing" : ""}`} aria-hidden="true" />
      {options.map((option, index) => (
        <button
          key={String(option.value)}
          ref={(element) => {
            btnRefs.current[index] = element;
          }}
          type="button"
          role="radio"
          disabled={locked}
          aria-checked={option.value === value}
          data-testid={option.testId}
          className="account-slider-option"
          onClick={() => {
            if (locked) return;
            if (wasScrubbedRef.current) {
              wasScrubbedRef.current = false;
              return;
            }
            if (option.value === value) return;
            triggerTelegramSelection();
            onSelect(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
