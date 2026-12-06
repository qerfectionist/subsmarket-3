import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent
} from "react";
import gsap from "gsap";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { UserAvatar } from "../UserAvatar";
import { animatePositionPeek, useSwipePeekSchedule } from "../../hooks/useSwipePeekHint";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import { BannerIcon } from "./MarketTiles";
import type { MarketBanner, MarketBannerActionTarget, MarketBannerTextPart } from "./types";

const DEV_INCOMING_EXPIRES_AT = new Date(Date.now() + 14 * 60_000 + 52_000).toISOString();

export const DEV_BANNER_ITEMS: MarketBanner[] = [
  {
    id: "test-incoming-banner",
    priority: 3,
    title: "Новая заявка",
    headline: "YouTube Premium",
    detail: "daniyar хочет в вашу семью",
    detailNote: "",
    bodyParts: [{ bold: "daniyar" }, " хочет в\u00A0вашу семью"],
    meta: "Новая",
    timeLabel: "14:52",
    expiresAt: DEV_INCOMING_EXPIRES_AT,
    personName: "daniyar",
    serviceName: "YouTube Premium",
    serviceSlug: "youtube-premium",
    icon: "request",
    tone: "warning",
    pulse: "new-request",
    targetTab: "inbox"
  },
  {
    id: "test-accepted-banner",
    priority: 3,
    title: "Заявка принята",
    headline: "Spotify Duo",
    detail: "babydeer, проверьте доступ",
    detailNote: "",
    bodyParts: [{ bold: "babydeer" }, ", проверьте доступ"],
    meta: "Принято",
    timeLabel: "2 мин",
    personName: "babydeer",
    serviceName: "Spotify",
    serviceSlug: "spotify",
    icon: "payment",
    tone: "success",
    pulse: "accepted",
    targetTab: "outbox"
  },
  {
    id: "test-payment-banner",
    priority: 3,
    title: "Оплата 950 ₸",
    headline: "Яндекс Плюс",
    detail: "Переведите организатору timur_dev",
    detailNote: "",
    bodyParts: ["Переведите ", { bold: "timur_dev" }, " до\u00A015\u00A0дек."],
    meta: "Важно",
    timeLabel: "2 дня",
    personName: "timur_dev",
    serviceName: "Яндекс Плюс",
    serviceSlug: "yandex-plus",
    icon: "alert",
    tone: "danger",
    targetTab: "outbox"
  }
];

