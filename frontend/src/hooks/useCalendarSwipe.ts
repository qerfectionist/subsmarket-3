import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { triggerTelegramImpact } from "../telegram";

const TRACK_GAP = 12;

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  dx: number;
  velocityX: number;
  step: number;
  dragging: boolean;
  cancelled: boolean;
};

/**
 * Interactive 3-pane horizontal swipe carousel (prev | current | next) for the payment calendar.
 * Shows the incoming month live under the user's finger, finishes sliding to the target pane,
 * and hands off seamlessly to the new centered month without flashing.
 */
export function useCalendarSwipe({
  viewportRef,
  trackRef,
  motionRef,
  onCancelPeek,
  onSwipeMonth
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  trackRef: RefObject<HTMLDivElement | null>;
  motionRef: RefObject<Animation | null>;
  onCancelPeek: () => void;
  onSwipeMonth: (direction: 1 | -1) => void;
}) {
  const dragRef = useRef<DragState | null>(null);
  const animatingCommitRef = useRef(false);
  const suppressClickRef = useRef(false);
  const onSwipeMonthRef = useRef(onSwipeMonth);
  onSwipeMonthRef.current = onSwipeMonth;

  const getStep = useCallback(() => {
    const width = viewportRef.current?.clientWidth ?? 320;
    return Math.max(1, width + TRACK_GAP);
  }, [viewportRef]);

  const animateTrack = useCallback(
    (fromX: number, toX: number, duration: number, onFinish?: () => void) => {
      const track = trackRef.current;
      if (!track) {
        onFinish?.();
        return;
      }
      motionRef.current?.cancel();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        track.style.transform = `translate3d(${toX}px, 0, 0)`;
        onFinish?.();
        return;
      }
      const anim = track.animate(
        [
          { transform: `translate3d(${fromX}px, 0, 0)` },
          { transform: `translate3d(${toX}px, 0, 0)` }
        ],
        { duration, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
      );
      motionRef.current = anim;
      anim.onfinish = () => {
        if (motionRef.current === anim) {
          motionRef.current = null;
        }
        track.style.transform = `translate3d(${toX}px, 0, 0)`;
        anim.cancel();
        onFinish?.();
      };
    },
    [motionRef, trackRef]
  );

  const finishDrag = useCallback(
    (cancelled: boolean) => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (!drag?.dragging) return;

      const step = drag.step;
      const clampedDx = Math.max(-step, Math.min(step, drag.dx));
      const fromX = -step + clampedDx;
      const absDx = Math.abs(clampedDx);
      const passedDistance = absDx >= Math.min(64, step * 0.18);
      const passedFlick = absDx >= 18 && Math.abs(drag.velocityX) >= 240;

      if (!cancelled && (passedDistance || passedFlick)) {
        const direction: 1 | -1 =
          passedFlick && Math.abs(drag.velocityX) >= 240
            ? drag.velocityX < 0
              ? 1
              : -1
            : clampedDx < 0
              ? 1
              : -1;
        const targetX = -(1 + direction) * step;
        const remainingRatio = Math.abs(targetX - fromX) / step;
        const duration = Math.round(140 + remainingRatio * 120);
        animatingCommitRef.current = true;
        triggerTelegramImpact("light");
        animateTrack(fromX, targetX, duration, () => {
          animatingCommitRef.current = false;
          onSwipeMonthRef.current(direction);
        });
        return;
      }

      animateTrack(fromX, -step, 200, () => {
        if (trackRef.current) {
          trackRef.current.style.transform = "";
        }
      });
    },
    [animateTrack, trackRef]
  );

  useEffect(() => {
    const handleWindowMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId || drag.cancelled) return;

      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;

      if (!drag.dragging) {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 8 && absY < 8) return;
        if (absY > absX * 1.15) {
          drag.cancelled = true;
          return;
        }
        drag.dragging = true;
        suppressClickRef.current = true;
        motionRef.current?.cancel();
      }

      const now = performance.now();
      const dt = Math.max(1, now - drag.lastTime);
      drag.velocityX = ((event.clientX - drag.lastX) / dt) * 1000;
      drag.lastX = event.clientX;
      drag.lastTime = now;
      drag.dx = dx;

      const track = trackRef.current;
      if (track) {
        const clamped = Math.max(-drag.step, Math.min(drag.step, dx));
        track.style.transform = `translate3d(${-drag.step + clamped}px, 0, 0)`;
      }
    };

    const handleWindowUp = (event: PointerEvent) => {
      if (dragRef.current?.pointerId === event.pointerId) {
        finishDrag(false);
      }
    };

    const handleWindowCancel = (event: PointerEvent) => {
      if (dragRef.current?.pointerId === event.pointerId) {
        finishDrag(true);
      }
    };

    window.addEventListener("pointermove", handleWindowMove, { passive: true });
    window.addEventListener("pointerup", handleWindowUp);
    window.addEventListener("pointercancel", handleWindowCancel);
    return () => {
      window.removeEventListener("pointermove", handleWindowMove);
      window.removeEventListener("pointerup", handleWindowUp);
      window.removeEventListener("pointercancel", handleWindowCancel);
    };
  }, [finishDrag, motionRef, trackRef]);

  const onPointerDownCapture = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (animatingCommitRef.current) return;
      onCancelPeek();
      if (!event.isPrimary) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      suppressClickRef.current = false;
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastTime: performance.now(),
        dx: 0,
        velocityX: 0,
        step: getStep(),
        dragging: false,
        cancelled: false
      };
    },
    [getStep, onCancelPeek]
  );

  const onClickCapture = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (!suppressClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClickRef.current = false;
  }, []);

  const isDragging = () => Boolean(dragRef.current?.dragging || animatingCommitRef.current);

  return { onPointerDownCapture, onClickCapture, isDragging, getStep };
}
