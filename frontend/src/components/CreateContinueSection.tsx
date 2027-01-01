import { useState } from "react";
import { ServiceLogo } from "./branding";
import { ListingAuthor } from "./ListingAuthor";
import { ScrollToTopButton } from "./ScrollToTopButton";
import { SystemSymbol } from "./SystemSymbol";
import { useToast } from "./ui";
import { calculatePreviewShare, formatKzt } from "./families/createFamilyForm";
import { formatError } from "../format";
import {
  useArchiveAccountListing,
  useArchiveMarketplaceListing,
  useRenewAccountListing,
  useRenewMarketplaceListing
} from "../hooks/useApi";
import { useFeedSnap } from "../hooks/useFeedSnap";
import type { CreateFamilyDraft } from "../hooks/useCreateFamilyDraft";
import { showTelegramConfirm, triggerTelegramImpact, triggerTelegramSelection } from "../telegram";
import type { AccountListing, FamilyService, MarketplaceListing, PublicOwner } from "../types";

type ContinueFilter = "all" | "expired" | "draft";

const CONTINUE_FILTERS: { value: ContinueFilter; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "draft", label: "Черновики" },
  { value: "expired", label: "Срок истёк" }
];

type ContinueCardItem = {
  key: string;
  category: Exclude<ContinueFilter, "all">;
  title: string;
  subtitle: string;
  price?: number | null;
  unit?: string;
  logoSlug: string;
  logoName: string;
  tariffLogo: boolean;
  owner?: Pick<PublicOwner, "avatar_name"> & { photo_url?: string | null };
  footerLeftText?: string;
  footerRightText: string;
  ctaLabel: string;
  ctaIcon?: "repeat" | "pencil";
  busy?: boolean;
  testId: string;
  onAction: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
};

const DRAFT_STEP_NUMBER: Record<CreateFamilyDraft["step"], number> = {
  service: 1,
  terms: 2,
  payout: 3
};

function cleanAccountTitle(title: string) {
  return title.replace(/,\s*(?:на аккаунт покупателя|на действующий аккаунт|готовый аккаунт)$/i, "").trim();
}

/**
 * Unfinished work on «Создать»: only abandoned family drafts and expired listings
 * hidden from the market. Active and archived items stay in «Мои» / «Повторить».
 */
