import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type RefObject
} from "react";
import { triggerTelegramSelection } from "../telegram";
import type { FamilyType } from "../types";
import {
  marketFilterOptions,
  type MarketFilter,
  type PriceSort,
  type CatalogFilter,
  type MarketViewState,
  readMarketViewState,
  writeMarketViewState,
  clearMarketViewState
} from "../components/market";

export interface UseMarketViewStateOptions {
  view: "market" | "family-catalog";
  familyType: FamilyType;
  resetToken?: number;
  isLoading: boolean;
  itemCount: number;
}

export interface UseMarketViewStateReturn {
  searchTerm: string;
  updateSearchTerm: (value: string) => void;
  marketFilter: MarketFilter;
  updateMarketFilter: (value: MarketFilter) => void;
  cycleMarketFilter: () => void;
  priceSort: PriceSort;
  setPriceSort: (value: PriceSort) => void;
  catalogFilter: CatalogFilter;
  setCatalogFilter: (value: CatalogFilter) => void;
  menuVariant: "classic" | "ios27";
  marketScrollRef: RefObject<HTMLDivElement | null>;
  scheduleMarketScrollPersistence: (scrollTop: number) => void;
}

export function useMarketViewState({
  view,
  familyType,
  resetToken,
  isLoading,
  itemCount
}: UseMarketViewStateOptions): UseMarketViewStateReturn {
  const [savedMarketViewState] = useState<MarketViewState | null>(
    () => (view === "market" ? readMarketViewState() : null)
  );
  const [searchTerm, setSearchTerm] = useState(savedMarketViewState?.searchTerm ?? "");
  const [marketFilter, setMarketFilter] = useState<MarketFilter>(savedMarketViewState?.marketFilter ?? "all");
  const [priceSort, setPriceSort] = useState<PriceSort>("all");
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>("all");
  const [menuVariant] = useState<"classic" | "ios27">(() => {
    const param = new URLSearchParams(window.location.search).get("menu");
    if (param === "ios27") return "ios27";
    if (param === "classic") return "classic";
    return localStorage.getItem("subsmarket.menuVariant") === "classic" ? "classic" : "ios27";
  });

  const marketScrollRef = useRef<HTMLDivElement | null>(null);
  const marketScrollTopRef = useRef(savedMarketViewState?.scrollTop ?? 0);
  const searchTermRef = useRef(searchTerm);
  const marketFilterRef = useRef(marketFilter);
  const persistScrollFrameRef = useRef<number | null>(null);
  const pendingMarketViewStateRef = useRef<MarketViewState | null>(savedMarketViewState);
  const hasRestoredScrollRef = useRef(false);
  const isInitialContextRef = useRef(true);
  const previousContextRef = useRef({ familyType, resetToken, view });

  function persistMarketViewState(overrides: Partial<MarketViewState> = {}) {
    if (view !== "market") return;
    writeMarketViewState({
      searchTerm: overrides.searchTerm ?? searchTermRef.current,
      marketFilter: overrides.marketFilter ?? marketFilterRef.current,
      scrollTop: overrides.scrollTop ?? marketScrollTopRef.current
    });
  }

  function updateSearchTerm(value: string) {
    searchTermRef.current = value;
    setSearchTerm(value);
    persistMarketViewState({ searchTerm: value });
  }

  const isInitialMarketFilterRef = useRef(true);
  useLayoutEffect(() => {
    if (isInitialMarketFilterRef.current) {
      isInitialMarketFilterRef.current = false;
      return;
    }
    if (view === "market" && marketScrollRef.current) {
      marketScrollRef.current.scrollTop = 0;
    }
  }, [marketFilter, view]);

  function updateMarketFilter(value: MarketFilter) {
    marketFilterRef.current = value;
    setMarketFilter(value);
    persistMarketViewState({ marketFilter: value, scrollTop: 0 });
    if (marketScrollRef.current) {
      marketScrollRef.current.scrollTop = 0;
    }
  }

  function cycleMarketFilter() {
    triggerTelegramSelection();
    const currentIndex = marketFilterOptions.findIndex(option => option.value === marketFilterRef.current);
    const nextIndex = (currentIndex + 1) % marketFilterOptions.length;
    updateMarketFilter(marketFilterOptions[nextIndex].value);
  }

  function scheduleMarketScrollPersistence(scrollTop: number) {
    marketScrollTopRef.current = scrollTop;
    if (persistScrollFrameRef.current !== null) return;
    persistScrollFrameRef.current = window.requestAnimationFrame(() => {
      persistScrollFrameRef.current = null;
      persistMarketViewState({ scrollTop: marketScrollTopRef.current });
    });
  }

  useEffect(() => {
    const previous = previousContextRef.current;
    previousContextRef.current = { familyType, resetToken, view };
    if (isInitialContextRef.current) {
      isInitialContextRef.current = false;
      return;
    }
    if (previous.familyType === familyType && previous.resetToken === resetToken && previous.view === view) return;
    const shouldClearSavedState =
      previous.resetToken !== resetToken || (view === "market" && previous.familyType !== familyType);
    if (shouldClearSavedState) {
      clearMarketViewState();
      pendingMarketViewStateRef.current = null;
      marketScrollTopRef.current = 0;
    }
    if (view === "market" && previous.view !== "market") {
      const restored = readMarketViewState();
      pendingMarketViewStateRef.current = restored;
      hasRestoredScrollRef.current = false;
      if (restored) {
        searchTermRef.current = restored.searchTerm;
        marketFilterRef.current = restored.marketFilter;
        marketScrollTopRef.current = restored.scrollTop;
        setSearchTerm(restored.searchTerm);
        setMarketFilter(restored.marketFilter);
      } else {
        searchTermRef.current = "";
        marketFilterRef.current = "all";
        setSearchTerm("");
        setMarketFilter("all");
      }
    } else {
      searchTermRef.current = "";
      marketFilterRef.current = "all";
      setSearchTerm("");
      setMarketFilter("all");
    }
    setCatalogFilter("all");
    setPriceSort("all");
    if (marketScrollRef.current) {
      marketScrollRef.current.style.paddingBottom = "";
      marketScrollRef.current.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [familyType, resetToken, view]);

  useEffect(() => {
    if (view !== "market") return;
    return () => {
      if (persistScrollFrameRef.current !== null) cancelAnimationFrame(persistScrollFrameRef.current);
      persistScrollFrameRef.current = null;
      const scrollTop = hasRestoredScrollRef.current
        ? marketScrollRef.current?.scrollTop ?? marketScrollTopRef.current
        : pendingMarketViewStateRef.current?.scrollTop ?? marketScrollTopRef.current;
      writeMarketViewState({
        searchTerm: searchTermRef.current,
        marketFilter: marketFilterRef.current,
        scrollTop
      });
    };
  }, [view]);

  useEffect(() => {
    const saved = pendingMarketViewStateRef.current;
    if (view !== "market" || hasRestoredScrollRef.current || !saved) return;
    if (isLoading && itemCount === 0) return;
    const frame = window.requestAnimationFrame(() => {
      const scroll = marketScrollRef.current;
      if (!scroll) return;
      const maxScrollTop = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
      const scrollTop = Math.min(saved.scrollTop, maxScrollTop);
      scroll.scrollTo({ top: scrollTop, behavior: "auto" });
      marketScrollTopRef.current = scrollTop;
      hasRestoredScrollRef.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [itemCount, isLoading, view]);

  return {
    searchTerm,
    updateSearchTerm,
    marketFilter,
    updateMarketFilter,
    cycleMarketFilter,
    priceSort,
    setPriceSort,
    catalogFilter,
    setCatalogFilter,
    menuVariant,
    marketScrollRef,
    scheduleMarketScrollPersistence
  };
}
