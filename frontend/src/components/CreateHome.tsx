import { useState } from "react";
import { Panel } from "./layout";
import { BentoLogoStack } from "./BentoLogoStack";
import { ServiceLogo } from "./branding";
import { SystemSymbol } from "./SystemSymbol";
import { useToast } from "./ui";
import { MarketSearchField } from "./market/MarketSearchField";
import { CreateFeed } from "./CreateFeed";
import { CreateRecentSection } from "./CreateRecentSection";
import { CreateContinueSection } from "./CreateContinueSection";
import { CreateDraftsCount, CreateDraftsSheet } from "./CreateDraftsSheet";
import { CreateQuickRepeatSheet, type QuickRepeatTarget } from "./CreateQuickRepeatSheet";
import { parseSmartCreateQuery, type SmartCreateMatch } from "./createSmartInput";
import type { CreateFamilyDraft } from "../hooks/useCreateFamilyDraft";
import { formatError } from "../format";
import { triggerTelegramImpact, triggerTelegramSelection } from "../telegram";
import type { CreateCategory } from "./CreateCategoryPicker";
import {
  useAccountServices,
  useCreateAccountListing,
  useCreateMarketplaceListing,
  useMarketplaceOperators,
  useMyAccountListings,
  useMyMarketplaceListings
} from "../hooks/useApi";
import {
  recentCreateItems,
  searchCreateItems,
  type CreateHomeActions
} from "./createHomeItems";
import type { AccountListing, FamilyService, MarketplaceListing, MyFamily } from "../types";

const KIND_ICONS: Record<
  CreateCategory,
  "person.2.duotone" | "antenna.duotone" | "key.duotone" | "globe.duotone"
> = {
  tariff: "antenna.duotone",
  subscription: "person.2.duotone",
  gigabytes: "globe.duotone",
  accounts: "key.duotone"
};

const KINDS: CreateCategory[] = ["subscription", "tariff", "gigabytes", "accounts"];

const CREATE_TITLES: Record<CreateCategory, string> = {
  tariff: "Тарифы",
  subscription: "Подписки",
  gigabytes: "Гигабайты",
  accounts: "Аккаунты"
};

const CREATE_SUBTITLES: Record<CreateCategory, string> = {
  tariff: "Семейный тариф",
  subscription: "Семейная подписка",
  gigabytes: "Продать гигабайты",
  accounts: "Продать аккаунт"
};

/**
 * «Создать»: search (with invisible smart parsing for price/GB/seats), the four kinds,
 * 3-second repeat rail with quick-publish sheet, and only truly unfinished work below.
 */
