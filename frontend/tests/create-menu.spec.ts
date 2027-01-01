import { expect, test } from "@playwright/test";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";
const apiUrl = process.env.TMA_API_URL ?? "http://127.0.0.1:8001";
const ownerHeaders = {
  "X-Dev-Telegram-User-Id": "200001",
  "X-Dev-Telegram-Username": "demo_owner",
  "X-Dev-Telegram-First-Name": "Demo Owner"
};

// Operators without an end date: an offer on a closed one is rejected.
const gigabyteOffers = [
  { operator_slug: "tele2", price_per_gb_kzt: 150, max_gb: 5, description: null },
  { operator_slug: "activ", price_per_gb_kzt: 160, max_gb: 5, description: null }
];

test.use({ isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
  await page.request.post(`${apiUrl}/api/catalog/import-family-services`);
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.localStorage.setItem("subsmarket.devTelegramUser", "200001");
  });
});

async function openCreate(page: import("@playwright/test").Page) {
  await page.goto(appUrl);
  await page.locator(".subs-dock-create").getByRole("button", { name: "Создать", exact: true }).click();
  await expect(page.getByTestId("create-home")).toBeVisible();
}

test("«Создать» asks what to create with centered heading", async ({ page }) => {
  await openCreate(page);
  const heading = page.getByRole("heading", { name: "Что создаём?" });
  await expect(heading).toBeVisible();
  await expect(page.getByTestId("create-ticker")).toHaveCount(0);
  const textAlign = await heading.evaluate((el) => getComputedStyle(el).textAlign);
  expect(textAlign).toBe("center");
});

