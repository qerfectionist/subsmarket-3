import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { AccountListing, Family, FamilyRequest, FamilyType, MarketplaceListing, MyFamily } from "../types";
import {
  marketFilterOptions,
  priceSortOptions,
  subscriptionCategoryOptions,
  tariffOperatorOptions,
  type Offer,
  type FilterMenuOption,
  type MarketBannerActionTarget,
  offerPrice,
  offerResponsePriority,
  offerCreatedAt,
  buildRankedMarketOffers,
  matchesCatalogFilter,
  MarketHomeView,
  MarketCatalogView
} from "../components/market";
import { useTypingPlaceholder } from "../hooks/useTypingPlaceholder";
import { useMarketBanners } from "../hooks/useMarketBanners";
import { useMarketViewState } from "../hooks/useMarketViewState";

type Props = {
  view?: "market" | "family-catalog";
  userName: string;
  firstName?: string;
  photoUrl?: string | null;
  familyType: FamilyType;
  filteredFamilies: Family[];
  subscriptionFamilies: Family[];
  tariffFamilies: Family[];
  familyLoading?: { subscription: boolean; tariff: boolean };
  marketplaceListings: MarketplaceListing[];
  accountListings: AccountListing[];
  myFamilies: MyFamily[];
  myRequests: FamilyRequest[];
  isLoading?: boolean;
  error?: string;
  hasMoreFamilies?: boolean;
  isLoadingMoreFamilies?: boolean;
  onOpenFamilyCatalog: (type: FamilyType) => void;
  onBack?: () => void;
  onRefresh?: () => void;
  onLoadMoreFamilies?: () => void;
  onOpenFamily: (id: string) => void;
  onOpenOrganizerProfile?: (publicName: string) => void;
  onOpenInvite: (code: string) => void;
  onCreateFamily: (type: FamilyType) => void;
  resetToken?: number;
  pendingActionsCount?: number;
  marketplaceSalesActionCount?: number;
  marketplacePurchaseActionCount?: number;
  accountSalesActionCount?: number;
  accountPurchaseActionCount?: number;
  onOpenProfile?: () => void;
  onOpenMine?: () => void;
  onOpenActions?: (targetTab?: "inbox" | "outbox", target?: MarketBannerActionTarget) => void;
  onOpenGigabytes: (id?: string) => void;
  onOpenAccounts: (id?: string) => void;
};

