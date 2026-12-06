import { expect, test, type Page } from "@playwright/test";

const appUrl = process.env.TMA_APP_URL ?? "http://127.0.0.1:5174/";
const apiUrl = process.env.TMA_API_URL ?? "http://127.0.0.1:8001";

test.use({
  deviceScaleFactor: 1,
  isMobile: true,
  viewport: { width: 390, height: 844 }
});

test.beforeEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
  await page.addInitScript(() => window.localStorage.clear());
  page.on("dialog", (dialog) => dialog.accept());
});

test.afterEach(async ({ page }) => {
  await page.request.post(`${apiUrl}/api/dev/reset-demo-data`);
});

test("seller publishes GB and accepts a buyer request", async ({ page }) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page.getByTestId("market-buy-gigabytes").click({ force: true });
  await expect(page.getByTestId("gigabytes-screen")).toBeVisible();

  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "ГБ" }).click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();
  await expect(page.getByTestId("my-gigabytes-screen")).toBeVisible();
  await expect(page.getByTestId("gigabytes-screen")).toHaveCount(0);
  await page.getByTestId("my-gigabytes-create-button").click({ force: true });
  await expect(page.getByTestId("gigabytes-screen")).toBeVisible();
  await page.getByTestId("gb-operator-tele2").click({ force: true });
  // Tele2 rules come from the operator: 200 ₸ on some tariffs, so 3 GB minimum.
  await expect(page.getByTestId("gb-operator-rules")).toContainText("200 ₸");
  await page.getByTestId("gb-max-input").fill("8");
  await page.getByLabel("Цена за 1 ГБ, ₸").fill("110");
  await expect(page.getByTestId("gb-preview")).toContainText("Tele2");
  await expect(page.getByTestId("gb-preview")).toContainText("до 8 ГБ");
  await expect(
    page.getByText("Пока недостаточно объявлений для сравнения цены.")
  ).toBeVisible();
  await page.getByRole("button", { name: "Опубликовать на 7 дней" }).click({
    force: true
  });
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("listing-created-screen")).toBeVisible();
  await expect(page.getByTestId("listing-created-screen").getByText("Tele2", { exact: true })).toBeVisible();
  await page.getByTestId("listing-created-edit").click({ force: true });
  await page.getByLabel("Цена за 1 ГБ, ₸").fill("100");
  await page.getByRole("button", { name: "Сохранить" }).click({ force: true });
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("listing-created-screen")).toBeVisible();
  await expect(page.getByTestId("created-gb-card")).toContainText("100 ₸");
  await page.getByTestId("listing-created-done").click({ force: true });
  await expect(page.getByText("Tele2", { exact: true })).toBeVisible();

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200002", "Member · @demo_member");
  await page.getByTestId("market-buy-gigabytes").click({ force: true });
  const publicListing = page.getByTestId("gigabytes-listing-card");
  await expect(publicListing).toHaveCount(1);
  await publicListing.click({ force: true });
  const amountInput = page.getByLabel("Количество ГБ", { exact: true });
  await expect(amountInput).toHaveAttribute("inputmode", "numeric");
  await expect(page.getByRole("button", { name: "3 ГБ" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "5 ГБ" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "10 ГБ" })).toHaveCount(0);
  await expect(page.getByTestId("gb-detail-max")).toContainText("до 8 ГБ");
  const decreaseBtn = page.getByTestId("gb-amount-decrease");
  await expect(decreaseBtn).toBeVisible();
  await decreaseBtn.click();
  await expect(amountInput).toHaveValue("4");
  await page.getByTestId("gb-amount-increase").click();
  await expect(amountInput).toHaveValue("5");
  await expect(page.getByTestId("gb-total-price")).toHaveText("500 ₸");
  const requestResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes(`/api/marketplace/listings/`) &&
      response.url().endsWith("/requests")
  );
  const submitRequest = page.getByTestId("marketplace-submit-request");
  await expect(submitRequest).toBeEnabled();
  await submitRequest.click();
  expect((await requestResponse).status()).toBe(201);
  await waitForNetworkQuiet(page);
  await expect(page.getByText("Заявка отправлена продавцу", { exact: true })).toBeVisible();

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200001", "Owner · @demo_owner");
  const notificationsButton = page.getByTestId("market-notifications");
  await expect(notificationsButton).toBeVisible();
  await notificationsButton.click({ force: true });
  await expect(page.getByTestId("marketplace-actions-card")).toBeVisible();
  await waitForNetworkQuiet(page);
  // Pending requests now show a text countdown ("14 мин осталось") by default.
  const sellerCard = page.getByTestId("marketplace-actions-card");
  await expect(
    sellerCard
      .getByTestId("circular-countdown-timer")
      .or(sellerCard.getByText("Ждёт ответа"))
      .or(sellerCard.getByText(/осталось/))
      .first()
  ).toBeVisible();
  await page.getByRole("button", { name: "Принять" }).click({ force: true });
  await waitForNetworkQuiet(page);
  await expect(page.getByText("Можно написать", { exact: true })).toBeVisible();
  await expect(page.getByText("@demo_member", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Написать покупателю" })).toBeVisible();
  await page.screenshot({
    path: "C:/Users/qerfe/.gemini/antigravity/brain/9940f9a5-6e3c-4ff4-bf17-5ddbc333f212/screen_actions_gb_stepwise_step1.png"
  });

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200002", "Member · @demo_member");
  const buyerNotificationsButton = page.getByTestId("market-notifications");
  await expect(buyerNotificationsButton).toBeVisible();
  await buyerNotificationsButton.click({ force: true });
  await expect(page.getByTestId("marketplace-purchase-actions-card")).toBeVisible();
  await expect(page.getByText("@demo_owner", { exact: true })).toBeVisible();

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200001", "Owner · @demo_owner");
  await page.getByTestId("market-notifications").click({ force: true });
  await expect(page.getByRole("button", { name: "Написать покупателю" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Продано", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Не продано", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Написать покупателю" }).click({ force: true });
  await expect(page.getByRole("button", { name: "Продано", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Не продано", exact: true })).toBeVisible();
  await page.screenshot({
    path: "C:/Users/qerfe/.gemini/antigravity/brain/9940f9a5-6e3c-4ff4-bf17-5ddbc333f212/screen_actions_gb_stepwise_step2.png"
  });
  await page.getByRole("button", { name: "Продано", exact: true }).click({ force: true });
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("marketplace-actions-card")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Открыть архив/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "ГБ" }).click({ force: true });
  await expect(page.getByText("Tele2", { exact: true })).toBeVisible();
});

test("owner sees status, view counter and settings without visibility toggle, Автор or Доступный объём", async ({
  page
}) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "ГБ" }).click({ force: true });
  await page.getByTestId("my-gigabytes-create-button").click({ force: true });
  await page.getByTestId("gb-operator-tele2").click({ force: true });
  await page.getByTestId("gb-max-input").fill("8");
  await page.getByLabel("Цена за 1 ГБ, ₸").fill("100");
  await page.getByRole("button", { name: "Опубликовать на 7 дней" }).click({ force: true });
  await waitForNetworkQuiet(page);

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200002", "Member · @demo_member");
  await page.getByTestId("market-buy-gigabytes").click({ force: true });
  await page.getByTestId("gigabytes-listing-card").click({ force: true });
  await expect(page.getByText("Доступный объём")).toHaveCount(0);
  await expect(page.getByTestId("gb-detail-max")).toContainText("до 8 ГБ");
  await expect(page.getByTestId("gigabytes-detail-card").getByText("Продавец")).toBeVisible();

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200001", "Owner · @demo_owner");
  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "ГБ" }).click({ force: true });
  const firstCard = page.getByTestId("my-gigabytes-listing-card").first();
  await firstCard.click({ force: true });
  await expect(firstCard).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Доступный объём")).toHaveCount(0);
  await expect(page.getByText("Автор")).toHaveCount(0);
  await expect(page.getByTestId("listing-owner-status")).toHaveText("В поиске");
  await expect(page.getByTestId("listing-views-count")).toHaveText("1");
  await expect(page.getByRole("button", { name: "Убрать объявление" })).toBeVisible();
  await page.getByTestId("listing-settings-toggle").click();
  await expect(page.getByRole("heading", { name: "Редактировать" })).toBeVisible();
  await expect(page.getByTestId("gb-preview")).toBeVisible();
  await expect(page.getByTestId("gb-operator-tele2")).toBeDisabled();
  await page.getByRole("button", { name: "Назад" }).click({ force: true });
  await expect(page.getByTestId("my-gigabytes-screen")).toBeVisible();

  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Маркет", exact: true })
    .click({ force: true });
  await page.getByTestId("market-buy-gigabytes").click({ force: true });
  await page.getByTestId("gigabytes-listing-card").first().click({ force: true });
  await expect(page.getByTestId("my-gigabytes-screen")).toHaveCount(0);
  const catalogDetail = page.getByTestId("gigabytes-detail-card");
  await expect(catalogDetail).toBeVisible();
  await expect(catalogDetail.getByTestId("listing-owner-status")).toHaveText("В поиске");
  await expect(catalogDetail.getByTestId("listing-views-count")).toHaveText("1");
  await expect(catalogDetail.getByTestId("catalog-own-edit")).toBeVisible();
  await expect(catalogDetail.getByTestId("catalog-own-pause")).toBeVisible();
  await expect(page.getByTestId("marketplace-submit-request")).toHaveCount(0);
});

