import { useEffect, useMemo, useRef, useState } from "react";
import { AsyncContent } from "../components/AsyncContent";
import { SystemSymbol } from "../components/SystemSymbol";
import { CREATE_TITLES, CreateShell } from "../components/CreateCategoryPicker";
import { useToast } from "../components/ui";
import { useTelegramBackButton } from "../hooks/useTelegramAppEffects";
import { formatError } from "../format";
import {
  useAccountListing,
  useAccountListings,
  useAccountServices,
  useArchiveAccountListing,
  useCreateAccountListing,
  useCreateAccountRequest,
  useMyAccountListings,
  usePauseAccountListing,
  useRenewAccountListing,
  useResumeAccountListing,
  useUpdateAccountListing
} from "../hooks/useApi";
import { showTelegramConfirm, triggerTelegramImpact } from "../telegram";
import type {
  AccountListing,
  AccountListingCreate,
  MarketplaceSort
} from "../types";
import {
  AccountsCatalogView,
  AccountsListingDetails,
  AccountsListingForm,
  AccountsMyListingsView,
  ListingCreatedScreen,
  type AccountCategoryFilter
} from "../components/marketplace";
import type { AccountCreateStep } from "../components/marketplace/AccountsListingForm";
import { findPlan, selectionForService } from "../components/marketplace/accountPlans";

type ScreenMode = "catalog" | "detail" | "create" | "created" | "mine";

const EMPTY_FORM: AccountListingCreate = {
  service_slug: "",
  plan_code: "",
  period_months: 1,
  delivery: "own_account",
  price_kzt: 3990
};

const screenTitle = (mode: ScreenMode, isOwner?: boolean) =>
  ({
    catalog: "Объявления аккаунтов",
    detail: isOwner ? "Моё объявление" : "Объявление",
    create: "Объявление",
    created: "Объявление создано",
    mine: "Мои объявления"
  })[mode];