test("«Создать» finds anything that can be created", async ({ page }) => {
  await openCreate(page);
  const home = page.getByTestId("create-home");
  await expect(page.getByTestId("create-kind-subscription")).toContainText("Подписки");
  await expect(page.getByTestId("create-kind-subscription")).toContainText("Семейная подписка");
  await expect(page.getByTestId("create-kind-tariff")).toContainText("Тарифы");

  // One search across all four kinds; the menu steps aside while it is in use.
  const search = page.getByTestId("create-search");
  await search.fill("spotify");
  const results = page.getByTestId("create-search-results");
  await expect(results.getByTestId("create-row-subscription-spotify-family")).toContainText("Семейная подписка");
  await expect(results.getByTestId("create-row-accounts-spotify")).toContainText("Аккаунт");
  await expect(page.getByTestId("create-kind-subscription")).toHaveCount(0);
  expect(await page.evaluate(() => document.querySelector(".app-shell")!.scrollTop)).toBe(0);

  await search.fill("tele2");
  await expect(results.getByTestId("create-row-tariff-tele2-family-tariff")).toBeVisible();
  await results.getByTestId("create-row-gigabytes-tele2").click();
  await expect(page.getByTestId("gb-operator-tele2")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("create-form-back").click();
  await expect(page.getByTestId("create-kind-subscription")).toBeVisible();

  await search.fill("telegram");
  await results.getByTestId("create-row-accounts-telegram-premium").click();
  // The service is already chosen, so the form opens on the terms; back shows it on step 1.
  await expect(page.getByTestId("account-listing-form")).toHaveAttribute("data-step", "terms");
  await page.getByTestId("create-form-back").click();
  await expect(page.getByTestId("account-service-telegram-premium")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("create-form-back").click();

  await search.fill("ззззз");
  const empty = page.getByTestId("create-search-empty");
  await expect(empty).toContainText("Ничего не найдено");
  await empty.getByRole("button", { name: "Сбросить поиск" }).click();
  await expect(search).toHaveValue("");
  await expect(page.getByTestId("create-kind-subscription")).toBeVisible();

  // A family service opens straight on «Условия»; back goes to «Сервис», then to the menu.
  await search.fill("spotify");
  await results.getByTestId("create-row-subscription-spotify-family").click();
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "terms");
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-family-type", "subscription");
  await expect(page.getByTestId("create-family-screen").locator("h1")).toHaveText("Цена и места");
  await page.getByTestId("create-form-back").click();
  await expect(page.getByTestId("create-family-form")).toHaveAttribute("data-step", "service");
  await expect(page.getByTestId("create-service-option-spotify-family")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("create-form-back").click();
  await expect(home).toBeVisible();

  // Tapping «Создать» again from a form returns to the menu.
  await page.getByTestId("create-kind-gigabytes").click();
  await expect(page.getByTestId("gigabytes-screen")).toBeVisible();
  await page.locator(".subs-dock-create").getByRole("button", { name: "Создать", exact: true }).click();
  await expect(home).toBeVisible();
});

test("«Недавние» repeats what was created before with the same terms", async ({ page }) => {
  const created = await page.request.post(`${apiUrl}/api/marketplace/listings`, {
    headers: { ...ownerHeaders, "Idempotency-Key": `create-menu-${Date.now()}` },
    data: { operator_slug: "tele2", price_per_gb_kzt: 230, max_gb: 7, description: null }
  });
  expect(created.ok(), await created.text()).toBeTruthy();

  await openCreate(page);
  const recent = page.getByTestId("create-recent");
  await expect(recent).toBeVisible();
  const row = recent.getByTestId("create-row-gigabytes-tele2");
  await expect(row).toContainText("230 ₸ за ГБ");

  await row.click();
  const quickSheet = page.getByTestId("create-quick-repeat-sheet");
  await expect(quickSheet).toBeVisible();
  await expect(quickSheet).toContainText("230 ₸");
  await page.getByTestId("create-quick-repeat-form").click();
  await expect(page.getByTestId("gb-operator-tele2")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("gb-price-input")).toHaveValue("230");
});

test("search results scroll like a feed, with «Наверх» at the end", async ({ page }) => {
  await openCreate(page);
  await page.getByTestId("create-search").fill("a");
  const results = page.getByTestId("create-search-results");
  const toTop = page.locator(".create-feed-to-top");
  await expect(results.locator(".create-row").nth(8)).toHaveCount(1);
  await expect(toTop).toHaveAttribute("data-visible", "false");

  // The list moves inside itself; the screen stays put.
  await results.hover();
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => document.querySelector(".app-shell")!.scrollTop)).toBe(0);
  // Snapped: a row sits at the top edge.
  const offset = await results.evaluate((element) => {
    const top = element.getBoundingClientRect().top;
    return Math.min(
      ...Array.from(element.querySelectorAll(".create-row")).map((row) =>
        Math.abs(row.getBoundingClientRect().top - top)
      )
    );
  });
  expect(offset).toBeLessThan(2);
  await expect(toTop).toHaveAttribute("data-visible", "false");

  await results.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await expect(toTop).toHaveAttribute("data-visible", "true");
  await page.waitForTimeout(600);
  await page.screenshot({ path: "test-results/create-results-end.png" });
  await page.getByTestId("create-search-results-to-top").click();
  await expect.poll(() => results.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(toTop).toHaveAttribute("data-visible", "false");
});

test("«Повторить» rail scrolls horizontally and filters by category", async ({ page }) => {
  const post = (path: string, data: object) =>
    page.request.post(`${apiUrl}${path}`, {
      headers: { ...ownerHeaders, "Idempotency-Key": crypto.randomUUID() },
      data
    });
  for (const offer of gigabyteOffers) {
    const response = await post("/api/marketplace/listings", offer);
    expect(response.ok(), await response.text()).toBeTruthy();
  }
  const services = (await (await page.request.get(`${apiUrl}/api/marketplace/accounts/services`)).json()) as {
    slug: string;
    plans?: { code: string; periods: number[] }[];
    deliveries?: ("own_account" | "ready_account")[];
  }[];
  for (const service of services.filter((item) => item.plans?.length).slice(0, 5)) {
    const plan = service.plans![0];
    const response = await post("/api/marketplace/accounts/listings", {
      service_slug: service.slug,
      plan_code: plan.code,
      period_months: plan.periods[0],
      delivery: service.deliveries?.[0] ?? "own_account",
      price_kzt: 3000
    });
    expect(response.ok(), await response.text()).toBeTruthy();
  }

  await openCreate(page);
  const rail = page.getByTestId("create-recent-list");
  await expect(rail.locator(".create-recent-pill")).toHaveCount(7);
  await expect(page.getByTestId("create-recent-dots")).toHaveClass(/is-windowed/);

  // Rail scrolls horizontally while the categories above stay fixed in viewport.
  const canScrollX = await rail.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(canScrollX).toBe(true);
  await rail.evaluate((el) => el.scrollTo({ left: 180 }));
  expect(await rail.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await expect(page.getByTestId("create-kind-subscription")).toBeInViewport();

  // Clicking the filter chip cycles through non-empty kinds and updates the count.
  await expect(page.getByTestId("create-recent-count")).toHaveText("7");
  await page.getByTestId("create-recent-filter").click();
  await expect(page.getByTestId("create-recent-filter")).toContainText("Аккаунты");
  await expect(page.getByTestId("create-recent-count")).toHaveText("5");
  await page.getByTestId("create-recent-filter").click();
  await expect(page.getByTestId("create-recent-filter")).toContainText("Гигабайты");
  await expect(page.getByTestId("create-recent-count")).toHaveText("2");
  await expect(rail.locator(".create-recent-pill")).toHaveCount(2);
  await expect(rail.getByTestId("create-row-accounts-chatgpt")).toHaveCount(0);
  await page.getByTestId("create-recent-filter").click();
  await expect(page.getByTestId("create-recent-filter")).toContainText("Все");
  await expect(page.getByTestId("create-recent-count")).toHaveText("7");
});

test("service tiles on step 1 take a vertical swipe", async ({ page }) => {
  // A short screen, so the first page has more tiles than fit and can scroll.
  await page.setViewportSize({ width: 390, height: 600 });
  await openCreate(page);
  await page.getByTestId("create-kind-subscription").click();
  const tiles = page.locator(".create-service-sections").first();
  await expect(tiles).toBeVisible();
  // The touch lock must let a swipe up/down through to the tiles' own scroll area.
  const prevented = await tiles.evaluate((element) => {
    const target = element.querySelector(".create-service-tile") as HTMLElement;
    const touch = (y: number) =>
      new Touch({ identifier: 1, target, clientX: 100, clientY: y });
    const fire = (type: string, y: number) => {
      const event = new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        touches: type === "touchend" ? [] : [touch(y)],
        changedTouches: [touch(y)]
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    fire("touchstart", 400);
    return fire("touchmove", 340);
  });
  expect(prevented).toBe(false);
});

test("categories are pages that swipe like folders, with a line that follows", async ({ page }) => {
  await openCreate(page);
  await page.getByTestId("create-kind-subscription").click();
  const tabs = page.locator('.create-category-tabs [role="tab"]');
  await expect(tabs.nth(2)).toBeVisible();
  const tabCount = await tabs.count();
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  // No section titles: the tab says which category is on screen.
  await expect(page.locator(".create-service-section-title")).toHaveCount(0);

  const pager = page.locator(".create-service-pager");
  const box = (await pager.boundingBox())!;
  const swipe = async (dx: number) => {
    const y = box.y + 60;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i += 1) await page.mouse.move(x + (dx * i) / 8, y);
    await page.mouse.up();
  };
  const pageLeft = (id: string) =>
    page.evaluate((pageId) => {
      const viewport = document.querySelector(".create-service-pager")!.getBoundingClientRect();
      const el = document.querySelector(`[data-page-id="${pageId}"]`)!.getBoundingClientRect();
      return Math.round(el.left - viewport.left);
    }, id);
  // The line sits under the chosen tab.
  const lineUnder = (i: number) =>
    page.evaluate((n) => {
      const line = document.querySelector(".create-category-tabs-line")!.getBoundingClientRect();
      const tab = document.querySelectorAll('.create-category-tabs [role="tab"]')[n].getBoundingClientRect();
      return Math.abs(line.left - tab.left) < 2 && Math.abs(line.width - tab.width) < 2;
    }, i);
  await expect.poll(() => lineUnder(0)).toBe(true);

  // At the first page a swipe right only resists: still the first.
  await swipe(160);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => pageLeft("popular")).toBe(0);

  // Swipe left: the next category comes in from the right and the line moves to its tab.
  await swipe(-160);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  const second = (await tabs.nth(1).getAttribute("data-testid"))!.replace("create-service-chip-", "");
  await expect.poll(() => pageLeft(second)).toBe(0);
  await expect.poll(() => lineUnder(1)).toBe(true);

  // Swipe right: back to the first.
  await swipe(160);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");

  // A tab tap slides to its page; a swipe that ended on a tile picked nothing.
  await tabs.nth(tabCount - 1).click();
  await expect(tabs.nth(tabCount - 1)).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => lineUnder(tabCount - 1)).toBe(true);
  await expect(page.locator('[aria-checked="true"]')).toHaveCount(0);

  // Searching shows one list of matches and hides the tabs.
  await page.getByTestId("create-service-search").fill("spotify");
  await expect(tabs).toHaveCount(0);
  await expect(page.getByTestId("create-service-option-spotify-family")).toBeVisible();
});