test("seller publishes a GB bundle (10 GB for 500 KZT) and buyer orders whole bundle", async ({
  page
}) => {
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "ГБ" }).click({ force: true });
  await page.getByTestId("my-gigabytes-create-button").click({ force: true });
  await page.getByTestId("gb-operator-tele2").click({ force: true });
  await page.getByTestId("gb-mode-bundle").click({ force: true });
  await page.getByTestId("gb-max-input").fill("10");
  await page.getByTestId("gb-price-input").fill("500");
  await page.getByRole("button", { name: "Опубликовать на 7 дней" }).click({ force: true });
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("created-gb-card")).toContainText("Пакетом · 10 ГБ");
  await expect(page.getByTestId("created-gb-card")).toContainText("500 ₸");
  await page.getByTestId("listing-created-done").click({ force: true });

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200002", "Member · @demo_member");
  await page.getByTestId("market-buy-gigabytes").click({ force: true });
  await expect(page.getByTestId("gigabytes-listing-card").first()).toContainText("10 ГБ");
  await expect(page.getByTestId("gigabytes-listing-card").first()).toContainText("за пакет");
  await page.getByTestId("gigabytes-listing-card").first().click({ force: true });
  await expect(page.getByTestId("gb-detail-max")).toContainText("Пакет 10 ГБ · целиком");
  await expect(page.getByTestId("gb-total-price")).toHaveText("500 ₸");
  const submitBundle = page.getByTestId("marketplace-submit-request");
  await expect(submitBundle).toBeVisible();
  await submitBundle.click();
  await waitForNetworkQuiet(page);
  await expect(page.getByText("Заявка отправлена продавцу")).toBeVisible();
});

async function switchDevUser(page: Page, userId: string, optionName: string) {
  const container = page.getByTestId("dev-user-select");
  let returnedToMarket = false;
  if (!(await container.isVisible())) {
    const nav = page.getByRole("navigation", { name: "Главная навигация" });
    await nav.getByRole("button", { name: "Мои", exact: true }).click({ force: true });
    const toggleBtn = page.getByTestId("dev-controls-toggle");
    if (await toggleBtn.isVisible()) {
      await toggleBtn.click();
    }
    await expect(container).toBeVisible();
    returnedToMarket = true;
  }
  await container.locator("select").selectOption({ label: optionName });
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("market-screen")).toBeVisible();
  if (returnedToMarket) {
    const nav = page.getByRole("navigation", { name: "Главная навигация" });
    await nav.getByRole("button", { name: "Маркет", exact: true }).click({ force: true });
    await expect(page.getByTestId("market-screen")).toBeVisible();
  }
}

async function waitForNetworkQuiet(page: Page) {
  await page.waitForTimeout(250);
}
