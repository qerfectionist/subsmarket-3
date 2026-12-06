import { useEffect, useMemo, useRef, useState } from "react";
import { AsyncContent } from "../components/AsyncContent";
import { SystemSymbol } from "../components/SystemSymbol";
import { CREATE_TITLES, CreateShell } from "../components/CreateCategoryPicker";
import { useToast } from "../components/ui";
import { useTelegramBackButton } from "../hooks/useTelegramAppEffects";
import { formatError, normalizeText } from "../format";
import {
  useArchiveMarketplaceListing,
  useCreateMarketplaceListing,
  useCreateMarketplaceRequest,
  useMarketplaceListing,
  useMarketplaceListings,
  useMarketplaceOperators,
  useMarketplacePriceInsight,
  useMyMarketplaceListings,
  usePauseMarketplaceListing,
  useRenewMarketplaceListing,
  useResumeMarketplaceListing,
  useUpdateMarketplaceListing
} from "../hooks/useApi";
import { showTelegramConfirm, triggerTelegramImpact } from "../telegram";
import type {
  MarketplaceListing,
  MarketplaceListingCreate,
  MarketplaceSort
} from "../types";
import { defaultMaxGb } from "../components/marketplace/GigabytesListingForm";
import {
  GigabytesCatalogView,
  GigabytesListingDetails,
  GigabytesListingForm,
  GigabytesMyListingsView,
  ListingCreatedScreen
} from "../components/marketplace";

type ScreenMode = "catalog" | "detail" | "create" | "created" | "mine";

const emptyForm: MarketplaceListingCreate = {
  operator_slug: "tele2",
  sale_mode: "per_gb",
  price_per_gb_kzt: 150,
  bundle_price_kzt: null,
  max_gb: null,
  description: null
};

function screenTitle(mode: ScreenMode, isOwner?: boolean) {
  if (mode === "create") return "Продать гигабайты";
  if (mode === "mine") return "Мои объявления";
  if (mode === "detail" && isOwner) return "Мои гигабайты";
  return "Купить гигабайты";
}