test.describe("with a finger", () => {
  test.use({ hasTouch: true });

  test("a touch swipe over the services turns the category page", async ({ page }) => {
    await openCreate(page);
    await page.getByTestId("create-kind-subscription").click();
    const tabs = page.locator('.create-category-tabs [role="tab"]');
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    // Real touch input, so the browser's own gesture handling takes part, as on a phone.
    const cdp = await page.context().newCDPSession(page);
    const box = (await page.locator(".create-service-pager").boundingBox())!;
    const x = box.x + box.width - 60;
    const y = box.y + 80;
    const swipe = async (dx: number) => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let i = 1; i <= 10; i += 1) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x + (dx * i) / 10, y: y + i }]
        });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await swipe(-200);
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await page.waitForTimeout(500);
    await swipe(200);
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[aria-checked="true"]')).toHaveCount(0);
  });
});

test("each step bar is named under it, the current one lit", async ({ page }) => {
  await openCreate(page);
  await page.getByTestId("create-kind-subscription").click();
  const labels = page.locator(".create-progress-label");
  await expect(labels).toHaveText(["Сервис", "Цена и места", "Выплата"]);
  const color = (i: number) => labels.nth(i).evaluate((el) => getComputedStyle(el).color);
  expect(await color(0)).not.toBe(await color(1));
  await page.getByTestId("create-service-option-youtube-premium").click();
  await page.getByTestId("create-family-next").click();
  await expect(page.getByTestId("create-progress-terms")).toHaveAttribute("data-state", "current");
  await expect.poll(async () => (await color(1)) !== (await color(2))).toBe(true);
});

