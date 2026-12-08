import { useEffect, useRef, useState, type Dispatch, type SetStateAction, type UIEvent } from "react";
import { MarketSearchField } from "../market/MarketSearchField";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramSelection } from "../../telegram";
import type { FamilyCreate, FamilyService } from "../../types";
import { CreateCategoryTabs, type CategoryTabsHandle } from "./CreateCategoryTabs";
import { CreateServicePager } from "./CreateServicePager";
import { servicePopularity } from "./createFamilyForm";
import {
  OPERATOR_TARIFF_CATALOG,
  findOperatorTariff,
  type OperatorTariffTier
} from "./operatorTariffs";

const OPERATOR_SEARCH_ALIASES: Record<string, string> = {
  "altel-family-tariff": "алтел altel",
  "beeline-family-tariff": "билайн beeline",
  "tele2-family-tariff": "теле2 теле 2 tele2",
  "activ-family-tariff": "актив activ kcell кселл"
};

function clampMembers(value: number, maxAllowed: number) {
  return Math.min(Math.max(value, 2), maxAllowed);
}

const byPopularity = (a: FamilyService, b: FamilyService) =>
  servicePopularity(a.slug) - servicePopularity(b.slug) || a.name.localeCompare(b.name, "ru");

function matchesTariffQuery(operator: FamilyService, tariffName: string, rawQuery: string) {
  const tokens = rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = `${operator.name} ${OPERATOR_SEARCH_ALIASES[operator.slug] ?? ""} ${tariffName}`.toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

export function CreateTariffServiceStep({
  services,
  selectedId,
  form,
  onPickOperator,
  onClearOperator,
  onChangeForm
}: {
  services: FamilyService[];
  selectedId: string;
  form: FamilyCreate;
  onPickOperator: (service: FamilyService) => void;
  onClearOperator: () => void;
  onChangeForm: Dispatch<SetStateAction<FamilyCreate>>;
}) {
  const operators = [...services].sort(byPopularity);
  const selectedOperator = operators.find((op) => op.id === selectedId);
  const initialPage = Math.max(
    0,
    operators.findIndex((op) => op.id === selectedId)
  );
  const initialCustomId =
    selectedOperator &&
    form.plan_name !== null &&
    !findOperatorTariff(selectedOperator.slug, form.plan_name)
      ? selectedOperator.id
      : null;
  const [query, setQuery] = useState("");
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLDivElement | null>(null);
  const tabsRef = useRef<CategoryTabsHandle | null>(null);
  const [page, setPage] = useState(initialPage);
  const [customOperatorId, setCustomOperatorId] = useState<string | null>(initialCustomId);
  const settleTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    window.clearTimeout(settleTimer.current);
    window.clearTimeout(typingTimer.current);
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [query]);

  const isSearchInput = (target: EventTarget) =>
    target instanceof HTMLInputElement && target.closest(".sm-market-search") !== null;

  const markScrolling = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (element.getAttribute("data-scrolling") !== "true") element.setAttribute("data-scrolling", "true");
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => element.removeAttribute("data-scrolling"), 160);
  };

  const searching = query.trim() !== "";
  const current = Math.min(page, Math.max(0, operators.length - 1));

  function handleSelectTariff(operator: FamilyService, tariff: OperatorTariffTier, selected: boolean) {
    triggerTelegramSelection();
    setCustomOperatorId(null);
    if (selected) {
      onClearOperator();
      onChangeForm((c) => ({ ...c, plan_name: null, total_price_kzt: 0 }));
    } else {
      const opIndex = operators.findIndex((op) => op.id === operator.id);
      if (opIndex >= 0) setPage(opIndex);
      onPickOperator(operator);
      onChangeForm((c) => ({
        ...c,
        plan_name: tariff.name,
        total_price_kzt: tariff.priceKzt,
        max_members: clampMembers(tariff.defaultMembers, Math.min(operator.max_members, tariff.maxMembers))
      }));
    }
  }

  function renderTariffTile(operator: FamilyService, tariff: OperatorTariffTier, idx: number, isCustomActive: boolean) {
    const selected = !isCustomActive && selectedId === operator.id && form.plan_name === tariff.name;
    return (
      <button
        key={`${operator.slug}-${tariff.name}`}
        type="button"
        role="radio"
        aria-checked={selected}
        data-testid={
          idx === 0
            ? `create-service-option-${operator.slug}`
            : `create-tariff-tile-${operator.slug}-${tariff.name}`
        }
        className="create-service-tile"
        onClick={() => handleSelectTariff(operator, tariff, selected)}
      >
        <ServiceLogo
          serviceSlug={operator.slug}
          serviceName={operator.name}
          familyType="tariff"
          size={62}
          loading="eager"
        />
        <strong>{tariff.name}</strong>
      </button>
    );
  }

  function renderTariffGrid(operator: FamilyService) {
    const tariffs = OPERATOR_TARIFF_CATALOG[operator.slug] ?? [];
    const isCustomActive = customOperatorId === operator.id && selectedId === operator.id;

    return (
      <div className="tariff-page-stack">
        <div className="create-service-grid">
          {tariffs.map((tariff, idx) => renderTariffTile(operator, tariff, idx, isCustomActive))}

          <button
            type="button"
            role="radio"
            aria-checked={isCustomActive}
            data-testid={`tariff-custom-tile-${operator.slug}`}
            className="create-service-tile tariff-custom-tile"
            onClick={() => {
              triggerTelegramSelection();
              if (isCustomActive) {
                setCustomOperatorId(null);
                onClearOperator();
                onChangeForm((c) => ({ ...c, plan_name: null, total_price_kzt: 0 }));
              } else {
                setCustomOperatorId(operator.id);
                onPickOperator(operator);
                onChangeForm((c) => ({ ...c, plan_name: "", total_price_kzt: 0 }));
              }
            }}
          >
            <span className="service-logo tariff-custom-tile-box" aria-hidden="true">
              <SystemSymbol name="pencil" size={22} />
            </span>
            <strong>Свой тариф</strong>
          </button>
        </div>

        {isCustomActive ? (
          <div className="tariff-tile-custom-input-wrap">
            <input
              id="create-plan-name-input"
              data-testid="create-plan-name-input"
              type="text"
              autoFocus
              className="tariff-wizard-custom-input"
              placeholder={`Название тарифа ${operator.name}`}
              value={form.plan_name ?? ""}
              onChange={(e) => onChangeForm((c) => ({ ...c, plan_name: e.target.value }))}
            />
          </div>
        ) : null}
      </div>
    );
  }

  const searchMatches = searching
    ? operators.flatMap((operator) =>
        (OPERATOR_TARIFF_CATALOG[operator.slug] ?? [])
          .filter((tariff) => matchesTariffQuery(operator, tariff.name, query))
          .map((tariff, idx) => ({ operator, tariff, idx }))
      )
    : [];

  return (
    <div
      className="create-step-body"
      data-create-step="service"
      data-search-typing={typing || undefined}
      onFocusCapture={(event) => {
        if (!isSearchInput(event.target)) return;
        window.clearTimeout(typingTimer.current);
        setTyping(true);
      }}
      onBlurCapture={(event) => {
        if (!isSearchInput(event.target)) return;
        window.clearTimeout(typingTimer.current);
        typingTimer.current = window.setTimeout(() => setTyping(false), 250);
      }}
    >
      <MarketSearchField
        ariaLabel="Найти тариф"
        testId="create-service-search"
        placeholder="Найти тариф или оператора"
        value={query}
        onChange={setQuery}
        onEnter={(input) => input.blur()}
      />

      {!searching && operators.length > 0 ? (
        <CreateCategoryTabs
          ref={tabsRef}
          ariaLabel="Оператор"
          className="create-operator-tabs"
          items={operators.map((op) => ({
            id: op.slug,
            title: op.name,
            icon: (
              <ServiceLogo
                serviceSlug={op.slug}
                serviceName={op.name}
                familyType="tariff"
                size={20}
                loading="eager"
              />
            )
          }))}
          index={current}
          onSelect={(i) => {
            if (i === current) return;
            triggerTelegramSelection();
            setPage(i);
          }}
        />
      ) : null}

      <div className="my-feed-wrap create-feed-wrap create-service-feed" role="radiogroup" aria-label="Тариф">
        {searching ? (
          <div ref={listRef} className="create-service-sections" onScroll={markScrolling}>
            {searchMatches.length > 0 ? (
              <div className="create-service-grid">
                {searchMatches.map(({ operator, tariff, idx }) =>
                  renderTariffTile(operator, tariff, idx, false)
                )}
              </div>
            ) : (
              <div className="sm-market-empty create-results-empty" data-testid="create-service-empty">
                <SystemSymbol name="magnifyingglass" size={28} />
                <h3>Ничего не найдено</h3>
                <p>По запросу «{query.trim()}» тарифа нет. Можно сбросить поиск или указать свой тариф.</p>
                <div className="sm-market-empty-actions">
                  <button
                    type="button"
                    className="sm-market-button sm-market-button-secondary"
                    onClick={() => setQuery("")}
                  >
                    <SystemSymbol name="xmark.circle" size={15} />
                    <span>Сбросить поиск</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : operators.length > 0 ? (
          <CreateServicePager
            pages={operators.map((op) => ({
              id: op.slug,
              content: renderTariffGrid(op)
            }))}
            index={current}
            onIndexChange={setPage}
            onPosition={(position) => tabsRef.current?.move(position)}
            onPageScroll={markScrolling}
          />
        ) : null}
      </div>
    </div>
  );
}
