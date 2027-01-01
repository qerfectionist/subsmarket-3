import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { Button as AppButton } from "../components/ui";
import {
  CalendarFlowChip,
  CalendarNearestChip,
  MyAccountListingsSection,
  MyFamilyWorkspaceCard,
  MyGigabytesSection,
  MyProductScopePager,
  MyScreenContextAction,
  PaymentCalendar,
  myAccountStatusFilterOptions,
  myFamilyFilterOptions,
  myFamilyRoleFilterOptions,
  myProductScopeOrder,
  type CalendarFlowFilter,
  type MyAccountStatusFilter,
  type MyFamilyFilter,
  type MyFamilyRoleFilter,
  type MyProductScope
} from "../components/families";
import { ScrollToTopButton } from "../components/ScrollToTopButton";
import { HeaderFilterButton, type HeaderFilterGroup } from "../components/ScreenHeader";
import { SystemSymbol } from "../components/SystemSymbol";
import { EditorialEmptyState, EmptyState, Panel, ProductScopeSwitch } from "../components/layout";
import { SquareCardSkeletonGrid } from "../components/skeleton";
import {
  useMyAccountListings,
  useMyMarketplaceListings,
  useMyPendingRatings
} from "../hooks/useApi";
import { useFeedSnap } from "../hooks/useFeedSnap";
import { useEventIndicator } from "../hooks/useEventIndicator";
import type {
  AccountListing,
  FamilyMember,
  FamilyMemberRemovalReason,
  FamilyPayment,
  FamilyRequest,
  MarketplaceListing,
  MyFamily,
  OwnerFamilyDetails,
  PaymentRequisite
} from "../types";

export {
  myProductScopeOrder,
  type MyProductScope,
  type MyFamilyRoleFilter,
  myFamilyRoleFilterOptions,
  type MyFamilyFilter,
  myFamilyFilterOptions
};

export type MyFamiliesScreenProps = {
  myProductScope?: MyProductScope;
  families: MyFamily[];
  ownerDetails: Record<string, OwnerFamilyDetails>;
  requisites: Record<string, PaymentRequisite>;
  busy: string | null;
  isLoading?: boolean;
  loadError?: boolean;
  onRetry?: () => void;
  hasMoreFamilies?: boolean;
  isLoadingMoreFamilies?: boolean;
  onLoadMoreFamilies?: () => void;
  onOpenFamily: (familyId: string) => void;
  onLoadOwnerDetails: (familyId: string) => void;
  onUpdateDescription: (familyId: string, description: string | null) => void;
  onUpdatePrice: (familyId: string, totalPriceKzt: number) => void;
  onUpdatePaymentDay: (
    familyId: string,
    paymentDay: number,
    nextPaymentDate: string
  ) => void;
  onCloseFamily: (familyId: string, closesOn: string) => void;
  onConfirmAvailability: (familyId: string) => void;
  onConfirmAccess: (memberId: string) => void;
  onGetRequisite: (memberId: string) => void;
  onAcknowledgeClosing: (familyId: string) => void;
  onLeaveFamily: (memberId: string) => void;
  onReportPayment: (payment: FamilyPayment) => Promise<unknown>;
  onCancelPaymentReport: (payment: FamilyPayment) => Promise<unknown>;
  onApproveRequest: (familyId: string, request: FamilyRequest) => Promise<unknown>;
  onRejectRequest: (familyId: string, request: FamilyRequest) => Promise<unknown>;
  onAccessProvided: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onRemindAccess: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onCancelBeforeAccess: (familyId: string, member: FamilyMember) => Promise<unknown>;
  onRemoveMember: (
    familyId: string,
    member: FamilyMember,
    reason: FamilyMemberRemovalReason
  ) => Promise<unknown>;
  onConfirmPayment: (familyId: string, payment: FamilyPayment) => Promise<unknown>;
  onNotReceived: (familyId: string, payment: FamilyPayment) => Promise<unknown>;
  onChangeProductScope: (scope: MyProductScope) => void;
  onOpenAccountListing: (listingId: string) => void;
  onEditAccountListing?: (listing: AccountListing) => void;
  onRepeatAccountListing?: (listing: AccountListing) => void;
  onCreateAccountListing: () => void;
  onOpenGigabytesListing: (listingId: string) => void;
  onEditGigabytesListing?: (listing: MarketplaceListing) => void;
  onRepeatGigabytesListing?: (listing: MarketplaceListing) => void;
  onCreateGigabytesListing: () => void;
  onCreateFamily?: () => void;
  onOpenMarket?: () => void;
  focusedAccountListingId?: string | null;
  focusedGigabytesListingId?: string | null;
  focusedListingNonce?: number;
};