export function AccountsScreen({
  onBack,
  onClosingChange,
  onOpenProfile,
  embedded,
  initialMode = "catalog",
  initialListingId,
  animateDetailEntrance = false,
  initialEditListing = null,
  owner = { avatar_name: "Вы", photo_url: null }
}: {
  onBack: () => void;
  onClosingChange?: (closing: boolean) => void;
  /** Open public profile of the seller when buyer taps owner chip. */
  onOpenProfile?: (publicName: string) => void;
  /**
   * Set when the form is opened from «Создать»: its own title and a back arrow to the menu,
   * and after publishing the person is taken to the new listing in «Мои».
   */
  embedded?: { onPublished: () => void; serviceSlug?: string | null; repeat?: AccountListing | null };
  initialMode?: "catalog" | "mine" | "create";
  initialListingId?: string | null;
  /** Reveal the Accounts catalog briefly before expanding the selected card on top. */
  animateDetailEntrance?: boolean;
  /** Open directly in edit mode for an existing listing (returns via onBack on save/back). */
  initialEditListing?: AccountListing | null;
  /** Preview card author shown in Market card preview while creating/editing. */
  owner?: { avatar_name: string; photo_url?: string | null };
}) {
  const prefersReducedMotion = () =>
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const [mode, setMode] = useState<ScreenMode>(() => {
    if (initialEditListing) return "create";
    if (initialListingId) return "catalog";
    return initialMode;
  });
  const [selectedId, setSelectedId] = useState<string | null>(initialListingId ?? null);
  const [expandedId, setExpandedId] = useState<string | null>(() => {
    if (!initialListingId) return null;
    if (!animateDetailEntrance || prefersReducedMotion()) return initialListingId;
    return null;
  });
  const [category, setCategory] = useState<AccountCategoryFilter>("all");
  const [sort, setSort] = useState<MarketplaceSort | "all">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isScreenClosing, setIsScreenClosing] = useState(false);
  const staggeredEntryRef = useRef<string | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(initialEditListing?.id ?? null);
  const [editingLegacy, setEditingLegacy] = useState(
    Boolean(initialEditListing && !initialEditListing.plan_code)
  );
  const [createdListing, setCreatedListing] = useState<AccountListing | null>(null);
  const [returnToCreatedAfterEdit, setReturnToCreatedAfterEdit] = useState(false);
  const [createStep, setCreateStep] = useState<AccountCreateStep>(
    initialEditListing || embedded?.serviceSlug ? "terms" : "service"
  );
  const [form, setForm] = useState<AccountListingCreate>(() =>
    initialEditListing
      ? {
          ...EMPTY_FORM,
          service_slug: initialEditListing.service.slug,
          plan_code: initialEditListing.plan_code ?? "",
          period_months: initialEditListing.period_months ?? 1,
          delivery: initialEditListing.delivery ?? "own_account",
          price_kzt: initialEditListing.price_kzt
        }
      : EMPTY_FORM
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const originMode: ScreenMode = initialListingId ? "catalog" : initialMode;

  const servicesQuery = useAccountServices();
  const listingsQuery = useAccountListings(null, sort === "all" ? "recent" : sort);
  const myListingsQuery = useMyAccountListings();
  const listingQuery = useAccountListing(selectedId);
  const createListing = useCreateAccountListing();
  const updateListing = useUpdateAccountListing();
  const pauseListing = usePauseAccountListing();
  const resumeListing = useResumeAccountListing();
  const renewListing = useRenewAccountListing();
  const archiveListing = useArchiveAccountListing();
  const createRequest = useCreateAccountRequest();

  const services = servicesQuery.data ?? [];
  const listings = listingsQuery.data ?? [];
  const catalogListings = useMemo(() => {
    const fetched = listingQuery.data;
    if (
      initialListingId &&
      fetched &&
      fetched.id === initialListingId &&
      !listings.some((item) => item.id === fetched.id)
    ) {
      return [fetched, ...listings];
    }
    return listings;
  }, [initialListingId, listingQuery.data, listings]);
  const myListings = myListingsQuery.data ?? [];
  const selectedListing = listingQuery.data ?? null;

  // A popular account on «Создать» opens the form with its service picked.
  const presetSlug = embedded?.serviceSlug ?? null;
  const [presetApplied, setPresetApplied] = useState(false);
  useEffect(() => {
    if (presetApplied || !presetSlug || services.length === 0) return;
    const service = services.find((item) => item.slug === presetSlug);
    if (service) {
      const picked = selectionForService(EMPTY_FORM, service);
      // From «Недавние»: the same plan, period, delivery and price as last time.
      const repeat = embedded?.repeat;
      setForm(
        repeat
          ? {
              ...picked,
              plan_code: repeat.plan_code ?? picked.plan_code,
              period_months: repeat.period_months ?? picked.period_months,
              delivery: repeat.delivery ?? picked.delivery,
              price_kzt: repeat.price_kzt
            }
          : picked
      );
      setCreateStep("terms");
    }
    setPresetApplied(true);
  }, [embedded?.repeat, presetApplied, presetSlug, services]);

  const activeService = useMemo(
    () => services.find((item) => item.slug === form.service_slug),
    [form.service_slug, services]
  );

  async function run(label: string, action: () => Promise<unknown>, message?: string) {
    try {
      setBusy(label);
      setError(null);
      await action();
      if (message) toast.success({ title: message });
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  function openListing(id: string) {
    if (mode === "catalog") {
      // Tapping any blurred background card dismisses the open card without a double-card jump.
      if (expandedId !== null && expandedId !== id) {
        setExpandedId(null);
        setError(null);
        return;
      }
      setExpandedId((prev) => (prev === id ? null : id));
      setError(null);
      return;
    }
    setSelectedId(id);
    setMode("detail");
    setError(null);
  }

  function startCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setCreateStep("service");
    setMode("create");
  }

  function startEdit(listing: AccountListing) {
    setEditingId(listing.id);
    setEditingLegacy(!listing.plan_code);
    const service = services.find((item) => item.slug === listing.service.slug);
    const base: AccountListingCreate = { ...EMPTY_FORM, price_kzt: listing.price_kzt };
    // Listings made before the catalog have no plan: the seller picks one now.
    const known = service && findPlan(service, listing.plan_code) && listing.period_months && listing.delivery;
    setForm(
      known
        ? {
            ...base,
            service_slug: listing.service.slug,
            plan_code: listing.plan_code ?? "",
            period_months: listing.period_months ?? 1,
            delivery: listing.delivery ?? "own_account"
          }
        : service
          ? selectionForService(base, service)
          : { ...base, service_slug: listing.service.slug }
    );
    setCreateStep("terms");
    setMode("create");
  }

  async function submitListing(event: React.FormEvent) {
    event.preventDefault();
    const payload: AccountListingCreate = { ...form };
    await run(
      editingId ? "account-update" : "account-create",
      async () => {
        if (editingId) {
          const updated = await updateListing.mutateAsync({
            id: editingId,
            payload: editingLegacy
              ? {
                  plan_code: payload.plan_code,
                  period_months: payload.period_months,
                  delivery: payload.delivery,
                  price_kzt: payload.price_kzt
                }
              : { price_kzt: payload.price_kzt }
          });
          if (returnToCreatedAfterEdit) {
            setCreatedListing(updated);
            setEditingId(null);
            setEditingLegacy(false);
            setReturnToCreatedAfterEdit(false);
            setMode("created");
          } else if (initialEditListing) {
            toast.success({ title: "Объявление обновлено" });
            onBack();
          } else if (originMode === "catalog") {
            toast.success({ title: "Объявление обновлено" });
            setEditingId(null);
            setEditingLegacy(false);
            setExpandedId(updated.id);
            setMode("catalog");
          } else {
            setSelectedId(updated.id);
            setEditingId(null);
            setEditingLegacy(false);
            setMode("detail");
          }
        } else {
          const created = await createListing.mutateAsync(payload);
          setCreatedListing(created);
          setReturnToCreatedAfterEdit(false);
          setMode("created");
        }
      }
    );
  }

  function finishCreated() {
    setCreatedListing(null);
    setReturnToCreatedAfterEdit(false);
    setEditingId(null);
    if (embedded) embedded.onPublished();
    else setMode("mine");
  }

  function goBack() {
    if (isScreenClosing) return;
    if (mode === "created") {
      finishCreated();
      return;
    }
    if (mode === "create" && editingId && returnToCreatedAfterEdit) {
      setEditingId(null);
      setReturnToCreatedAfterEdit(false);
      setMode("created");
      return;
    }
    if (mode === "create" && initialEditListing) {
      onBack();
      return;
    }
    if (mode === "create" && editingId && originMode === "catalog") {
      setEditingId(null);
      setEditingLegacy(false);
      setMode("catalog");
      return;
    }
    if (mode === "create" && editingId && selectedId) {
      setEditingId(null);
      setMode("detail");
      return;
    }
    if (mode === "create" && !editingId && createStep === "terms") {
      setCreateStep("service");
      return;
    }
    if (mode === originMode) {
      if (!onClosingChange || prefersReducedMotion()) {
        onBack();
        return;
      }
      setIsScreenClosing(true);
      onClosingChange(true);
      transitionTimerRef.current = window.setTimeout(() => {
        onBack();
      }, 195);
      return;
    }
    setMode(originMode);
    setCreateStep("service");
    setSelectedId(null);
    setEditingId(null);
  }

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!animateDetailEntrance || !initialListingId) return;
    if (staggeredEntryRef.current === initialListingId) return;
    if (prefersReducedMotion()) {
      staggeredEntryRef.current = initialListingId;
      setExpandedId(initialListingId);
      return;
    }
    const expandTimer = window.setTimeout(() => {
      staggeredEntryRef.current = initialListingId;
      setExpandedId(initialListingId);
    }, 260);
    return () => window.clearTimeout(expandTimer);
  }, [animateDetailEntrance, initialListingId]);

  useTelegramBackButton(mode !== "created", goBack);
  useEffect(() => {
    document.querySelector(".app-shell")?.scrollTo({ top: 0, behavior: "auto" });
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [mode, selectedId, createStep]);

  const handleRequest = (id: string) =>
    run(
      "account-request",
      () => createRequest.mutateAsync(id),
      "Запрос отправлен продавцу"
    );

  const body = (
    <>
      {error ? <div className="inline-error" role="alert">{error}</div> : null}

      <AsyncContent
        query={
          mode === "catalog"
            ? listingsQuery
            : mode === "detail"
              ? listingQuery
              : mode === "mine"
                ? myListingsQuery
                : servicesQuery
        }
      >
        {mode === "catalog" ? (
          <AccountsCatalogView
            listings={catalogListings}
            searchTerm={searchTerm}
            onSearchTerm={setSearchTerm}
            category={category}
            sort={sort}
            loading={listingsQuery.isLoading}
            loadingMore={listingsQuery.isFetchingNextPage}
            hasMore={Boolean(listingsQuery.hasNextPage)}
            onCategory={setCategory}
            onSort={setSort}
            onListing={openListing}
            expandedId={expandedId}
            busy={busy}
            onRequest={handleRequest}
            onEdit={startEdit}
            onPause={async (id) => {
              await run(
                "account-pause",
                () => pauseListing.mutateAsync(id),
                "Объявление скрыто"
              );
              setExpandedId(null);
            }}
            onResume={(id) =>
              run(
                "account-resume",
                () => resumeListing.mutateAsync(id),
                "Объявление снова в каталоге"
              )
            }
            onOpenProfile={onOpenProfile}
            onLoadMore={() => listingsQuery.fetchNextPage()}
            onCreate={startCreate}
            onRefresh={() => void listingsQuery.refetch()}
          />
        ) : null}

        {mode === "detail" ? (
          <AccountsListingDetails
            listing={selectedListing}
            loading={listingQuery.isLoading}
            busy={busy}
            onOpenProfile={onOpenProfile}
            onRequest={handleRequest}
            onEdit={startEdit}
            onRenew={(id) =>
              run(
                "account-renew",
                () => renewListing.mutateAsync(id),
                "Срок продлён на 30 дней"
              )
            }
            onArchive={async (id) => {
              const confirmed = await showTelegramConfirm(
                "Убрать объявление окончательно? Неотвеченные заявки закроются."
              );
              if (!confirmed) return;
              await run(
                "account-archive",
                () => archiveListing.mutateAsync(id),
                "Объявление убрано"
              );
              setMode("mine");
            }}
          />
        ) : null}

        {mode === "create" || mode === "created" ? (
          <AccountsListingForm
            step={mode === "created" ? "terms" : createStep}
            form={form}
            services={services}
            activeService={activeService}
            owner={owner}
            editing={Boolean(editingId)}
            busy={busy !== null}
            inactive={mode === "created"}
            onStepChange={setCreateStep}
            onChange={setForm}
            onSubmit={submitListing}
          />
        ) : null}

        {mode === "mine" ? (
          <AccountsMyListingsView
            listings={myListings}
            loading={myListingsQuery.isLoading}
            loadingMore={myListingsQuery.isFetchingNextPage}
            hasMore={Boolean(myListingsQuery.hasNextPage)}
            onCreate={startCreate}
            onOpen={openListing}
            onLoadMore={() => myListingsQuery.fetchNextPage()}
          />
        ) : null}
      </AsyncContent>
    </>
  );

  if (mode === "created" && createdListing) {
    return (
      <>
        <div className="created-blurred-underlay" aria-hidden="true" inert>
          <CreateShell title="Цена и условия" onBack={goBack}>
            <div className="screen-body-inset">{body}</div>
          </CreateShell>
        </div>
        <div data-testid="accounts-screen">
          <ListingCreatedScreen
            kind="account"
            listing={createdListing}
            onEdit={() => {
              setReturnToCreatedAfterEdit(true);
              startEdit(createdListing);
            }}
            onDone={finishCreated}
          />
        </div>
      </>
    );
  }

  if (embedded || mode === "create") {
    const createTitle = editingId
      ? "Редактировать"
      : createStep === "service"
        ? "Какой сервис?"
        : "Цена и условия";
    return (
      <CreateShell
        title={mode === "create" ? createTitle : CREATE_TITLES.accounts}
        onBack={goBack}
        testId="accounts-screen"
      >
        {mode === "create" ? <div className="screen-body-inset">{body}</div> : body}
      </CreateShell>
    );
  }

  return (
    <div
      className={`gb-screen sm-market-screen ${mode === "catalog" ? "sm-market-screen-catalog" : "subs-screen-scroll"}`}
      data-testid="accounts-screen"
    >
      {mode === "catalog" ? (
        <>
          <header className="sm-market-catalog-header">
            <button
              type="button"
              className="gb-back sm-market-catalog-back"
              aria-label="Назад"
              data-testid="catalog-back-btn"
              onClick={() => {
                triggerTelegramImpact("light");
                goBack();
              }}
            >
              <SystemSymbol name="chevron.backward" size={20} />
            </button>
            <h1>Аккаунты</h1>
            <button
              type="button"
              className={`sm-market-catalog-info${isInfoOpen ? " is-active" : ""}`}
              aria-label="О сделках"
              aria-expanded={isInfoOpen}
              aria-controls="accounts-safety-disclosure"
              data-testid="accounts-safety-note"
              onClick={() => {
                triggerTelegramImpact("light");
                setIsInfoOpen((prev) => !prev);
              }}
            >
              <SystemSymbol name="info.circle" size={20} />
            </button>
          </header>
          <div
            id="accounts-safety-disclosure"
            className={`sm-market-info-disclosure${isInfoOpen ? " is-open" : ""}`}
            aria-hidden={!isInfoOpen}
            inert={!isInfoOpen}
          >
            <div className="sm-market-info-disclosure-content">
              <div className="sm-market-alert-disclosure" data-testid="accounts-safety-alert">
                <div className="sm-market-alert-content">
                  <p>
                    Сделка и передача доступа происходят напрямую. SubsMarket не принимает оплату, не хранит пароли и не несёт ответственности за сделки.
                  </p>
                </div>
                <button
                  type="button"
                  className="sm-market-alert-close"
                  aria-label="Закрыть памятку"
                  onClick={() => {
                    triggerTelegramImpact("light");
                    setIsInfoOpen(false);
                  }}
                >
                  <SystemSymbol name="xmark" size={14} />
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <header className="gb-header">
          <button type="button" className="gb-back" aria-label="Назад" onClick={goBack}>
            <SystemSymbol name="chevron.backward" size={20} />
          </button>
          <div className="gb-header-title-wrap">
            <h1>{screenTitle(mode, selectedListing?.is_owner)}</h1>
          </div>
          <span aria-hidden="true" />
        </header>
      )}

      {body}
    </div>
  );
}