export function CreateContinueSection({
  drafts,
  services,
  accountListings,
  gigabyteListings,
  onResumeDraft,
  onDiscardDraft,
  onEditAccount,
  onEditGigabytes
}: {
  drafts: CreateFamilyDraft[];
  services: FamilyService[];
  accountListings: AccountListing[];
  gigabyteListings: MarketplaceListing[];
  onResumeDraft?: (draft: CreateFamilyDraft) => void;
  onDiscardDraft?: (draft: CreateFamilyDraft) => void;
  onEditAccount?: (listing: AccountListing) => void;
  onEditGigabytes?: (listing: MarketplaceListing) => void;
}) {
  const { toast } = useToast();
  const renewAccount = useRenewAccountListing();
  const renewGigabytes = useRenewMarketplaceListing();
  const archiveAccount = useArchiveAccountListing();
  const archiveGigabytes = useArchiveMarketplaceListing();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<ContinueFilter>("all");

  async function handleRenew(scope: "accounts" | "gigabytes", id: string) {
    const key = `renew-${scope}-${id}`;
    if (busyKey) return;
    try {
      setBusyKey(key);
      if (scope === "accounts") {
        await renewAccount.mutateAsync(id);
        toast.success({ title: "Срок продлён на 30 дней" });
      } else {
        await renewGigabytes.mutateAsync(id);
        toast.success({ title: "Срок продлён на 7 дней" });
      }
    } catch (err) {
      toast.error({ title: formatError(err) });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleArchive(scope: "accounts" | "gigabytes", id: string) {
    const key = `renew-${scope}-${id}`;
    if (busyKey) return;
    const confirmed = await showTelegramConfirm(
      "Убрать объявление окончательно? Неотвеченные заявки закроются."
    );
    if (!confirmed) return;
    try {
      setBusyKey(key);
      if (scope === "accounts") {
        await archiveAccount.mutateAsync(id);
      } else {
        await archiveGigabytes.mutateAsync(id);
      }
      toast.success({ title: "Объявление убрано" });
    } catch (err) {
      toast.error({ title: formatError(err) });
    } finally {
      setBusyKey(null);
    }
  }

  const allItems: ContinueCardItem[] = [];

  if (onResumeDraft) {
    for (const draft of drafts) {
      const service = services.find((item) => item.id === draft.form.service_id);
      if (!service) continue;
      const share = calculatePreviewShare(draft.form.total_price_kzt, draft.form.max_members);
      allItems.push({
        key: `draft-${draft.id}`,
        category: "draft",
        title: service.name,
        subtitle: draft.familyType === "tariff" ? "Семейный тариф" : "Семейная подписка",
        price: share > 0 ? share : null,
        unit: share > 0 ? "в месяц" : undefined,
        logoSlug: service.slug,
        logoName: service.name,
        tariffLogo: draft.familyType === "tariff",
        footerLeftText: "Черновик",
        footerRightText: `Шаг ${DRAFT_STEP_NUMBER[draft.step]} из 3`,
        ctaLabel: "Продолжить",
        ctaIcon: "pencil",
        testId: `create-continue-draft-${draft.id}`,
        onAction: () => onResumeDraft(draft),
        onDelete: onDiscardDraft ? () => onDiscardDraft(draft) : undefined,
        deleteLabel: "Удалить черновик"
      });
    }
  }

  for (const listing of gigabyteListings) {
    if (!listing.is_owner || listing.status !== "expired" || !listing.can_renew) continue;
    const isBundle = listing.sale_mode === "bundle" && Boolean(listing.bundle_price_kzt);
    const key = `renew-gigabytes-${listing.id}`;
    allItems.push({
      key,
      category: "expired",
      title: listing.operator.name,
      subtitle: isBundle
        ? listing.max_gb ? `${listing.max_gb} ГБ` : "Гигабайты"
        : listing.max_gb ? `до ${listing.max_gb} ГБ` : "Гигабайты",
      price: isBundle ? listing.bundle_price_kzt! : listing.price_per_gb_kzt,
      unit: isBundle ? "за пакет" : "за 1 ГБ",
      logoSlug: `${listing.operator.slug}-family-tariff`,
      logoName: listing.operator.name,
      tariffLogo: true,
      owner: listing.owner,
      footerRightText: "Срок истёк",
      ctaLabel: "Продлить на 7 дней",
      ctaIcon: "repeat",
      busy: busyKey === key,
      testId: `create-continue-renew-gb-${listing.id}`,
      onAction: () => void handleRenew("gigabytes", listing.id),
      onEdit: onEditGigabytes ? () => onEditGigabytes(listing) : undefined,
      onDelete: () => void handleArchive("gigabytes", listing.id),
      deleteLabel: "Убрать объявление"
    });
  }

  for (const listing of accountListings) {
    if (!listing.is_owner || listing.status !== "expired" || !listing.can_renew) continue;
    const key = `renew-accounts-${listing.id}`;
    allItems.push({
      key,
      category: "expired",
      title: cleanAccountTitle(listing.title),
      subtitle:
        listing.delivery === "own_account"
          ? "На действующий аккаунт"
          : listing.delivery === "ready_account"
            ? "Готовый аккаунт"
            : "Аккаунт",
      price: listing.price_kzt,
      logoSlug: listing.service.slug,
      logoName: listing.service.name,
      tariffLogo: false,
      owner: listing.owner,
      footerRightText: "Срок истёк",
      ctaLabel: "Продлить на 30 дней",
      ctaIcon: "repeat",
      busy: busyKey === key,
      testId: `create-continue-renew-account-${listing.id}`,
      onAction: () => void handleRenew("accounts", listing.id),
      onEdit: onEditAccount ? () => onEditAccount(listing) : undefined,
      onDelete: () => void handleArchive("accounts", listing.id),
      deleteLabel: "Убрать объявление"
    });
  }

  const countOf = (value: ContinueFilter) =>
    value === "all" ? allItems.length : allItems.filter((item) => item.category === value).length;
  const activeFilter = countOf(filter) > 0 ? filter : "all";
  const availableFilters = CONTINUE_FILTERS.filter(
    (option) => option.value === "all" || countOf(option.value) > 0
  );
  const activeIndex = availableFilters.findIndex((option) => option.value === activeFilter);
  const nextFilter = availableFilters[(activeIndex + 1) % availableFilters.length]?.value ?? "all";
  const activeLabel = CONTINUE_FILTERS.find((option) => option.value === activeFilter)?.label ?? "Все";
  const shown =
    activeFilter === "all" ? allItems : allItems.filter((item) => item.category === activeFilter);

  const feedSnap = useFeedSnap({
    enabled: shown.length > 0,
    itemCount: shown.length,
    cardSelector: ".create-continue-card",
    tailCardTarget: "third"
  });

  if (allItems.length === 0) {
    return (
      <section className="create-continue create-continue--empty" aria-labelledby="create-drafts-empty-title" data-testid="create-continue-empty">
        <div className="sm-market-section-heading">
          <div className="sm-market-section-heading-copy">
            <h2 id="create-drafts-empty-title">Черновики</h2>
            <span className="sm-market-section-count">0</span>
          </div>
        </div>
        <div className="create-continue-empty-row" role="status">
          <span className="create-continue-empty-icon" aria-hidden="true">
            <SystemSymbol name="pencil" size={18} />
          </span>
          <div className="create-continue-empty-copy">
            <strong>Пока пусто</strong>
            <span>Недоделанные формы появятся здесь</span>
          </div>
        </div>
      </section>
    );
  }

  const hasDrafts = countOf("draft") > 0;
  const hasExpired = countOf("expired") > 0;
  const heading =
    hasDrafts && hasExpired ? "Ждут завершения" : hasDrafts ? "Черновики" : "Срок истёк";

  return (
    <section className="create-continue" aria-labelledby="create-continue-title" data-testid="create-continue">
      <div className="sm-market-section-heading">
        <div className="sm-market-section-heading-copy">
          <h2 id="create-continue-title">{heading}</h2>
          <span className="sm-market-section-count" data-testid="create-continue-count">
            {shown.length}
          </span>
        </div>
        {availableFilters.length > 2 ? (
          <div className="sm-market-filter-actions">
            <button
              type="button"
              data-testid="create-continue-filter"
              className={`sm-market-filter-chip${activeFilter !== "all" ? " is-active" : ""}`}
              aria-pressed={activeFilter !== "all"}
              aria-label={`Фильтр: ${activeLabel}. Нажмите для переключения`}
              onClick={() => {
                triggerTelegramSelection();
                setFilter(nextFilter);
              }}
            >
              <SystemSymbol name="sort" size={14} />
              <span>{activeLabel}</span>
            </button>
          </div>
        ) : null}
      </div>

      <div className="my-feed-wrap create-feed-wrap">
        <div
          ref={feedSnap.containerRef}
          className="my-feed-scroll create-continue-list"
          {...feedSnap.scrollHandlers}
        >
          {shown.map((item) => (
            <article
              key={item.key}
              className="sm-listing create-continue-card"
              data-testid={item.testId}
            >
              <div className="sm-listing-main">
                <ServiceLogo
                  serviceSlug={item.logoSlug}
                  serviceName={item.logoName}
                  familyType={item.tariffLogo ? "tariff" : "subscription"}
                  size={40}
                />
                <div className="sm-listing-copy">
                  <strong title={item.title}>{item.title}</strong>
                  <span>{item.subtitle}</span>
                </div>
                {item.price != null ? (
                  <div className="sm-listing-price">
                    <strong>{formatKzt(item.price)}</strong>
                    {item.unit ? <span>{item.unit}</span> : null}
                  </div>
                ) : null}
              </div>

              <div className="sm-listing-footer is-owner">
                {item.owner ? (
                  <ListingAuthor owner={item.owner} isOwner ownerLabel="Ваше объявление" />
                ) : (
                  <span className="create-continue-footer-label">{item.footerLeftText}</span>
                )}
                <span className="create-continue-footer-status">{item.footerRightText}</span>
              </div>

              <div className="my-expandable-card-footer-action">
                <div className="my-expandable-actions-row">
                  <button
                    type="button"
                    className="my-expandable-pill-btn"
                    disabled={item.busy}
                    onClick={() => {
                      triggerTelegramImpact("light");
                      item.onAction();
                    }}
                  >
                    {item.ctaIcon ? <SystemSymbol name={item.ctaIcon} size={15} /> : null}
                    <span>{item.ctaLabel}</span>
                  </button>

                  {item.onEdit ? (
                    <button
                      type="button"
                      className="my-expandable-circle-btn"
                      aria-label="Редактировать"
                      title="Редактировать"
                      disabled={item.busy}
                      onClick={() => {
                        triggerTelegramImpact("light");
                        item.onEdit?.();
                      }}
                    >
                      <SystemSymbol name="pencil" size={16} />
                    </button>
                  ) : null}

                  {item.onDelete ? (
                    <button
                      type="button"
                      className="my-expandable-circle-btn my-expandable-circle-btn--danger"
                      aria-label={item.deleteLabel ?? "Убрать"}
                      title={item.deleteLabel ?? "Убрать"}
                      disabled={item.busy}
                      onClick={() => {
                        triggerTelegramImpact("light");
                        item.onDelete?.();
                      }}
                    >
                      <SystemSymbol name="trash" size={16} />
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
        <ScrollToTopButton
          containerRef={feedSnap.containerRef}
          rowSelector=".create-continue-card"
          testId="create-continue-to-top"
          className="create-feed-to-top"
        />
      </div>
    </section>
  );
}
