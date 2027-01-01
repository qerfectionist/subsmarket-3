import { expect, test, type Page } from "@playwright/test";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";
const apiUrl = process.env.TMA_API_URL ?? "http://127.0.0.1:8001";
const ownerHeaders = {
  "X-Dev-Telegram-User-Id": "200001",
  "X-Dev-Telegram-Username": "demo_owner",
  "X-Dev-Telegram-First-Name": "Demo Owner"
};

test.use({ deviceScaleFactor: 1, isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
  await page.request.post(`${apiUrl}/api/catalog/import-family-services`);
  await page.addInitScript(() => localStorage.setItem("subsmarket.devTelegramUser", "200001"));
});

test.afterEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
});

async function createFamily(page: Page) {
  const services = await (await page.request.get(`${apiUrl}/api/catalog/family-services`)).json();
  const service = services.find((item: { slug: string }) => item.slug === "youtube-premium");
  const response = await page.request.post(`${apiUrl}/api/families`, {
    headers: ownerHeaders,
    data: {
      service_id: service.id,
      period: "monthly",
      max_members: Math.min(service.max_members, 6),
      plan_name: null,
      total_price_kzt: 3900,
      payment_day: 18,
      next_payment_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      payment_bank: "kaspi",
      payment_phone: "+77001234567",
      description: "",
      owner_rules: ""
    }
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

/** Telegram with its own «Назад»; requests keep the dev sign-in of the test backend. */
async function openInTelegram(page: Page) {
  await page.route("https://telegram.org/js/**", (route) => route.abort());
  await page.route(`${apiUrl}/api/**`, (route) => {
    const headers = { ...route.request().headers(), ...ownerHeaders };
    delete headers["x-telegram-init-data"];
    return route.continue({ headers });
  });
  await page.addInitScript(() => {
    const noop = () => {};
    const back = { visible: false, handlers: [] as Array<() => void> };
    Object.assign(window, {
      __back: back,
      Telegram: {
        WebApp: {
          initData: "query_id=test",
          initDataUnsafe: {},
          version: "8.0",
          platform: "ios",
          colorScheme: "dark",
          themeParams: {},
          viewportHeight: 844,
          viewportStableHeight: 844,
          isVersionAtLeast: () => true,
          ready: noop,
          expand: noop,
          onEvent: noop,
          offEvent: noop,
          setHeaderColor: noop,
          setBackgroundColor: noop,
          BackButton: {
            show: () => { back.visible = true; },
            hide: () => { back.visible = false; },
            onClick: (handler: () => void) => { back.handlers.push(handler); },
            offClick: (handler: () => void) => { back.handlers = back.handlers.filter((item) => item !== handler); }
          }
        }
      }
    });
  });
  await page.goto(appUrl);
  await expect(page.getByTestId("market-screen")).toBeVisible();
}

const backState = (page: Page) =>
  page.evaluate(() => {
    const { visible, handlers } = (window as unknown as { __back: { visible: boolean; handlers: unknown[] } }).__back;
    return { visible, handlers: handlers.length };
  });
const pressTelegramBack = async (page: Page) => {
  // Exactly one handler: two would close two screens with one tap.
  await expect.poll(() => backState(page)).toEqual({ visible: true, handlers: 1 });
  await page.evaluate(() => (window as unknown as { __back: { handlers: Array<() => void> } }).__back.handlers[0]());
};
const openTab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Главная навигация" }).getByRole("button", { name, exact: true }).click();

test("inside Telegram screens have no arrow and its «Назад» steps back once", async ({ page }) => {
  await createFamily(page);
  await openInTelegram(page);
  const arrow = page.getByRole("button", { name: "Назад", exact: true });
  await expect.poll(async () => (await backState(page)).visible).toBe(false);

  for (const [entry, screen] of [
    ["family-type-subscription", "family-catalog-screen"],
    ["market-buy-gigabytes", "gigabytes-screen"],
    ["market-buy-accounts", "accounts-screen"],
    ["market-profile-avatar-btn", "profile-screen"]
  ]) {
    await page.getByTestId(entry).click();
    await expect(page.getByTestId(screen)).toBeVisible();
    await expect(arrow).toHaveCount(0);
    await pressTelegramBack(page);
    await expect(page.getByTestId("market-screen")).toBeVisible();
  }

  await openTab(page, "Мои");
  await page.getByTestId("family-card").click();
  const family = page.locator(".family-details-container");
  await expect(family).toBeVisible();
  await expect(arrow).toHaveCount(0);

  // «Назад» leaves the editor first, and only then the family, with the same exit as the arrow.
  await page.getByTestId("owner-settings-toggle").click();
  await expect(page.getByTestId("family-edit-screen")).toBeVisible();
  await pressTelegramBack(page);
  await expect(page.getByTestId("family-edit-screen")).toHaveCount(0);
  await expect(family).toBeVisible();
  await pressTelegramBack(page);
  await expect(family).toHaveCount(0);
  await expect(page.getByTestId("my-screen")).toBeVisible();
});

// A wide font stands in for other phones and for a large system text size.
for (const { width, inTelegram } of [
  { width: 390, inTelegram: false },
  { width: 360, inTelegram: false },
  { width: 320, inTelegram: true }
]) {
  test(`titles start at the left edge and fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    if (inTelegram) await openInTelegram(page);
    else await page.goto(appUrl);
    await expect(page.getByTestId("market-screen")).toBeVisible();
    await page.addStyleTag({ content: ':root { --app-font-family: Verdana, "DejaVu Sans" !important; }' });

    const expectTitle = async (name: string | RegExp, left?: number) => {
      const title = page.getByRole("heading", { name, level: 1 });
      await expect(title).toBeVisible();
      const metrics = await title.evaluate((element) => ({
        left: element.getBoundingClientRect().left,
        cut: element.scrollWidth > element.clientWidth
      }));
      expect(metrics.cut, `${name} is cut off`).toBe(false);
      if (left !== undefined) expect(metrics.left).toBe(left);
    };
    for (const [tab, title] of [["Мои", "Мои"], ["Заявки", "Заявки"], ["Создать", "Что создаём?"]]) {
      await openTab(page, tab);
      await expectTitle(title, 16);
    }
    // A plain browser has no «Назад» of its own, so the arrow stays beside the title.
    await openTab(page, "Маркет");
    await page.getByTestId("market-buy-gigabytes").click();
    await expect(page.getByTestId("catalog-search-toggle")).toBeVisible();
    await expect(page.getByTestId("catalog-back-btn")).toHaveCount(inTelegram ? 0 : 1);
    await expectTitle(/^Гигабайты/, inTelegram ? 16 : undefined);
    for (const button of await page.locator(".screen-header button").all()) {
      const box = (await button.boundingBox())!;
      expect([box.width, box.height]).toEqual([40, 40]);
      expect(box.x + box.width).toBeLessThanOrEqual(width - 16);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