export function MyFamiliesScreen({
  myProductScope = "families",
  families,
  ownerDetails,
  requisites,
  busy,
  isLoading,
  loadError,
  onRetry,
  hasMoreFamilies,
  isLoadingMoreFamilies,
  onLoadMoreFamilies,
  onOpenFamily,
  onLoadOwnerDetails,
  onUpdateDescription,
  onUpdatePrice,
  onUpdatePaymentDay,
  onCloseFamily,
  onConfirmAvailability,
  onConfirmAccess,
  onGetRequisite,
  onAcknowledgeClosing,
  onLeaveFamily,
  onReportPayment,
  onCancelPaymentReport,
  onApproveRequest,
  onRejectRequest,
  onAccessProvided,
  onRemindAccess,
  onCancelBeforeAccess,
  onRemoveMember,
  onConfirmPayment,
  onNotReceived,
  onChangeProductScope,
  onOpenAccountListing,
  onEditAccountListing,
  onRepeatAccountListing,
  onCreateAccountListing,
  onOpenGigabytesListing,
  onEditGigabytesListing,
  onRepeatGigabytesListing,
  onCreateGigabytesListing,
  onCreateFamily,
  onOpenMarket,
  focusedAccountListingId = null,
  focusedGigabytesListingId = null,
  focusedListingNonce = 0
}: MyFamiliesScreenProps) {
  const [familyRoleFilter, setFamilyRoleFilter] = useState<MyFamilyRoleFilter>("all");
  const [familyFilter, setFamilyFilter] = useState<MyFamilyFilter>("all");
  const [accountStatus, setAccountStatus] = useState<MyAccountStatusFilter>("all");
  const [gigabytesStatus, setGigabytesStatus] = useState<MyAccountStatusFilter>("all");
  const [calendarFlow, setCalendarFlow] = useState<CalendarFlowFilter>("all");
  const [calendarJumpNonce, setCalendarJumpNonce] = useState(0);
  const [calendarSummary, setCalendarSummary] = useState({ eventCount: 0, isAwayFromNearest: false });
  const [searchTerm, setSearchTerm] = useState("");
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const scopeSwitchRef = useRef<HTMLDivElement | null>(null);
  const pendingRatingsQuery = useMyPendingRatings();
  const pendingFamilyRatings = useMemo(() => {
    const map = new Map<string, NonNullable<typeof pendingRatingsQuery.data>[number]>();
    for (const deal of pendingRatingsQuery.data ?? []) {
      if (deal.deal_kind === "family_member" && deal.family_id && !map.has(deal.family_id)) {
        map.set(deal.family_id, deal);
      }
    }
    return map;
  }, [pendingRatingsQuery.data]);

  function handleScopePositionChange(position: number, isDragging: boolean) {
    const switchElement = scopeSwitchRef.current;
    if (!switchElement) return;
    const clampedPosition = Math.min(Math.max(position, 0), myProductScopeOrder.length - 1);
    switchElement.style.setProperty("--scope-position", String(clampedPosition));
    if (isDragging) {
      switchElement.dataset.scopeDragging = "true";
    } else {
      delete switchElement.dataset.scopeDragging;
    }
  }

  const prevScopeRef = useRef(myProductScope);
  useEffect(() => {
    if (prevScopeRef.current !== myProductScope) {
      prevScopeRef.current = myProductScope;
      if (myProductScope !== "families") setIsCalendarOpen(false);
      setIsHistoryOpen(false);
      setIsArchiveOpen(false);
      setSearchTerm("");
    }
  }, [myProductScope]);

  useLayoutEffect(() => {
    handleScopePositionChange(myProductScopeOrder.indexOf(myProductScope), false);
  }, [myProductScope]);

  const searchedFamilies = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return families;
    return families.filter((item) => {
      const serviceName = item.family.service_name.toLowerCase();
      const planName = (item.family.plan_name ?? "").toLowerCase();
      const desc = (item.family.description ?? "").toLowerCase();
      return serviceName.includes(term) || planName.includes(term) || desc.includes(term);
    });
  }, [families, searchTerm]);

  const filteredFamilies = searchedFamilies.filter(
    (item) =>
      (familyRoleFilter === "all" || item.membership.role === familyRoleFilter) &&
      (familyFilter === "all" || item.family.family_type === familyFilter)
  );

  const calendarFamilies = useMemo(() => {
    if (calendarFlow === "expense") {
      return families.filter((item) => item.membership.role === "member");
    }
    if (calendarFlow === "income") {
      return families.filter((item) => item.membership.role === "owner");
    }
    return families;
  }, [calendarFlow, families]);

  const handleCalendarSummaryChange = useCallback(
    (summary: { eventCount: number; isAwayFromNearest: boolean }) => {
      setCalendarSummary((prev) =>
        prev.eventCount === summary.eventCount &&
        prev.isAwayFromNearest === summary.isAwayFromNearest
          ? prev
          : summary
      );
    },
    []
  );

  const myAccountListingsQuery = useMyAccountListings(true);
  const myAccountListings = myAccountListingsQuery.data ?? [];
  const searchedAccountListings = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return myAccountListings;
    return myAccountListings.filter((item) => {
      const title = item.title.toLowerCase();
      const serviceName = item.service.name.toLowerCase();
      const desc = (item.description ?? "").toLowerCase();
      return title.includes(term) || serviceName.includes(term) || desc.includes(term);
    });
  }, [myAccountListings, searchTerm]);

  const myGigabytesListingsQuery = useMyMarketplaceListings(true);
  const myGigabytesListings = myGigabytesListingsQuery.data ?? [];
  const searchedGigabytesListings = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return myGigabytesListings;
    return myGigabytesListings.filter((item) => {
      const operatorName = item.operator.name.toLowerCase();
      const desc = (item.description ?? "").toLowerCase();
      return operatorName.includes(term) || desc.includes(term);
    });
  }, [myGigabytesListings, searchTerm]);

  const familyPaymentDates = filteredFamilies
    .filter(
      (item) =>
        ["active", "full", "closing"].includes(item.family.status) &&
        Boolean(item.family.next_payment_date)
    )
    .map((item) => `${item.family.id}:${item.family.next_payment_date}`)
    .sort()
    .join(";");
  const calendarSig = familyPaymentDates.length > 0 ? familyPaymentDates : null;
  const accountsSig =
    myAccountListings.length > 0
      ? (myAccountListings[0].id || String(myAccountListings.length))
      : null;
  const gigabytesSig =
    myGigabytesListings.length > 0
      ? (myGigabytesListings[0].id || String(myGigabytesListings.length))
      : null;
  const archivedAccounts = myAccountListings.filter((item) => item.status === "archived");
  const archivedGigabytes = myGigabytesListings.filter((item) => item.status === "archived");
  const accountsArchiveSig =
    archivedAccounts.length > 0
      ? archivedAccounts.map((item) => item.id).sort().join(";")
      : null;
  const gigabytesArchiveSig =
    archivedGigabytes.length > 0
      ? archivedGigabytes.map((item) => item.id).sort().join(";")
      : null;

  const { hasUnread: hasUnreadCalendar, markSeen: markCalendarSeen } =
    useEventIndicator("subsmarket_calendar_seen", calendarSig);
  const { hasUnread: hasUnreadAccounts, markSeen: markAccountsSeen } =
    useEventIndicator("subsmarket_accounts_orders_seen", accountsSig);
  const { hasUnread: hasUnreadGigabytes, markSeen: markGigabytesSeen } =
    useEventIndicator("subsmarket_gigabytes_orders_seen", gigabytesSig);
  const { hasUnread: hasUnreadAccountArchive, markSeen: markAccountArchiveSeen } =
    useEventIndicator("subsmarket_accounts_archive_seen", accountsArchiveSig);
  const { hasUnread: hasUnreadGigabytesArchive, markSeen: markGigabytesArchiveSeen } =
    useEventIndicator("subsmarket_gigabytes_archive_seen", gigabytesArchiveSig);

  const showFilteredFamiliesEmptyState =
    families.length > 0 &&
    (familyRoleFilter !== "all" || familyFilter !== "all" || Boolean(searchTerm.trim())) &&
    filteredFamilies.length === 0;

  const showFamiliesEmptyState = filteredFamilies.length === 0;

  const familiesFeedSnap = useFeedSnap({
    enabled: myProductScope === "families",
    itemCount: filteredFamilies.length
  });

  const renderFamilySection = () => {
    if (isLoading && families.length === 0) {
      return (
        <div className="my-feed-scroll">
          <SquareCardSkeletonGrid
            count={4}
            label="Загружаем семьи"
            testId="family-list-skeleton"
          />
        </div>
      );
    }
    return (
      <div
        className="my-feed-scroll"
        ref={familiesFeedSnap.containerRef}
        {...familiesFeedSnap.scrollHandlers}
      >
        {showFilteredFamiliesEmptyState ? (
          <EmptyState
            className="my-family-empty-state"
            title="Ничего не найдено"
            icon={<SystemSymbol name="magnifyingglass" size={32} />}
          >
            <span>Попробуйте изменить поисковый запрос или фильтр роли.</span>
            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setFamilyRoleFilter("all");
                setFamilyFilter("all");
                setSearchTerm("");
              }}
            >
              <SystemSymbol name="xmark.circle" size={15} />
              <span>Сбросить фильтры</span>
            </AppButton>
          </EmptyState>
        ) : showFamiliesEmptyState ? (
          <EditorialEmptyState
            lead="Пока тут пусто."
            body="Создай семью или найди подписку дешевле."
            cueLabel={onCreateFamily ? "Приступить" : onOpenMarket ? "В Маркет" : undefined}
            cueAlign={onCreateFamily ? "create" : "market"}
            cueTestId={onCreateFamily ? "my-family-create-button" : undefined}
            onCueClick={onCreateFamily ?? onOpenMarket}
          />
        ) : (
          <>
            <div className="sm-market-family-list sm-catalog-square-grid">
              {filteredFamilies.map((item) => (
                <MyFamilyWorkspaceCard
                  key={item.membership.id}
                  item={item}
                  pendingRating={pendingFamilyRatings.get(item.family.id)}
                  onOpenFamily={onOpenFamily}
                />
              ))}
            </div>
            {hasMoreFamilies && onLoadMoreFamilies ? (
              <AppButton
                type="button"
                variant="secondary"
                fullWidth
                disabled={isLoadingMoreFamilies}
                onClick={onLoadMoreFamilies}
              >
                <SystemSymbol name="chevron.down" size={15} />
                <span>{isLoadingMoreFamilies ? "Загружаем семьи..." : "Показать ещё семьи"}</span>
              </AppButton>
            ) : null}
          </>
        )}
      </div>
    );
  };

  const listingStatusGroup = (
    value: MyAccountStatusFilter,
    setValue: (value: MyAccountStatusFilter) => void
  ): HeaderFilterGroup => ({
    label: "Статус",
    options: myAccountStatusFilterOptions,
    value,
    testIdPrefix: "my-status-option",
    onSelect: (next) => setValue(next as MyAccountStatusFilter)
  });
  const headerFilterGroups: HeaderFilterGroup[] =
    myProductScope === "accounts"
      ? [listingStatusGroup(accountStatus, setAccountStatus)]
      : myProductScope === "gigabytes"
        ? [listingStatusGroup(gigabytesStatus, setGigabytesStatus)]
        : [
            {
              label: "Тип",
              options: myFamilyFilterOptions,
              value: familyFilter,
              testIdPrefix: "my-family-filter-option",
              onSelect: (next) => setFamilyFilter(next as MyFamilyFilter)
            },
            {
              label: "Роль",
              options: myFamilyRoleFilterOptions,
              value: familyRoleFilter,
              testIdPrefix: "my-family-role-option",
              onSelect: (next) => setFamilyRoleFilter(next as MyFamilyRoleFilter)
            }
          ];
  // An open calendar, history or archive has its own controls.
  const showHeaderFilter =
    myProductScope === "families" ? !isCalendarOpen : !isHistoryOpen && !isArchiveOpen;
  const isListed = (status: string, filter: MyAccountStatusFilter) =>
    status !== "archived" && (filter === "all" || status === filter);
  const scopeCount =
    myProductScope === "accounts"
      ? myAccountListings.filter((item) => isListed(item.status, accountStatus)).length
      : myProductScope === "gigabytes"
        ? myGigabytesListings.filter((item) => isListed(item.status, gigabytesStatus)).length
        : filteredFamilies.length;

  const hasFocusedEntry = Boolean(focusedAccountListingId || focusedGigabytesListingId);

  return (
    <div
      className={`my-screen${hasFocusedEntry ? " my-screen--focused-entry" : ""}`}
      data-testid="my-screen"
    >
      {loadError && onRetry && (
        <div className="panel error-panel" data-testid="my-load-error">
          <p>Не удалось обновить список семей</p>
          <AppButton type="button" size="sm" onClick={onRetry}>
            <SystemSymbol name="repeat" size={15} />
            <span>Повторить</span>
          </AppButton>
        </div>
      )}

      <Panel
        title="Мои"
        action={
          <>
            {showHeaderFilter ? (
              <HeaderFilterButton groups={headerFilterGroups} testId="my-filter-button" />
            ) : null}
            <MyScreenContextAction
              scope={myProductScope}
              isCalendarOpen={isCalendarOpen}
              onToggleCalendar={() => {
                markCalendarSeen();
                setIsCalendarOpen((open) => !open);
              }}
              isHistoryOpen={isHistoryOpen}
              onToggleHistory={() => {
                setIsArchiveOpen(false);
                if (myProductScope === "accounts") markAccountsSeen();
                else markGigabytesSeen();
                setIsHistoryOpen((open) => !open);
              }}
              isArchiveOpen={isArchiveOpen}
              onToggleArchive={() => {
                setIsHistoryOpen(false);
                if (myProductScope === "accounts") markAccountArchiveSeen();
                else markGigabytesArchiveSeen();
                setIsArchiveOpen((open) => !open);
              }}
              hasEvents={
                myProductScope === "families"
                  ? hasUnreadCalendar
                  : myProductScope === "accounts"
                    ? hasUnreadAccounts
                    : hasUnreadGigabytes
              }
              hasUnreadArchive={
                myProductScope === "accounts"
                  ? hasUnreadAccountArchive
                  : hasUnreadGigabytesArchive
              }
            />
          </>
        }
      >
        <div className="my-screen-filters">
          <ProductScopeSwitch
            ref={scopeSwitchRef}
            value={myProductScope}
            familiesLabel="Семьи"
            count={scopeCount}
            imperativePosition
            onChange={onChangeProductScope}
          />
        </div>

        <MyProductScopePager
          value={myProductScope}
          onChange={onChangeProductScope}
          onDragPositionChange={handleScopePositionChange}
          renderPane={(scope) => {
            if (scope === "accounts") {
              return (
                <MyAccountListingsSection
                  listings={searchedAccountListings}
                  rawCount={myAccountListings.length}
                  searchTerm={searchTerm}
                  onResetSearch={() => setSearchTerm("")}
                  query={myAccountListingsQuery}
                  onOpenListing={onOpenAccountListing}
                  onEditListing={onEditAccountListing}
                  onRepeatListing={onRepeatAccountListing}
                  onCreateListing={onCreateAccountListing}
                  onOpenMarket={onOpenMarket}
                  isHistoryOpen={isHistoryOpen}
                  onCloseHistory={() => setIsHistoryOpen(false)}
                  isArchiveOpen={isArchiveOpen}
                  onCloseArchive={() => setIsArchiveOpen(false)}
                  focusedListingId={focusedAccountListingId}
                  focusedListingNonce={focusedListingNonce}
                  statusFilter={accountStatus}
                  setStatusFilter={setAccountStatus}
                />
              );
            }
            if (scope === "gigabytes") {
              return (
                <MyGigabytesSection
                  listings={searchedGigabytesListings}
                  rawCount={myGigabytesListings.length}
                  searchTerm={searchTerm}
                  onResetSearch={() => setSearchTerm("")}
                  listingsQuery={myGigabytesListingsQuery}
                  onOpenListing={onOpenGigabytesListing}
                  onEditListing={onEditGigabytesListing}
                  onRepeatListing={onRepeatGigabytesListing}
                  onCreateListing={onCreateGigabytesListing}
                  onOpenMarket={onOpenMarket}
                  isHistoryOpen={isHistoryOpen}
                  onCloseHistory={() => setIsHistoryOpen(false)}
                  isArchiveOpen={isArchiveOpen}
                  onCloseArchive={() => setIsArchiveOpen(false)}
                  focusedListingId={focusedGigabytesListingId}
                  focusedListingNonce={focusedListingNonce}
                  statusFilter={gigabytesStatus}
                  setStatusFilter={setGigabytesStatus}
                />
              );
            }
            return (
              <>
                {isCalendarOpen ? (
                  <div className="my-family-filter-row">
                    <div className="my-family-section-heading">
                      <h2 className="my-family-section-title">Платежи</h2>
                      <span className="my-family-section-count">{calendarSummary.eventCount}</span>
                    </div>
                    <div className="my-family-filter-chips-swap">
                      <CalendarFlowChip value={calendarFlow} onChange={setCalendarFlow} />
                      <CalendarNearestChip
                        isAwayFromNearest={calendarSummary.isAwayFromNearest}
                        onJumpNearest={() => setCalendarJumpNonce((n) => n + 1)}
                      />
                    </div>
                  </div>
                ) : null}
                <div
                  id="my-family-calendar"
                  className={`my-calendar-disclosure${isCalendarOpen ? " is-open" : ""}`}
                  aria-hidden={!isCalendarOpen}
                  inert={!isCalendarOpen}
                >
                  <div className="my-calendar-disclosure-content">
                    <PaymentCalendar
                      families={calendarFamilies}
                      isOpen={isCalendarOpen}
                      jumpToNearestNonce={calendarJumpNonce}
                      onSummaryChange={handleCalendarSummaryChange}
                    />
                  </div>
                </div>
                <div
                  className="my-feed-wrap"
                  onClickCapture={(event) => {
                    if (!isCalendarOpen) return;
                    event.preventDefault();
                    event.stopPropagation();
                    setIsCalendarOpen(false);
                  }}
                >
                  {renderFamilySection()}
                  {filteredFamilies.length > 0 && (
                    <ScrollToTopButton
                      containerRef={familiesFeedSnap.containerRef}
                      testId="my-families-scroll-to-top-btn"
                    />
                  )}
                </div>
              </>
            );
          }}
        />
      </Panel>
    </div>
  );
}
