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

test("seller publishes an account offer and accepts a buyer", async ({ page }) => {
  const title = "ChatGPT Plus · 1 месяц, на аккаунт покупателя";
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page.getByTestId("market-buy-accounts").click({ force: true });
  await expect(page.getByTestId("accounts-screen")).toBeVisible();
  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "Аккаунты" }).click({ force: true });
  await expect(page.getByTestId("my-screen")).toBeVisible();
  await expect(page.getByTestId("my-accounts-screen")).toBeVisible();
  await expect(page.getByTestId("accounts-screen")).toHaveCount(0);
  await expect(page.locator(".gb-nav")).toHaveCount(0);
  await page.getByTestId("my-account-create-button").click({ force: true });
  await expect(page.getByTestId("accounts-screen")).toBeVisible();
  await expect(page.getByTestId("account-listing-form")).toBeVisible();
  // Search by a Russian word, then pick a service on step 1 and configure plan on step 2.
  await page.getByTestId("account-service-search").fill("чат");
  await expect(page.getByTestId("account-service-chatgpt")).toBeVisible();
  await expect(page.getByTestId("account-service-canva")).toHaveCount(0);
  await page.getByTestId("account-service-search").fill("");
  await page.getByTestId("account-service-search").press("Enter");
  await page.getByTestId("account-service-claude").click({ force: true });
  await expect(page.getByTestId("account-wizard-next")).toBeEnabled();
  await page.getByTestId("account-wizard-next").click({ force: true });
  await expect(page.getByTestId("account-plan-pro")).toHaveText("Pro");
  await page.getByTestId("account-period-increase").click({ force: true });
  await expect(page.getByTestId("account-preview-title")).toHaveText("Claude Pro · 1 год, на аккаунт покупателя");
  await page.getByTestId("create-form-back").click({ force: true });
  await page.getByTestId("account-service-chatgpt").click({ force: true });
  await expect(page.getByTestId("account-wizard-next")).toBeEnabled();
  await page.getByTestId("account-wizard-next").click({ force: true });
  await expect(page.getByTestId("account-period-1")).toHaveText("1 мес");
  await expect(page.getByTestId("account-plan-plus")).toHaveText("Plus");
  await page.getByLabel("Цена, ₸").fill("3990");
  await expect(page.getByTestId("account-preview-title")).toHaveText(title);
  await page.getByRole("button", { name: "Опубликовать на 30 дней" }).click({
    force: true
  });
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("listing-created-screen")).toBeVisible();
  await expect(page.getByTestId("listing-created-screen").getByText(title, { exact: true })).toBeVisible();
  await page.getByTestId("listing-created-edit").click({ force: true });
  await page.getByLabel("Цена, ₸").fill("4490");
  await page.getByRole("button", { name: "Сохранить" }).click({ force: true });
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("listing-created-screen")).toBeVisible();
  await expect(page.getByTestId("created-account-card")).toContainText("4 490 ₸");
  await page.getByTestId("listing-created-done").click({ force: true });
  await expect(page.getByText(title, { exact: true })).toBeVisible();

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200002", "Member · @demo_member");
  await page.getByTestId("market-buy-accounts").click({ force: true });
  await page.getByTestId("accounts-screen").getByText(title, { exact: true }).click({ force: true });
  await expect(page.getByTestId("account-detail-delivery")).toHaveText("Подписку оформят на ваш аккаунт");
  await page.getByTestId("account-submit-request").click();
  await waitForNetworkQuiet(page);
  await expect(page.getByText("Запрос отправлен продавцу", { exact: true })).toBeVisible();

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200001", "Owner · @demo_owner");
  await page.getByTestId("market-notifications").click({ force: true });
  await expect(page.getByTestId("account-sales-actions-card")).toBeVisible();
  await page.getByRole("button", { name: "Принять" }).click({ force: true });
  await waitForNetworkQuiet(page);
  await expect(page.getByText("@demo_member", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Написать покупателю" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Продано", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Не продано", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Написать покупателю" }).click({ force: true });
  await expect(page.getByRole("button", { name: "Продано", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Не продано", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Продано", exact: true }).click({
    force: true
  });
  await waitForNetworkQuiet(page);
  await expect(page.getByTestId("account-sales-actions-card")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Открыть архив/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "Аккаунты" }).click({ force: true });
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

test("owner sees status, view counter and owner delivery wording without Автор", async ({
  page
}) => {
  const title = "ChatGPT Plus · 1 месяц, на аккаунт покупателя";
  await page.goto(appUrl, { waitUntil: "domcontentloaded" });
  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "Аккаунты" }).click({ force: true });
  await page.getByTestId("my-account-create-button").click({ force: true });
  await page.getByTestId("account-service-chatgpt").click({ force: true });
  await page.getByTestId("account-wizard-next").click({ force: true });
  await expect(page.getByTestId("account-plan-plus")).toHaveText("Plus");
  await page.getByLabel("Цена, ₸").fill("3990");
  await page.getByRole("button", { name: "Опубликовать на 30 дней" }).click({ force: true });
  await waitForNetworkQuiet(page);

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200002", "Member · @demo_member");
  await page.getByTestId("market-buy-accounts").click({ force: true });
  await page.getByTestId("accounts-screen").getByText(title, { exact: true }).click({ force: true });
  await expect(page.getByTestId("account-detail-delivery")).toHaveText("Подписку оформят на ваш аккаунт");
  await expect(page.getByTestId("account-detail-card").getByText("Продавец")).toBeVisible();

  await page.locator('nav[aria-label="Главная навигация"] button').nth(0).click({ force: true });
  await switchDevUser(page, "200001", "Owner · @demo_owner");
  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Мои", exact: true })
    .click({ force: true });
  await page.locator(".product-scope-switch").getByRole("button", { name: "Аккаунты" }).click({ force: true });
  const myCard = page.getByTestId("my-account-listing-card").filter({ hasText: title }).first();
  await myCard.click({ force: true });
  await expect(myCard).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("account-detail-delivery")).toHaveText("На аккаунт покупателя");
  await expect(page.getByText("Автор")).toHaveCount(0);
  await expect(page.getByTestId("listing-owner-status")).toHaveText("В поиске");
  await expect(page.getByTestId("listing-views-count")).toHaveText("1");
  await expect(page.getByRole("button", { name: "Убрать объявление" })).toBeVisible();

  await page.getByRole("navigation", { name: "Главная навигация" })
    .getByRole("button", { name: "Маркет", exact: true })
    .click({ force: true });
  await page.getByTestId("market-buy-accounts").click({ force: true });
  await page.getByTestId("accounts-screen").getByText(title, { exact: true }).click({ force: true });
  await expect(page.getByTestId("my-accounts-screen")).toHaveCount(0);
  const catalogDetail = page.getByTestId("account-detail-card");
  await expect(catalogDetail).toBeVisible();
  await expect(catalogDetail.getByTestId("listing-owner-status")).toHaveText("В поиске");
  await expect(catalogDetail.getByTestId("listing-views-count")).toHaveText("1");
  await expect(catalogDetail.getByTestId("catalog-own-edit")).toBeVisible();
  await expect(catalogDetail.getByTestId("catalog-own-pause")).toBeVisible();
  await expect(page.getByTestId("account-submit-request")).toHaveCount(0);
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
