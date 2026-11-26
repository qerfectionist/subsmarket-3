import { useEffect, useState } from "react";
import type { useAppNavigation } from "../hooks/useAppNavigation";
import type { useCreateFlow } from "../hooks/useCreateFlow";
import type { useAppQueries } from "../hooks/useAppQueries";
import type { useFamilyActionHandlers } from "../hooks/useFamilyActionHandlers";
import { AsyncContent } from "./AsyncContent";
import { CreateHome } from "./CreateHome";
import { CreateFamilyScreen } from "../screens/CreateFamilyScreen";
import { FamilyCreatedScreen } from "../screens/FamilyCreatedScreen";
import { AccountsScreen } from "../screens/AccountsScreen";
import { ActionsScreen } from "../screens/ActionsScreen";
import { FamilyDetailsScreen } from "../screens/FamilyDetailsScreen";
import { GigabytesScreen } from "../screens/GigabytesScreen";
import { MyFamiliesScreen } from "../screens/MyFamiliesScreen";
import { ProfileScreen } from "../screens/ProfileScreen";
import { SearchScreen } from "../screens/SearchScreen";
import { MasterFamilyCard } from "./cards-showcase/MasterFamilyCard";
import { showTelegramConfirm } from "../telegram";
import { HINT_LABEL_CREATION_LIMIT, readCreatedFamilyCount } from "../utils/savedPayout";
import type { AccountListing, MarketplaceListing } from "../types";

export interface AppRouterProps {
  nav: ReturnType<typeof useAppNavigation>;
  createFlow: ReturnType<typeof useCreateFlow>;
  queries: ReturnType<typeof useAppQueries>;
  handlers: ReturnType<typeof useFamilyActionHandlers>;
}