export function GigabytesScreen({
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
  embedded?: { onPublished: () => void; operatorSlug?: string | null; repeat?: MarketplaceListing | null };
  initialMode?: "catalog" | "mine" | "create";
  initialListingId?: string | null;
  /** Reveal the Gigabytes catalog briefly before pushing the selected card on top. */
  animateDetailEntrance?: boolean;
  /** Open directly in edit mode for an existing listing (returns via onBack on save/back). */
  initialEditListing?: MarketplaceListing | null;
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
  const [operator, setOperator] = useState<string | null>(null);
  const [sort, setSort] = useState<MarketplaceSort | "all">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isDetailConditionsOpen, setIsDetailConditionsOpen] = useState(false);
  const [isScreenClosing, setIsScreenClosing] = useState(false);
  const staggeredEntryRef = useRef<string | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(initialEditListing?.id ?? null);
  const [editingInitialMaxGb, setEditingInitialMaxGb] = useState<number | null>(
    initialEditListing?.max_gb ?? null
  );
  const [createdListing, setCreatedListing] = useState<MarketplaceListing | null>(null);
  const [returnToCreatedAfterEdit, setReturnToCreatedAfterEdit] = useState(false);
  const [form, setForm] = useState<MarketplaceListingCreate>(() => {
    if (!initialEditListing) return emptyForm;
    const isBundle = initialEditListing.sale_mode === "bundle";
    return {
      operator_slug: initialEditListing.operator.slug,
      sale_mode: initialEditListing.sale_mode ?? "per_gb",
      price_per_gb_kzt: isBundle ? null : initialEditListing.price_per_gb_kzt,
      bundle_price_kzt: isBundle
        ? (initialEditListing.bundle_price_kzt ??
          initialEditListing.price_per_gb_kzt * (initialEditListing.max_gb ?? 1))
        : null,
      max_gb: initialEditListing.max_gb ?? defaultMaxGb(initialEditListing.operator),
      description: initialEditListing.description ?? null
    };
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const originMode: ScreenMode = initialListingId ? "catalog" : initialMode;

  const operatorsQuery = useMarketplaceOperators();
  const listingsQuery = useMarketplaceListings(operator, sort === "all" ? "recent" : sort);
  const myListingsQuery = useMyMarketplaceListings();
  const listingQuery = useMarketplaceListing(selectedId);
  const priceInsightQuery = useMarketplacePriceInsight(
    form.operator_slug,
    mode === "create"
  );
  const createListingMutation = useCreateMarketplaceListing();
  const updateListingMutation = useUpdateMarketplaceListing();
  const pauseListingMutation = usePauseMarketplaceListing();
  const resumeListingMutation = useResumeMarketplaceListing();
  const renewListingMutation = useRenewMarketplaceListing();
  const archiveListingMutation = useArchiveMarketplaceListing();
  const createRequestMutation = useCreateMarketplaceRequest();

  const operators = operatorsQuery.data ?? [];

  // A popular operator on «Создать» opens the form with it picked.
  const presetOperator = embedded?.operatorSlug ?? null;
  const [presetApplied, setPresetApplied] = useState(false);
  useEffect(() => {
    if (presetApplied || !presetOperator || operators.length === 0) return;
    const picked = operators.find((item) => item.slug === presetOperator);
    // From «Недавние»: the same price, limit and text as last time.
    const repeat = embedded?.repeat;
    if (picked) {
      setForm(
        repeat
          ? {
              operator_slug: picked.slug,
              sale_mode: repeat.sale_mode ?? "per_gb",
              price_per_gb_kzt: repeat.sale_mode === "bundle" ? null : repeat.price_per_gb_kzt,
              bundle_price_kzt: repeat.sale_mode === "bundle" ? repeat.bundle_price_kzt ?? null : null,
              max_gb: repeat.max_gb ?? defaultMaxGb(picked),
              description: repeat.description ?? null
            }
          : { ...emptyForm, operator_slug: picked.slug, max_gb: defaultMaxGb(picked) }
      );
    }
    setPresetApplied(true);
  }, [embedded?.repeat, presetApplied, presetOperator, operators]);
  const listings = listingsQuery.data ?? [];
  const catalogListings = useMemo(() => {
    const fetched = listingQuery.data;
    if (initialListingId && fetched && fetched.id === initialListingId && !listings.some((item) => item.id === fetched.id)) {
      return [fetched, ...listings];
    }
    return listings;
  }, [initialListingId, listingQuery.data, listings]);
  const myListings = myListingsQuery.data ?? [];
  const selectedListing = listingQuery.data ?? null;
  const activeOperator = useMemo(
    () => operators.find((item) => item.slug === form.operator_slug) ?? null,
    [form.operator_slug, operators]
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
    setEditingInitialMaxGb(null);
    const first = operators[0] ?? null;
    setForm({ ...emptyForm, operator_slug: first?.slug ?? "tele2", max_gb: defaultMaxGb(first) });
    setMode("create");
  }

  function startEdit(listing: MarketplaceListing) {
    const isBundle = listing.sale_mode === "bundle";
    setEditingId(listing.id);
    setEditingInitialMaxGb(listing.max_gb ?? null);
    setForm({
      operator_slug: listing.operator.slug,
      sale_mode: listing.sale_mode ?? "per_gb",
      price_per_gb_kzt: isBundle ? null : listing.price_per_gb_kzt,
      bundle_price_kzt: isBundle
        ? (listing.bundle_price_kzt ?? listing.price_per_gb_kzt * (listing.max_gb ?? 1))
        : null,
      max_gb: listing.max_gb ?? defaultMaxGb(listing.operator),
      description: listing.description ?? null
    });
    setMode("create");
  }

  async function submitListing(event: React.FormEvent) {
    event.preventDefault();
    const isBundle = form.sale_mode === "bundle";
    const resolvedMaxGb = form.max_gb ?? defaultMaxGb(activeOperator);
    const createPayload: MarketplaceListingCreate = isBundle
      ? {
          operator_slug: form.operator_slug,
          sale_mode: "bundle",
          bundle_price_kzt: form.bundle_price_kzt,
          max_gb: resolvedMaxGb,
          description: normalizeText(form.description)
        }
      : {
          operator_slug: form.operator_slug,
          sale_mode: "per_gb",
          price_per_gb_kzt: form.price_per_gb_kzt,
          max_gb: resolvedMaxGb,
          description: normalizeText(form.description)
        };
    await run(
      editingId ? "update-listing" : "create-listing",
      async () => {
        if (editingId) {
          const updatePayload = isBundle
            ? { bundle_price_kzt: form.bundle_price_kzt }
            : { price_per_gb_kzt: form.price_per_gb_kzt, max_gb: resolvedMaxGb };
          const updated = await updateListingMutation.mutateAsync({
            id: editingId,
            payload: updatePayload
          });
          if (returnToCreatedAfterEdit) {
            setCreatedListing(updated);
            setEditingId(null);
            setEditingInitialMaxGb(null);
            setReturnToCreatedAfterEdit(false);
            setMode("created");
          } else if (initialEditListing) {
            toast.success({ title: "Объявление обновлено" });
            onBack();
          } else if (originMode === "catalog") {
            toast.success({ title: "Объявление обновлено" });
            setEditingId(null);
            setEditingInitialMaxGb(null);
            setExpandedId(updated.id);
            setMode("catalog");
          } else {
            setSelectedId(updated.id);
            setEditingId(null);
            setEditingInitialMaxGb(null);
            setMode("detail");
          }
          return;
        }
        const created = await createListingMutation.mutateAsync(createPayload);
        setCreatedListing(created);
        setReturnToCreatedAfterEdit(false);
        setMode("created");
      }
    );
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
      setEditingInitialMaxGb(null);
      setMode("catalog");
      return;
    }
    if (mode === "create" && editingId && selectedId) {
      setEditingId(null);
      setMode("detail");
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
    setSelectedId(null);
    setEditingId(null);
    setError(null);
  }

  useTelegramBackButton(mode !== "created", goBack);
  useEffect(() => {
    setIsDetailConditionsOpen(false);
    document.querySelector(".app-shell")?.scrollTo({ top: 0, behavior: "auto" });
  }, [mode, selectedId]);

  const handleBuy = (id: string, amountGb: string) =>
    run(
      "create-request",
      () => createRequestMutation.mutateAsync({ listingId: id, amountGb }),
      "Заявка отправлена продавцу"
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
                : operatorsQuery
        }
      >
        {mode === "catalog" ? (
          <GigabytesCatalogView
            operators={operators}
            listings={catalogListings}
            searchTerm={searchTerm}
            onSearchTerm={setSearchTerm}
            operator={operator}
            sort={sort}
            loading={listingsQuery.isLoading}
            loadingMore={listingsQuery.isFetchingNextPage}
            hasMore={Boolean(listingsQuery.hasNextPage)}
            onOperator={setOperator}
            onSort={setSort}
            onListing={openListing}
            expandedId={expandedId}
            busy={busy}
            onBuy={handleBuy}
            onEdit={startEdit}
            onPause={async (id) => {
              await run(
                "pause-listing",
                () => pauseListingMutation.mutateAsync(id),
                "Объявление скрыто"
              );
              setExpandedId(null);
            }}
            onResume={(id) =>
              run(
                "resume-listing",
                () => resumeListingMutation.mutateAsync(id),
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
          <GigabytesListingDetails
            listing={selectedListing}
            loading={listingQuery.isLoading}
            busy={busy}
            onOpenProfile={onOpenProfile}
            conditionsOpen={isDetailConditionsOpen}
            onCloseConditions={() => setIsDetailConditionsOpen(false)}
            onBuy={handleBuy}
            onEdit={startEdit}
            onRenew={(id) =>
              run("renew-listing", () => renewListingMutation.mutateAsync(id), "Срок продлён на 7 дней")
            }
            onArchive={async (id) => {
              const confirmed = await showTelegramConfirm(
                "Убрать объявление окончательно? Неотвеченные заявки закроются."
              );
              if (!confirmed) return;
              await run(
                "archive-listing",
                () => archiveListingMutation.mutateAsync(id),
                "Объявление убрано"
              );
              setMode("mine");
            }}
          />
        ) : null}

        {mode === "create" || mode === "created" ? (
          <GigabytesListingForm
            form={form}
            operator={activeOperator}
            operators={operators}
            owner={owner}
            editing={Boolean(editingId)}
            initialMaxGb={editingInitialMaxGb}
            busy={busy !== null}
            priceInsight={priceInsightQuery.data ?? null}
            onChange={setForm}
            onSubmit={submitListing}
          />
        ) : null}

        {mode === "mine" ? (
          <GigabytesMyListingsView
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
          <CreateShell title={CREATE_TITLES.gigabytes} onBack={goBack}>
            {body}
          </CreateShell>
        </div>
        <div data-testid="gigabytes-screen">
          <ListingCreatedScreen
            kind="gigabytes"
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
    return (
      <CreateShell
        title={editingId ? "Редактировать" : CREATE_TITLES.gigabytes}
        onBack={goBack}
        testId="gigabytes-screen"
      >
        {body}
      </CreateShell>
    );
  }

  return (
    <div
      className={`gb-screen sm-market-screen ${mode === "catalog" ? "sm-market-screen-catalog" : "subs-screen-scroll"}`}
      data-testid="gigabytes-screen"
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
            <h1>Гигабайты</h1>
            <button
              type="button"
              className={`sm-market-catalog-info${isInfoOpen ? " is-active" : ""}`}
              aria-label="О сделках"
              aria-expanded={isInfoOpen}
              aria-controls="gigabytes-safety-disclosure"
              data-testid="gigabytes-safety-note"
              onClick={() => {
                triggerTelegramImpact("light");
                setIsInfoOpen((prev) => !prev);
              }}
            >
              <SystemSymbol name="info.circle" size={20} />
            </button>
          </header>
          <div
            id="gigabytes-safety-disclosure"
            className={`sm-market-info-disclosure${isInfoOpen ? " is-open" : ""}`}
            aria-hidden={!isInfoOpen}
            inert={!isInfoOpen}
          >
            <div className="sm-market-info-disclosure-content">
              <div className="sm-market-alert-disclosure" data-testid="gigabytes-safety-alert">
                <div className="sm-market-alert-content">
                  <p>
                    Передача происходит напрямую между номерами. SubsMarket не принимает оплату, не хранит реквизиты и не несёт ответственности за сделки.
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
          {mode === "detail" &&
          selectedListing &&
          (selectedListing.is_owner
            ? selectedListing.operator.conditions || selectedListing.operator.fee_note
            : selectedListing.operator.conditions ||
              ["activ", "tele2", "beeline"].includes(selectedListing.operator.slug)) ? (
            <button
              type="button"
              className={`settings-icon-btn gb-detail-conditions-btn${isDetailConditionsOpen ? " is-active" : ""}`}
              data-testid="gb-conditions-trigger"
              aria-label={
                selectedListing.is_owner
                  ? `Условия перевода ${selectedListing.operator.name}`
                  : `Условия получения ${selectedListing.operator.name}`
              }
              aria-expanded={isDetailConditionsOpen}
              aria-controls="gb-detail-conditions-disclosure"
              title={
                selectedListing.is_owner
                  ? `Условия перевода ${selectedListing.operator.name}`
                  : `Условия получения ${selectedListing.operator.name}`
              }
              onClick={() => {
                triggerTelegramImpact("light");
                setIsDetailConditionsOpen((prev) => !prev);
              }}
            >
              <SystemSymbol name="exclamationmark.circle" size={20} />
            </button>
          ) : (
            <span aria-hidden="true" />
          )}
        </header>
      )}

      {body}
    </div>
  );
}