export function SearchScreen({
  view = "market",
  userName,
  firstName,
  photoUrl,
  familyType,
  filteredFamilies,
  subscriptionFamilies,
  tariffFamilies,
  marketplaceListings,
  accountListings,
  familyLoading,
  myFamilies,
  myRequests,
  isLoading = false,
  error,
  hasMoreFamilies,
  isLoadingMoreFamilies,
  onOpenFamilyCatalog,
  onBack,
  onRefresh,
  onLoadMoreFamilies,
  onOpenFamily,
  onOpenOrganizerProfile,
  onOpenInvite,
  onCreateFamily,
  resetToken,
  pendingActionsCount = 0,
  marketplaceSalesActionCount = 0,
  marketplacePurchaseActionCount = 0,
  accountSalesActionCount = 0,
  accountPurchaseActionCount = 0,
  onOpenProfile,
  onOpenMine,
  onOpenActions,
  onOpenGigabytes,
  onOpenAccounts
}: Props) {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const pendingExpandedFamilyRef = useRef<{ id: string; type: FamilyType } | null>(null);
  const pendingExpandTimerRef = useRef<number | null>(null);
  const [expandedFamilyId, setExpandedFamilyId] = useState<string | null>(null);

  const isCatalog = view === "family-catalog";

  const selfAvatarName = useMemo(() => {
    const ownedFamily = myFamilies.find((item) => item.membership.role === "owner");
    if (ownedFamily?.family.owner?.avatar_name) return ownedFamily.family.owner.avatar_name;
    return userName || firstName || "subsmarket";
  }, [myFamilies, userName, firstName]);

  const {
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
  } = useMarketViewState({
    view,
    familyType,
    resetToken,
    isLoading,
    itemCount: filteredFamilies.length
  });

  const term = searchTerm.trim().toLocaleLowerCase("ru-RU");
  const normalizedInviteCode = term
    .replace(/^(?:https?:\/\/.*?start=(?:inv_)?)?(?:inv_)?/i, "")
    .replace(/[\s-]/g, "");
  const isInvite = /^\d{6}$/.test(normalizedInviteCode);
  const isSearching = Boolean(term) && !isInvite;
  const isHome = !isCatalog && !isSearching;

  const handleOpenInvite = useCallback(
    (code: string) => {
      const clean = code
        .replace(/^(?:https?:\/\/.*?start=(?:inv_)?)?(?:inv_)?/i, "")
        .replace(/[\s-]/g, "");
      onOpenInvite(clean || code);
    },
    [onOpenInvite]
  );

  const showPriceSort = isCatalog || isSearching;
  useTypingPlaceholder(searchInputRef, view === "market" && searchTerm.length === 0, "Сервис, оператор или аккаунт");

  useEffect(() => {
    if (!isCatalog) setCatalogFilter("all");
    if (!isSearching || isCatalog) setPriceSort("all");
  }, [familyType, isCatalog, isSearching, setCatalogFilter, setPriceSort]);

  useEffect(() => {
    return () => {
      if (pendingExpandTimerRef.current !== null) {
        window.clearTimeout(pendingExpandTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (pendingExpandTimerRef.current !== null) {
      window.clearTimeout(pendingExpandTimerRef.current);
      pendingExpandTimerRef.current = null;
    }
    const pendingTarget = pendingExpandedFamilyRef.current;
    if (view === "family-catalog" && pendingTarget && pendingTarget.type === familyType && !term) {
      pendingExpandedFamilyRef.current = null;
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      if (prefersReducedMotion) {
        setExpandedFamilyId(pendingTarget.id);
      } else {
        setExpandedFamilyId(null);
        pendingExpandTimerRef.current = window.setTimeout(() => {
          pendingExpandTimerRef.current = null;
          setExpandedFamilyId(pendingTarget.id);
        }, 260);
      }
      return;
    }
    setExpandedFamilyId(null);
  }, [view, familyType, marketFilter, resetToken, term]);

  const handleToggleFamilyExpand = useCallback((id: string) => {
    setExpandedFamilyId((prev) => (prev === null ? id : null));
  }, []);

  const handleOpenFamilyInCatalog = useCallback(
    (id: string, type: FamilyType) => {
      pendingExpandedFamilyRef.current = { id, type };
      if (searchTerm) {
        updateSearchTerm("");
      }
      onOpenFamilyCatalog(type);
    },
    [onOpenFamilyCatalog, searchTerm, updateSearchTerm]
  );

  const matches = (...values: (string | null | undefined)[]) =>
    !isSearching || values.filter(Boolean).join(" ").toLocaleLowerCase("ru-RU").includes(term);

  const joined = new Set(myFamilies.map(item => item.family.id));
  const owned = new Set(
    myFamilies.filter(item => item.membership.role === "owner").map(item => item.family.id)
  );
  const pending = new Set(myRequests.filter(item => item.status === "pending").map(item => item.family_id));
  // The tabs below name the kind of family, so the title does not repeat it.
  const catalogTitle = "Семьи";
  const catalogSectionTitle = "Доступные";
  const catalogSearchPlaceholder = familyType === "tariff" ? "Оператор или тариф" : "Сервис или подписка";

  const activeMarketFilterIndex = marketFilterOptions.findIndex(option => option.value === marketFilter);
  const activeMarketFilter = marketFilterOptions[activeMarketFilterIndex] ?? marketFilterOptions[0];
  const activePriceSortIndex = priceSortOptions.findIndex(option => option.value === priceSort);
  const activePriceSort = priceSortOptions[activePriceSortIndex] ?? priceSortOptions[0];
  const catalogFilterOptions = familyType === "tariff" ? tariffOperatorOptions : subscriptionCategoryOptions;
  const activeCatalogFilterIndex = catalogFilterOptions.findIndex(option => option.value === catalogFilter);
  const activeCatalogFilter = catalogFilterOptions[activeCatalogFilterIndex] ?? catalogFilterOptions[0];
  const effectiveCatalogFilter = activeCatalogFilter.value;

  const mergeWithOwnVisibleFamilies = useCallback(
    (list: Family[], targetType: FamilyType) => {
      const existingIds = new Set(list.map(item => item.id));
      const ownVisible = myFamilies
        .filter(
          item =>
            item.membership.role === "owner" &&
            item.family.family_type === targetType &&
            item.family.status === "active" &&
            item.family.is_search_visible &&
            item.family.free_slots > 0 &&
            !existingIds.has(item.family.id)
        )
        .map(item => item.family);
      return ownVisible.length > 0 ? [...ownVisible, ...list] : list;
    },
    [myFamilies]
  );

  const allSubscriptionFamilies = useMemo(
    () => mergeWithOwnVisibleFamilies(subscriptionFamilies, "subscription"),
    [mergeWithOwnVisibleFamilies, subscriptionFamilies]
  );
  const allTariffFamilies = useMemo(
    () => mergeWithOwnVisibleFamilies(tariffFamilies, "tariff"),
    [mergeWithOwnVisibleFamilies, tariffFamilies]
  );
  const allFilteredFamilies = useMemo(
    () => mergeWithOwnVisibleFamilies(filteredFamilies, familyType),
    [familyType, filteredFamilies, mergeWithOwnVisibleFamilies]
  );

  const allOffers = useMemo<Offer[]>(
    () =>
      buildRankedMarketOffers({
        subscriptionFamilies: allSubscriptionFamilies,
        tariffFamilies: allTariffFamilies,
        marketplaceListings,
        accountListings
      }),
    [allSubscriptionFamilies, allTariffFamilies, marketplaceListings, accountListings]
  );

  const popularHomeOffers = useMemo<Offer[]>(
    () =>
      buildRankedMarketOffers({
        subscriptionFamilies: allSubscriptionFamilies.filter(
          (item) => item.status === "active" && item.free_slots > 0
        ),
        tariffFamilies: allTariffFamilies.filter(
          (item) => item.status === "active" && item.free_slots > 0
        ),
        marketplaceListings: marketplaceListings.filter((item) => item.status === "active"),
        accountListings: accountListings.filter((item) => item.status === "active"),
        marketFilter,
        limit: 8
      }),
    [allSubscriptionFamilies, allTariffFamilies, marketplaceListings, accountListings, marketFilter]
  );

  const offers: Offer[] = isCatalog
    ? allFilteredFamilies.map(item => ({ kind: "family", item }))
    : allOffers.filter(
        offer =>
          marketFilter === "all" ||
          (marketFilter === "families" && offer.kind === "family") ||
          (marketFilter === "gigabytes" && offer.kind === "gigabytes") ||
          (marketFilter === "accounts" && offer.kind === "account")
      );

  const visible = offers.filter(offer => {
    if (offer.kind === "family") {
      const f = offer.item;
      return matches(f.service_name, f.service_variant, f.plan_name, f.owner.avatar_name);
    }
    if (offer.kind === "gigabytes") {
      return matches(offer.item.operator.name, "Гигабайты", offer.item.description, offer.item.owner.avatar_name);
    }
    return matches(offer.item.title, offer.item.service.name, offer.item.description, offer.item.owner.avatar_name);
  });

  const categoryVisible =
    isCatalog && effectiveCatalogFilter !== "all"
      ? visible.filter(offer => matchesCatalogFilter(offer, effectiveCatalogFilter, familyType))
      : visible;

  const catalogFilterMenuOptions: FilterMenuOption[] = catalogFilterOptions.map(option => {
    const count =
      option.value === "all"
        ? visible.length
        : visible.filter(offer => matchesCatalogFilter(offer, option.value, familyType)).length;
    return {
      ...option,
      count,
      disabled: option.value !== "all" && count === 0 && option.value !== effectiveCatalogFilter
    };
  });

  const sortOffersList = useCallback(
    (items: Offer[]) =>
      [...items].sort((left, right) => {
        if (priceSort === "recent") return offerCreatedAt(right) - offerCreatedAt(left);
        if (priceSort === "asc") return offerPrice(left) - offerPrice(right);
        return offerResponsePriority(right) - offerResponsePriority(left);
      }),
    [priceSort]
  );

  const sortedVisible = showPriceSort ? sortOffersList(categoryVisible) : categoryVisible;

  const displayed = isCatalog || isSearching ? sortedVisible : popularHomeOffers;

  const catalogDisplayedByType = useMemo<Record<FamilyType, Offer[]>>(() => {
    const buildAdjacentCatalog = (type: FamilyType) => {
      if (type === familyType) return displayed;
      const source = type === "tariff" ? allTariffFamilies : allSubscriptionFamilies;
      const adjacentVisible = source
        .map(item => ({ kind: "family" as const, item }))
        .filter(offer => {
          const f = offer.item;
          return (
            !isSearching ||
            [f.service_name, f.service_variant, f.plan_name, f.owner.avatar_name]
              .filter(Boolean)
              .join(" ")
              .toLocaleLowerCase("ru-RU")
              .includes(term)
          );
        });
      return sortOffersList(adjacentVisible);
    };

    return {
      subscription: buildAdjacentCatalog("subscription"),
      tariff: buildAdjacentCatalog("tariff")
    };
  }, [displayed, familyType, isSearching, sortOffersList, allSubscriptionFamilies, allTariffFamilies, term]);

  const catalogSectionCount = catalogDisplayedByType[familyType].length;

  const bannerItems = useMarketBanners({
    myFamilies,
    myRequests,
    marketplaceSalesActionCount,
    marketplacePurchaseActionCount,
    accountSalesActionCount,
    accountPurchaseActionCount
  });

  if (isHome) {
    return (
      <MarketHomeView
        userName={userName}
        firstName={firstName}
        avatarName={selfAvatarName}
        photoUrl={photoUrl}
        searchTerm={searchTerm}
        onSearchTermChange={updateSearchTerm}
        isInvite={isInvite}
        onOpenInvite={handleOpenInvite}
        searchInputRef={searchInputRef}
        scrollRef={marketScrollRef}
        onScroll={scheduleMarketScrollPersistence}
        pendingActionsCount={pendingActionsCount}
        bannerItems={bannerItems}
        menuVariant={menuVariant}
        marketFilter={marketFilter}
        activeMarketFilterLabel={activeMarketFilter.label}
        onCycleMarketFilter={cycleMarketFilter}
        displayed={displayed}
        isLoading={isLoading}
        error={error}
        pending={pending}
        joined={joined}
        hasMoreFamilies={hasMoreFamilies}
        isLoadingMoreFamilies={isLoadingMoreFamilies}
        onRefresh={onRefresh}
        onLoadMoreFamilies={onLoadMoreFamilies}
        onOpenFamily={onOpenFamily}
        onOpenFamilyInCatalog={handleOpenFamilyInCatalog}
        onOpenFamilyCatalog={onOpenFamilyCatalog}
        onOpenGigabytes={onOpenGigabytes}
        onOpenAccounts={onOpenAccounts}
        onOpenProfile={onOpenProfile}
        onOpenMine={onOpenMine}
        onOpenActions={onOpenActions}
        resetToken={resetToken}
      />
    );
  }

  return (
    <MarketCatalogView
      userName={userName}
      firstName={firstName}
      avatarName={selfAvatarName}
      photoUrl={photoUrl}
      familyType={familyType}
      isCatalog={isCatalog}
      isSearching={isSearching}
      searchTerm={searchTerm}
      onSearchTermChange={updateSearchTerm}
      isInvite={isInvite}
      onOpenInvite={handleOpenInvite}
      searchInputRef={searchInputRef}
      scrollRef={marketScrollRef}
      onScroll={scheduleMarketScrollPersistence}
      onOpenFamilyCatalog={onOpenFamilyCatalog}
      onBack={onBack}
      catalogTitle={catalogTitle}
      catalogSectionTitle={catalogSectionTitle}
      catalogSearchPlaceholder={catalogSearchPlaceholder}
      catalogSectionCount={catalogSectionCount}
      hasMoreFamilies={hasMoreFamilies}
      isLoadingMoreFamilies={isLoadingMoreFamilies}
      catalogFilterMenuOptions={catalogFilterMenuOptions}
      effectiveCatalogFilter={effectiveCatalogFilter}
      onSelectCatalogFilter={setCatalogFilter}
      priceSort={priceSort}
      onSelectPriceSort={setPriceSort}
      activeCatalogFilter={activeCatalogFilter}
      activePriceSort={activePriceSort}
      showPriceSort={showPriceSort}
      catalogDisplayedByType={catalogDisplayedByType}
      familyLoading={familyLoading}
      isLoading={isLoading}
      error={error}
      displayed={displayed}
      pending={pending}
      joined={joined}
      owned={owned}
      onRefresh={onRefresh}
      onLoadMoreFamilies={onLoadMoreFamilies}
      onCreateFamily={onCreateFamily}
      expandedFamilyId={expandedFamilyId}
      onToggleFamilyExpand={handleToggleFamilyExpand}
      onOpenFamily={onOpenFamily}
      onOpenFamilyInCatalog={handleOpenFamilyInCatalog}
      onOpenOrganizerProfile={onOpenOrganizerProfile}
      onOpenGigabytes={onOpenGigabytes}
      onOpenAccounts={onOpenAccounts}
      onOpenProfile={onOpenProfile}
      onOpenMine={onOpenMine}
    />
  );
}
