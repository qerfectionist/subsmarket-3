import { useCallback, useEffect, useRef } from "react";
import type { FamilyType } from "../../types";
import { snapFeedToNearestCard, updateMarketFeedPadding } from "../../utils/feedSnapHelpers";

export function useFeedCardSnap({
  isCatalog,
  scrollRef,
  displayedLength,
  familyType
}: {
  isCatalog: boolean;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  displayedLength: number;
  familyType: FamilyType;
}) {
  const isFeedDraggingRef = useRef(false);
  const snapTimeoutRef = useRef<number | null>(null);
  const feedTouchStartY = useRef<number | null>(null);
  const feedTouchStartX = useRef<number | null>(null);

  const updateFeedPadding = useCallback(() => {
    const paddingOptions = { tailCount: 3 as const, minClearance: 104 };
    if (isCatalog) {
      const panes = document.querySelectorAll<HTMLElement>(".sm-market-catalog-swipe-pane");
      if (panes.length > 0) {
        panes.forEach(pane => updateMarketFeedPadding(pane, paddingOptions));
      } else {
        updateMarketFeedPadding(scrollRef.current, paddingOptions);
      }
    } else {
      updateMarketFeedPadding(scrollRef.current, paddingOptions);
    }
  }, [isCatalog, scrollRef]);

  const snapToNearestCard = useCallback(() => {
    const container = scrollRef.current;
    if (!container || isFeedDraggingRef.current) return;
    snapFeedToNearestCard(container, { tailCount: 3, minClearance: 104 });
  }, [scrollRef]);

  useEffect(() => {
    return () => {
      if (snapTimeoutRef.current) {
        window.clearTimeout(snapTimeoutRef.current);
        snapTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    updateFeedPadding();
    const frame = requestAnimationFrame(() => {
      updateFeedPadding();
    });
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateFeedPadding) : null;
    if (isCatalog) {
      document.querySelectorAll<HTMLElement>(".sm-market-catalog-swipe-pane").forEach((pane) => {
        observer?.observe(pane);
        if (pane.firstElementChild) observer?.observe(pane.firstElementChild);
      });
    } else if (scrollRef.current) {
      observer?.observe(scrollRef.current);
      if (scrollRef.current.firstElementChild) {
        observer?.observe(scrollRef.current.firstElementChild);
      }
    }
    window.addEventListener("resize", updateFeedPadding);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", updateFeedPadding);
    };
  }, [displayedLength, familyType, isCatalog, scrollRef, updateFeedPadding]);

  const handleFeedTouchStart = (e: React.TouchEvent) => {
    isFeedDraggingRef.current = true;
    if (snapTimeoutRef.current) {
      window.clearTimeout(snapTimeoutRef.current);
      snapTimeoutRef.current = null;
    }
    feedTouchStartY.current = e.touches[0].clientY;
    feedTouchStartX.current = e.touches[0].clientX;
  };

  const handleFeedTouchMove = () => {
    // Just tracks dragging for catalog/search feed
  };

  const handleFeedTouchEnd = () => {
    feedTouchStartY.current = null;
    feedTouchStartX.current = null;
    isFeedDraggingRef.current = false;
    if (snapTimeoutRef.current) {
      window.clearTimeout(snapTimeoutRef.current);
    }
    snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 140);
  };

  const handleFeedWheel = () => {
    if (snapTimeoutRef.current) {
      window.clearTimeout(snapTimeoutRef.current);
    }
    snapTimeoutRef.current = window.setTimeout(snapToNearestCard, 150);
  };

  return {
    isFeedDraggingRef,
    snapTimeoutRef,
    updateFeedPadding,
    snapToNearestCard,
    handleFeedTouchStart,
    handleFeedTouchMove,
    handleFeedTouchEnd,
    handleFeedWheel
  };
}