export function AppRouter({ nav, createFlow, queries, handlers }: AppRouterProps) {
  const [editingGigabytesListing, setEditingGigabytesListing] =
    useState<MarketplaceListing | null>(null);
  const [editingAccountListing, setEditingAccountListing] =
    useState<AccountListing | null>(null);
  const [focusedMyListing, setFocusedMyListing] = useState<{
    scope: "gigabytes" | "accounts";
    id: string;
    nonce: number;
  } | null>(null);
  const [isFamilyClosing, setIsFamilyClosing] = useState(false);
  const {
    tab,
    setTab,
    familyType,
    marketResetToken,
    selectedFamilyId,
    setSelectedFamilyId,
    familyBackTab,
    setFamilyBackTab,
    myProductScope,
    setMyProductScope,
    accountEntryId,
    setAccountEntryId,
    accountsBackTab,
    setAccountsBackTab,
    accountsEntryMode,
    setAccountsEntryMode,
    gigabytesEntryId,
    setGigabytesEntryId,
    gigabytesBackTab,
    setGigabytesBackTab,
    gigabytesEntryMode,
    setGigabytesEntryMode,
    actionsTab,
    setActionsTab,
    setCreateBackTab,
    createdFamilyId,
    profileTarget,
    profileBackTab,
    openFamily,
    openMyProfile,
    openPublicProfile,
    openFamilyByInviteCode
  } = nav;

  const {
    createScope,
    setCreateScope,
    createFamilyStep,
    setCreateFamilyStep,
    createWizard,
    setCreateWizard,
    resumeProgress,
    createEntry,
    createPreset,
    createRepeat,
    createForm,
    setCreateForm,
    familyDrafts,
    removeFamilyDraft,
    selectedService,
    changeFamilyType,
    leaveCreateForm,
    startFreshFamily,
    resumeFamilyDraft,
    switchCreateCategory,
    createFromPopular,
    createListingFromPopular,
    openPublishedListing,
    repeatFamily,
    pickCreateService,
    handleCreateFamily,
    setCreateFromMenu
  } = createFlow;

  const {
    user,
    servicesQuery,
    services,
    familiesQuery,
    typedFamilies,
    subscriptionFamiliesQuery,
    subscriptionFamilies,
    tariffFamiliesQuery,
    tariffFamilies,
    marketplaceListingsQuery,
    marketplaceListings,
    accountListingsQuery,
    accountListings,
    myFamiliesQuery,
    myFamilies,
    myRequestsQuery,
    myRequests,
    marketplaceActionSummaryQuery,
    familyViewQuery,
    selectedFamilyView,
    selectedFamilyAudit,
    selectedFamilyInvite,
    counts: {
      familyPendingActionsCount,
      marketplacePendingActionsCount,
      marketplaceSalesActionCount,
      marketplacePurchaseActionCount,
      accountSalesActionCount,
      accountPurchaseActionCount
    }
  } = queries;

  const {
    busy,
    ownerDetails,
    requisites,
    setRequisites,
    runMutation,
    loadOwnerDetails,
    familyActionHandlers,
    mutations: {
      createRequestMutation,
      reportAccessIssueMutation,
      createInviteMutation,
      rotateInviteMutation,
      disableInviteMutation,
      updateVisibilityMutation,
      confirmAvailabilityMutation,
      confirmAccessMutation,
      getRequisiteMutation,
      reportPaymentMutation,
      cancelReportMutation
    }
  } = handlers;

  const service = selectedService();

  useEffect(() => {
    if (tab !== "mine") {
      setFocusedMyListing(null);
    }
    if (tab !== "family") {
      setIsFamilyClosing(false);
    }
  }, [tab]);

  const isFamilyOverlay = tab === "family";
  const isUnderlayPushed = isFamilyOverlay && !isFamilyClosing;
  const showMarketBase =
    tab === "home" ||
    tab === "search" ||
    (isFamilyOverlay && (familyBackTab === "home" || familyBackTab === "search"));
  const showMineBase =
    tab === "mine" || (isFamilyOverlay && familyBackTab === "mine");
  const showRequestsBase =
    tab === "requests" || (isFamilyOverlay && familyBackTab === "requests");
  const showProfileBase =
    (tab === "profile" || (isFamilyOverlay && familyBackTab === "profile")) &&
    Boolean(profileTarget);
  const marketView =
    isFamilyOverlay && familyBackTab === "search"
      ? "family-catalog"
      : tab === "search"
        ? "family-catalog"
        : "market";

  function openOwnListingInMine(scope: "gigabytes" | "accounts", id: string) {
    setEditingGigabytesListing(null);
    setEditingAccountListing(null);
    setMyProductScope(scope);
    setFocusedMyListing({ scope, id, nonce: Date.now() });
    setTab("mine");
  }

  return (
    <>
      {showMarketBase && (
        <div
          className={`nav-push-underlay nav-push-underlay--market${isUnderlayPushed ? " is-pushed" : ""}`}
          aria-hidden={isUnderlayPushed || undefined}
          inert={isUnderlayPushed || undefined}
        >
          <SearchScreen
            view={marketView}
          userName={user?.username ?? "unknown"}
          firstName={user?.first_name}
          familyType={familyType}
          filteredFamilies={typedFamilies}
          subscriptionFamilies={subscriptionFamilies}
          tariffFamilies={tariffFamilies}
          familyLoading={{
            subscription: subscriptionFamiliesQuery.isLoading,
            tariff: tariffFamiliesQuery.isLoading
          }}
          marketplaceListings={marketplaceListings}
          accountListings={accountListings}
          myFamilies={myFamilies}
          myRequests={myRequests}
          isLoading={
            tab === "home"
              ? [subscriptionFamiliesQuery, tariffFamiliesQuery, marketplaceListingsQuery, accountListingsQuery].some(
                  (query) => query.isLoading
                )
              : familiesQuery.isLoading
          }
          error={
            (tab === "home"
              ? [subscriptionFamiliesQuery, tariffFamiliesQuery, marketplaceListingsQuery, accountListingsQuery].find(
                  (query) => query.isError
                )
              : familiesQuery.isError
                ? familiesQuery
                : undefined
            )?.error
              ? "Проверьте соединение и попробуйте ещё раз."
              : undefined
          }
          hasMoreFamilies={Boolean(familiesQuery.hasNextPage)}
          isLoadingMoreFamilies={familiesQuery.isFetchingNextPage}
          onOpenFamilyCatalog={(nextType) => {
            changeFamilyType(nextType);
            setTab("search");
          }}
          onBack={() => setTab("home")}
          onRefresh={() => {
            if (tab === "home") {
              void subscriptionFamiliesQuery.refetch();
              void tariffFamiliesQuery.refetch();
              void marketplaceListingsQuery.refetch();
              void accountListingsQuery.refetch();
            } else void familiesQuery.refetch();
          }}
          onLoadMoreFamilies={() => void familiesQuery.fetchNextPage()}
          pendingActionsCount={familyPendingActionsCount + marketplacePendingActionsCount}
          marketplaceSalesActionCount={marketplaceSalesActionCount}
          marketplacePurchaseActionCount={marketplacePurchaseActionCount}
          accountSalesActionCount={accountSalesActionCount}
          accountPurchaseActionCount={accountPurchaseActionCount}
          onOpenProfile={() => openMyProfile(tab)}
          onOpenMine={() => setTab("mine")}
          onOpenActions={(targetTab) => {
            if (targetTab) {
              setActionsTab(targetTab);
            }
            setTab("requests");
          }}
          onOpenGigabytes={(id) => {
            if (id && marketplaceListings.some((item) => item.id === id && item.is_owner)) {
              openOwnListingInMine("gigabytes", id);
              return;
            }
            setEditingGigabytesListing(null);
            setGigabytesEntryId(id ?? null);
            setGigabytesBackTab("home");
            setGigabytesEntryMode("catalog");
            setTab("gigabytes");
          }}
          onOpenAccounts={(id) => {
            if (id && accountListings.some((item) => item.id === id && item.is_owner)) {
              openOwnListingInMine("accounts", id);
              return;
            }
            setEditingAccountListing(null);
            setAccountEntryId(id ?? null);
            setAccountsBackTab("home");
            setAccountsEntryMode("catalog");
            setTab("accounts");
          }}
          onOpenFamily={(familyId) => openFamily(familyId, tab)}
          onOpenOrganizerProfile={(publicName) =>
            openPublicProfile(publicName, tab === "search" ? "search" : "home")
          }
          onOpenInvite={(code) => void openFamilyByInviteCode(code)}
          onCreateFamily={(nextType) => {
            setCreateScope("families");
            setCreateFamilyStep("service");
            startFreshFamily();
            setCreateFromMenu(false);
            changeFamilyType(nextType);
            setCreateBackTab("home");
            setTab("create");
          }}
          resetToken={marketResetToken}
          />
        </div>
      )}

      {tab === "create" && createScope === "home" && (
        <AsyncContent query={servicesQuery}>
          <CreateHome
            services={services}
            myFamilies={myFamilies}
            drafts={familyDrafts}
            onResumeDraft={resumeFamilyDraft}
            onDiscardDraft={removeFamilyDraft}
            onOpen={switchCreateCategory}
            onPickService={createFromPopular}
            onPickAccount={(slug) => createListingFromPopular("accounts", slug)}
            onPickOperator={(slug) => createListingFromPopular("gigabytes", slug)}
            onRepeatFamily={repeatFamily}
            onRepeatAccount={(listing) => createListingFromPopular("accounts", listing.service.slug, listing)}
            onRepeatGigabytes={(listing) => createListingFromPopular("gigabytes", listing.operator.slug, listing)}
            onEditAccount={(listing) => {
              setEditingAccountListing(listing);
              setAccountEntryId(null);
              setAccountsBackTab("create");
              setAccountsEntryMode("create");
              setTab("accounts");
            }}
            onEditGigabytes={(listing) => {
              setEditingGigabytesListing(listing);
              setGigabytesEntryId(null);
              setGigabytesBackTab("create");
              setGigabytesEntryMode("create");
              setTab("gigabytes");
            }}
            onOpenInMine={(scope) => {
              setMyProductScope(scope);
              setTab("mine");
            }}
          />
        </AsyncContent>
      )}

      {tab === "create" && createScope === "families" && (
        <AsyncContent query={servicesQuery}>
          <CreateFamilyScreen
            key={`create-family-${createEntry}`}
            initialStep={createFamilyStep}
            initialPayoutProgress={resumeProgress}
            compactInfoHints={readCreatedFamilyCount(user?.id ?? null) >= HINT_LABEL_CREATION_LIMIT}
            onWizardChange={setCreateWizard}
            onBack={leaveCreateForm}
            services={services}
            service={service}
            familyType={familyType}
            createForm={createForm}
            busy={busy}
            onPickService={pickCreateService}
            owner={{ avatar_name: user?.first_name || "Вы", photo_url: user?.photo_url ?? null }}
            isTrustedOrganizer={Boolean(user?.is_trusted_organizer)}
            onChangeForm={setCreateForm}
            onSubmit={(event) => void handleCreateFamily(event)}
          />
        </AsyncContent>
      )}

      {tab === "create" && createScope === "accounts" && (
        <AccountsScreen
          key={`create-accounts-${createEntry}`}
          initialMode="create"
          owner={{ avatar_name: user?.first_name || "Вы", photo_url: user?.photo_url ?? null }}
          onBack={leaveCreateForm}
          embedded={{
            onPublished: () => openPublishedListing("accounts"),
            serviceSlug: createPreset,
            repeat: createRepeat && "service" in createRepeat ? createRepeat : null
          }}
        />
      )}

      {tab === "create" && createScope === "gigabytes" && (
        <GigabytesScreen
          key={`create-gigabytes-${createEntry}`}
          initialMode="create"
          owner={{ avatar_name: user?.first_name || "Вы", photo_url: user?.photo_url ?? null }}
          onBack={leaveCreateForm}
          embedded={{
            onPublished: () => openPublishedListing("gigabytes"),
            operatorSlug: createPreset,
            repeat: createRepeat && "operator" in createRepeat ? createRepeat : null
          }}
        />
      )}

      {tab === "created" && (() => {
        const createdItem = myFamilies.find((entry) => entry.family.id === createdFamilyId) ?? null;
        return (
          <FamilyCreatedScreen
            item={createdItem}
            busy={busy}
            requisite={createdItem ? requisites[createdItem.membership.id] ?? null : null}
            onUpdateVisibility={(familyId, isSearchVisible) =>
              void runMutation(
                isSearchVisible ? "visibility-visible" : "visibility-hidden",
                () => updateVisibilityMutation.mutateAsync({ familyId, isSearchVisible })
              )
            }
            onCreateInvite={(familyId) =>
              void runMutation("create-invite", () => createInviteMutation.mutateAsync(familyId))
            }
            onDisableInvite={(familyId) =>
              void runMutation(
                "disable-invite",
                () => disableInviteMutation.mutateAsync(familyId),
                () => showTelegramConfirm("Отключить приглашение? Новый код не будет работать.")
              )
            }
            onConfirmAvailability={(familyId) =>
              void runMutation("confirm-availability", () =>
                confirmAvailabilityMutation.mutateAsync(familyId)
              )
            }
            onUpdateDescription={familyActionHandlers.onUpdateDescription}
            onUpdatePrice={familyActionHandlers.onUpdatePrice}
            onUpdatePaymentDay={familyActionHandlers.onUpdatePaymentDay}
            onDone={() => setTab("mine")}
          />
        );
      })()}

      {showMineBase && (
        <div
          className={`nav-push-underlay nav-push-underlay--app${isUnderlayPushed ? " is-pushed" : ""}`}
          aria-hidden={isUnderlayPushed || undefined}
          inert={isUnderlayPushed || undefined}
        >
          <MyFamiliesScreen
            loadError={myFamiliesQuery.isError}
            onRetry={() => {
              void myFamiliesQuery.refetch();
            }}
            myProductScope={myProductScope}
            families={myFamilies}
            ownerDetails={ownerDetails}
            requisites={requisites}
            busy={busy}
            isLoading={myFamiliesQuery.isLoading}
            hasMoreFamilies={myFamiliesQuery.hasNextPage}
            isLoadingMoreFamilies={myFamiliesQuery.isFetchingNextPage}
            onLoadMoreFamilies={() => void myFamiliesQuery.fetchNextPage()}
            onOpenFamily={(familyId) => {
              setIsFamilyClosing(false);
              setSelectedFamilyId(familyId);
              setFamilyBackTab("mine");
              setTab("family");
            }}
          {...familyActionHandlers}
          onChangeProductScope={setMyProductScope}
          onOpenAccountListing={(listingId) => {
            setEditingAccountListing(null);
            setAccountEntryId(listingId);
            setAccountsBackTab("mine");
            setAccountsEntryMode("mine");
            setTab("accounts");
          }}
          onEditAccountListing={(listing) => {
            setEditingAccountListing(listing);
            setAccountEntryId(null);
            setAccountsBackTab("mine");
            setAccountsEntryMode("create");
            setTab("accounts");
          }}
          onRepeatAccountListing={(listing) =>
            createListingFromPopular("accounts", listing.service.slug, listing)
          }
          onCreateAccountListing={() => {
            setEditingAccountListing(null);
            setAccountEntryId(null);
            setAccountsBackTab("mine");
            setAccountsEntryMode("create");
            setTab("accounts");
          }}
          onOpenGigabytesListing={(listingId) => {
            setEditingGigabytesListing(null);
            setGigabytesEntryId(listingId);
            setGigabytesBackTab("mine");
            setGigabytesEntryMode("mine");
            setTab("gigabytes");
          }}
          onEditGigabytesListing={(listing) => {
            setEditingGigabytesListing(listing);
            setGigabytesEntryId(null);
            setGigabytesBackTab("mine");
            setGigabytesEntryMode("create");
            setTab("gigabytes");
          }}
          onRepeatGigabytesListing={(listing) =>
            createListingFromPopular("gigabytes", listing.operator.slug, listing)
          }
          onCreateGigabytesListing={() => {
            setEditingGigabytesListing(null);
            setGigabytesEntryId(null);
            setGigabytesBackTab("mine");
            setGigabytesEntryMode("create");
            setTab("gigabytes");
          }}
          onCreateFamily={() => {
            setCreateScope("families");
            setCreateFamilyStep("service");
            startFreshFamily();
            setCreateFromMenu(false);
            changeFamilyType("subscription");
            setCreateBackTab("mine");
            setTab("create");
          }}
          onOpenMarket={() => setTab("home")}
          focusedAccountListingId={
            focusedMyListing?.scope === "accounts" ? focusedMyListing.id : null
          }
          focusedGigabytesListingId={
            focusedMyListing?.scope === "gigabytes" ? focusedMyListing.id : null
          }
          focusedListingNonce={focusedMyListing?.nonce ?? 0}
          />
        </div>
      )}

      {showRequestsBase && (
        <div
          className={`nav-push-underlay nav-push-underlay--app${isUnderlayPushed ? " is-pushed" : ""}`}
          aria-hidden={isUnderlayPushed || undefined}
          inert={isUnderlayPushed || undefined}
        >
          <ActionsScreen
            loadError={myFamiliesQuery.isError || myRequestsQuery.isError || marketplaceActionSummaryQuery.isError}
            onRetry={() => {
              void myFamiliesQuery.refetch();
              void myRequestsQuery.refetch();
              void marketplaceActionSummaryQuery.refetch();
            }}
            initialActionsTab={actionsTab ?? undefined}
            families={myFamilies}
            ownerDetails={ownerDetails}
            requisites={requisites}
            requests={myRequests}
            busy={busy}
            isLoading={myFamiliesQuery.isLoading}
            requestsLoading={myRequestsQuery.isLoading}
            hasMoreRequests={myRequestsQuery.hasNextPage}
            isLoadingMoreRequests={myRequestsQuery.isFetchingNextPage}
            onLoadMoreRequests={() => void myRequestsQuery.fetchNextPage()}
            onOpenFamily={(familyId) => {
              setIsFamilyClosing(false);
              setSelectedFamilyId(familyId);
              setFamilyBackTab("requests");
              setTab("family");
            }}
            {...familyActionHandlers}
          />
        </div>
      )}

      {tab === "family" && (
        <div className={`family-nav-push-layer${isFamilyClosing ? " is-closing" : ""}`}>
          <FamilyDetailsScreen
            loadError={familyViewQuery.isError}
            view={selectedFamilyView}
            requisite={
              selectedFamilyView?.my_membership
                ? requisites[selectedFamilyView.my_membership.id] ?? null
                : null
            }
            auditLogs={selectedFamilyAudit}
            invite={selectedFamilyInvite}
            busy={busy}
            isLoading={familyViewQuery.isLoading}
            ownerDetails={selectedFamilyId ? ownerDetails[selectedFamilyId] ?? null : null}
            onClosingChange={setIsFamilyClosing}
            onBack={() => {
              setIsFamilyClosing(false);
              setSelectedFamilyId(null);
              setTab(familyBackTab);
            }}
          onRefresh={() => {
            void familyViewQuery.refetch();
            if (selectedFamilyId && selectedFamilyView?.my_membership?.role === "owner") {
              void loadOwnerDetails(selectedFamilyId);
            }
          }}
          onApproveRequest={
            selectedFamilyId
              ? (requestId: string) => {
                  void familyActionHandlers.onApproveRequest(selectedFamilyId, { id: requestId } as any);
                }
              : undefined
          }
          onRejectRequest={
            selectedFamilyId
              ? (requestId: string) => {
                  void familyActionHandlers.onRejectRequest(selectedFamilyId, { id: requestId } as any);
                }
              : undefined
          }
          onNavigateToActions={() => {
            setActionsTab("inbox");
            setTab("requests");
          }}
          onCreateRequest={(familyId, body) =>
            void runMutation("create-request", () =>
              createRequestMutation.mutateAsync({ familyId, body })
            ).then((outcome) =>
              outcome === "success" ? familyViewQuery.refetch() : undefined
            )
          }
          onReportAccessIssue={(memberId) =>
            void runMutation("report-access-issue", () =>
              reportAccessIssueMutation.mutateAsync(memberId)
            ).then((outcome) =>
              outcome === "success" ? familyViewQuery.refetch() : undefined
            )
          }
          onCreateInvite={(familyId) =>
            void runMutation("create-invite", () => createInviteMutation.mutateAsync(familyId))
          }
          onRotateInvite={(familyId) =>
            void runMutation("rotate-invite", () => rotateInviteMutation.mutateAsync(familyId))
          }
          onDisableInvite={(familyId) =>
            void runMutation(
              "disable-invite",
              () => disableInviteMutation.mutateAsync(familyId),
              () => showTelegramConfirm("Отключить приглашение? Новый код не будет работать.")
            )
          }
          onUpdateVisibility={(familyId, isSearchVisible) =>
            void runMutation(
              isSearchVisible ? "visibility-visible" : "visibility-hidden",
              () => updateVisibilityMutation.mutateAsync({ familyId, isSearchVisible })
            ).then((outcome) =>
              outcome === "success" ? familyViewQuery.refetch() : undefined
            )
          }
          onConfirmAvailability={(familyId) =>
            void runMutation("confirm-availability", () =>
              confirmAvailabilityMutation.mutateAsync(familyId)
            ).then((outcome) =>
              outcome === "success" ? familyViewQuery.refetch() : undefined
            )
          }
          onConfirmAccess={(memberId) =>
            void runMutation("confirm-access", async () => {
              const result = await confirmAccessMutation.mutateAsync(memberId);
              setRequisites((current) => ({
                ...current,
                [memberId]: result.payment_requisite
              }));
            }).then((outcome) =>
              outcome === "success" ? familyViewQuery.refetch() : undefined
            )
          }
          onGetRequisite={(memberId) =>
            void runMutation("get-requisite", async () => {
              const req = await getRequisiteMutation.mutateAsync(memberId);
              setRequisites((current) => ({
                ...current,
                [memberId]: req
              }));
            })
          }
          onReportPayment={(payment) =>
            runMutation("report-paid", () => reportPaymentMutation.mutateAsync(payment.id)).then(
              (outcome) => (outcome === "success" ? familyViewQuery.refetch() : undefined)
            )
          }
          onCancelPaymentReport={(payment) =>
            runMutation("cancel-report", () => cancelReportMutation.mutateAsync(payment.id)).then(
              (outcome) => (outcome === "success" ? familyViewQuery.refetch() : undefined)
            )
          }
          onLoadOwnerDetails={familyActionHandlers.onLoadOwnerDetails}
          onUpdateDescription={familyActionHandlers.onUpdateDescription}
          onUpdatePrice={familyActionHandlers.onUpdatePrice}
          onUpdatePaymentDay={familyActionHandlers.onUpdatePaymentDay}
          onCloseFamily={familyActionHandlers.onCloseFamily}
          onAccessProvided={familyActionHandlers.onAccessProvided}
          onRemindAccess={familyActionHandlers.onRemindAccess}
          onCancelBeforeAccess={familyActionHandlers.onCancelBeforeAccess}
          onRemoveMember={familyActionHandlers.onRemoveMember}
          onConfirmPayment={familyActionHandlers.onConfirmPayment}
          onNotReceived={familyActionHandlers.onNotReceived}
          onRecordPrepayment={familyActionHandlers.onRecordPrepayment}
          onAcknowledgeClosing={familyActionHandlers.onAcknowledgeClosing}
          onLeaveFamily={familyActionHandlers.onLeaveFamily}
          onCreatePrepayment={familyActionHandlers.onCreatePrepayment}
          onOpenProfile={(publicName) => openPublicProfile(publicName, "family")}
          />
        </div>
      )}

      {showProfileBase && profileTarget && (
        <div
          className={`nav-push-underlay nav-push-underlay--profile${isUnderlayPushed ? " is-pushed" : ""}`}
          aria-hidden={isUnderlayPushed || undefined}
          inert={isUnderlayPushed || undefined}
        >
          <ProfileScreen
            mode={profileTarget.mode}
            targetPublicName={profileTarget.mode === "public" ? profileTarget.publicName : null}
            currentUser={user ?? null}
            onBack={() => setTab(profileBackTab)}
            onOpenFamily={(familyId) => openFamily(familyId, "profile")}
            onOpenGigabytes={(id) => {
              if (marketplaceListings.some((item) => item.id === id && item.is_owner)) {
                openOwnListingInMine("gigabytes", id);
                return;
              }
              setEditingGigabytesListing(null);
              setGigabytesEntryId(id);
              setGigabytesBackTab("profile");
              setGigabytesEntryMode("catalog");
              setTab("gigabytes");
            }}
            onOpenAccount={(id) => {
              if (accountListings.some((item) => item.id === id && item.is_owner)) {
                openOwnListingInMine("accounts", id);
                return;
              }
              setEditingAccountListing(null);
              setAccountEntryId(id);
              setAccountsBackTab("profile");
              setAccountsEntryMode("catalog");
              setTab("accounts");
            }}
          />
        </div>
      )}

      {tab === "gigabytes" && (
        <GigabytesScreen
          initialListingId={gigabytesEntryId}
          initialEditListing={editingGigabytesListing}
          initialMode={gigabytesEntryMode}
          animateDetailEntrance={
            gigabytesEntryMode === "catalog" &&
            Boolean(gigabytesEntryId) &&
            (gigabytesBackTab === "home" || gigabytesBackTab === "search")
          }
          owner={{ avatar_name: user?.first_name || "Вы", photo_url: user?.photo_url ?? null }}
          onOpenOwnListing={(id) => openOwnListingInMine("gigabytes", id)}
          onOpenProfile={(publicName) => openPublicProfile(publicName, "gigabytes")}
          onBack={() => {
            setEditingGigabytesListing(null);
            setTab(gigabytesBackTab);
          }}
        />
      )}

      {tab === "accounts" && (
        <AccountsScreen
          initialListingId={accountEntryId}
          initialEditListing={editingAccountListing}
          initialMode={accountsEntryMode}
          animateDetailEntrance={
            accountsEntryMode === "catalog" &&
            Boolean(accountEntryId) &&
            (accountsBackTab === "home" || accountsBackTab === "search")
          }
          owner={{ avatar_name: user?.first_name || "Вы", photo_url: user?.photo_url ?? null }}
          onOpenOwnListing={(id) => openOwnListingInMine("accounts", id)}
          onOpenProfile={(publicName) => openPublicProfile(publicName, "accounts")}
          onBack={() => {
            setEditingAccountListing(null);
            setTab(accountsBackTab);
          }}
        />
      )}

      {tab === "cards-showcase" && (
        <MasterFamilyCard onBack={() => setTab("home")} />
      )}
    </>
  );
}