test("typing in the service search makes room: no step bars, button or menu", async ({ page }) => {
  await openCreate(page);
  await page.getByTestId("create-kind-subscription").click();
  const footer = page.locator(".create-wizard-footer");
  const dock = page.locator(".subs-dock--spotify");
  await expect(footer).toBeVisible();
  await page.getByTestId("create-service-search").focus();
  await expect(footer).toBeHidden();
  await expect(dock).toBeHidden();
  await page.getByTestId("create-service-search").fill("spot");
  await expect(page.getByTestId("create-service-option-spotify-family")).toBeVisible();
  // Leaving the field brings them back.
  await page.getByTestId("create-service-search").blur();
  await expect(footer).toBeVisible();
  await expect(dock).toBeVisible();
});

test("step 2 shows the Market card and updates it from the price and places", async ({ page }) => {
  await openCreate(page);
  await page.getByTestId("create-kind-subscription").click();
  await page.getByTestId("create-service-option-youtube-premium").click();
  await page.getByTestId("create-family-next").click();
  const card = page.getByTestId("create-preview-card");
  await expect(card).toContainText("YouTube Premium");
  await expect(card).toContainText("Вы организатор");
  const price = page.getByTestId("create-total-price-input");
  // A tap asks for the phone's number keyboard; the digits group as they are typed.
  await expect(price).toHaveAttribute("inputmode", "numeric");
  await price.fill("4200");
  await expect(price).toHaveValue(/^4\s?200$/);
  await page.getByTestId("create-max-members-decrease").click();
  await page.getByTestId("create-max-members-decrease").click();
  // 4 200 ₸ for 4 places: each pays 1 050 ₸.
  await expect(card).toContainText("1 050 ₸");
  await price.fill("");
  await expect(page.getByTestId("create-family-next")).toBeDisabled();
});

test("«Повторить» snaps middle cards flush to the left edge without previous-card peeking", async ({ page }) => {
  for (const [idx, offer] of gigabyteOffers.entries()) {
    const res = await page.request.post(`${apiUrl}/api/marketplace/listings`, {
      headers: { ...ownerHeaders, "Idempotency-Key": `recent-snap-${idx}-${Date.now()}` },
      data: offer
    });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  for (const account of [{ service_slug: "chatgpt", plan_code: "plus" }, { service_slug: "claude", plan_code: "pro" }]) {
    const acc = await page.request.post(`${apiUrl}/api/marketplace/accounts/listings`, {
      headers: { ...ownerHeaders, "Idempotency-Key": `recent-snap-${account.service_slug}-${Date.now()}` },
      data: { ...account, period_months: 1, delivery: "own_account", price_kzt: 3500 }
    });
    expect(acc.ok(), await acc.text()).toBeTruthy();
  }

  await openCreate(page);
  const pills = page.locator(".create-recent-pill");
  await expect(pills).toHaveCount(4);

  // Only the rail moves sideways: the screen around it has nowhere to slide.
  const shift = await page.locator(".create-recent-dot").nth(1).evaluate((dot) => {
    dot.scrollIntoView({ inline: "start" });
    return document.querySelector(".create-home .app-panel-body")!.scrollLeft;
  });
  expect(shift).toBe(0);

  await page.locator(".create-recent-dot").nth(1).click();
  await expect.poll(async () =>
    Math.round(await pills.nth(1).evaluate((el) => el.getBoundingClientRect().left))
  ).toBe(16);

  await page.locator(".create-recent-dot").last().click();
  await expect.poll(async () =>
    Math.round(await pills.last().evaluate((el) => el.getBoundingClientRect().left))
  ).toBe(16);
});