export function CreateHome({
  services,
  myFamilies,
  onOpen,
  drafts = [],
  onResumeDraft,
  onDiscardDraft,
  onEditAccount,
  onEditGigabytes,
  onOpenInMine: _onOpenInMine,
  ...actions
}: CreateHomeActions & {
  services: FamilyService[];
  myFamilies: MyFamily[];
  onOpen: (kind: CreateCategory) => void;
  /** Families left half-made on this device, newest first. */
  drafts?: CreateFamilyDraft[];
  onResumeDraft?: (draft: CreateFamilyDraft) => void;
  onDiscardDraft?: (id: string) => void;
  onEditAccount?: (listing: AccountListing) => void;
  onEditGigabytes?: (listing: MarketplaceListing) => void;
  onOpenInMine?: (scope: "accounts" | "gigabytes") => void;
}) {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [draftsKind, setDraftsKind] = useState<"subscription" | "tariff" | null>(null);
  const [quickRepeat, setQuickRepeat] = useState<QuickRepeatTarget | null>(null);
  const [smartBusy, setSmartBusy] = useState(false);

  const accountServices = useAccountServices().data ?? [];
  const operators = useMarketplaceOperators().data ?? [];
  const accountListings = useMyAccountListings().data ?? [];
  const gigabyteListings = useMyMarketplaceListings().data ?? [];
  const createGb = useCreateMarketplaceListing();
  const createAccount = useCreateAccountListing();

  const searching = query.trim() !== "";
  const draftsOf = (kind: CreateCategory) =>
    kind === "subscription" || kind === "tariff"
      ? drafts.filter(
          (item) => item.familyType === kind && services.some((service) => service.id === item.form.service_id)
        )
      : [];
  const found = searching ? searchCreateItems(query, { services, accountServices, operators }, actions) : [];
  const smartMatch = searching
    ? parseSmartCreateQuery(query, { services, accountServices, operators })
    : null;
  const recent = searching
    ? []
    : recentCreateItems({ families: myFamilies, accountListings, gigabyteListings }, actions);

  async function handleSmartPrimary(match: SmartCreateMatch) {
    if (smartBusy) return;
    if (match.kind === "family") {
      triggerTelegramSelection();
      actions.onPickService(match.service);
      return;
    }
    if (!match.canPublishDirect) {
      triggerTelegramSelection();
      if (match.kind === "gigabytes") actions.onPickOperator(match.operator.slug);
      else actions.onPickAccount(match.service.slug);
      return;
    }
    triggerTelegramImpact("medium");
    setSmartBusy(true);
    try {
      if (match.kind === "gigabytes") {
        await createGb.mutateAsync(match.payload);
      } else {
        await createAccount.mutateAsync(match.payload);
      }
      toast.success({ title: "Объявление опубликовано" });
      setQuery("");
    } catch (err) {
      toast.error({ title: formatError(err) });
    } finally {
      setSmartBusy(false);
    }
  }

  function handleSmartConfigure(match: SmartCreateMatch) {
    triggerTelegramSelection();
    if (match.kind === "gigabytes") actions.onPickOperator(match.operator.slug);
    else if (match.kind === "accounts") actions.onPickAccount(match.service.slug);
    else actions.onPickService(match.service);
  }

  return (
    <div className="create-screen create-home" data-testid="create-home">
      <Panel title="Что создаём?">
        <MarketSearchField
          ariaLabel="Найти, что создать"
          testId="create-search"
          placeholder="Сервис, оператор или аккаунт"
          value={query}
          onChange={setQuery}
          onEnter={(input) => input.blur()}
        />

        {searching && found.length === 0 && !smartMatch ? (
          <div className="sm-market-empty create-results-empty" data-testid="create-search-empty">
            <SystemSymbol name="magnifyingglass" size={28} />
            <h3>Ничего не найдено</h3>
            <p>Попробуйте другое название сервиса, оператора или аккаунта.</p>
            <div className="sm-market-empty-actions">
              <button
                type="button"
                className="sm-market-button sm-market-button-secondary"
                onClick={() => setQuery("")}
              >
                <SystemSymbol name="xmark.circle" size={16} />
                <span>Сбросить поиск</span>
              </button>
            </div>
          </div>
        ) : searching ? (
          <>
            {smartMatch ? (
              <div className="create-smart-card" data-testid="create-smart-card">
                <div className="create-smart-card-top">
                  <ServiceLogo
                    serviceSlug={smartMatch.logoSlug}
                    serviceName={smartMatch.title}
                    familyType={smartMatch.tariffLogo ? "tariff" : "subscription"}
                    size={40}
                  />
                  <div className="create-smart-card-copy">
                    <strong>{smartMatch.title}</strong>
                    <span>{smartMatch.subtitle}</span>
                  </div>
                </div>
                <div className="create-smart-card-actions">
                  <button
                    type="button"
                    className="create-quick-btn-primary"
                    data-testid="create-smart-primary"
                    disabled={smartBusy}
                    onClick={() => void handleSmartPrimary(smartMatch)}
                  >
                    <SystemSymbol name="bolt" size={16} />
                    <span>{smartBusy ? "Публикуем..." : smartMatch.ctaLabel}</span>
                  </button>
                  {smartMatch.kind !== "family" && smartMatch.canPublishDirect ? (
                    <button
                      type="button"
                      className="my-expandable-pill-btn create-quick-btn-secondary"
                      data-testid="create-smart-configure"
                      disabled={smartBusy}
                      onClick={() => handleSmartConfigure(smartMatch)}
                    >
                      <SystemSymbol name="tuning" size={15} />
                      <span>Настроить</span>
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
            {found.length > 0 ? (
              <CreateFeed items={found} testId="create-search-results" resetKey={query} />
            ) : null}
          </>
        ) : (
          <>
            <div className="create-kinds">
              {KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={`create-kind create-kind-${kind}`}
                  data-testid={`create-kind-${kind}`}
                  onClick={() => {
                    triggerTelegramSelection();
                    if (draftsOf(kind).length > 0 && (kind === "subscription" || kind === "tariff")) setDraftsKind(kind);
                    else onOpen(kind);
                  }}
                >
                  <span className="create-kind-top">
                    <span className="create-kind-icon" aria-hidden="true">
                      <SystemSymbol name={KIND_ICONS[kind]} size={24} />
                    </span>
                    <BentoLogoStack category={kind} />
                  </span>
                  <span className="create-kind-copy">
                    <span className="create-kind-title-row">
                      <strong>{CREATE_TITLES[kind]}</strong>
                      {draftsOf(kind).length > 0 ? <CreateDraftsCount count={draftsOf(kind).length} /> : null}
                    </span>
                    <span className="create-kind-subtitle">{CREATE_SUBTITLES[kind]}</span>
                  </span>
                </button>
              ))}
            </div>

            {recent.length > 0 ? (
              <CreateRecentSection items={recent} onQuickRepeat={setQuickRepeat} />
            ) : null}
            <CreateContinueSection
              drafts={drafts}
              services={services}
              accountListings={accountListings}
              gigabyteListings={gigabyteListings}
              onResumeDraft={onResumeDraft}
              onDiscardDraft={onDiscardDraft ? (draft) => onDiscardDraft(draft.id) : undefined}
              onEditAccount={onEditAccount}
              onEditGigabytes={onEditGigabytes}
            />
          </>
        )}
      </Panel>

      {quickRepeat ? (
        <CreateQuickRepeatSheet
          target={quickRepeat}
          operators={operators}
          accountServices={accountServices}
          onOpenFullForm={(adjusted) => {
            setQuickRepeat(null);
            if (adjusted.kind === "gigabytes") actions.onRepeatGigabytes(adjusted.listing);
            else actions.onRepeatAccount(adjusted.listing);
          }}
          onClose={() => setQuickRepeat(null)}
        />
      ) : null}

      {draftsKind && onResumeDraft && onDiscardDraft ? (
        <CreateDraftsSheet
          drafts={draftsOf(draftsKind)}
          totalDrafts={drafts.length}
          services={services}
          onResume={(item) => {
            setDraftsKind(null);
            onResumeDraft(item);
          }}
          onDiscard={(item) => onDiscardDraft(item.id)}
          onCreateNew={() => {
            const kind = draftsKind;
            setDraftsKind(null);
            onOpen(kind);
          }}
          onClose={() => setDraftsKind(null)}
        />
      ) : null}
    </div>
  );
}