function useBannerCountdown(expiresAt?: string | null): string | null {
  const [remainingSec, setRemainingSec] = useState<number | null>(() => {
    if (!expiresAt) return null;
    const ms = Date.parse(expiresAt) - Date.now();
    if (!Number.isFinite(ms) || ms <= 0 || ms > 2 * 3_600_000) return null;
    return Math.ceil(ms / 1000);
  });

  useEffect(() => {
    if (!expiresAt) {
      setRemainingSec(null);
      return;
    }
    const update = () => {
      const ms = Date.parse(expiresAt) - Date.now();
      if (!Number.isFinite(ms) || ms <= 0 || ms > 2 * 3_600_000) {
        setRemainingSec(null);
        return;
      }
      setRemainingSec(Math.ceil(ms / 1000));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  if (remainingSec === null) return null;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function renderBannerBody(banner: MarketBanner) {
  if (banner.bodyParts && banner.bodyParts.length > 0) {
    return banner.bodyParts.map((part: MarketBannerTextPart, idx: number) =>
      typeof part === "string" ? (
        <span key={idx}>{part}</span>
      ) : (
        <b key={idx} className="sm-uni-banner-bold">
          {part.bold}
        </b>
      )
    );
  }
  return [banner.detail, banner.detailNote].filter(Boolean).join(", ");
}

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  lastY: number;
  lastTime: number;
  velocityY: number;
  isDragging: boolean;
  cancelled: boolean;
};

type DepthStyle = {
  y: number;
  scale: number;
  scrim: number;
  opacity: number;
  zIndex: number;
};

function getDepthStyle(depth: number): DepthStyle {
  if (depth === 0) return { y: 0, scale: 1, scrim: 0, opacity: 1, zIndex: 10 };
  if (depth === 1) return { y: 8, scale: 0.945, scrim: 0.28, opacity: 1, zIndex: 9 };
  if (depth === 2) return { y: 14, scale: 0.89, scrim: 0.52, opacity: 1, zIndex: 8 };
  return { y: 14, scale: 0.86, scrim: 0.64, opacity: 0, zIndex: 2 };
}

function setCardScrim(el: HTMLElement | null, value: number) {
  const scrim = el?.querySelector<HTMLElement>(".sm-uni-banner-scrim");
  if (scrim) gsap.set(scrim, { opacity: value });
}

function tweenCardScrim(
  tl: gsap.core.Timeline | null,
  el: HTMLElement | null,
  value: number,
  duration: number,
  ease: string,
  at = 0
) {
  const scrim = el?.querySelector<HTMLElement>(".sm-uni-banner-scrim");
  if (!scrim) return;
  if (tl) {
    tl.to(scrim, { opacity: value, duration, ease }, at);
  } else {
    gsap.to(scrim, { opacity: value, duration, ease, overwrite: true });
  }
}

function BannerCardInner({
  banner,
  items,
  activeIndex
}: {
  banner: MarketBanner;
  items: MarketBanner[];
  activeIndex: number;
}) {
  const countdownText = useBannerCountdown(banner.expiresAt);
  const eyebrow = banner.headline || banner.serviceName || "SubsMarket";
  const primaryTitle = banner.title;
  const timeText = countdownText ?? banner.timeLabel ?? banner.meta ?? null;

  return (
    <>
      <span className="sm-uni-banner-icon-wrap" aria-hidden="true">
        <span className="sm-uni-banner-tile" data-tone={banner.tone}>
          {banner.serviceName ? (
            <ServiceLogo
              serviceSlug={banner.serviceSlug}
              serviceName={banner.serviceName}
              size={26}
            />
          ) : (
            <BannerIcon icon={banner.icon} />
          )}
        </span>
        {banner.personName ? (
          <span className="sm-uni-banner-avatar">
            <UserAvatar
              name={banner.personName}
              photoUrl={banner.personPhotoUrl}
              size={20}
            />
          </span>
        ) : null}
      </span>

      <span className="sm-uni-banner-content">
        <span className="sm-uni-banner-head">
          <span className="sm-uni-banner-eyebrow">{eyebrow}</span>
          {timeText ? (
            <span className="sm-uni-banner-time">
              {countdownText ? <SystemSymbol name="clock" size={11} /> : null}
              <span>{timeText}</span>
            </span>
          ) : null}
        </span>
        <strong className="sm-uni-banner-title">{primaryTitle}</strong>
        <span className="sm-uni-banner-foot">
          <span className="sm-uni-banner-body">{renderBannerBody(banner)}</span>
          {banner.priceLabel ? (
            <span className="sm-uni-banner-price">{banner.priceLabel}</span>
          ) : null}
        </span>
      </span>

      {items.length > 1 ? (
        <span className="sm-uni-banner-rail" aria-hidden="true">
          {items.map((item, idx) => (
            <span
              key={item.id}
              className={`sm-uni-banner-rail-seg${idx === activeIndex ? " is-active" : ""}`}
              data-tone={item.tone}
            />
          ))}
        </span>
      ) : null}
      <span className="sm-uni-banner-glow-wrap" aria-hidden="true">
        <span className="sm-uni-banner-glow-drift" />
      </span>
      <span className="sm-uni-banner-scrim" aria-hidden="true" />
    </>
  );
}

const PULSE_MODE_DURATIONS_MS = [
  15_000, 16_000, 17_000, 17_000, 16_000, 16_000,
  18_000, 17_000, 18_000, 19_000, 15_000, 18_000
] as const;

function pickNextPulseMode(current: number): number {
  const next = Math.floor(Math.random() * (PULSE_MODE_DURATIONS_MS.length - 1));
  return next >= current ? next + 1 : next;
}

export function MarketBannerCarousel({
  bannerItems,
  onOpenActions,
  resetToken
}: {
  bannerItems: MarketBanner[];
  onOpenActions?: (targetTab?: "inbox" | "outbox", target?: MarketBannerActionTarget) => void;
  resetToken?: number;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [pulseModesById, setPulseModesById] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    const used = new Set<number>();
    for (const item of bannerItems) {
      let mode = Math.floor(Math.random() * PULSE_MODE_DURATIONS_MS.length);
      if (used.size < PULSE_MODE_DURATIONS_MS.length) {
        while (used.has(mode)) {
          mode = (mode + 1) % PULSE_MODE_DURATIONS_MS.length;
        }
      }
      used.add(mode);
      initial[item.id] = mode;
    }
    return initial;
  });
  const pulseTimersRef = useRef<Map<string, number>>(new Map());
  const stackRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const dragRef = useRef<DragState | null>(null);
  const wasSwipedRef = useRef(false);
  const isAnimatingRef = useRef(false);
  const lastWheelAtRef = useRef(0);
  const previousBannerItemsRef = useRef<MarketBanner[] | null>(null);

  const count = bannerItems.length;
  const safeIndex = count > 0 ? ((activeIndex % count) + count) % count : 0;
  const activeBanner = bannerItems[safeIndex] ?? null;

  const getCardEl = useCallback(
    (index: number) => {
      const item = bannerItems[((index % count) + count) % count];
      return item ? cardRefs.current.get(item.id) ?? null : null;
    },
    [bannerItems, count]
  );

  const applyRestingLayout = useCallback(() => {
    if (count === 0) return;
    bannerItems.forEach((item, index) => {
      const el = cardRefs.current.get(item.id);
      if (!el) return;
      const depth = (index - safeIndex + count) % count;
      const target = getDepthStyle(depth);
      gsap.set(el, {
        x: 0,
        y: target.y,
        scale: target.scale,
        rotation: 0,
        opacity: target.opacity,
        zIndex: target.zIndex
      });
      setCardScrim(el, target.scrim);
    });
  }, [bannerItems, count, safeIndex]);

  useLayoutEffect(() => {
    if (!isAnimatingRef.current) {
      applyRestingLayout();
    }
  }, [applyRestingLayout]);

  // Ensure every banner id owns an independent pulse mode and independent rotation timer
  useEffect(() => {
    const activeIds = new Set(bannerItems.map((item) => item.id));
    setPulseModesById((prev) => {
      let changed = false;
      const next: Record<string, number> = {};
      const used = new Set<number>();
      for (const item of bannerItems) {
        if (prev[item.id] !== undefined) {
          next[item.id] = prev[item.id];
          used.add(prev[item.id]);
        } else {
          let mode = Math.floor(Math.random() * PULSE_MODE_DURATIONS_MS.length);
          if (used.size < PULSE_MODE_DURATIONS_MS.length) {
            while (used.has(mode)) {
              mode = (mode + 1) % PULSE_MODE_DURATIONS_MS.length;
            }
          }
          used.add(mode);
          next[item.id] = mode;
          changed = true;
        }
      }
      if (!changed && Object.keys(prev).length === bannerItems.length) {
        return prev;
      }
      return next;
    });

    // Clean up timers for removed banners only
    for (const [id, timerId] of pulseTimersRef.current.entries()) {
      if (!activeIds.has(id)) {
        window.clearTimeout(timerId);
        pulseTimersRef.current.delete(id);
      }
    }
  }, [bannerItems]);

  // Schedule an independent rotation timer for each banner whenever its own mode changes
  useEffect(() => {
    for (const item of bannerItems) {
      const mode = pulseModesById[item.id];
      if (mode === undefined || pulseTimersRef.current.has(item.id)) continue;
      const durationMs = PULSE_MODE_DURATIONS_MS[mode] ?? 16_000;
      const timerId = window.setTimeout(() => {
        pulseTimersRef.current.delete(item.id);
        setPulseModesById((prev) => {
          if (prev[item.id] === undefined) return prev;
          return { ...prev, [item.id]: pickNextPulseMode(prev[item.id]) };
        });
      }, durationMs + 120);
      pulseTimersRef.current.set(item.id, timerId);
    }
  }, [bannerItems, pulseModesById]);

  useEffect(() => {
    const timers = pulseTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  // Silky 120fps GPU-composited vertical Smart Stack shuffle (zero filter repaints)
  const stepStack = useCallback(
    (stepDelta: 1 | -1) => {
      if (count < 2) return;
      const nextIndex = ((safeIndex + stepDelta) % count + count) % count;
      const reduceMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const frontEl = getCardEl(safeIndex);
      if (!frontEl || reduceMotion) {
        setActiveIndex(nextIndex);
        triggerTelegramSelection();
        return;
      }

      isAnimatingRef.current = true;
      cardRefs.current.forEach((el) => {
        gsap.killTweensOf(el);
        const scrim = el.querySelector<HTMLElement>(".sm-uni-banner-scrim");
        if (scrim) gsap.killTweensOf(scrim);
      });

      const tl = gsap.timeline({
        onComplete: () => {
          isAnimatingRef.current = false;
          setActiveIndex(nextIndex);
        }
      });

      if (stepDelta === 1) {
        // Swipe UP -> smooth continuous arc up & tuck behind the stack
        const backTarget = getDepthStyle(Math.min(count - 1, 3));
        tl.to(
          frontEl,
          {
            y: -46,
            scale: 0.94,
            zIndex: 12,
            duration: 0.17,
            ease: "sine.out"
          },
          0
        );
        tweenCardScrim(tl, frontEl, 0.12, 0.17, "sine.out", 0);

        for (let d = 1; d < count; d += 1) {
          const el = getCardEl(safeIndex + d);
          if (!el) continue;
          const target = getDepthStyle(d - 1);
          tl.to(
            el,
            {
              y: target.y,
              scale: target.scale,
              opacity: target.opacity,
              zIndex: target.zIndex,
              duration: 0.44,
              ease: "expo.out"
            },
            0.03
          );
          tweenCardScrim(tl, el, target.scrim, 0.42, "expo.out", 0.03);
        }

        tl.set(frontEl, { zIndex: backTarget.zIndex }, 0.16);
        tl.to(
          frontEl,
          {
            y: backTarget.y,
            scale: backTarget.scale,
            opacity: backTarget.opacity,
            duration: 0.36,
            ease: "power3.inOut"
          },
          0.16
        );
        tweenCardScrim(tl, frontEl, backTarget.scrim, 0.34, "power2.out", 0.16);
      } else {
        // Swipe DOWN -> silky velvet pull-down from top into front slot
        const prevEl = getCardEl(nextIndex);
        if (prevEl) {
          const currentY = Number(gsap.getProperty(prevEl, "y")) || 14;
          const alreadyPulled = currentY < 0;
          if (!alreadyPulled) {
            gsap.set(prevEl, {
              y: -34,
              scale: 0.955,
              opacity: 0,
              zIndex: 12
            });
            setCardScrim(prevEl, 0.12);
          } else {
            gsap.set(prevEl, { zIndex: 12 });
          }

          tl.to(
            prevEl,
            {
              y: 0,
              scale: 1,
              opacity: 1,
              zIndex: 10,
              duration: 0.44,
              ease: "expo.out"
            },
            0
          );
          tweenCardScrim(tl, prevEl, 0, 0.38, "expo.out", 0);
        }

        for (let d = 0; d < count - 1; d += 1) {
          const el = getCardEl(safeIndex + d);
          if (!el) continue;
          const target = getDepthStyle(d + 1);
          tl.to(
            el,
            {
              y: target.y,
              scale: target.scale,
              opacity: target.opacity,
              zIndex: target.zIndex,
              duration: 0.44,
              ease: "expo.out"
            },
            0
          );
          tweenCardScrim(tl, el, target.scrim, 0.4, "expo.out", 0);
        }
      }

      triggerTelegramSelection();
    },
    [count, getCardEl, safeIndex]
  );

  const { cancelPeek, markUsed } = useSwipePeekSchedule({
    key: "market-banners",
    enabled: count > 1,
    elementRef: stackRef,
    delayMs: 3000,
    onPeek: () => {
      const frontEl = getCardEl(safeIndex);
      if (!frontEl || dragRef.current || isAnimatingRef.current || count < 2) {
        return false;
      }
      return animatePositionPeek({
        peak: 12,
        direction: -1,
        onProgress: (deltaPx) => {
          gsap.set(frontEl, { y: deltaPx });
        },
        onDone: () => {
          gsap.to(frontEl, { y: 0, duration: 0.32, ease: "power3.out" });
        }
      });
    }
  });

  useEffect(() => {
    const previous = previousBannerItemsRef.current;
    previousBannerItemsRef.current = bannerItems;
    if (!bannerItems.length) return;

    const sig = (item: MarketBanner) =>
      [item.id, item.priority, item.title, item.detail, item.detailNote, item.tone, item.pulse ?? ""].join("|");

    const changedIndexes = bannerItems.reduce<number[]>((acc, item, index) => {
      const prev = previous?.find((p) => p.id === item.id);
      if (!prev || sig(prev) !== sig(item)) acc.push(index);
      return acc;
    }, []);

    const highPriority =
      changedIndexes.find((i) => bannerItems[i].pulse === "error") ??
      changedIndexes.find((i) => bannerItems[i].pulse === "accepted") ??
      changedIndexes.find((i) => bannerItems[i].pulse === "new-request");

    const fallback =
      changedIndexes.find((i) => !bannerItems[i].id.startsWith("test-")) ??
      (previous === null ? undefined : changedIndexes[0]);

    const target = highPriority ?? fallback;
    if (target !== undefined) {
      isAnimatingRef.current = false;
      setActiveIndex(target);
    }
  }, [bannerItems]);

  useEffect(() => {
    if (resetToken !== undefined) {
      cancelPeek();
      isAnimatingRef.current = false;
      dragRef.current = null;
      wasSwipedRef.current = false;
      setActiveIndex(0);
    }
  }, [cancelPeek, resetToken]);

  function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (isAnimatingRef.current) return;
    cancelPeek();
    wasSwipedRef.current = false;

    const frontEl = getCardEl(safeIndex);
    if (frontEl) {
      gsap.killTweensOf(frontEl);
      gsap.to(frontEl, {
        scale: 0.982,
        duration: 0.1,
        ease: "power2.out",
        overwrite: true
      });
      tweenCardScrim(null, frontEl, 0.08, 0.1, "power2.out");
    }

    if (count < 2) return;
    cardRefs.current.forEach((el) => {
      if (el !== frontEl) gsap.killTweensOf(el);
    });
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      isDragging: false,
      cancelled: false
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.cancelled) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.isDragging) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.4) {
        drag.cancelled = true;
        dragRef.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        const frontEl = getCardEl(safeIndex);
        if (frontEl) {
          gsap.to(frontEl, { scale: 1, duration: 0.28, ease: "expo.out", overwrite: true });
          tweenCardScrim(null, frontEl, 0, 0.24, "expo.out");
        }
        return;
      }
      drag.isDragging = true;
      wasSwipedRef.current = true;
    }

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocityY = ((event.clientY - drag.lastY) / dt) * 1000;
    drag.lastY = event.clientY;
    drag.lastTime = now;

    const frontEl = getCardEl(safeIndex);
    const secondEl = getCardEl(safeIndex + 1);
    const thirdEl = count >= 3 ? getCardEl(safeIndex + 2) : null;
    const prevEl = getCardEl(safeIndex - 1);

    if (dy <= 0) {
      // Smooth rubber-band upward drag
      const absY = Math.abs(dy);
      const dampedY = -Math.min(64, absY * 0.72);
      const progress = Math.min(absY / 78, 1);
      if (frontEl) {
        gsap.set(frontEl, { y: dampedY, scale: 1 - progress * 0.045, zIndex: 12 });
        setCardScrim(frontEl, progress * 0.08);
      }
      if (secondEl) {
        gsap.set(secondEl, {
          y: 8 * (1 - progress),
          scale: 0.945 + 0.055 * progress,
          zIndex: 9
        });
        setCardScrim(secondEl, 0.28 * (1 - progress));
      }
      if (thirdEl) {
        gsap.set(thirdEl, {
          y: 14 - 6 * progress,
          scale: 0.89 + 0.055 * progress,
          zIndex: 8
        });
        setCardScrim(thirdEl, 0.52 - 0.24 * progress);
      }
    } else {
      // Smooth rubber-band downward pull
      const progress = Math.min(dy / 78, 1);
      if (frontEl) {
        gsap.set(frontEl, {
          y: 8 * progress,
          scale: 1 - 0.055 * progress,
          zIndex: 9
        });
        setCardScrim(frontEl, 0.28 * progress);
      }
      if (secondEl && secondEl !== prevEl) {
        gsap.set(secondEl, {
          y: 8 + 6 * progress,
          scale: 0.945 - 0.055 * progress,
          zIndex: 8
        });
        setCardScrim(secondEl, 0.28 + 0.24 * progress);
      }
      if (prevEl) {
        gsap.set(prevEl, {
          y: -38 * (1 - progress),
          scale: 0.955 + 0.045 * progress,
          opacity: Math.min(1, progress * 2.2),
          zIndex: 12
        });
        setCardScrim(prevEl, 0.12 * (1 - progress));
      }
    }
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) {
    const drag = dragRef.current;
    const frontEl = getCardEl(safeIndex);
    if (!drag || drag.pointerId !== event.pointerId) {
      if (frontEl && !isAnimatingRef.current) {
        gsap.to(frontEl, { scale: 1, duration: 0.28, ease: "expo.out", overwrite: true });
        tweenCardScrim(null, frontEl, 0, 0.24, "expo.out");
      }
      return;
    }
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag.cancelled || !drag.isDragging) {
      if (frontEl && !isAnimatingRef.current) {
        gsap.to(frontEl, { scale: 1, duration: 0.28, ease: "expo.out", overwrite: true });
        tweenCardScrim(null, frontEl, 0, 0.24, "expo.out");
      }
      return;
    }

    const dy = event.clientY - drag.startY;
    const passedDistance = Math.abs(dy) >= 28;
    const passedVelocity = Math.abs(drag.velocityY) >= 240;
    if (!cancelled && (passedDistance || passedVelocity)) {
      markUsed();
      const swipedUp = dy < 0 || (Math.abs(dy) < 10 && drag.velocityY < 0);
      stepStack(swipedUp ? 1 : -1);
    } else {
      // Smooth critically-damped iOS settle (no nervous wobble)
      bannerItems.forEach((item, index) => {
        const el = cardRefs.current.get(item.id);
        if (!el) return;
        const depth = (index - safeIndex + count) % count;
        const target = getDepthStyle(depth);
        gsap.to(el, {
          y: target.y,
          scale: target.scale,
          opacity: target.opacity,
          zIndex: target.zIndex,
          duration: 0.42,
          ease: "expo.out",
          overwrite: true
        });
        tweenCardScrim(null, el, target.scrim, 0.36, "expo.out");
      });
    }
  }

  function handleStackWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (count < 2) return;
    if (Math.abs(event.deltaY) < 12) return;
    event.stopPropagation();
    const now = performance.now();
    if (isAnimatingRef.current || now - lastWheelAtRef.current < 320) return;
    lastWheelAtRef.current = now;
    markUsed();
    stepStack(event.deltaY > 0 ? 1 : -1);
  }

  if (!activeBanner) return null;

  const activeBannerDetail = [activeBanner.detail, activeBanner.detailNote].filter(Boolean).join(", ");
  const announcement = [activeBanner.title, activeBannerDetail, activeBanner.meta]
    .filter(Boolean)
    .join(". ");

  return (
    <section className="sm-market-action-banner" aria-label="Действия и уведомления">
      <span className="sr-only" aria-live="polite" aria-atomic="true" key={activeBanner.id}>
        {announcement}
      </span>
      <div
        ref={stackRef}
        data-swipe-track="true"
        className={`sm-uni-banner-stack${count >= 2 ? " is-stacked" : ""}${count >= 3 ? " is-deep" : ""}`}
        onTouchStart={(event) => {
          if (count > 1) event.stopPropagation();
        }}
        onTouchMove={(event) => {
          if (count > 1) event.stopPropagation();
        }}
        onTouchEnd={(event) => {
          if (count > 1) event.stopPropagation();
        }}
        onWheel={handleStackWheel}
      >
        {bannerItems.map((banner, index) => {
          const depth = (index - safeIndex + count) % count;
          const isFront = depth === 0;
          const headline = banner.headline || banner.serviceName || banner.title;
          const detail = [banner.detail, banner.detailNote].filter(Boolean).join(", ");
          const label = [headline, banner.title, detail, banner.meta, "Открыть"]
            .filter(Boolean)
            .join(". ");

          return (
            <button
              key={banner.id}
              ref={(node) => {
                if (node) cardRefs.current.set(banner.id, node);
                else cardRefs.current.delete(banner.id);
              }}
              type="button"
              className={`sm-market-action-banner-button sm-uni-banner-card${isFront ? " is-front" : " is-behind"}`}
              data-tone={banner.tone}
              data-pulse-mode={String(pulseModesById[banner.id] ?? index % PULSE_MODE_DURATIONS_MS.length)}
              data-testid={isFront ? "market-notifications" : undefined}
              aria-hidden={!isFront}
              tabIndex={isFront ? 0 : -1}
              aria-label={label}
              onClick={() => {
                if (!isFront) return;
                if (wasSwipedRef.current) {
                  wasSwipedRef.current = false;
                  return;
                }
                triggerTelegramImpact("light");
                onOpenActions?.(banner.targetTab, {
                  tab: banner.targetTab,
                  requestId: banner.targetRequestId,
                  familyId: banner.targetFamilyId,
                  serviceName: banner.serviceName,
                  tone: banner.tone,
                  nonce: Date.now()
                });
              }}
              onKeyDown={(event) => {
                if (!isFront || count < 2) return;
                if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                  event.preventDefault();
                  stepStack(1);
                } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                  event.preventDefault();
                  stepStack(-1);
                }
              }}
              onPointerDown={isFront ? handlePointerDown : undefined}
              onPointerMove={isFront ? handlePointerMove : undefined}
              onPointerUp={isFront ? (event) => handlePointerEnd(event) : undefined}
              onPointerCancel={isFront ? (event) => handlePointerEnd(event, true) : undefined}
            >
              <BannerCardInner banner={banner} items={bannerItems} activeIndex={index} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
