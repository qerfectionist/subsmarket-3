import { useEffect, useRef, useState, type UIEvent } from "react";
import { MarketSearchField } from "../market/MarketSearchField";
import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { CreateCategoryTabs, type CategoryTabsHandle } from "../families/CreateCategoryTabs";
import { CreateServicePager } from "../families/CreateServicePager";
import { triggerTelegramSelection } from "../../telegram";
import type { AccountService } from "../../types";
import { matchesServiceSearch } from "./accountPlans";

type AccountServiceSection = { id: string; title: string; services: AccountService[] };

const POPULAR_ACCOUNT_SLUGS = [
  "chatgpt",
  "yandex-plus",
  "telegram-premium",
  "youtube-premium",
  "claude",
  "netflix",
  "hbo-max",
  "spotify",
  "duolingo",
  "gemini",
  "cursor",
  "grok",
  "perplexity",
  "canva",
  "capcut",
  "discord-nitro",
  "tinder",
  "microsoft-365",
  "megogo",
  "higgsfield",
  "heygen",
  "adobe-cc",
  "ivi",
  "vpn",
  "github",
  "midjourney",
  "minecraft",
  "ps-plus",
  "coursera",
  "litres"
];

const POPULAR_ACCOUNT_COUNT = 8;

const ACCOUNT_CATEGORIES: { id: string; title: string; slugs: string[] }[] = [
  {
    id: "ai",
    title: "AI",
    slugs: ["chatgpt", "claude", "gemini", "cursor", "grok", "perplexity", "higgsfield", "heygen", "midjourney"]
  },
  {
    id: "media",
    title: "Видео и музыка",
    slugs: ["yandex-plus", "youtube-premium", "netflix", "hbo-max", "spotify", "megogo", "ivi"]
  },
  {
    id: "creative",
    title: "Работа и учёба",
    slugs: ["duolingo", "canva", "capcut", "microsoft-365", "adobe-cc", "github", "coursera", "litres"]
  },
  {
    id: "social",
    title: "Общение и игры",
    slugs: ["telegram-premium", "discord-nitro", "tinder", "ps-plus", "minecraft", "vpn"]
  }
];

function accountPopularity(slug: string) {
  const idx = POPULAR_ACCOUNT_SLUGS.indexOf(slug);
  return idx === -1 ? POPULAR_ACCOUNT_SLUGS.length : idx;
}

const byPopularity = (a: AccountService, b: AccountService) =>
  accountPopularity(a.slug) - accountPopularity(b.slug) || a.name.localeCompare(b.name, "ru");

/**
 * Step 1 of «Продать аккаунт»: category tabs over swipeable iOS tile pages,
 * matching «Какой сервис?» in Subscriptions.
 */
export function CreateAccountServiceStep({
  services,
  selectedSlug,
  onPick,
  onClear
}: {
  services: AccountService[];
  selectedSlug: string;
  onPick: (service: AccountService) => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const [typing, setTyping] = useState(false);
  const [page, setPage] = useState(0);
  const typingTimer = useRef<number | undefined>(undefined);
  const settleTimer = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLDivElement | null>(null);
  const tabsRef = useRef<CategoryTabsHandle | null>(null);

  useEffect(
    () => () => {
      window.clearTimeout(typingTimer.current);
      window.clearTimeout(settleTimer.current);
    },
    []
  );

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [query]);

  const isSearchInput = (target: EventTarget) =>
    target instanceof HTMLInputElement &&
    target.closest(".sm-market-search") !== null;

  const markScrolling = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (element.getAttribute("data-scrolling") !== "true") {
      element.setAttribute("data-scrolling", "true");
    }
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => element.removeAttribute("data-scrolling"), 160);
  };

  const sorted = [...services].sort(byPopularity);
  const popular = sorted.slice(0, POPULAR_ACCOUNT_COUNT);
  const sections: AccountServiceSection[] =
    popular.length > 0 ? [{ id: "popular", title: "Популярное", services: popular }] : [];

  const categorizedSlugs = new Set<string>();
  for (const category of ACCOUNT_CATEGORIES) {
    const items = sorted.filter((item) => category.slugs.includes(item.slug));
    if (items.length > 0) {
      sections.push({ id: category.id, title: category.title, services: items });
      for (const item of items) categorizedSlugs.add(item.slug);
    }
  }
  const other = sorted.filter((item) => !categorizedSlugs.has(item.slug));
  if (other.length > 0) {
    sections.push({ id: "other", title: "Другое", services: other });
  }

  const searching = query.trim() !== "";
  const paged = !searching && sections.length > 1;
  const current = Math.min(page, Math.max(0, sections.length - 1));
  const matches = searching
    ? sorted.filter((item) => matchesServiceSearch(item, query))
    : sorted;

  // Keep every service's testId unique across mounted pager slides, preferring the active slide.
  const activeSlideSlugs = new Set(
    paged ? (sections[current]?.services ?? []).map((item) => item.slug) : []
  );
  const claimedTestIds = new Set<string>();

  const renderGrid = (items: AccountService[], isCurrentSlide: boolean) => (
    <div className="create-service-grid">
      {items.map((item) => {
        const selected = item.slug === selectedSlug;
        let exposeTestId = false;
        if (!paged || isCurrentSlide) {
          exposeTestId = true;
          claimedTestIds.add(item.slug);
        } else if (!activeSlideSlugs.has(item.slug) && !claimedTestIds.has(item.slug)) {
          exposeTestId = true;
          claimedTestIds.add(item.slug);
        }
        return (
          <button
            key={item.slug}
            type="button"
            role="radio"
            aria-checked={selected}
            data-testid={exposeTestId ? `account-service-${item.slug}` : undefined}
            className="create-service-tile"
            onClick={() => {
              triggerTelegramSelection();
              window.clearTimeout(typingTimer.current);
              setTyping(false);
              if (selected) onClear();
              else onPick(item);
            }}
          >
            <ServiceLogo serviceSlug={item.slug} serviceName={item.name} size={62} loading="eager" />
            <strong>{item.name}</strong>
          </button>
        );
      })}
    </div>
  );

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
        ariaLabel="Найти сервис"
        testId="account-service-search"
        placeholder="Найти сервис"
        value={query}
        onChange={setQuery}
        onEnter={(input) => {
          window.clearTimeout(typingTimer.current);
          setTyping(false);
          input.blur();
        }}
      />

      {paged ? (
        <CreateCategoryTabs
          ref={tabsRef}
          items={sections.map((section) => ({ id: section.id, title: section.title }))}
          index={current}
          onSelect={(nextIndex) => {
            if (nextIndex === current) return;
            triggerTelegramSelection();
            setPage(nextIndex);
          }}
        />
      ) : null}

      <div className="my-feed-wrap create-feed-wrap create-service-feed" role="radiogroup" aria-label="Сервис">
        {paged ? (
          <CreateServicePager
            pages={sections.map((section, idx) => ({
              id: section.id,
              content: renderGrid(section.services, idx === current)
            }))}
            index={current}
            onIndexChange={setPage}
            onPosition={(position) => tabsRef.current?.move(position)}
            onPageScroll={markScrolling}
          />
        ) : (
          <div ref={listRef} className="create-service-sections" onScroll={markScrolling}>
            {matches.length > 0 ? renderGrid(matches, true) : null}
            {searching && matches.length === 0 ? (
              <div className="sm-market-empty create-results-empty" data-testid="account-service-empty">
                <SystemSymbol name="magnifyingglass" size={28} />
                <h3>Ничего не найдено</h3>
                <p>По запросу «{query.trim()}» сервиса нет. Проверьте название.</p>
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
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
